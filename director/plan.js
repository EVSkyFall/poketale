import { buildEngine, replaySnapshot, applyInput, fingerprint, stateCheck, checkSnapshot, battlePoint, moveDeniedText, hiddenTrapText, partySlots, isReviving, SNAPSHOT_VERSION } from './index.js';
import { isBall, toolsOn } from '../engine/bag.mjs';
import { illusionResult } from '../engine/illusions.mjs';
import { autoPick, forcedPicks, joinParts } from './double.js';
import { moveTargets } from './targets.js';
import { createSteps } from './steps.js';
import { arrange } from './order.js';
import { createProtocolReader } from './parse.js';
import { checkLang, DEFAULT_LANG } from './lang.js';
import { loadExpText } from './steps-exp.js';
import { gimmickSuffix, specGimmicks, maxEntries, maxDeniedSource } from './steps-mega.js';
import { formatRules } from '../engine/rules.mjs';
import { battleRuleGen } from '../engine/generation.mjs'; // the battle's rule generation (0.1.0 G2 - steps-mega.js specGimmicks)
import { commitChoice } from '../ai/commit.js';
import { twinSeat } from '../engine/seats.mjs';
import { positionAt } from './read.js';
import { screenLog, recordingView } from './text.js';
import { sameName, sideParts } from '../story/blocks.mjs';

/** Most turns one command block may hold */
const PLAN_MAX_TURNS = 6;

const plain = request => !!request && !request.wait && !request.forceSwitch && !!request.active;

function namedIn(list, who) {
  const byName = list.findIndex(p => p && who.name && sameName(p.name, who.name));
  if (byName >= 0) return byName;

  const ids = who.forms ?? (who.species ? [who.species] : []);
  const bySpecies = list.findIndex(p => p && (ids.includes(p.species.id) || ids.includes(p.baseSpecies.id)
    || ids.includes(p.battle.dex.species.get(p.m?.start?.species ?? '').id)));
  if (bySpecies >= 0) return bySpecies;

  return list.findIndex(p => p?.isActive && p.illusion && p.illusion !== p && ((who.name && sameName(p.illusion.name, who.name))
    || ids.includes(p.illusion.species.id) || ids.includes(p.illusion.baseSpecies.id)));
}

function slotOf(side, who) {
  if (!who) return -1;
  if (Number.isInteger(who.slot)) return side.pokemon.findIndex(p => p.set === side.team[who.slot - 1]);
  return namedIn(side.pokemon, who);
}

function bagPick({ battle, bag, names, lang }, request, command, slot, ...more) {
  const target = battle.sides[0].pokemon[slot];
  const move = command.move ? target?.moveSlots.findIndex(s => s.id === command.move) : target?.moveSlots.findIndex(s => s.pp < s.maxpp);
  const party = partySlots(battle, names, lang, request);
  return bag.choice({ kind: 'item', item: command.item, slot, move: Math.max(move ?? 0, 0) }, party, ...more);
}

function gimmickWord(gimmick, request, gimmicks, slot, index, used = {}) {
  const flag = { mega: 'mega', tera: 'tera', ultra: 'ultra', z: 'z', dynamax: 'dynamax' }[gimmick];
  if (!flag) return '';
  try { return gimmickSuffix({ kind: 'move', index, [flag]: true }, request, gimmicks, slot, used); } catch { return ''; }
}

function denied({ battle, names, lang }, request, slot, index, suffix) {
  const option = request.active[slot].moves[index], pokemon = battle.sides[0].active[slot];
  const text = blockedAs => moveDeniedText(battle, names, blockedAs, lang, pokemon);
  if ((option.pp ?? 1) <= 0) return { reason: 'noPp', text: text(option) };
  const maxed = maxEntries(request, pokemon, slot, suffix === ' dynamax')?.[index];
  if (maxed ? maxed.disabled : option.disabled) return { reason: 'disabled', text: text(maxed ? { ...option, disabledSource: maxDeniedSource(pokemon) } : option) };
  return null;
}

function resolveMine(ctx, request, me) {
  const { battle, bag, run, names, lang, wild, gimmicks } = ctx;
  const side = battle.sides[0];
  if (!me) return { reason: 'noCommand' };
  if (request.forceSwitch) {
    // A faint (or a pivot move) left a slot to fill: only a switch can fill it
    if (me.kind !== 'switch') return { reason: 'noSwitch' };
  }
  if (me.kind === 'move') {
    const options = request.active[0].moves;

    if (options.length === 1 && options[0].pp === undefined && request.active[0].trapped && options[0].id !== 'struggle') return { choice: 'move 1' };
    const index = options.findIndex(option => option.id === me.move);
    if (index < 0) return { reason: 'noMove' };
    const option = options[index];

    const suffix = gimmickWord(me.gimmick, request, gimmicks, 0, index);
    const blocked = denied(ctx, request, 0, index, suffix);
    if (blocked) return blocked;
    return { choice: `move ${index + 1}${suffix}` };
  }
  if (me.kind === 'switch') {
    const slot = slotOf(side, me.target);
    const pokemon = request.side.pokemon[slot];
    if (!pokemon || pokemon.active || / fnt$/.test(pokemon.condition)) return { reason: 'noSwitch' };
    if (!request.forceSwitch && request.active[0].trapped) return { reason: 'trapped', text: hiddenTrapText(battle, names, lang, wild) };
    return { choice: `switch ${slot + 1}` };
  }
  if (me.kind === 'item') {
    if (!bag || !(bag.counts.get(me.item) > 0)) return { reason: 'noItem' };
    const named = slotOf(side, me.target);

    const cheered = bag.cheerSlot(me.item);
    const slot = named >= 0 ? named : cheered >= 0 ? cheered : side.pokemon.findIndex(p => p.isActive);
    try { return { choice: bagPick(ctx, request, me, slot) }; }
    catch { return { reason: 'cantUse' }; }
  }
  if (me.kind === 'run') {
    try { return { choice: run.choice() }; } catch { return { reason: 'cantRun' }; }
  }
  return { reason: 'noMove' };
}

const AI_WORDS = Object.freeze({ terastallize: 'tera', zmove: 'z' }); // the AI's gimmick names (ai/index.js) as command words
const KIND_OF = Object.freeze({ tera: 'terastallize' }); // a command word as the kind in a choice

const raidBoss = (battle, side) => !!battle.storyRaid && side.n === 1; // engine/raid.mjs

const SPENT = Object.freeze({ // the twin's form now (a battle may start in it), or its log line (a fainted Mega's form reverts)
  mega: ['-mega', p => p.species.isMega], ultra: ['-burst', p => p.species.name === 'Necrozma-Ultra'], tera: ['-terastallize', p => !!p.terastallized] });

/** Whether the other seat of a trainer split over two sides already used it: one trainer, one each */
function twinSpent(side, gimmick) {
  const twin = twinSeat(side);
  if (!twin) return false;
  if (gimmick === 'z') return !!twin.zMoveUsed;
  const [line, now] = SPENT[gimmick] ?? [];
  return !!line && (twin.pokemon.some(now) || twin.battle.log.some(entry => entry.startsWith(`|${line}|${twin.id}`)));
}

/** The gimmick an opponent's written move takes: the word the chat wrote, else the one its AI would add (enemyAI.gimmickFor) - only what the battle lets it do */
function foeGimmick(battle, request, foe, i, index, side, used, aiGimmick) {
  const pokemon = side.active[i], option = request.active[i].moves[index], z = request.active[i].canZMove?.[index];
  // the AI weighs a Z-Move at the target it would go at: the one targetLoc picks for it below
  const at = () => (z ? Number(targetLoc(battle, pokemon, { ...option, target: z.target }, foe.at)) || null : wantedLoc(pokemon, foe.at));
  const word = foe.gimmick ?? (aiGimmick ? (g => AI_WORDS[g] ?? g)(aiGimmick(i, index + 1, used, at())) : '');
  if (!word || twinSpent(side, word)) return '';
  if (raidBoss(battle, side)) {
    // the boss is Dynamaxed throughout: "dynamax" picks a Max Move over the plain one (a status move stays plain)
    const entry = request.active[i].maxMoves?.maxMoves?.[index];
    return word === 'dynamax' && entry && !entry.disabled && entry.move !== 'maxguard' ? ' dynamax' : '';
  }
  // the AI's limits (ai/index.js seatOf): a Pokemon marked with its Trainer's gimmicks is held back only by one of the same kind this turn
  const marked = pokemon?.m.trainerGimmicks;
  const limit = marked && word !== 'z' ? { z: used.z, gimmick: !!used.kinds?.has(KIND_OF[word] ?? word) } : used;
  return gimmickWord(word, request, {}, i, index, limit);
}

function resolveFoe(battle, request, foe, i = 0, side = battle.sides[1], { used = {}, aiGimmick = null, gimmicks = true } = {}) {
  if (!foe || !plain(request)) return null;
  const pokemon = side.active[i];
  if (!request.active[i] || !pokemon || pokemon.fainted) return null;
  const tools = toolsOn(battle, pokemon);
  if (tools.length && foe.kind !== 'move') return null;
  if (foe.kind === 'move') {
    const active = request.active[i];
    const index = active.moves.findIndex(option => option.id === foe.move && (option.pp ?? 1) > 0);
    if (index < 0 || (tools.includes('taunt') && battle.dex.moves.get(foe.move).category === 'Status')) return null;
    const option = active.moves[index];
    const suffix = gimmicks ? foeGimmick(battle, request, foe, i, index, side, used, aiGimmick) : '';

    // a Max Move is disabled on its own (Dynamaxing or Dynamaxed), and a Z-Move is open even where its move is disabled (Showdown side.chooseMove)
    const maxed = raidBoss(battle, side) ? (suffix === ' dynamax' ? active.maxMoves?.maxMoves?.[index] : null) : maxEntries(request, pokemon, i, suffix === ' dynamax')?.[index];
    if (suffix !== ' zmove' && (maxed ? maxed.disabled : option.disabled)) return null;
    const z = suffix === ' zmove';
    const aimed = z ? { ...option, target: active.canZMove[index].target } : maxed ? { ...option, target: maxed.target } : option;
    const choice = `move ${index + 1}${targetLoc(battle, pokemon, aimed, foe.at)}${suffix}`;
    spend(used, choice);
    return choice;
  }
  if (foe.kind === 'switch') {
    const slot = slotOf(side, foe.target);
    const member = request.side.pokemon[slot];
    return !member || member.active || / fnt$/.test(member.condition) || request.active[i].trapped ? null : `switch ${slot + 1}`;
  }

  if (foe.kind === 'item' && battle.activePerHalf === 1) return `item ${foe.item}`;
  return null;
}

const MINE = ['me', 'me2'], FOES = ['foe', 'foe2'];
const POSITION_KEYS = { player: MINE[0], player2: MINE[1], enemy: FOES[0], enemy2: FOES[1] }; // director/read.js positionAt

function placeTurn(battle, turn) {
  const field = new Map();
  battle.sides.forEach((side, n) => side.active.forEach((pokemon, slot) => field.set(POSITION_KEYS[positionAt(n, slot)], { pokemon: pokemon && !pokemon.fainted ? pokemon : null, side })));
  const keysOf = (half, commanded) => [...field].filter(([key, at]) => key.replace(/2$/, '') === half && (!commanded || half === 'foe' || at.side === battle.sides[0])).map(([key]) => key);
  const standing = (keys, who) => keys[namedIn(keys.map(key => field.get(key).pokemon), who)];
  const aimed = (command, user) => {
    const { at } = command;
    if (!at || typeof at === 'string') return command;
    const key = at.rel === 'self' ? user : at.rel === 'ally' ? keysOf(user.replace(/2$/, '')).find(k => k !== user) : standing(keysOf(at.side), at.who);
    const out = { ...command };
    if (key) out.at = key; else delete out.at;
    return out;
  };
  const placed = {}, from = {};
  for (const half of ['me', 'foe']) {
    const parts = sideParts(turn, half);
    for (const [key, command] of parts) if (!command.who) placed[key] = aimed(command, key);
    for (const [key, command] of parts) {
      const at = command.who && standing(keysOf(half, true), command.who);
      if (!at || placed[at]) continue;
      placed[at] = aimed(command, at);
      from[at] = key;
    }
  }

  const [away] = sideParts(turn, 'me').filter(([, command]) => command.who && !standing(keysOf('me'), command.who)).map(([key]) => key);
  if (away) for (const key of keysOf('me', true)) if (!placed[key]) from[key] = away;
  return { turn: placed, from };
}

/** The target location a written position key names, seen from user (null for none) */
const wantedLoc = (user, at) => (at ? (at.startsWith(user.side.n % 2 ? 'foe' : 'me') ? -1 : 1) * (at.endsWith('2') ? 2 : 1) : null);

function targetLoc(battle, user, option, at) {
  if (battle.activePerHalf === 1) return '';
  const where = moveTargets(battle, user, option.target ?? battle.dex.moves.get(option.id).target);
  if (!where.choose) return '';
  const wanted = wantedLoc(user, at);
  const target = where.targets.find(t => t.loc === wanted) ?? where.targets.find(t => !t.ally) ?? where.targets[0];
  return target ? ` ${target.loc}` : '';
}

function commandAt(turn, i, alone) {
  const key = MINE[i];
  if (turn[key] || !alone) return { key, command: turn[key] ?? null };
  const given = MINE.filter(k => turn[k] && !turn[k].who);
  return given.length === 1 ? { key: given[0], command: turn[given[0]] } : { key, command: null };
}

async function resolveDouble(ctx, request, turn) {
  const { battle, names, lang, wild, gimmicks, bag } = ctx;
  const side = battle.sides[0];
  if (request.forceSwitch) {
    const party = partySlots(battle, names, lang, request, { reviving: isReviving(request) });
    const alone = request.forceSwitch.filter(Boolean).length === 1;
    let failed = null;
    const choice = await forcedPicks(request, party, (i, chosen, candidates) => {
      const { key, command } = commandAt(turn, i, alone);
      const slot = command?.kind === 'switch' ? slotOf(side, command.target) : -1;
      if (candidates.includes(slot)) return { text: `switch ${slot + 1}`, slot };
      failed = { reason: command ? 'noSwitch' : 'noCommand', part: key };
      return null;
    });
    return choice ? { choice } : failed;
  }
  const autos = request.active.map((_, i) => autoPick(battle, request, i));
  const alone = autos.filter(auto => auto === null).length === 1;
  const picks = [], chosen = new Set(), taken = new Map();
  const used = { gimmick: false, z: false };
  for (const [i, auto] of autos.entries()) {
    if (auto !== null) { picks.push(auto); continue; }
    const { key, command } = commandAt(turn, i, alone);
    const active = request.active[i], pokemon = side.active[i];
    const no = (reason, text) => ({ reason, ...(text ? { text } : {}), part: key });
    if (!command) return no('noCommand');
    if (command.kind === 'run') {
      try { return { choice: ctx.run.choice() }; } catch { return no('cantRun'); } // either position: the whole side runs
    }
    if (command.kind === 'item') {
      // one of the bag's own, its target named or the user itself (bagPick)
      if (!bag || !(bag.remaining(command.item, taken) > 0)) return no('noItem'); // the bag's own count rule (a flute serves both positions)
      const named = slotOf(side, command.target), cheered = bag.cheerSlot(command.item);
      const slot = named >= 0 ? named : cheered >= 0 ? cheered : side.pokemon.indexOf(pokemon);
      let pick;
      try { pick = bagPick(ctx, request, command, slot, i, taken); }
      catch { return no('cantUse'); }
      if (isBall(command.item)) return { choice: pick }; // a ball takes the whole side's turn
      taken.set(command.item, (taken.get(command.item) ?? 0) + 1);
      picks.push(pick);
      continue;
    }
    if (command.kind === 'switch') {
      const slot = slotOf(side, command.target);
      const member = request.side.pokemon[slot];
      if (!member || member.active || / fnt$/.test(member.condition) || chosen.has(slot)) return no('noSwitch');
      if (active.trapped) return no('trapped', hiddenTrapText(battle, names, lang, wild));
      picks.push(`switch ${slot + 1}`);
      chosen.add(slot);
      continue;
    }
    const index = active.moves.findIndex(option => option.id === command.move);
    if (index < 0) return no('noMove');
    const option = active.moves[index];

    const suffix = gimmickWord(command.gimmick, request, gimmicks, i, index, used);
    const blocked = denied(ctx, request, i, index, suffix);
    if (blocked) return no(blocked.reason, blocked.text);
    const z = suffix === ' zmove';
    if (z) used.z = true; else if (suffix) used.gimmick = true;
    const maxed = maxEntries(request, pokemon, i, suffix === ' dynamax')?.[index];
    const aimed = z ? { ...option, target: active.canZMove[index].target } : maxed ? { ...option, target: maxed.target } : option;
    picks.push(`move ${index + 1}${targetLoc(battle, pokemon, aimed, command.at)}${suffix}`);
  }
  return { choice: joinParts(picks) };
}

async function foeDouble(battle, side, turn, enemy, keys, how) {
  const request = side.activeRequest;
  const slots = keys.slice(0, request.active?.length ?? 0);
  // a gimmick the chat wrote goes before one the AI would add at the other position
  const parts = [];
  for (const i of slots.map((_, i) => i).sort((a, b) => !!turn[slots[b]]?.gimmick - !!turn[slots[a]]?.gimmick)) parts[i] = resolveFoe(battle, request, turn[slots[i]], i, side, how);
  if (!parts.some(Boolean)) return null;
  const ai = (await enemy(parts)).split(', ');
  const extras = ai.slice(slots.length); // a raid boss's further actions (ai/index.js raidExtras)
  // if the engine turns it down: the written moves without their gimmicks, the AI's parts as they are
  const bare = parts.map((part, i) => (part ? resolveFoe(battle, request, turn[slots[i]], i, side, { gimmicks: false }) : ai[i]));
  return { choice: [...parts.map((part, i) => part ?? ai[i]), ...extras].join(', '), bare: bare.every(Boolean) ? [...bare, ...extras].join(', ') : null };
}

/** Gimmick words in a side's choice, marked as used (one trainer's split seats share them - engine/seats.mjs) */
function spend(used, choice) {
  for (const part of String(choice).split(',')) {
    const kind = / (mega|terastallize|ultra|dynamax)$/.exec(part.trim())?.[1];
    if (/ zmove$/.test(part.trim())) used.z = true;
    else if (kind) { used.gimmick = true; (used.kinds ??= new Set()).add(kind); }
  }
}

const breaks = (battle, from) => battle.ended || battle.log.slice(from).some(line => line.startsWith('|faint|'))
  || battle.sides.some(side => side.activeRequest?.forceSwitch);

export async function planTurns(sim, snapshot, turns, { options = {}, enemyAI, names, lang = DEFAULT_LANG } = {}) {
  checkSnapshot(snapshot);
  checkLang(lang);
  await loadExpText(lang);
  const { battle, wild, bag, run } = buildEngine(sim, snapshot.spec, options, names, lang);
  try {
    const inputs = [];
    const input = entry => { inputs.push(structuredClone(entry)); return applyInput({ battle, bag, run }, entry); };
    const fp = fingerprint(battle);
    replaySnapshot(battle, snapshot, fp, input);
    enemyAI.loadState?.(battle, snapshot.ai);
    const reseeds = snapshot.reseeds ?? [];

    const screen = screenLog(), marks = {}, { lines } = screen;
    const view = recordingView(screen.add);
    const step = createSteps({ battle, view, names, warn: () => {}, bag, options, run, mode: { silent: true }, wild, lang, onInput: () => {} });
    const reader = createProtocolReader();
    const readOn = async () => {
      for (const item of arrange(reader.read(battle.log, battle.storyLogMeta))) {
        await step(item);
        if (item.kind === 'turn') marks[Number(item.args[0])] = lines.length;
      }
      await step.flush();
    };
    await readOn();
    const logFrom = battle.log.length;
    const ctx = { battle, bag, run, names, lang, wild, gimmicks: specGimmicks(snapshot.spec, { champions: formatRules(sim, battle.format).champions, gen: battleRuleGen(battle) }) };
    const double = battle.activePerHalf > 1;
    const entries = [], results = [];

    const ai = async (id, given, spent) => enemyAI(battle, id, given, spent);
    const others = () => battle.sides.slice(1).filter(side => side.activeRequest && !side.activeRequest.wait);
    const keysOf = side => (side.n === 3 ? ['foe2'] : battle.sides.length > 2 ? ['foe'] : FOES);
    const p1 = () => battle.sides[0].activeRequest;

    if (turns.length && !battle.ended && p1()?.wait && others().some(side => side.activeRequest.forceSwitch)) {
      for (const side of others()) {
        const choice = await ai(side.id);
        if (!input([side.id, choice])) throw new Error(`Engine rejected ${side.id} choice: ${choice}`);
        commitChoice(battle, side.id, choice);
      }
      await readOn();
    }
    let stop = false;
    for (const written of turns.slice(0, PLAN_MAX_TURNS)) {
      const request = p1();
      if (stop || battle.ended || !request || request.wait || (request.forceSwitch && results.length)) { results.push({ state: 'dropped' }); stop = true; continue; }
      const from = battlePoint(battle);

      const { turn: command, from: writtenAs } = placeTurn(battle, written);
      const partOf = key => { const part = writtenAs[key] ?? key; return part === 'me' ? {} : { part }; };
      const mine = double ? await resolveDouble(ctx, request, command) : resolveMine(ctx, request, command.me);
      if (!mine.choice) {
        results.push({ state: 'rejected', reason: mine.reason, ...(mine.text ? { text: mine.text } : {}), ...partOf(mine.part ?? 'me') });
        stop = true;
        continue;
      }
      const logFrom = battle.log.length, turn = battle.turn, given = inputs.length;

      const decided = new Map(), usedBy = new Map(), sides = others();
      // one trainer split over p2 and p4: the seat the chat gave a gimmick decides first, so the other's AI leaves it the trainer's one
      const order = [...sides], [first, second] = [order.find(s => s.n === 1), order.find(s => s.n === 3)];
      if (first && second && twinSeat(first) === second && keysOf(second).some(key => command[key]?.gimmick) && !keysOf(first).some(key => command[key]?.gimmick)) {
        order.splice(order.indexOf(first), 1);
        order.splice(order.indexOf(second) + 1, 0, first);
      }
      for (const side of order) {
        const enemy = given => ai(side.id, given);
        const used = usedBy.get(twinSeat(side)) ?? { gimmick: false, z: false, kinds: new Set() };
        usedBy.set(side, used);
        const aiGimmick = (i, slot, now, at) => { try { return enemyAI.gimmickFor?.(battle, side.id, i, slot, now, at) ?? ''; } catch { return ''; } };
        const how = { used, aiGimmick };
        const single = () => { const choice = resolveFoe(battle, side.activeRequest, command.foe, 0, side, how);
          return choice && { choice, bare: resolveFoe(battle, side.activeRequest, command.foe, 0, side, { gimmicks: false }) }; };
        const written = side.id === 'p3' ? null : double ? await foeDouble(battle, side, command, enemy, keysOf(side), how) : single();
        const choice = written?.choice ?? await enemy();
        spend(used, choice);
        decided.set(side, [side.id, choice, written?.bare ?? null]);
      }
      const theirs = sides.map(side => decided.get(side));
      if (!input(['p1', mine.choice])) {

        const retried = p1()?.active ?? [];
        const parts = typeof mine.choice === 'string' ? mine.choice.split(', ') : (mine.choice.parts ?? []).map(part => (typeof part === 'string' ? part : ''));
        const trapped = parts.findIndex((part, i) => part.startsWith('switch') && retried[i]?.trapped);
        const blocked = parts.findIndex((part, i) => retried[i]?.moves?.[(/^move (\d+)/.exec(part)?.[1] ?? 0) - 1]?.disabled);
        const at = trapped >= 0 ? trapped : blocked;
        const option = blocked >= 0 ? retried[blocked].moves[/^move (\d+)/.exec(parts[blocked])[1] - 1] : null;
        const text = trapped >= 0 ? hiddenTrapText(battle, names, lang, wild)
          : option ? moveDeniedText(battle, names, option, lang, battle.sides[0].active[blocked]) : undefined;
        inputs.length = given;
        results.push({ state: 'rejected', reason: trapped >= 0 || (at < 0 && /^switch/.test(parts[0] ?? '')) ? 'trapped' : 'disabled',
          ...(text ? { text } : {}), ...partOf(double && at >= 0 ? MINE[at] : 'me') });
        stop = true;
        continue;
      }
      commitChoice(battle, 'p1', mine.choice);
      if (!run.ends(mine.choice)) {
        // a choice the engine turns down leaves no input behind (director/index.js runBattle replays every planned input) and nothing half-chosen
        const tried = (id, choice) => {
          const at = inputs.length;
          if (input([id, choice])) return true;
          inputs.length = at;
          battle.getSide(id)?.clearChoice();
          return false;
        };
        const played = new Map(theirs.map(([id, choice]) => [id, choice]));
        for (let [id, choice, bare] of theirs) {
          let accepted = tried(id, choice);
          if (!accepted && bare && bare !== choice) accepted = tried(id, choice = bare); // the written moves still played, without the gimmick
          if (!accepted) {
            // re-decided alone: the gimmick its twin seat uses this turn is the trainer's one (engine/seats.mjs)
            const twin = twinSeat(battle.getSide(id)), spent = {};
            if (twin && played.has(twin.id)) spend(spent, played.get(twin.id));
            accepted = tried(id, choice = await ai(id, undefined, spent));
          }
          if (!accepted) throw new Error(`Engine rejected ${id} choice: ${choice}`);
          played.set(id, choice);
          commitChoice(battle, id, choice);
        }
      }
      entries.push({ from, inputs: inputs.slice(given), ai: enemyAI.saveState?.(battle) ?? null });
      results.push({ state: 'done', turn });
      await readOn();
      if (breaks(battle, logFrom)) stop = true;
    }
    const to = { v: SNAPSHOT_VERSION, spec: snapshot.spec, inputs: structuredClone(inputs), ai: enemyAI.saveState?.(battle) ?? null,
      turn: battle.turn, fp, check: stateCheck(battle), ...(reseeds.length ? { reseeds: structuredClone(reseeds) } : {}) };
    return { entries, turns: results, to, lines, hp: screen.hp, marks, log: [...battle.log], logFrom, ...illusionResult(battle) };
  } finally {
    battle.destroy();
  }
}

export function commandQueue(entries) {
  const queue = [...entries ?? []];
  return {
    take(point) {
      const next = queue[0];
      if (!next || next.from.turn !== point.turn || next.from.check !== point.check) return null;
      return queue.shift();
    },
    get left() { return queue.length; },
  };
}
