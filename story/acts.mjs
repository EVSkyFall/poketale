import { findBlocks, findTags, parseChange, hashKey, stripForPrompt, messageId, hasBlocks, readsBlockEdges, MARK_RE, TAG_RE } from './blocks.mjs';
import { readTable, writeTable, computeState, isReflected, heldChanges, changeAt, applyOps, findMon, hpPercentOf, movePp, toID, hatchedParty, storyTick, isEgg, stateFormat, liveActions,
  labSet, rngFor, ownTime } from './state.mjs';
import { pointsOf } from './points.mjs';
import { STATS } from '../engine/mon.mjs';
import { revivalOf, labOf } from './fossil.mjs';
import { readStored } from './stored.mjs';
import { rulesAt } from './setting-changes.mjs';
import { foldCtxAt, chatNowCtx } from './battle-rule.mjs';
import { refusal, ruleError, ruleText } from './failure.mjs';
import { findOocs, unwrapOocs, surveyBattles } from './chat.mjs';
import { pkbLog, zoneAfterLog, RESULT_LINE_RE } from './prompts.mjs';
import { zonePrompt } from './zone-ledger.mjs';
import { coveredMarks } from './save.mjs';
import { boxOf } from './diary.mjs';
import { itemId, customInfo, withItemTags } from './custom-items.mjs';
import { say } from './screen-text.mjs';
import { commandsIn } from './commands.mjs';
import { answeredLine } from './act-prompts.mjs';
import { dropTaken, statusMoneyAt } from './compat.mjs';
import { sceneAt, sceneOfText } from './scene.mjs';
import { withMachineStandard } from './machine-standards.mjs';
import { worldAt, discWorld } from './compat-world.mjs';
import { shopEvent, limitedKey } from './shop.mjs';

export const QUEUE_VAR = '$pkb_queue';

export const OOC_TURNS = 3;

const tagText = tag => `<pkb#${tag}>`;

// -- Unsent actions (chat variable) -------------------------------

const readQueueRaw = chat => readStored(chat?.scriptstate?.[QUEUE_VAR], { shape: queue => Array.isArray(queue.actions) });

export const queueStatus = chat => readQueueRaw(chat).status;

export function readQueue(chat) {
  const { status, value } = readQueueRaw(chat);
  if (status !== 'ok') return { v: 1, since: null, actions: [] };
  const present = tagsInChat(chat);
  return { v: 1, since: value.since ?? null, actions: value.actions.filter(a => !(a?.sent && present.has(a.sent))) };
}

export function settleQueue(chat) {
  const { status, value } = readQueueRaw(chat);
  if (status !== 'ok') return false;
  const queue = readQueue(chat);
  if (queue.actions.length === value.actions.length) return false;
  writeQueue(chat, queue);
  return true;
}
export function writeQueue(chat, queue) {
  chat.scriptstate ??= {};
  if (queue?.actions?.length) chat.scriptstate[QUEUE_VAR] = JSON.stringify({ v: 1, since: queue.since ?? null, actions: queue.actions });
  else delete chat.scriptstate[QUEUE_VAR];
}

// A reply: not a bubble left empty (or with thoughts or marks alone) by a stopped request, nor one that holds RisuAI's errors alone
const replyText = text => text.replace(/<\s*(thoughts|think)\s*>[\s\S]*?(?:<\s*\/\s*\1\s*>|$)/gi, '').replace(/```risuerror\n(?:(?!```)[\s\S])*```/g, '').replace(MARK_RE, '').replace(TAG_RE, '');
const isReply = m => !!m && m.role !== 'user' && !!replyText(String(m.data ?? '')).trim();
const hasReply = (chat, index) => (chat?.message ?? []).slice(index + 1).some(isReply);
// The reply a message got: the first one under it, before the user's next message
const replyTo = (chat, index) => {
  const next = (chat?.message ?? []).slice(index + 1).find(m => m?.role === 'user' || isReply(m));
  return next && next.role !== 'user' ? next : null;
};
// Whether it was asked for after a time: one the reader went back to (a reroll taken back) was not. `bubble`: one without a reply that the request went on from
const answered = (chat, index, time, bubble = null) => {
  const reply = replyTo(chat, index);
  return !!reply && (reply.time >= time || (bubble !== null && reply.chatId === bubble));
};

// What the last request of a message told of the queue: message -> ids of the actions and when each was told first. In memory: after a reload it is as if not known
const toldIn = new Map();
const requestAt = new Map(); // chat -> when its last request was built
const toldKey = (chat, m) => (typeof m?.chatId === 'string' ? `${chat.id ?? ''}|${m.chatId}` : null);

const toldRows = chat => (toldIn.size ? chat?.message ?? [] : []).flatMap((m, index) => {
  const key = toldKey(chat, m);
  return toldIn.has(key) ? [{ key, index, ...toldIn.get(key) }] : [];
});

/** Queued actions told with a message that has its reply: id -> the message's index */
const toldBefore = chat => new Map(toldRows(chat).flatMap(({ index, ids, bubble }) => [...ids].flatMap(([id, time]) => (answered(chat, index, time, bubble) ? [[id, index]] : []))));

const toldNow = chat => new Set(toldRows(chat).flatMap(({ ids }) => [...ids.keys()]));

/** Notes what a request tells (latestPieces) */
export function noteTold(chat, { latest, open, ids }, now = Date.now()) {
  const key = toldKey(chat, chat?.message?.[latest]);
  requestAt.set(chat?.id ?? '', now);
  if (!open || !key) return;
  // also one a send has in its tag: deleted before that is settled, it is in the queue again
  const stored = new Set((readQueueRaw(chat).value?.actions ?? []).map(a => a.id)), was = toldIn.get(key)?.ids;
  for (const row of toldRows(chat)) if (![...row.ids].some(([id, time]) => stored.has(id) && answered(chat, row.index, time, row.bubble))) toldIn.delete(row.key);
  const last = chat.message.at(-1); // what a Continue goes on from
  if (ids.length) toldIn.set(key, { ids: new Map(ids.map(id => [id, was?.get(id) ?? now])), bubble: (last.role !== 'user' && last.chatId) || null });
}

// Tags put on a message already in the chat: RisuAI puts back the messages it took when a send started, and a tag put on one meanwhile goes with them.
// In memory, until the user's next message came after that with the tag still there
const placed = new Map();
const placing = new WeakMap(); // in a chat that is not written yet

function placeTag(chat, message, tag) {
  putTag(message, tag);
  const key = toldKey(chat, message);
  if (key) placing.set(chat, [...placing.get(chat) ?? [], [key, tag]]);
}

const backIn = new WeakMap();
/** Whether putBack put a tag back in this copy of a chat: it is not written yet */
export const tagsBack = chat => backIn.has(chat);
/** A message's text as it is in RisuAI */
export const rawText = (chat, index) => backIn.get(chat)?.get(index) ?? String(chat?.message?.[index]?.data ?? '');

const placedIn = chat => (placed.size ? chat?.message ?? [] : []).flatMap((m, index) => {
  const key = toldKey(chat, m), row = placed.get(key);
  if (!row) return [];
  const here = new Set(findTags(m.data ?? '').map(t => t.key));
  return [{ key, m, index, row, gone: [...row.tags].filter(tag => !here.has(tag)) }];
});

/** Puts tags that went in this way back, in a chat just read */
export function putBack(chat) {
  const rows = placedIn(chat);
  if (!rows.length) return chat;
  const { acts } = readTable(chat);
  for (const { key, m, index, row, gone } of rows) {
    const raw = String(m.data ?? '');
    for (const tag of gone) {
      if (!acts?.[tag]) { row.tags.delete(tag); continue; }
      putTag(m, tag);
      backIn.set(chat, (backIn.get(chat) ?? new Map()).set(index, raw));
    }
    const last = row.last ? chat.message.findIndex(one => one?.chatId === row.last) : -1;
    if (!row.tags.size || (!gone.length && chat.message.slice(Math.max(index, last) + 1).some(one => one?.role === 'user'))) placed.delete(key);
  }
  return chat;
}

/** After a chat was written: a tag the plugin took out itself stays out */
export function notePlaced(chat) {
  const last = chat?.message?.findLast(m => m?.role === 'user')?.chatId ?? null;
  for (const { key, row, index, gone } of placedIn(chat)) {
    for (const tag of gone) row.tags.delete(tag);
    if (!row.tags.size) placed.delete(key); else if (backIn.get(chat)?.has(index)) row.last = last;
  }
  for (const [key, tag] of placing.get(chat) ?? []) placed.set(key, { tags: (placed.get(key)?.tags ?? new Set()).add(tag), last });
  placing.delete(chat);
  backIn.delete(chat);
}
const tagsInChat = chat => new Set((chat?.message ?? []).flatMap(m => findTags(m?.data ?? '').map(t => t.key)));

export function runAction(state, action, ctx, { normalize = false } = {}) {
  // An action is all or nothing: if any op fails, nothing is applied
  let cur = state;
  const ops = [], steps = [], errors = [], notes = [];
  (action.ops ?? []).forEach((raw, i) => {
    const key = `act:${action.id ?? 'x'}:${i}`;
    const op = normalize ? withUids(cur, raw, ctx, key) : raw;
    const result = applyOps(cur, [op], ctx, key, null, { trace: true });
    cur = result.state;
    ops.push(op);
    steps.push(...result.steps);
    errors.push(...result.errors);
    notes.push(...result.notes);
  });
  if (errors.length) return { state, ops, events: [], errors, notes };
  const ok = steps;
  let events = ok.map(step => eventOf(step, ctx));

  if (action.type === 'use' && action.item) {
    const effects = events.filter(e => !(e.kind === 'item' && e.item === itemId(action.item)));
    events = [{ kind: 'use', item: itemId(action.item), who: effects.find(e => e.who)?.who ?? null, effects }];
  }

  if (action.type === 'toss') events = events.map(e => (e.kind === 'item' ? { ...e, toss: true } : e));

  if (action.type === 'shop') events = [shopEvent(ops)];

  if (action.type === 'zone') { const at = action.ops?.[0]?.zone?.at ?? null; events = events.map(e => (e.kind === 'item' ? { ...e, zone: at } : e)); }

  if (action.type === 'fish' && action.item) events = events.filter(e => !(e.kind === 'item' && e.item === itemId(action.item))).map(e => (e.kind === 'item' ? { ...e, fished: itemId(action.item) } : e));
  return { state: cur, ops, events, errors };
}

const REF_FIELDS = ['ref', 'a', 'b'];
function withUids(state, op, ctx, key) {
  const out = { ...op };

  if (op.op === 'lab' && !op.set) {
    const revival = revivalOf(op.items);
    if (revival) try { out.set = labSet(ctx, revival, rngFor(ctx.sim, key)); } catch { /* the reason is reported when applying */ }
  }
  for (const field of REF_FIELDS) {
    const ref = op[field];
    if (!ref || ref === 'all' || typeof ref.uid === 'string') continue;
    try { out[field] = { uid: findMon(state, ref, ctx, { boxFirst: op.op === 'withdraw', egg: true }).mon.uid }; } catch { /* the reason is reported when applying */ }
  }
  return out;
}

export function pendingState(chat, ctx, { uptoIndex, survey } = {}) {
  const { state, table, changed, counted, reflected, imported, status } = computeState(chat, ctx, { uptoIndex, survey });

  const at = { ...chatNowCtx(chat, ctx), status };
  const added = readQueue(chat).actions.filter(action => !isReflected(action, reflected, counted));
  let cur = state;
  const errors = [], holds = [];
  for (const action of added) {
    if (imported.has(action.id)) { holds.push(action); continue; }
    const result = runAction(cur, action, at);
    cur = result.state;
    errors.push(...result.errors);
    if (!result.errors.length) holds.push(action);
  }
  return { state: cur, base: state, table, errors, changed, added, holds, status, imported };
}

// Ids of the queued actions that fail now (the item one used went with a reply taken back, say)
function failing({ added, holds }) {
  const held = new Set(holds);
  return new Set(added.filter(action => !held.has(action)).map(action => action.id));
}

const actionRecord = ({ id, type, at, item, ops, in: holder }) => ({ id, type, at, ...(item ? { item } : {}), ops, ...(holder ? { in: holder } : {}) });

export function heldRecords(chat, holds) {
  const ids = new Set((holds ?? []).map(action => action.id));
  return readQueue(chat).actions.filter(action => ids.has(action.id)).map(actionRecord);
}

export function queueAction(chat, ctx, input, { now = Date.now(), salt = '' } = {}) {
  if (!input || !Array.isArray(input.ops) || !input.ops.length) throw new Error('행동에 연산이 없습니다.');
  adoptQueue(chat, ctx, { salt: `${now}:${salt}` });
  const queue = readQueue(chat);
  const pending = pendingState(chat, ctx);
  const { state: base, status } = pending;
  const at = { ...chatNowCtx(chat, ctx), status };
  const type = /^[a-z]{1,16}$/.test(String(input.type ?? '')) ? input.type : 'other';
  const action = { id: hashKey(`${now}:${salt}:${queue.actions.length}:${JSON.stringify(input.ops)}`), type, at: now };
  if (input.item) action.item = itemId(input.item);
  if (input.shop) action.shop = String(input.shop);
  const result = runAction(base, { ...action, ops: input.ops }, at, { normalize: true });
  if (result.errors.length) throw result.notes.length ? refusal(result.notes, { join: ' / ' }) : new Error(result.errors.join(' / '));

  if (hatchedParty(base).length && !hatchedParty(result.state).length) throw ruleError('acts.lastInParty');
  action.ops = result.ops;
  action.events = result.events;
  const messages = chat.message ?? [];
  if (!queue.actions.length) queue.since = { chatId: messages.at(-1)?.chatId ?? null, count: messages.length };
  const { actions, state } = netQueue([...queue.actions, action], pending, at, result.state, { seed: `${now}:${salt}`, now, told: toldNow(chat) });
  writeQueue(chat, { ...queue, actions });
  const was = new Set(queue.actions.map(a => a.id));
  return { action: actions.find(a => !was.has(a.id)) ?? null, state };
}

function opAspect(op) {
  const uid = ref => (typeof ref?.uid === 'string' ? ref.uid : null);
  switch (op?.op) {
    case 'swap': return uid(op.a) && uid(op.b) ? 'place' : null;
    case 'deposit': case 'withdraw': return uid(op.ref) ? `roster:${uid(op.ref)}` : null;
    case 'hold': return op.fromBag && uid(op.ref) ? `hold:${uid(op.ref)}` : null;
    case 'nickname': return uid(op.ref) ? `name:${uid(op.ref)}` : null;
    case 'evolvelock': return uid(op.ref) ? `lock:${uid(op.ref)}` : null;
    case 'points': return uid(op.ref) ? `points:${uid(op.ref)}` : null; // the whole spread each time: the last one stands
    case 'boxname': return Number.isInteger(Number(op.box)) ? `boxname:${Number(op.box)}` : null;
    case 'breed': return op.stop || (uid(op.a) && uid(op.b)) ? 'breed' : null;
    case 'learn': return !op.skip && uid(op.ref) ? `moves:${uid(op.ref)}` : null;
    default: return null;
  }
}

export function actionAspect(action) {
  if (action?.type === 'shop') return action.shop ? `shop:${action.shop}` : null;
  const keys = new Set((action?.ops ?? []).map(opAspect));
  return keys.size === 1 && !keys.has(null) ? [...keys][0] : null;
}

const canon = value => (Array.isArray(value) ? value.map(canon)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canon(value[key])])) : value);
const keyOf = value => JSON.stringify(canon(value));
// the box as a set: its inner order is not kept
const boxSet = state => (Array.isArray(state?.box) ? { ...state, box: state.box.map(keyOf).sort() } : state);

export const sameState = (a, b) => keyOf(boxSet(a)) === keyOf(boxSet(b));

const monIn = (state, uid) => [...state.party, ...state.box].find(mon => mon.uid === uid) ?? null;
const uids = list => list.map(mon => mon.uid);

function placeOps(from, to) {
  const party = uids(from.party), box = uids(from.box), toParty = uids(to.party), toBox = uids(to.box);
  if (party.length !== toParty.length || [...party, ...box].sort().join() !== [...toParty, ...toBox].sort().join()) return null;
  const inParty = new Set(toParty);
  const leaving = party.filter(uid => !inParty.has(uid)), entering = box.filter(uid => inParty.has(uid));
  const ops = [], now = [...party];
  const ref = uid => ({ uid });
  entering.forEach((uid, i) => { ops.push({ op: 'swap', a: ref(uid), b: ref(leaving[i]) }); now[now.indexOf(leaving[i])] = uid; });
  toParty.forEach((uid, i) => {
    if (now[i] === uid) return;
    const k = now.indexOf(uid);
    ops.push({ op: 'swap', a: ref(now[i]), b: ref(uid) });
    [now[i], now[k]] = [now[k], now[i]];
  });
  return ops;
}

function aspectNet(aspect, from, to, same) {
  const cut = aspect.indexOf(':');
  const kind = cut < 0 ? aspect : aspect.slice(0, cut), key = aspect.slice(cut + 1);
  if (kind === 'shop') return { type: 'shop', shop: same.at(-1).shop, ops: same.flatMap(action => action.ops) };
  if (!from) return null;
  const ref = { uid: key };
  const [was, now] = [monIn(from, key), monIn(to, key)];
  const mon = ['hold', 'name', 'lock', 'moves', 'points'].includes(kind);
  if (mon && !(was && now)) return null;
  switch (kind) {
    case 'place': {
      const ops = placeOps(from, to);
      if (!ops) return null;
      const inParty = uid => from.party.some(m => m.uid === uid);
      return { type: ops.every(op => inParty(op.a.uid) && inParty(op.b.uid)) ? 'order' : 'box', ops };
    }

    case 'roster': {
      const same = uids(from.party).join() === uids(to.party).join() && uids(from.box).sort().join() === uids(to.box).sort().join();
      return same ? { type: 'box', ops: [] } : null;
    }
    case 'hold': return { type: 'hold', ops: (was.set.item || '') === (now.set.item || '') ? [] : [{ op: 'hold', ref, item: now.set.item || '', fromBag: true }] };
    case 'name': return { type: 'nickname', ops: (was.set.name || '') === (now.set.name || '') ? [] : [{ op: 'nickname', ref, name: now.set.name || '' }] };
    case 'lock': return { type: 'evolvelock', ops: (was.evolveLocked === true) === (now.evolveLocked === true) ? [] : [{ op: 'evolvelock', ref, locked: now.evolveLocked === true }] };
    case 'points': return { type: 'points', ops: keyOf(was.points ?? null) === keyOf(now.points ?? null) ? [] : [{ op: 'points', ref, points: { ...now.points } }] };
    case 'boxname': {
      const box = Number(key), name = state => state.boxNames?.[box] ?? '';
      return { type: 'boxname', ops: name(from) === name(to) ? [] : [{ op: 'boxname', box, name: name(to) }] };
    }
    case 'breed': {
      const pair = state => (state.breeding ?? []).join();
      if (pair(from) === pair(to)) return { type: 'breed', ops: [] };
      return { type: 'breed', ops: [to.breeding ? { op: 'breed', a: { uid: to.breeding[0] }, b: { uid: to.breeding[1] } } : { op: 'breed', stop: true }] };
    }

    case 'moves': {
      if (now.set.moves.length < was.set.moves.length) return null;
      return { type: 'learn', ops: now.set.moves.flatMap((move, i) => (was.set.moves[i] === move ? []
        : [{ op: 'learn', ref, move, ...(i < was.set.moves.length ? { forget: was.set.moves[i] } : {}) }])) };
    }
    default: return null;
  }
}

function netQueue(actions, pending, at, final, fresh) {
  const kept = { actions, state: final };
  const aspect = actionAspect(actions.at(-1));
  if (!aspect) return kept;
  const added = new Set(pending.added.map(action => action.id));
  const counts = action => added.has(action.id) && !pending.imported.has(action.id);
  const first = actions.slice(0, -1).findLastIndex(action => action.sent || fresh.told.has(action.id) || !counts(action)) + 1;

  let start = pending.base;
  for (const action of actions.slice(0, first)) if (counts(action)) start = runAction(start, action, at).state;
  const fold = list => {
    let state = start;
    const out = [];
    for (const action of list) {
      const result = runAction(state, action, at);
      if (result.errors.length) return null;
      state = result.state;
      out.push({ ...action, events: result.events });
    }
    return { state, actions: out };
  };
  const free = actions.slice(first);
  const same = free.filter(action => actionAspect(action) === aspect), others = free.filter(action => actionAspect(action) !== aspect);
  const net = aspectNet(aspect, fold(others)?.state ?? null, final, same);
  if (!net || (net.ops.length && same.length < 2)) return kept;
  const merged = net.ops.length ? [{ id: hashKey(`net:${fresh.seed}:${JSON.stringify(net.ops)}`), type: net.type, at: fresh.now, ...(net.shop ? { shop: net.shop } : {}), ops: net.ops }] : [];
  const events = list => list.reduce((sum, action) => sum + (action.events?.length ?? 0), 0);

  for (const k of new Set([free.findIndex(action => actionAspect(action) === aspect), others.length])) {
    const folded = fold([...others.slice(0, k), ...merged, ...others.slice(k)]);
    if (folded && sameState(folded.state, final) && events(folded.actions) <= events(free)) return { actions: [...actions.slice(0, first), ...folded.actions], state: folded.state };
  }
  return kept;
}

export function limitedBought(chat, { survey } = {}) {
  const actions = new Map([...liveActions(chat, { survey })].map(([id, live]) => [id, live.action]));
  for (const action of readQueue(chat).actions) if (!actions.get(action.id)) actions.set(action.id, action);
  return new Set([...actions.values()].flatMap(a => (a?.ops ?? []).filter(op => op?.op === 'item' && op.limited && op.delta > 0)
    .map(op => limitedKey(op.limited, itemId(op.item)))));
}

export function fishCasts(chat, { survey } = {}) {
  const actions = new Map([...liveActions(chat, { survey })].map(([id, live]) => [id, live.action]));
  for (const action of readQueue(chat).actions) if (!actions.get(action.id)) actions.set(action.id, action);
  return [...actions.values()].filter(action => action?.type === 'fish');
}

export function zoneActions(chat, { survey } = {}) {
  const actions = new Map([...liveActions(chat, { survey })].map(([id, live]) => [id, live.action]));
  for (const action of readQueue(chat).actions) if (!actions.get(action.id)) actions.set(action.id, action);
  return [...actions.values()].filter(action => action?.type === 'zone' || action?.type === 'fish');
}

const shopNet = action => {
  if (action?.type !== 'shop') return 0;
  const { got = 0, spent = 0 } = shopEvent(action.ops ?? []);
  return got - spent;
};

// Actions told with another message than the one that holds their tag: id -> its index
function toldElsewhere(chat) {
  const messages = chat?.message ?? [], { acts } = readTable(chat), out = new Map();
  if (!Object.values(acts ?? {}).some(acted => acted?.told || Number.isFinite(acted?.time))) return out;
  messages.forEach((m, index) => {
    for (const { key } of findTags(m?.data ?? '')) {
      const acted = acts[key];
      for (const [id, chatId] of Object.entries(acted?.told ?? {})) {
        const at = messages.findIndex(one => one?.chatId === chatId);
        if (at >= 0) out.set(id, at);
      }
      if (!unheard(chat, index, acted)) continue;
      const reply = messages.findIndex((one, i) => i > index && isReply(one)), next = messages.findIndex((one, i) => i > reply && one?.role === 'user');
      for (const action of acted.actions ?? []) out.set(action.id, next < 0 ? messages.length : next);
    }
  });
  return out;
}

// What was told with a message, but not to the reply it has now (one the reader went back to): told with the next message
function unheard(chat, index, acted) {
  if (!Number.isFinite(acted?.time)) return false;
  const reply = (chat?.message ?? []).slice(index + 1).find(isReply);
  return !!reply && !(reply.time >= acted.time);
}

export function shopBalance(chat, { upto, survey, unsent: given = null } = {}) {
  const base = statusMoneyAt(chat, upto ?? Infinity);
  if (!base) return null;
  const queue = readQueue(chat), before = toldBefore(chat);
  const unsent = (given ?? (upto === undefined || nextOwnMessage(chat, queue) === upto ? queue.actions : [])).filter(action => !before.has(action.id));
  const queued = new Set(queue.actions.map(action => action.id));
  const told = toldElsewhere(chat);
  let net = unsent.reduce((sum, action) => sum + shopNet(action), 0);
  for (const action of queue.actions) if (before.get(action.id) > base.index && before.get(action.id) <= (upto ?? Infinity)) net += shopNet(action);
  for (const [id, { action, told: tagged, at }] of liveActions(chat, { uptoIndex: upto, survey })) {
    if (queued.has(id)) continue; // not sent yet: with the unsent ones (above)
    const here = told.get(id) ?? tagged;
    if (here !== null ? here > base.index : at >= 2 * base.index) net += shopNet(action);
  }
  return base.money + net;
}

// When a send put the queue in its tag
const sentAt = new Map();

/** Puts the queued actions (or those of `ids`, told at `time`) in a tag */
export function attachQueue(chat, ctx, { salt = '', uptoIndex, ids = null, time = null } = {}) {
  const queue = readQueue(chat), before = new Map(ids ? [] : [...toldBefore(chat)].filter(([, index]) => index !== uptoIndex));
  const sent = ids ? queue.actions.filter(a => ids.has(a.id)) : queue.actions;
  if (!sent.length) return null;
  const alone = { ...chat, scriptstate: { ...chat.scriptstate } };
  writeQueue(alone, { ...queue, actions: sent });
  const pending = pendingState(alone, ctx, { uptoIndex }), { state, table, errors } = pending, fails = failing(pending);
  const tag = hashKey(`acts:${JSON.stringify(queue.since)}:${sent.map(a => a.id).join(',')}:${salt}`);
  const tell = sent.filter(a => !before.has(a.id) && !fails.has(a.id));
  table.snaps[tag] = withItemTags(state);
  table.acts = { ...table.acts, [tag]: {
    events: sent.flatMap(a => a.events ?? []), errors,
    ...(tell.length < sent.length ? { tell: tell.flatMap(a => a.events ?? []) } : {}), // the AI is not told what it was told before, nor what fails
    ...(sent.some(a => before.has(a.id)) ? { told: Object.fromEntries(sent.flatMap(a => (before.has(a.id) ? [[a.id, chat.message[before.get(a.id)].chatId]] : []))) } : {}),
    ...(time !== null ? { time } : {}),

    v: 2, actions: sent.map(actionRecord),
  } };
  writeTable(chat, table);
  writeQueue(chat, { ...queue, actions: queue.actions.map(a => (sent.includes(a) ? { ...a, sent: tag } : a)) });
  if (!ids) sentAt.set(tag, Date.now());
  return tag;
}

const putTag = (message, tag) => { message.data = `${String(message.data ?? '').replace(/\s+$/, '')}\n${tagText(tag)}`; };

// What to put on the messages it was told with: their replies are in. Not an action a send has in its tag that is still under way (no request since)
function tellings(chat) {
  const queue = new Map(readQueue(chat).actions.map(a => [a.id, a]));
  const under = id => sentAt.get(queue.get(id).sent) > (requestAt.get(chat?.id ?? '') ?? 0);
  return toldRows(chat).flatMap(({ index, ids, bubble }) => {
    const due = [...ids].filter(([id, time]) => queue.has(id) && answered(chat, index, time, bubble) && !under(id));
    return [...new Set(due.map(([, time]) => time))].map(time => ({ index, time: answered(chat, index, time) ? time : null, ids: new Set(due.filter(([, at]) => at === time).map(([id]) => id)) }));
  });
}

export const toldDue = chat => tellings(chat).length > 0;

/** Puts what a message's request told on that message, once its reply is in */
export function bindTold(chat, ctx, { salt = '' } = {}) {
  for (const { index, time, ids } of tellings(chat)) {
    const tag = attachQueue(chat, ctx, { salt: `${salt}:${index}:${time}`, uptoIndex: index, ids, time });
    if (tag) placeTag(chat, chat.message[index], tag);
  }
}

export function nextOwnMessage(chat, queue = readQueue(chat), table = null) {
  const messages = chat?.message ?? [];
  if (!queue.actions.length || !queue.since) return -1;
  let sinceIndex;
  if (queue.since.chatId) {
    sinceIndex = messages.findIndex(m => m.chatId === queue.since.chatId);
    if (sinceIndex < 0) return -1; // the reference message was deleted, so the place is unknown - do not bind
  } else sinceIndex = queue.since.count - 1;
  const acts = (table ?? readTable(chat)).acts ?? {};
  return messages.findIndex((m, i) => i > sinceIndex && m?.role === 'user' && !findTags(m.data ?? '').some(t => acts[t.key]));
}

export function adoptQueue(chat, ctx, { salt = '' } = {}) {
  bindTold(chat, ctx, { salt });
  const index = nextOwnMessage(chat);
  if (index < 0) return -1;
  const tag = attachQueue(chat, ctx, { salt, uptoIndex: index });
  if (!tag) return -1;
  placeTag(chat, chat.message[index], tag);
  return index;
}

// -- Material for one log line (events) -------------------------------

export function eventOf({ op, before, after }, ctx) {
  const sim = ctx?.sim;
  const all = state => (state ? [...state.party, ...state.box] : []);
  const byUid = (state, uid) => all(state).find(m => m.uid === uid) ?? null;
  // An egg is just an egg: what hatches from it is not told
  const who = mon => (mon ? (isEgg(mon) ? { uid: mon.uid, egg: true, species: '', name: '' } : { uid: mon.uid, species: mon.set.species, name: mon.set.name || '' }) : null);
  const refWho = (ref, opts) => {
    try { if (before) return who(findMon(before, ref, ctx, { ...opts, egg: true }).mon); } catch { /* below */ }
    return { ref: ref?.slot ? `#${ref.slot}` : ref?.box ? `box ${ref.box}` : ref?.name ?? '?' };
  };
  const pair = w => [byUid(before, w?.uid), byUid(after, w?.uid)];

  const named = ids => {
    const fromOp = id => (op.custom && id === itemId(op.item) ? { name: op.custom.name, emoji: op.custom.emoji } : null);
    const found = ids.map(id => [id, customInfo(after, id) ?? customInfo(before, id) ?? fromOp(id)]).filter(([, info]) => info);
    return found.length ? { customItems: Object.fromEntries(found) } : {};
  };

  const hp = (mon, state) => (mon && sim ? hpPercentOf(sim, mon, stateFormat(state), state) : null);
  switch (op?.op) {
    case 'add': {
      const added = all(after).find(m => !byUid(before, m.uid));

      const at = added ? after.box.indexOf(added) : -1;
      return { kind: 'add', who: added ? who(added) : { species: op.set?.species, name: op.set?.name ?? '' }, level: added?.set.level ?? op.set?.level,
        box: added ? (at >= 0 ? boxOf(after, at) : false) : op.to === 'box' };
    }
    case 'level': {
      const w = refWho(op.ref); const [b, a] = pair(w);
      return { kind: 'level', who: w, from: b?.set.level ?? null, to: a?.set.level ?? op.to ?? null, delta: op.delta ?? null };
    }
    case 'heal': {
      if (op.ref === 'all') {

        const revived = op.revive ? (before?.party ?? []).filter(m => m.hp === 0).length : 0;
        return revived ? { kind: 'heal', all: true, revivedAll: revived } : { kind: 'heal', all: true };
      }
      const w = refWho(op.ref); const [b, a] = pair(w);
      return { kind: 'heal', who: w, hpFrom: hp(b, before), hpTo: hp(a, after),
        cured: !!(b && a && b.status && b.status !== 'fnt' && !a.status), revived: !!(b && a && b.hp === 0 && a.hp !== 0) };
    }
    case 'item': return op.zone ? { kind: 'zone', ...op.zone }
      : { kind: 'item', item: itemId(op.item), delta: op.delta, ...named([itemId(op.item)]) };
    case 'swap': {
      const at = w => { const i = before?.party.findIndex(m => m.uid === w.uid) ?? -1; return i >= 0 ? { party: i + 1 } : { box: true }; };
      const a = refWho(op.a), b = refWho(op.b);

      const revived = [a, b].find(w => at(w).box && byUid(before, w?.uid)?.revived);
      return { kind: 'swap', a, b, at: [at(a), at(b)], ...(revived ? { revived: revived.uid } : {}) };
    }
    case 'release': case 'deposit': return { kind: op.op, who: refWho(op.ref) };
    case 'withdraw': {

      const w = refWho(op.ref, { boxFirst: true });
      return { kind: 'withdraw', who: w, ...(byUid(before, w?.uid)?.revived ? { revived: true } : {}) };
    }

    case 'lab': {
      const added = labOf(after).find(m => !labOf(before).some(b => b.uid === m.uid));
      return { kind: 'lab', items: (op.items ?? []).map(itemId), species: added?.set.species ?? revivalOf(op.items)?.species ?? '' };
    }
    case 'nickname': return { kind: 'nickname', who: refWho(op.ref), name: String(op.name ?? '').trim() };

    case 'evolvelock': { const w = refWho(op.ref); return { kind: 'evolvelock', who: w, locked: op.locked === true, ...(before ? { was: byUid(before, w?.uid)?.evolveLocked === true } : {}) }; }
    case 'points': {

      const w = refWho(op.ref); const [b, a] = pair(w);
      const was = b && sim ? pointsOf(sim.Dex, b, !!before?.autoPoints) ?? {} : {}, now = a?.points ?? op.points ?? {};
      return { kind: 'points', who: w, raised: STATS.filter(s => (now[s] ?? 0) > (was[s] ?? 0)), lowered: STATS.filter(s => (now[s] ?? 0) < (was[s] ?? 0)) };
    }
    case 'hold': {
      const w = refWho(op.ref); const [b] = pair(w);
      const item = op.item ? itemId(op.item) : '', prev = b?.set.item || '';
      return { kind: 'hold', who: w, item, prev, ...named([item, prev]) };
    }
    case 'evolve': {

      const w = refWho(op.ref); const [, a] = pair(w);
      const joined = before && after ? all(after).filter(m => !byUid(before, m.uid)).map(m => ({ uid: m.uid, species: m.set.species })) : [];
      return { kind: 'evolve', who: w, species: a?.set.species ?? op.species, ...(joined.length ? { joined } : {}) };
    }
    case 'teach': {
      const w = refWho(op.ref); const [, a] = pair(w);
      return { kind: 'teach', who: w, move: toID(op.move), forget: op.forget ? toID(op.forget) : null, learned: !!a?.set.moves.includes(toID(op.move)) };
    }
    case 'money': return { kind: 'money', delta: op.delta };

    case 'badge': {
      const had = new Set(before?.badges ?? []), got = (after?.badges ?? []).find(id => !had.has(id) && (op.ids ?? []).includes(id));
      return got ? { kind: 'badge', id: got } : before ? null : { kind: 'badge', id: op.ids?.[0] ?? null };
    }

    case 'learn': {
      const w = refWho(op.ref);
      return op.skip ? { kind: 'skipmove', who: w, move: toID(op.move) }
        : { kind: 'teach', who: w, move: toID(op.move), forget: op.forget ? toID(op.forget) : null, learned: true };
    }
    case 'noevolve': { const w = refWho(op.ref); return { kind: 'noevolve', who: w, species: pair(w)[0]?.pending?.evolve ?? null }; }
    case 'pp': return { kind: 'pp', who: refWho(op.ref), move: op.move ? toID(op.move) : null };
    case 'boxname': return { kind: 'boxname', box: Number(op.box), name: String(op.name ?? '').trim() };
    // friendship: no words anywhere (never shown, never told to the AI)
    case 'friendship': return { kind: 'friendship', who: refWho(op.ref) };
    // Items outside battle: vitamins, Exp. Candy, Ability Capsule/Patch, Mints, Bottle Caps
    case 'evs': {
      const w = refWho(op.ref); const [b, a] = pair(w);

      if (before?.autoPoints || after?.autoPoints) return { kind: 'evs', who: w, stat: op.stat, hidden: true };
      return { kind: 'evs', who: w, stat: op.stat, from: b?.set.evs?.[op.stat] ?? 0, to: a?.set.evs?.[op.stat] ?? 0 };
    }
    case 'exp': {
      const w = refWho(op.ref); const [b, a] = pair(w);
      return { kind: 'exp', who: w, amount: (a?.exp ?? 0) - (b?.exp ?? 0), from: b?.set.level ?? null, to: a?.set.level ?? null };
    }
    case 'ability': {
      const w = refWho(op.ref); const [b, a] = pair(w);
      return { kind: 'ability', who: w, from: toID(b?.set.ability), to: toID(a?.set.ability ?? op.ability) };
    }
    case 'nature': {
      const w = refWho(op.ref); const [b, a] = pair(w);
      return { kind: 'nature', who: w, nature: a?.set.nature ?? op.nature, from: b?.set.nature ?? null };
    }
    case 'hypertrain': {
      const w = refWho(op.ref); const [b, a] = pair(w);
      return { kind: 'hypertrain', who: w, stats: Object.keys(a?.hyper ?? {}).filter(s => !Object.hasOwn(b?.hyper ?? {}, s)) };
    }
    case 'ppup': {
      // PP Up / PP Max: that move's max PP from what to what (one log line)
      const w = refWho(op.ref); const [b, a] = pair(w);
      const move = toID(op.move), max = (mon, state) => (mon && sim ? movePp(sim, mon, move, stateFormat(state)).maxpp : null);
      return { kind: 'ppup', who: w, move, from: max(b, before), to: max(a, after) };
    }

    case 'tera': { const w = refWho(op.ref); const [, a] = pair(w); return { kind: 'tera', who: w, type: a?.set.teraType ?? op.type }; }
    case 'form': { const w = refWho(op.ref); const [, a] = pair(w); return { kind: 'form', who: w, species: a?.set.species ?? op.species }; }

    case 'gmax': return { kind: 'gmax', who: refWho(op.ref), on: op.on === true };
    case 'dmaxLevel': {
      const w = refWho(op.ref); const [b, a] = pair(w);
      return { kind: 'dmaxLevel', who: w, from: b?.set.dynamaxLevel ?? 0, to: a?.set.dynamaxLevel ?? 0 };
    }
    // Fusions: the partner that went in / came out, and the form now
    case 'fuse': case 'unfuse': {
      const w = refWho(op.ref); const [b, a] = pair(w);
      const other = op.op === 'fuse' ? refWho(op.with) : who(b?.fused);
      return { kind: op.op, who: w, other, species: a?.set.species ?? op.species };
    }

    case 'amie': return { kind: 'amie', who: refWho(op.ref) };

    case 'feed': {
      const item = op.puff === undefined && op.item ? itemId(op.item) : null;
      return { kind: 'feed', who: refWho(op.ref), ...(item ? { item, ...named([item]) } : {}) };
    }
    // Training screen: no line either (as petting)
    case 'train': return { kind: 'train', who: refWho(op.ref) };
    case 'puff': return { kind: 'puff' };

    case 'amieRecord': return { kind: 'amieRecord' };

    case 'egg': {
      const added = all(after).find(m => !byUid(before, m.uid));
      const at = added ? after.box.indexOf(added) : -1;
      return { kind: 'gotEgg', box: added ? (at >= 0 ? boxOf(after, at) : false) : op.to === 'box' };
    }
    case 'breed': return op.stop ? { kind: 'breedStop' } : { kind: 'breed', a: refWho(op.a), b: refWho(op.b) };

    case 'hatched': {
      const w = refWho(op.ref), [b, a] = pair(w);
      if (!isEgg(b) || !a || isEgg(a)) return { kind: 'hatched', who: w };
      const slot = after.party.indexOf(a);
      return { kind: 'hatch', who: { uid: a.uid, species: a.set.species, name: '' }, slot: slot >= 0 ? slot + 1 : null };
    }
    case 'rest': return { kind: 'rest' }; // a short rest: one line for the whole party
    default: return { kind: 'other', op: String(op?.op ?? '?') };
  }
}

// -- Message log ---------------------------------

export function actsIn(text, table) {
  const acts = findTags(text).map(t => table?.acts?.[t.key]).filter(Boolean);
  if (!acts.length) return null;
  return { events: acts.flatMap(a => a.events ?? []), errors: acts.flatMap(a => a.errors ?? []) };
}

export const heldLine = lang => say(lang, 'notice.held');

const discReading = (chat, here, reading, region, place) => withMachineStandard(reading, region, discWorld(worldAt(chat)(place), here.formGen, here.battleRule));

export function machineStandardNow(chat, ctx) {
  const place = (chat?.message ?? []).length;
  return discReading(chat, foldCtxAt(chat, ctx)(place), rulesAt(chat)(place), sceneAt(chat).latest()?.region ?? null, place).machineStd;
}

export function changesIn(text, chat, ctx, lang) {
  if (!hasBlocks(text)) return null;
  const messages = chat?.message ?? [];
  const readAt = rulesAt(chat);
  const changeKeys = (data, reading) => findBlocks(data, reading).filter(b => b.kind === 'change').map(b => b.key);
  const textKeys = new Map(); // the text's change block keys in each reading (two at most)
  const keysOf = reading => { const edges = readsBlockEdges(reading); if (!textKeys.has(edges)) textKeys.set(edges, changeKeys(text, reading)); return textKeys.get(edges); };
  const same = messages.findLastIndex(m => String(m?.data ?? '') === String(text));
  const index = same >= 0 ? same : messages.findLastIndex((m, i) => {
    const keys = keysOf(readAt(i));
    if (!keys.length) return false;
    const own = changeKeys(m?.data ?? '', readAt(i));
    return keys.every(k => own.includes(k));
  });
  const blocks = findBlocks(text, index >= 0 ? readAt(index) : undefined).filter(b => b.kind === 'change');
  if (!blocks.length) return null;
  let state = null, table = null, status = null;
  if (index >= 0 && ctx) ({ state, table, status } = computeState(chat, ctx, { uptoIndex: index - 1, open: true }));

  const scene = sceneAt(chat);
  const own = index >= 0 ? null : sceneOfText(chat, text);
  const ctxAt = foldCtxAt(chat, ctx, { next: own });
  const at = ctx && { ...(index >= 0 ? ctxAt(index) : ctx), status: (index >= 0 ? scene.in(index) : null) ?? status, ...(scene.ours ? { ownBadges: true } : {}) };

  const reading = index >= 0 ? readAt(index) : undefined;

  const region = (own ?? (index >= 0 ? at?.status ?? scene.in(index) ?? scene.latest(index) : scene.latest()))?.region ?? null;

  const place = index >= 0 ? index : messages.length;
  const machineReading = discReading(chat, ctxAt(place), reading ?? readAt(place), region, place);
  const chatId = index >= 0 ? messageId(messages[index], index) : null;

  if (state && messages[index]?.role === 'char') state = ownTime(state, text, chatId, ctxAt(index), at.status);
  const held = index >= 0 ? heldChanges(chat, table ?? readTable(chat)) : new Set();
  const events = [], errors = [];
  for (const [n, block] of blocks.entries()) {
    if (held.has(changeAt(index, n))) { errors.push(heldLine(lang)); continue; }
    const { ops, errors: unread } = parseChange(block.body, machineReading);
    errors.push(...unread.map(note => ruleText(note, lang)));
    if (!state) { events.push(...ops.map(op => eventOf({ op, before: null, after: null }, null)).filter(Boolean)); continue; }
    const result = applyOps(state, ops, at, `${chatId}:${block.key}`, table, { trace: true });
    state = result.state;
    for (const step of result.steps) {
      if (step.error) errors.push(step.notes.length ? step.notes.map(note => ruleText(note, lang)).join(' / ') : step.error);
      else {
        const event = eventOf(step, at);
        if (event) events.push(event);

        errors.push(...step.notes.map(note => ruleText(note, lang)));
      }
    }
  }
  return { events, errors };
}

export function passingIn(chat, ctx, index) {
  const message = chat?.message?.[index];
  if (!ctx || message?.role !== 'char') return [];
  const { state } = computeState(chat, ctx, { uptoIndex: index - 1, open: true });
  return storyTick(state, messageId(message, index), foldCtxAt(chat, ctx)(index)).events;
}

export function passingTold(chat, ctx, index, start = index) {
  const messages = chat?.message ?? [];
  if (!ctx || !(index >= 0)) return [];
  try {
    const from = messages.findLastIndex((m, i) => i < start && m?.role === 'user') + 1;
    const events = [];
    for (let i = from; i < index; i++) if (messages[i]?.role !== 'user') events.push(...passingIn(chat, ctx, i));
    return events.filter(e => e?.kind === 'egg' || e?.kind === 'hatch');
  } catch (error) {
    console.warn('[poke-battle] story passing left out of <pkb-log>', error);
    return [];
  }
}

export function isLatestOwn(chat, text) {
  const messages = chat?.message ?? [];
  const latest = messages.findLastIndex(m => m?.role === 'user');
  return latest >= 0 && rawText(chat, latest) === String(text ?? '');
}

export function latestTagIn(chat, text, table) {
  const messages = chat?.message ?? [];
  const latest = messages.findLastIndex(m => m?.role === 'user');
  if (latest < 0) return false;
  const onlyThere = piece => messages.every((m, i) => String(m?.data ?? '').includes(piece) === (i === latest));
  return findTags(String(text ?? '')).some(t => table?.acts?.[t.key] && onlyThere(tagText(t.key)))
    || findOocs(text).some(ooc => ooc.info.mark && onlyThere(` mark="${ooc.info.mark}"`));
}

export function isLatestOnly(chat, text) {
  if (!isLatestOwn(chat, text)) return false;
  const all = String(text ?? '');
  return (chat?.message ?? []).filter((m, i) => rawText(chat, i) === all).length === 1;
}

// -- Text sent to the AI -----------------------------

const inWindow = (messages, index) => messages.slice(index).filter(m => m?.role === 'user').length <= OOC_TURNS;

const coveredOf = new WeakMap();
const coveredIn = chat => {
  if (!chat || typeof chat !== 'object') return new Set();
  if (!coveredOf.has(chat)) coveredOf.set(chat, coveredMarks(chat, index => inWindow(chat.message ?? [], index)));
  return coveredOf.get(chat);
};

const guidedOf = new WeakMap();
const guidedIn = chat => {
  if (!chat || typeof chat !== 'object') return null;
  if (!guidedOf.has(chat)) {
    const messages = chat.message ?? [], covered = coveredIn(chat);
    let found = null;
    for (let index = messages.length - 1; index >= 0 && !found && inWindow(messages, index); index--) {
      const text = String(messages[index]?.data ?? '');
      const ooc = findOocs(text).findLast(o => !covered.has(o.info.mark));
      if (ooc) found = { index, piece: text.slice(ooc.start, ooc.end) };
    }
    guidedOf.set(chat, found);
  }
  return guidedOf.get(chat);
};

function guided(ooc, guide) {
  try {
    return guide(ooc.inner, ooc.info);
  } catch (error) {
    console.warn('[poke-battle] narration guide skipped', error);
    return ooc.inner;
  }
}

const END_SLOT = '\uE000';
const oocEnd = text => text.replace(/\)(\s*(?:<\/pkb-story\s*>)?\s*)$/, `${END_SLOT})$1`);

const zoneMemo = new WeakMap();
function zonePromptOf(chat, table) {
  const sig = `${chat?.message?.length ?? 0}|${chat?.message?.at(-1)?.data?.length ?? 0}|${chat?.scriptstate?.[QUEUE_VAR] ?? ''}`;
  const kept = chat && zoneMemo.get(chat);
  if (kept?.sig === sig && kept.table === table) return kept.zone;
  const survey = surveyBattles(chat, table ?? readTable(chat));
  const zone = zonePrompt(chat, zoneActions(chat, { survey }), { survey, table: table ?? readTable(chat) });
  if (chat) zoneMemo.set(chat, { sig, table, zone });
  return zone;
}

// Queued actions the request tells: all not told with an earlier message; under a reply, those told with this one
function queuedHere(chat, table, ctx, latest, open) {
  const { actions } = readQueue(chat);
  if (!actions.length) return [];
  const before = toldBefore(chat), toldHere = open ? [] : actions.filter(a => before.get(a.id) === latest);
  if (toldHere.length) return toldHere;
  const here = open || nextOwnMessage(chat, readQueue(chat), table) === latest ? actions.filter(a => !before.has(a.id)) : [];
  if (!ctx || !here.length) return here;
  try {
    const fails = failing(pendingState(chat, ctx));
    return here.filter(a => !fails.has(a.id));
  } catch (error) {
    console.warn('[poke-battle] queued actions told unchecked', error);
    return here;
  }
}

export function latestPieces(chat, table, { names = null, lang = 'ko', commands: taking = false, ctx = null } = {}) {
  const messages = chat?.message ?? [];
  const latest = messages.findLastIndex(m => m?.role === 'user');
  if (latest < 0) return { latest, line: null, log: '', top: '', ids: [], open: false };
  const open = !hasReply(chat, latest);
  const reply = messages.findLastIndex((m, i) => i < latest && isReply(m));
  const start = messages.findIndex((m, i) => i > reply && m?.role === 'user'); // what was done before any of the messages since the last reply is told with the latest
  const commands = taking ? commandsIn(messages[latest], latest, rulesAt(chat)(latest)) : [];
  const line = commands.length ? answeredLine(commands.every(block => block.own)) : null;
  const tags = (from, to) => messages.slice(from, to).flatMap((m, i) => (m?.role === 'user' ? findTags(String(m.data ?? '')).filter(t => table?.acts?.[t.key]).map(t => ({ ...t, index: from + i })) : []));
  const asked = messages.findLastIndex((m, i) => i < reply && m?.role === 'user');
  const earlier = asked < 0 ? [] : tags(messages.findLastIndex((m, i) => i < asked && isReply(m)) + 1, asked + 1).filter(t => unheard(chat, t.index, table.acts[t.key]));
  // Under such a reply, what it was not asked for with is told with the next message only
  const own = [...earlier, ...tags(start, latest + 1).filter(t => open || !unheard(chat, t.index, table.acts[t.key]))];
  const queued = queuedHere(chat, table, ctx, latest, open);
  let events = [...own.flatMap(t => table.acts[t.key].tell ?? table.acts[t.key].events ?? []), ...queued.flatMap(a => a.events ?? [])];
  if (ctx) events = [...passingTold(chat, ctx, latest, start), ...events];

  const zone = zonePromptOf(chat, table);
  const split = zone.afterSend(zone.withOutcomes(events), { latest, prev: messages.findLastIndex((m, i) => i < start && m?.role === 'user') });
  events = split.now;
  const shop = events.filter(e => e?.kind === 'shop');
  const after = shop.length ? shopBalance(chat, { upto: latest, unsent: queued }) : null;
  const money = after === null ? null : after - shop.reduce((sum, e) => sum + (e.got ?? 0) - (e.spent ?? 0), 0);
  return { latest, line, log: pkbLog(events, { lang, en: names, money }), top: zoneAfterLog(split.after, { lang, en: names }), ids: queued.map(a => a.id), open };
}

const HOLD = String.fromCharCode(0xE001);

export const heldIn = messages => Array.isArray(messages) && messages.some(m => typeof m?.content === 'string' && m.content.includes(HOLD));

export function promptText(text, chat, table, { names = null, lang = 'ko', guide = null, commands: taking = false, moved = false, ctx = null, latest: mode, hold = false, pieces: given = null } = {}) {
  const messages = chat?.message ?? [];
  let out = String(text ?? '');
  if (mode === undefined) mode = latestTagIn(chat, out, table) || isLatestOnly(chat, out) ? 'attach' : null;
  const pieces = mode === 'attach' ? given ?? latestPieces(chat, table, { names, lang, commands: taking, ctx }) : null;
  const line = pieces?.line ?? null;
  let slot = mode === 'request' ? taking && /<\s*pkb-act\b/i.test(out) : !!line;
  const covered = coveredIn(chat);
  for (const ooc of findOocs(out).reverse()) {
    if (covered.has(ooc.info.mark)) { out = out.slice(0, ooc.start) + out.slice(ooc.end); continue; }
    const piece = out.slice(ooc.start, ooc.end);
    const index = messages.findLastIndex(m => String(m?.data ?? '').includes(piece));
    if (index < 0) continue; // keep it when the message is unknown
    if (!inWindow(messages, index)) { out = out.slice(0, ooc.start) + out.slice(ooc.end); continue; }
    const shown = guide && guidedIn(chat)?.index === index && guidedIn(chat).piece === piece ? guided(ooc, guide) : piece;
    out = out.slice(0, ooc.start) + (slot ? oocEnd(shown) : shown) + out.slice(ooc.end);
    slot = false;
  }
  out = unwrapOocs(out); // remaining OOCs of ours: strip the tag, keep the OOC

  const wild = findTags(out).filter(t => table?.meta?.[t.key]?.wild);
  if (wild.length) {
    const zone = zonePromptOf(chat, table);
    for (const t of wild.reverse()) if (zone.hidden(t.key)) out = out.replace(new RegExp(String.raw`\s*(?:${RESULT_LINE_RE.source}\s*)?<pkb#${t.key}>`), '');
  }
  out = stripForPrompt(moved ? dropTaken(out) : out);
  if (mode === 'request') return out.trim() || !hold ? out : HOLD;
  if (mode !== 'attach') return out;
  if (line) out = out.includes(END_SLOT) ? out.replace(END_SLOT, () => `\n${line}`) : `${out}\n(OOC: ${line})`;
  return [pieces.top, out, pieces.log].filter(Boolean).join('\n');
}

const MARKS = new RegExp(`[${END_SLOT}${HOLD}]`, 'g');
const count = (text, part) => text.split(part).length - 1;
const joined = (...parts) => parts.filter(p => p.trim()).join('\n');

// A log put in by an earlier try of the same request
const hasLog = (text, raw) => count(text, '<pkb-log>') > count(raw, '<pkb-log>');
export const toldAlready = (message, chat, latest) => hasLog(String(message?.content ?? ''), String(chat?.message?.[latest]?.data ?? ''));

function withPieces(text, { line, log, top }, raw) {
  // held: nothing else was left of the text, so the pieces take its place
  if (text.includes(HOLD)) return text.replace(HOLD, () => [top, line ? `(OOC: ${line})` : '', log].filter(Boolean).join('\n'));

  const earlier = hasLog(text, raw);
  let out = text;
  if (line && !out.includes(line)) out = out.includes(END_SLOT) ? out.replace(END_SLOT, () => `\n${line}`) : joined(out, `(OOC: ${line})`);
  if (log && !earlier && !out.includes(log)) out = joined(out, log);
  if (top && !earlier && !out.includes(top)) out = joined(top, out);
  return out;
}

export function latestTarget(messages, chat, latest = (chat?.message ?? []).findLastIndex(m => m?.role === 'user')) {
  if (!Array.isArray(messages)) return -1;
  const id = chat?.message?.[latest]?.chatId;
  const at = typeof id === 'string' ? messages.findLastIndex(m => m?.memo === id) : -1;
  if (at >= 0) return at;
  const held = messages.flatMap((m, i) => (typeof m?.content === 'string' && m.content.includes(HOLD) && typeof m?.memo !== 'string' && m?.role !== 'assistant' ? [i] : []));
  return held.length === 1 ? held[0] : -1;
}

export function placeLatest(messages, { chat = null, latest = -1, line = null, log = '', top = '' } = {}) {
  if (!Array.isArray(messages)) return messages;
  const at = chat && latest >= 0 ? latestTarget(messages, chat, latest) : -1;
  const raw = String(chat?.message?.[latest]?.data ?? '');
  let changed = false;
  const out = [];
  messages.forEach((m, i) => {
    if (typeof m?.content !== 'string') { out.push(m); return; }
    let content = i === at ? withPieces(m.content, { line, log, top }, raw) : m.content;
    content = content.replace(MARKS, '');
    if (content === m.content) { out.push(m); return; }
    changed = true;

    if (m.content.includes(HOLD) && !content.trim() && !m.multimodals?.length) return;
    out.push({ ...m, content });
  });
  return changed ? out : messages;
}

const UNESCAPED = ['{', '}', '(', ')', '&lt;', '&gt;', ':', ';'];
export const unescapedCbs = text => String(text ?? '').replace(/[\uE9B8-\uE9BF]/g, c => UNESCAPED[c.charCodeAt(0) - 0xE9B8]);

export { tagText };
