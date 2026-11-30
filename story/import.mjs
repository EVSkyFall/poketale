import storyNames from '../data/story-names.json' with { type: 'json' };
import compatWords from '../data/compat-words.json' with { type: 'json' };
import { lookupId, speciesName, stripForPrompt, hashKey, norm, hasBlocks, findTags, findMarks } from './blocks.mjs';
import { namesIn } from '../names/index.js';
import { dropOocs } from './chat.mjs';
import { COMPAT_LINES, COMPAT_LINE_RE, COMPAT_FIELD_SEP, compatHead, compatFold, dropTaken } from './compat.mjs';
import { readStored, isRecord, isUnreadable } from './stored.mjs';
import { ruleNote, ruleError, refusal, failed } from './failure.mjs';
import { clone, fillSet, rngFor, newMon, uniqueUid, hpFromPercent, hpPercentOf, markDex, toID, maxHp, healParty, friendshipOf, isEgg, tidyBreeding, stateFormat, dropStoppedEvolution, abilityAs } from './state.mjs';
import { ruleValues } from './setting-changes.mjs';
import { FRIENDSHIP_MAX, friendshipLocked } from '../engine/friendship.mjs';
import { STATS, STATUS_IDS, hasOneSpecial, autoTeraType } from '../engine/mon.mjs';
import { BALLS } from '../engine/capture.mjs';
import { evTotal } from './training.mjs';
import { PARTY_MAX, MAX_LEVEL, MAX_MOVES, MAX_IV, EV_STAT_MAX, EV_TOTAL_MAX, DEBUG_STAT_MAX } from './rules.mjs';
import { isCustomItem, customItemId, customInfo, splitEmoji, itemId, addCustomItem, tidyCustomItems, itemsWithTags, withItemTags, DEFAULT_EMOJI, CUSTOM_EFFECTS } from './custom-items.mjs';
import { learnableReader } from './learnable.mjs';
import { EXP_SHARE } from './items.mjs';
import { ownerMonOf } from './tools.mjs';
import learnableTable from '../data/learnable.json' with { type: 'json' };
import { statSet, pointsOf, tidyPoints } from './points.mjs';
import { anchorAtEnd } from './anchor.mjs';
import { abilityEraOf } from './battle-rule.mjs';

export const IMPORT_VAR = '$pkb_import';

export const COMPAT_FORMAT = Object.freeze({
  fields: Object.freeze({ name: 'Name', level: 'Level', hp: 'HP', condition: 'Condition', state: 'State', english: 'English Name', number: 'Number' }),
  partyFields: Object.freeze(['name', 'level', 'hp', 'condition', 'state', 'english']),
  lineSep: ' | ',
  conditionSep: '/',
  conditions: Object.freeze(Object.fromEntries(Object.entries(compatWords.conditions).flatMap(([id, words]) => words.map(word => [word, id])))),
  shinyWords: Object.freeze([...compatWords.shiny]),
  written: Object.freeze(compatWords.write),
  storageVar: 'yp_PokemonStorage',
  entrySep: '|',
  fieldSep: '^',
  egg: 'Egg',
});

export const FIELD_FROM = Object.freeze(['record', 'auto', 'user', 'ai', 'current']);

const SET_FIELDS = ['species', 'name', 'level', 'gender', 'shiny', 'nature', 'ability', 'item', 'moves', 'ivs', 'evs', 'teraType'];
const MON_FIELDS = [...SET_FIELDS, 'hpPercent', 'status', 'place'];

export const DEBUG_FIELDS = ['friendship', 'friendshipLocked', 'eggCycles', 'evolveLocked', 'ball', 'points'];
/** Egg cycles a debug edit can set */
const EGG_CYCLES_MAX = 255;
const ACTIONS = ['add', 'update', 'skip'];
// Auto fields that follow the species / the level (filled again when either is edited)
const BY_SPECIES = ['ability', 'moves', 'gender', 'teraType'];
const BY_LEVEL = ['moves'];

const LEVEL_NEAR = 5;

/** Refuses by one rule of importing (screen text rule.import.<rule>) */
const fail = (rule, values) => { throw ruleError(`import.${rule}`, values); };

const note = (rule, values) => ruleNote(`import.${rule}`, values);

// -- Reading the records ------------------------------------------

const READ_KINDS = Object.freeze({ party: 'party', storageAdd: 'add', storageRemove: 'remove' });

/** Readers for one format: bracket lines, condition words, the box variable */
function compatReader(format) {
  const fieldOf = new Map(Object.entries(format.fields).map(([field, name]) => [compatFold(name), field]));
  const conditions = new Map(Object.entries(format.conditions).map(([word, id]) => [compatFold(word), id]));
  const shinyWords = new Set((format.shinyWords ?? []).map(compatFold));
  const isEggWord = text => !!format.egg && compatFold(text) === compatFold(format.egg);

  const entries = text => [...String(text ?? '').matchAll(COMPAT_LINE_RE)].map(m => {
    const [head, ...segs] = m[1].split(COMPAT_FIELD_SEP).map(s => s.trim());
    const line = compatHead(head);
    const fields = {};
    for (const seg of segs) {
      const kv = /^([^:：]+)[:：]\s*(.*)$/.exec(seg);
      const field = kv && fieldOf.get(compatFold(kv[1]));
      if (field) fields[field] = kv[2].trim();
    }
    return { kind: READ_KINDS[line?.line] ?? null, slot: line?.slot ?? null, fields, egg: !Object.keys(fields).length && segs.some(isEggWord) };
  });

  const condition = text => {
    let status, shiny = false;
    for (const word of String(text ?? '').split(format.conditionSep).map(s => s.trim()).filter(Boolean)) {
      if (shinyWords.has(compatFold(word))) { shiny = true; continue; }
      const id = conditions.get(compatFold(word));
      if (id === undefined) continue;
      if (!id) status ||= '';
      else status ||= id;
    }
    return { status, shiny };
  };

  const storageEntries = text => text.split(format.entrySep).map(entry => {
    const [name = '', level = '', english = ''] = entry.split(format.fieldSep).map(s => s.trim());
    return { fields: { name, level, english }, egg: isEggWord(name) && !level && !english };
  });
  return { entries, condition, storageEntries };
}

function nameId(kind, raw) {
  const text = String(raw ?? '').trim();
  const split = /^(.*?)\s*\((.*)\)\s*$/.exec(text);
  for (const part of [text, ...(split ? [split[1], split[2]] : [])]) {
    const id = part && lookupId(kind, part);
    if (id) return id;
  }
  return null;
}
const speciesOf = raw => { const id = nameId('species', raw); return id ? speciesName(id) : null; };

/** Whether the fields name a Pokemon at all */
const named = fields => !!(fields.name || fields.english);
/** A record's egg: nothing about it but where it is */
const eggFound = source => ({ egg: true, source });

function speciesAndNickname(sim, name, english) {
  const species = (english ? speciesOf(english) : speciesOf(name)) ?? (english || name).trim();
  const base = raw => { const s = sim.Dex.species.get(raw ?? ''); return s.exists ? s.baseSpecies : null; };
  const own = speciesOf(name);
  const isSpecies = !name || [english, species].some(n => n && compatFold(n) === compatFold(name)) || (!!own && (own === species || (!!base(own) && base(own) === base(species))));
  return { species, nickname: isSpecies ? undefined : name };
}

function toFound(fields, reader, sim, source, warnings) {
  const found = { ...speciesAndNickname(sim, fields.name, fields.english), level: undefined, hpPercent: undefined, status: undefined, source };
  const level = /(\d{1,3})/.exec(fields.level ?? '');
  if (level) found.level = Number(level[1]);
  const hp = /^(\d+(?:\.\d+)?)\s*%?/.exec(fields.hp ?? '');
  if (hp) found.hpPercent = Math.min(100, Number(hp[1]));
  if (fields.condition !== undefined) {
    const { status, shiny } = reader.condition(fields.condition);
    found.status = status;
    if (shiny) found.shiny = true;
  }
  if (found.hpPercent === 0) found.status = 'fnt';
  return found;
}

/** Message text without the plugin's own blocks, tags, marks and OOCs */
const recordText = text => stripForPrompt(dropOocs(text));

function lineOf(sim, name) {
  let s = sim.Dex.species.get(name ?? '');
  if (!s.exists) return null;
  for (;;) {
    if (s.prevo) s = sim.Dex.species.get(s.prevo);
    else if (s.baseSpecies && s.baseSpecies !== s.name) s = sim.Dex.species.get(s.baseSpecies);
    else return s.id;
  }
}
const sameName = (a, b) => !!a && !!b && compatFold(a) === compatFold(b);
const sameLine = (sim, a, b) => { const line = lineOf(sim, a); return !!line && line === lineOf(sim, b); };

function laterStage(dex, from, to) {
  const start = dex.species.get(from), names = new Set([toID(start.name), toID(start.baseSpecies)].filter(Boolean));
  for (let species = dex.species.get(to), n = 0; species?.exists && species.prevo && n < 8; n++) {
    species = dex.species.get(species.prevo);
    if (names.has(toID(species.name)) || names.has(toID(species.baseSpecies))) return true;
  }
  return false;
}

const sawOf = mon => ({ ability: mon.set.ability ?? '' });

export function readCompat(chat, ctx, { format = COMPAT_FORMAT } = {}) {
  const { sim } = ctx;
  const reader = compatReader(format);
  const warnings = [];
  const stored = chat?.scriptstate?.[`$${format.storageVar}`];
  const fromVar = typeof stored === 'string';
  let party = [];
  const varSource = { index: null, chatId: null, var: format.storageVar };
  let box = fromVar ? reader.storageEntries(stored).filter(e => e.egg || named(e.fields)).map(e => (e.egg ? eggFound(varSource) : toFound(e.fields, reader, sim, varSource, warnings))) : [];
  (chat?.message ?? []).forEach((message, index) => {
    const lines = reader.entries(recordText(message?.data)).filter(line => line.kind);
    const source = { index, chatId: message?.chatId ?? null };
    const partyLines = lines.filter(line => line.kind === 'party');
    if (partyLines.length) {
      const list = [], slots = new Map();
      for (const line of partyLines) {
        if (!line.egg && !named(line.fields)) continue;
        const found = line.egg ? eggFound(source) : toFound(line.fields, reader, sim, source, warnings);
        // The same slot written again in one message replaces the earlier line
        if (line.slot && slots.has(line.slot)) list[slots.get(line.slot)] = found;
        else { if (line.slot) slots.set(line.slot, list.length); list.push(found); }
      }
      party = list;
    }
    if (fromVar) return;
    const list = [...box, ...lines.filter(line => line.kind === 'add' && named(line.fields)).map(line => toFound(line.fields, reader, sim, source, warnings))];
    const gone = new Set();
    for (const line of lines.filter(l => l.kind === 'remove')) {
      const raw = String(line.fields.number ?? '').trim();
      const at = /^\d+$/.test(raw) ? Number(raw) - 1 : -1;
      if (at >= 0 && at < list.length && !gone.has(at)) gone.add(at);
      else warnings.push(note('removeMissing', { n: index + 1, number: raw }));
    }
    box = list.filter((_, i) => !gone.has(i));
  });
  if (party.length > PARTY_MAX) warnings.push(note('recordPartyOver', { count: party.length, max: PARTY_MAX }));
  return { party, box, warnings };
}

const zeroEvs = () => Object.fromEntries(STATS.map(s => [s, 0]));
const blankOf = { species: '', name: '', level: null, gender: null, shiny: false, nature: null, ability: null, item: '', moves: [], ivs: null, evs: null, teraType: null };
/** A DraftMon with a blank set, full HP and every field 'auto', to be added */
const blankMon = (key, place, seed) => ({ key, place, set: clone(blankOf), hpPercent: 100, status: '', from: Object.fromEntries(MON_FIELDS.map(f => [f, 'auto'])),
  match: null, action: 'add', problems: [], seed: `${seed}:${key}` });

const knownItem = id => typeof id === 'string' && lookupId('items', id) === id;
const validLevel = level => Number.isInteger(level) && level >= 1 && level <= MAX_LEVEL;
const statsOk = (values, max) => isRecord(values) && STATS.every(s => Number.isInteger(values[s]) && values[s] >= 0 && values[s] <= max);

const HOLD_RANGE = Object.freeze({ iv: DEBUG_STAT_MAX, ev: DEBUG_STAT_MAX, evTotal: Infinity });
const MAINLINE_RANGE = Object.freeze({ iv: MAX_IV, ev: EV_STAT_MAX, evTotal: EV_TOTAL_MAX });

const spreadRange = (kind, mon, field) => (kind === DEBUG_KIND || mon.from[field] === 'current' ? HOLD_RANGE : MAINLINE_RANGE);

export const typedRange = draft => (draft.kind === DEBUG_KIND ? HOLD_RANGE : MAINLINE_RANGE);

export const pastMainline = set => ({
  ivs: STATS.some(s => (set?.ivs?.[s] ?? 0) > MAX_IV),
  evs: STATS.some(s => (set?.evs?.[s] ?? 0) > EV_STAT_MAX) || evTotal(set?.evs) > EV_TOTAL_MAX,
});
const learnable = learnableReader(learnableTable);

export function unlearnableMoves(set, sim) {
  const species = sim.Dex.species.get(set?.species ?? '');
  const moves = species.exists ? learnable(species.id) : null;
  return moves ? (set.moves ?? []).filter(move => !moves.has(sim.Dex.moves.get(move).id)) : [];
}

export function foreignAbility(set, sim) {
  const species = sim.Dex.species.get(set?.species ?? '');
  return species.exists && !!set.ability && !Object.values(species.abilities).some(ability => toID(ability) === toID(set.ability));
}

export const mainlineBreaks = (set, sim) => ({ ...pastMainline(set), moves: unlearnableMoves(set, sim).length > 0, ability: foreignAbility(set, sim) });

function usable(sim, species, field, value, range = HOLD_RANGE) {
  switch (field) {
    case 'name': return typeof value === 'string';
    case 'gender': return value === '' ? species.gender === 'N' : (value === 'M' || value === 'F') && (!species.gender || species.gender === value);
    case 'shiny': return typeof value === 'boolean';
    case 'nature': return !!value && sim.Dex.natures.get(value).exists;

    case 'ability': return !!value && sim.Dex.abilities.get(value).exists;
    case 'item': return value === '' || knownItem(value);
    case 'moves': return Array.isArray(value) && value.length >= 1 && value.length <= MAX_MOVES && new Set(value.map(toID)).size === value.length && value.every(m => sim.Dex.moves.get(m).exists);
    case 'ivs': return statsOk(value, range.iv);
    case 'evs': return statsOk(value, range.ev) && evTotal(value) <= range.evTotal;
    case 'teraType': return !!value && sim.Dex.types.get(value).exists;
  }
  return false;
}

function fillAuto(mon, ctx, fields) {
  const { sim } = ctx;
  const refill = new Set(fields.filter(f => mon.from[f] === 'auto' && f !== 'species' && f !== 'level'));
  if (!refill.size) return;
  delete mon.fillError;
  const species = sim.Dex.species.get(mon.set.species || '');
  const fixed = { item: '', shiny: false, evs: zeroEvs() };
  if (species.exists) fixed.teraType = autoTeraType(species, `import:${mon.seed}`);

  const free = () => {
    const rng = rngFor(sim, `import:${mon.seed}`), natures = sim.Dex.natures.all();
    const ivs = Object.fromEntries(STATS.map(s => [s, rng.random(MAX_IV + 1)]));
    if (hasOneSpecial(ctx.formGen)) ivs.spd = ivs.spa;
    return { nature: natures[rng.random(natures.length)].name, ivs };
  };
  const leaveBlank = () => {
    const drawn = refill.has('nature') || refill.has('ivs') ? free() : {};
    for (const f of refill) mon.set[f] = Object.hasOwn(fixed, f) ? clone(fixed[f]) : Object.hasOwn(drawn, f) ? drawn[f] : clone(blankOf[f]);
  };
  if (!species.exists || !validLevel(mon.set.level)) return leaveBlank();
  const given = { species: species.name, level: mon.set.level };
  for (const f of SET_FIELDS) {
    if (f === 'species' || f === 'level') continue;
    if (refill.has(f)) { if (Object.hasOwn(fixed, f)) given[f] = clone(fixed[f]); continue; }
    if (usable(sim, species, f, mon.set[f])) given[f] = clone(mon.set[f]);
  }
  let full;
  try {
    full = fillSet(ctx, given, rngFor(sim, `import:${mon.seed}`));
  } catch (e) {

    mon.fillError = e.notes?.[0] ?? note('noMovesAtLevel', { species: species.name, level: mon.set.level, id: species.id });
    return leaveBlank();
  }
  for (const f of refill) mon.set[f] = full[f];
}

function monProblems(mon, ctx, kind) {
  const { sim } = ctx;
  const out = [];
  const { set } = mon;
  const species = sim.Dex.species.get(set.species || '');
  if (!species.exists) out.push(set.species ? note('unknownSpecies', { species: set.species }) : note('noSpecies'));
  if (set.level === null || set.level === undefined || set.level === '') out.push(note('noLevel'));
  else if (!validLevel(set.level)) out.push(note('levelRange', { max: MAX_LEVEL, level: set.level }));
  if (mon.fillError) out.push(mon.fillError);
  if (species.exists && validLevel(set.level) && !mon.fillError) {
    for (const f of ['gender', 'shiny', 'nature', 'ability', 'item', 'moves', 'ivs', 'evs', 'teraType']) {
      if (usable(sim, species, f, set[f], spreadRange(kind, mon, f))) continue;
      const field = note(`field.${f}`);
      out.push(set[f] === null || set[f] === undefined ? note('badFieldEmpty', { field })
        : note('badField', { field, value: Array.isArray(set[f]) ? set[f].join(', ') : typeof set[f] === 'object' ? JSON.stringify(set[f]) : set[f] }));
    }
  }
  if (typeof set.name !== 'string') out.push(note('badName'));
  if (!(typeof mon.hpPercent === 'number' && mon.hpPercent >= 0 && mon.hpPercent <= 100)) out.push(note('hpRange', { hp: mon.hpPercent }));
  if (!STATUS_IDS.has(mon.status)) out.push(note('unknownStatus', { status: mon.status }));
  if (mon.place !== 'party' && mon.place !== 'box') out.push(note('placeRange', { place: mon.place }));
  if (mon.friendship !== undefined && !(Number.isInteger(mon.friendship) && mon.friendship >= 0 && mon.friendship <= FRIENDSHIP_MAX)) out.push(note('friendshipRange', { value: mon.friendship }));
  if (mon.ball !== undefined && !Object.hasOwn(BALLS, mon.ball)) out.push(note('badField', { field: note('field.ball'), value: mon.ball }));
  if (mon.points !== undefined && !debugPoints(mon.points)) out.push(note('badField', { field: note('field.points'), value: JSON.stringify(mon.points) }));
  if (mon.eggCycles !== undefined && !(Number.isInteger(mon.eggCycles) && mon.eggCycles >= 1 && mon.eggCycles <= EGG_CYCLES_MAX)) out.push(note('eggCyclesRange', { value: mon.eggCycles, max: EGG_CYCLES_MAX }));
  return out;
}

function draftMon(found, place, key, ctx, seed) {
  const mon = blankMon(key, place, seed);
  const from = found.from === 'ai' ? 'ai' : 'record';
  const record = (field, value) => { if (field in mon.set) mon.set[field] = value; else mon[field] = value; mon.from[field] = from; };
  record('place', place);
  if (found.egg) return { ...mon, egg: true, action: 'skip' };
  record('species', found.species);
  record('name', found.nickname ?? '');
  if (found.level !== undefined) record('level', found.level);
  if (found.shiny) record('shiny', true);
  if (found.status === 'fnt') record('hpPercent', 0);
  else {
    if (found.hpPercent !== undefined) record('hpPercent', found.hpPercent);
    if (found.status !== undefined) record('status', found.status);
  }
  const species = ctx.sim.Dex.species.get(found.species ?? '');
  for (const [field, value] of Object.entries(found.extra ?? {})) if (species.exists && usable(ctx.sim, species, field, value, MAINLINE_RANGE)) record(field, clone(value));
  fillAuto(mon, ctx, SET_FIELDS);
  return mon;
}

const labelOf = ({ name, species, level }) => `${name ? `${name} (${species})` : species}${level ? ` Lv${level}` : ''}`;

function valuesOf(ctx, state, mon) {
  const hpPercent = mon.hp === null || mon.hp === undefined ? 100 : mon.hp / maxHp(ctx.sim, statSet(ctx.sim.Dex, mon, state), stateFormat(state)) * 100;

  return { set: Object.fromEntries(SET_FIELDS.filter(f => mon.set[f] !== undefined).map(f => [f, clone(mon.set[f])])), hpPercent,
    status: mon.status === 'fnt' ? '' : mon.status ?? '' };
}
/** The set fields valuesOf left out (the stored set has no value for them) */
const missing = set => SET_FIELDS.filter(f => !(f in set));
const FOLLOWING = MON_FIELDS.filter(f => f !== 'place');
const putField = (mon, field, value) => { if (field in mon.set) mon.set[field] = value; else mon[field] = value; };

function followPair(mon, hit, ctx) {
  const free = FOLLOWING.filter(f => mon.from[f] === 'auto' || mon.from[f] === 'current');
  if (hit) {
    const gaps = [];
    for (const f of free) {
      const value = f in hit.now.set ? hit.now.set[f] : hit.now[f];
      if (value === undefined) { gaps.push(f); mon.from[f] = 'auto'; continue; } // the pair has no value: filled the automatic way (valuesOf's rule)
      putField(mon, f, clone(value)); mon.from[f] = 'current';
    }
    if (gaps.length) fillAuto(mon, ctx, gaps);
    return;
  }
  const back = free.filter(f => mon.from[f] === 'current');
  for (const f of back) { putField(mon, f, f in blankOf ? clone(blankOf[f]) : f === 'hpPercent' ? 100 : ''); mon.from[f] = 'auto'; }
  fillAuto(mon, ctx, back);
}

function rematch(draft, ctx) {
  if (draft.kind === DEBUG_KIND) return;
  const { sim } = ctx;
  const taken = new Set();
  const pairs = new Map();
  const mons = draft.mons.filter(m => !m.egg), pool = draft.pool.filter(p => !p.egg);
  const lines = new Map(pool.map(p => [p.uid, lineOf(sim, p.species)]));
  const nicknamed = mons.filter(m => m.set.name), plain = mons.filter(m => !m.set.name);
  for (const mon of nicknamed) {
    const line = lineOf(sim, mon.set.species);
    const hit = line && pool.find(p => !taken.has(p.uid) && lines.get(p.uid) === line && sameName(p.name, mon.set.name));
    if (hit) { taken.add(hit.uid); pairs.set(mon.key, hit); }
  }
  for (const mon of plain) {
    const line = lineOf(sim, mon.set.species);
    if (!line) continue;
    const near = p => !validLevel(mon.set.level) || Math.abs(p.level - mon.set.level) <= LEVEL_NEAR;
    const score = p => [toID(p.species) === toID(mon.set.species) ? 0 : 1, p.name ? 1 : 0, validLevel(mon.set.level) ? Math.abs(p.level - mon.set.level) : 0];
    const hits = pool.filter(p => !taken.has(p.uid) && lines.get(p.uid) === line && near(p))
      .sort((a, b) => { const x = score(a), y = score(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });
    if (hits.length) { taken.add(hits[0].uid); pairs.set(mon.key, hits[0]); }
  }
  const eggs = draft.mons.filter(m => m.egg), ourEggs = draft.pool.filter(p => p.egg);
  for (const samePlace of [true, false]) {
    for (const mon of eggs) {
      if (pairs.has(mon.key)) continue;
      const hit = ourEggs.find(p => !taken.has(p.uid) && (!samePlace || p.place === mon.place));
      if (hit) { taken.add(hit.uid); pairs.set(mon.key, hit); }
    }
  }
  for (const mon of draft.mons) {
    const hit = pairs.get(mon.key);
    const match = hit ? { uid: hit.uid, place: hit.place, label: labelOf(hit), ...(hit.was ? { was: hit.was } : {}) } : null;
    if ((mon.match?.uid ?? null) === (match?.uid ?? null)) { mon.match = match; continue; }
    mon.match = match;
    if (mon.egg) mon.action = match ? 'update' : 'skip';
    else if (mon.action !== 'skip') mon.action = match ? 'update' : 'add';
    followPair(mon, hit, ctx);
  }
}

const poolOf = (state, ctx) => [...(state?.party ?? []).map(m => [m, 'party']), ...(state?.box ?? []).map(m => [m, 'box'])]
  .map(([m, place]) => ({ uid: m.uid, place, species: m.set.species, name: m.set.name ?? '', level: m.set.level, now: valuesOf(ctx, state, m), ...(isEgg(m) ? { egg: true } : {}), was: sawOf(m) }));

export function makeDraft(chat, state, ctx, { seed = 0, format, found: given = null, gen = null } = {}) {
  const draftGen = genOfDraft(gen);
  ctx = draftCtx(ctx, { gen: draftGen });
  const found = given ?? readCompat(chat, ctx, format ? { format } : {});
  const pool = poolOf(state, ctx);
  const bag = Object.fromEntries(Object.entries(state?.bag ?? {}).filter(([, n]) => n > 0).map(([id, n]) => [id, { count: n, from: 'current' }]));

  const customItems = Object.fromEntries(Object.keys(bag).filter(isCustomItem).map(id => [id, customInfo(state, id)]).filter(([, info]) => info));
  const draft = {
    v: 1, ...(draftGen ? { gen: draftGen } : {}),
    mons: [...found.party.map((f, i) => draftMon(f, 'party', `p${i + 1}`, ctx, seed)), ...found.box.map((f, i) => draftMon(f, 'box', `b${i + 1}`, ctx, seed))],
    bag, warnings: found.warnings, pool, base: { bag: Object.fromEntries(Object.entries(bag).map(([id, e]) => [id, e.count])) }, customItems,
    ...(given?.source ? { source: given.source } : {}),
  };
  rematch(draft, ctx);
  for (const mon of draft.mons) mon.problems = monProblems(mon, ctx, draft.kind);
  return draft;
}

export function importTurn(chat) {
  const { status, imports } = readImports(chat);
  const moves = imports.filter(imp => imp.kind !== DEBUG_KIND);
  const latest = moves.findLast(inForce);
  const moved = !!latest && latest.kind !== HANDBACK_KIND;
  return { status, moved, back: latest?.kind === HANDBACK_KIND ? latest : null, declined: !moved && !!moves.length && !inForce(moves.at(-1)) };
}

export function importOffer(chat, state, ctx, { allowed = false, seed = 0 } = {}) {
  if (!offerOpen(chat, state, allowed)) return null;
  const draft = makeDraft(chat, state, ctx, { seed });
  return draft.mons.length ? draft : null;
}

function offerOpen(chat, state, allowed) {
  if (!allowed || !state) return false;
  const turn = importTurn(chat);
  return !(isUnreadable(turn.status) || turn.moved || turn.declined || (!turn.back && state.party.length));
}

export function importOfferAi(chat, state, { allowed = false } = {}) {
  if (!offerOpen(chat, state, allowed)) return false;
  const said = role => (chat?.message ?? []).some(m => m?.role === role && recordText(m?.data).trim());
  return said('user') && said('char');
}

// -- Handing the party back to the bot ------------------------------

export const HANDBACK_KIND = 'handback';

const plainValue = (value, seps) => [...String(value ?? '')].map(c => (seps.includes(c) || c === '\n' || c === '\r' ? ' ' : c)).join('').trim();
const LINE_SEPS = ['|', '｜', '[', ']'];

export function compatRecords(state, ctx, { lang = 'ko' } = {}) {
  const { sim } = ctx;
  const words = COMPAT_FORMAT.written[lang] ?? COMPAT_FORMAT.written.en;
  const species = namesIn(lang === 'ko' ? 'ko' : 'en').species;
  const nameOf = mon => mon.set.name || species(mon.set.species);
  const { fields } = COMPAT_FORMAT;
  const lines = state.party.map((mon, i) => {
    if (isEgg(mon)) return `[${[`${COMPAT_LINES.party} ${i + 1}`, COMPAT_FORMAT.egg].join(COMPAT_FORMAT.lineSep)}]`;
    const hp = hpPercentOf(sim, mon, stateFormat(state), state);
    const status = hp === 0 ? 'fnt' : mon.status || '';
    const values = {
      name: nameOf(mon), level: mon.set.level, hp: `${hp}%`, state: words.state, english: mon.set.species,
      condition: [words.conditions[status], ...(mon.set.shiny ? [words.shiny] : [])].join(` ${COMPAT_FORMAT.conditionSep} `),
    };
    return `[${[`${COMPAT_LINES.party} ${i + 1}`, ...COMPAT_FORMAT.partyFields.map(f => `${fields[f]}: ${plainValue(values[f], LINE_SEPS)}`)].join(COMPAT_FORMAT.lineSep)}]`;
  });
  const boxSeps = [COMPAT_FORMAT.entrySep, COMPAT_FORMAT.fieldSep];
  const storage = state.box.map(mon => (isEgg(mon) ? COMPAT_FORMAT.egg : [nameOf(mon), mon.set.level, mon.set.species].map(v => plainValue(v, boxSeps)).join(COMPAT_FORMAT.fieldSep))).join(COMPAT_FORMAT.entrySep);
  return { lines, storage };
}

/** Whether a message holds our blocks, tags or marks */
const hasOurs = text => hasBlocks(text) || findTags(text).length + findMarks(text).length > 0;

export function handBack(chat, state, ctx, { lang = 'ko', now = Date.now() } = {}) {
  const turn = importTurn(chat);
  if (turn.status !== 'ok' || !turn.moved) return false;
  const { lines, storage } = compatRecords(state, ctx, { lang });
  const messages = chat.message ?? [];
  for (const message of messages) if (hasOurs(message.data)) message.data = stripForPrompt(message.data);
  const last = messages.findLastIndex(m => m?.role === 'char');
  if (last >= 0 && lines.length) messages[last].data = `${dropTaken(messages[last].data).replace(/\s+$/, '')}\n\n${lines.join('\n')}`;
  chat.scriptstate[`$${COMPAT_FORMAT.storageVar}`] = storage;
  appendImport(chat, now, HANDBACK_KIND, [], () => ({ mons: [], bag: {}, kind: HANDBACK_KIND, state: withItemTags(clone(state)) }));
  return true;
}

export const SLOT_LOAD_KIND = 'slot';

export function commitSlotLoad(chat, slot, { now = Date.now(), held = [] } = {}) {
  return appendImport(chat, now, `${SLOT_LOAD_KIND}:${slot.savedAt}`, held, () => ({ mons: [], bag: {}, kind: SLOT_LOAD_KIND, state: clone(slot.state),
    slot: { savedAt: slot.savedAt, char: slot.char, chat: slot.chat } }));
}

// -- Debug drafts ---------------------------------------------------

export const DEBUG_KIND = 'debug';

const genOfDraft = gen => (hasOneSpecial(gen) ? gen : null);

const draftCtx = (ctx, draft) => (draft?.gen ? { ...ctx, formGen: draft.gen } : ctx);

export function newMonDraft(ctx, { place = 'party', seed = 0, gen = null } = {}) {
  const mon = blankMon('n1', place, seed);
  const draftGen = genOfDraft(gen);
  for (const f of ['species', 'name', 'level', 'place']) mon.from[f] = 'user';
  fillAuto(mon, draftCtx(ctx, { gen: draftGen }), SET_FIELDS);
  mon.problems = monProblems(mon, ctx, DEBUG_KIND);
  return { v: 1, kind: DEBUG_KIND, ...(draftGen ? { gen: draftGen } : {}), mons: [mon], bag: {}, warnings: [], pool: [], base: { bag: {} } };
}

export function currentMonDraft(ctx, state, uid) {
  const place = state.party.some(m => m.uid === uid) ? 'party' : state.box.some(m => m.uid === uid) ? 'box' : fail('notInState', { uid });
  const found = [...state.party, ...state.box].find(m => m.uid === uid);
  const { set, hpPercent, status } = valuesOf(ctx, state, found);
  const debug = isEgg(found) ? { eggCycles: Math.ceil(found.egg.cycles) }
    : { friendship: friendshipOf(ctx, found), friendshipLocked: friendshipLocked(found), evolveLocked: found.evolveLocked === true, ball: found.ball || 'pokeball',

      points: Object.fromEntries(STATS.map(s => [s, pointsOf(ctx.sim.Dex, found, !!state.autoPoints)?.[s] ?? 0])) };
  const mon = { key: 'e1', place, set, hpPercent, status, ...debug, from: Object.fromEntries([...MON_FIELDS, ...Object.keys(debug)].map(f => [f, 'current'])),
    match: { uid, place, label: labelOf(set), was: sawOf(found) }, action: 'update', problems: [], seed: `0:e1` };
  const gaps = missing(set);
  for (const f of gaps) mon.from[f] = 'auto';
  if (gaps.length) fillAuto(mon, ctx, gaps);
  mon.problems = monProblems(mon, ctx, DEBUG_KIND);
  return { v: 1, kind: DEBUG_KIND, mons: [mon], bag: {}, warnings: [], pool: [], base: { bag: {} } };
}

export const friendshipLockDraft = (ctx, state, uid, locked) => editMon(currentMonDraft(ctx, state, uid), 'e1', 'friendshipLocked', !!locked, ctx);

export function bagDraft(state, { item = null, name = '', emoji = '', add = 1, effect, owner, ownerMon: forMon } = {}) {
  const written = String(name ?? '').trim();
  const id = written ? lookupId('items', written) ?? customItemId(written) : item;
  const known = isCustomItem(id) ? customInfo(state, id) ?? { name: written || id, emoji: splitEmoji(emoji).emoji || DEFAULT_EMOJI } : null;

  const { ownerMon, ...kept } = known ?? {};
  const bound = owner !== undefined && String(owner ?? '').trim() && typeof forMon === 'string' && forMon && (effect ?? known?.effect) === 'cheer';
  const custom = known && {
    ...(owner !== undefined ? kept : known),
    ...(effect !== undefined ? { effect: CUSTOM_EFFECTS.includes(effect) ? effect : null } : {}),
    ...(owner !== undefined ? { owner: String(owner ?? '').trim() } : {}),
    ...(bound ? { ownerMon: forMon } : {}),
  };
  const now = id ? state?.bag?.[id] ?? 0 : 0;
  return {
    v: 1, kind: DEBUG_KIND, mons: [], warnings: [], pool: [],
    bag: id ? { [id]: { count: now + Number(add), from: 'user' } } : {}, base: { bag: id ? { [id]: now } : {} }, add: Number(add), item: id,
    customItems: custom ? { [id]: custom } : {},
  };
}

const monAt = (draft, key) => draft.mons.find(m => m.key === key) ?? fail('notInDraft', { key });

function editValue(sim, field, value) {
  switch (field) {
    case 'species': return speciesOf(value) ?? String(value ?? '').trim();
    case 'name': return String(value ?? '').trim();
    case 'level': return value === null || value === undefined || value === '' ? null : Number(value);
    case 'gender': return value === 'M' || value === 'F' ? value : '';
    case 'shiny': return !!value;
    case 'nature': return storyNames.natures[norm(value)] ?? (sim.Dex.natures.get(String(value ?? '')).exists ? sim.Dex.natures.get(String(value)).name : String(value ?? ''));
    case 'ability': { const id = nameId('abilities', value); return id ? sim.Dex.abilities.get(id).name : String(value ?? ''); }
    case 'item': return !value || toID(value) === 'none' ? '' : nameId('items', value) ?? String(value);
    case 'moves': return (Array.isArray(value) ? value : String(value ?? '').split(/[,，、/]/)).map(m => String(m).trim()).filter(Boolean).map(m => nameId('moves', m) ?? m);
    case 'ivs': case 'evs': case 'points': return Object.fromEntries(STATS.map(s => [s, Number(value?.[s])]));
    case 'teraType': return storyNames.types[norm(value)] ?? (sim.Dex.types.get(String(value ?? '')).exists ? sim.Dex.types.get(String(value)).name : String(value ?? ''));
    case 'hpPercent': return Number(value);
    case 'status': return String(value ?? '');
    case 'place': return value;
    case 'friendship': case 'eggCycles': return Number(value);
    case 'friendshipLocked': case 'evolveLocked': return value === true;
    case 'ball': return nameId('items', value) ?? String(value ?? '');
  }
  return fail('badEditField', { field });
}

export function editMon(draft, key, field, value, ctx) {
  const next = clone(draft);
  const mon = monAt(next, key);
  if (!MON_FIELDS.includes(field) && !(DEBUG_FIELDS.includes(field) && field in mon)) fail('badEditField', { field });
  if (mon.egg && field !== 'place') fail('badEditField', { field });
  const v = editValue(ctx.sim, field, value);
  if (field in mon.set && field !== 'place') mon.set[field] = v; else mon[field] = v;
  mon.from[field] = 'user';

  const blanks = SET_FIELDS.filter(f => mon.set[f] === null || (f === 'moves' && !mon.set.moves?.length));
  fillAuto(mon, draftCtx(ctx, next), [...(field === 'species' ? BY_SPECIES : field === 'level' ? BY_LEVEL : []), ...blanks]);
  if (['species', 'name', 'level'].includes(field)) rematch(next, draftCtx(ctx, next));
  mon.problems = monProblems(mon, ctx, next.kind);
  return next;
}

export const canTake = (mon, action) => ACTIONS.includes(action) && !(mon.egg && action === 'add');

export function setAction(draft, key, action) {
  const next = clone(draft);
  const mon = monAt(next, key);
  if (!canTake(mon, action)) fail('badAction', { action });
  mon.action = action;
  return next;
}

export function setBag(draft, item, count) {
  const next = clone(draft);
  const id = nameId('items', item) ?? itemId(item);
  const n = Number(count);
  if (n === 0) delete next.bag[id]; else next.bag[id] = { count: n, from: 'user' };
  return next;
}

export function refillMon(draft, key, ctx, { seed = 0 } = {}) {
  const next = clone(draft);
  const mon = monAt(next, key);
  mon.seed = `${seed}:${key}`;
  fillAuto(mon, draftCtx(ctx, next), SET_FIELDS);
  mon.problems = monProblems(mon, ctx, next.kind);
  return next;
}

export const draftPartyCount = draft => draft.mons.filter(mon => mon.action !== 'skip' && mon.place === 'party').length;

export function draftProblems(draft, ctx, state = null) {
  const out = [];
  const targets = new Map();
  for (const mon of draft.mons) {
    if (mon.action === 'skip') continue;
    const label = note(mon.place === 'box' ? 'monInBox' : 'monInParty', { mon: labelOf(mon.set) || note('newMon') });
    for (const problem of monProblems(mon, ctx, draft.kind)) out.push(note('monProblem', { mon: label, problem }));
    if (mon.action === 'update') {
      if (!mon.match) out.push(note('noMatch', { mon: label }));
      else if (targets.has(mon.match.uid)) out.push(note('sameMatch', { mon: label, other: targets.get(mon.match.uid) }));
      else targets.set(mon.match.uid, label);
    }
  }
  if (draft.kind === DEBUG_KIND && !draft.mons.length) {
    if (!draft.item) out.push(note('pickItem'));
    else if (!Number.isSafeInteger(draft.add) || draft.add < 1) out.push(note('addCount', { add: draft.add }));
  }

  const updated = new Set(draft.mons.filter(mon => mon.action === 'update' && mon.match).map(mon => mon.match.uid));
  const inBag = draft.bag?.[EXP_SHARE]?.count ?? 0;
  const bagShares = state && inBag === (draft.base?.bag?.[EXP_SHARE] ?? 0) ? state.bag?.[EXP_SHARE] ?? 0 : inBag;
  let holder = (bagShares > 0 ? note('inBag') : null)
    ?? (state ? poolOf(state, ctx) : draft.pool ?? []).filter(p => !updated.has(p.uid) && p.now?.set?.item === EXP_SHARE)
      .map(p => note(p.place === 'box' ? 'monInBox' : 'monInParty', { mon: labelOf(p) }))[0] ?? null;
  for (const mon of draft.mons) {
    if (mon.action === 'skip' || mon.set.item !== EXP_SHARE) continue;
    const label = note(mon.place === 'box' ? 'monInBox' : 'monInParty', { mon: labelOf(mon.set) || note('newMon') });
    if (holder) out.push(note('expShareTwice', { mon: label, other: holder }));
    else holder = label;
  }

  const party = draftPartyCount(draft);
  if (party > PARTY_MAX) out.push(note('partyOver', { max: PARTY_MAX, count: party }));
  for (const [id, { count }] of Object.entries(draft.bag)) {
    if (!knownItem(id) && !draft.customItems?.[id]) out.push(note('bagUnknown', { id }));
    if (!Number.isSafeInteger(count) || count < 0) out.push(note('bagCount', { id, count }));
  }
  return out;
}

// -- Import records (chat variable) ---------------------------------

const importShape = imp => isRecord(imp) && typeof imp.id === 'string' && isRecord(imp.at) && Array.isArray(imp.mons) && (imp.bag === undefined || isRecord(imp.bag))
  && (imp.canceled === undefined || typeof imp.canceled === 'number') && (imp.badges === undefined || (Array.isArray(imp.badges) && imp.badges.every(id => typeof id === 'string')));
const readImportsRaw = chat => readStored(chat?.scriptstate?.[IMPORT_VAR], { shape: value => Array.isArray(value.imports) && value.imports.every(importShape) });

export function readImports(chat) {
  const { status, value } = readImportsRaw(chat);
  return { status, imports: status === 'ok' ? value.imports : [] };
}

function writeImports(chat, imports) {
  chat.scriptstate ??= {};
  if (imports.length) chat.scriptstate[IMPORT_VAR] = JSON.stringify({ v: 1, imports });
  else delete chat.scriptstate[IMPORT_VAR];
}

const locks = m => m.from.friendshipLocked === 'user' && m.friendshipLocked === true;

export function commitImport(chat, draft, ctx, { now = Date.now(), held = [], state = null } = {}) {
  const problems = draftProblems(draft, ctx, state);
  if (problems.length) throw refusal(problems);
  return appendImport(chat, now, JSON.stringify([draft.mons, draft.bag]), held, id => {
    const mons = draft.mons.filter(m => m.action !== 'skip').map((m, n) => ({
      action: m.action, uid: m.action === 'update' ? m.match.uid : `i${hashKey(`${id}:${n}`)}`, place: m.place,
      set: { ...Object.fromEntries(SET_FIELDS.map(f => [f, clone(m.set[f])])), item: m.set.item ? itemId(m.set.item) : '', moves: m.set.moves.map(toID) },
      hpPercent: m.hpPercent, status: m.status, ...(m.from.friendship === 'user' || locks(m) ? { friendship: m.friendship } : {}),
      ...(m.from.friendshipLocked === 'user' ? { friendshipLocked: m.friendshipLocked } : {}),
      ...(m.from.evolveLocked === 'user' ? { evolveLocked: m.evolveLocked } : {}),
      ...(m.from.ball === 'user' ? { ball: m.ball } : {}),
      ...(m.from.points === 'user' ? { points: { ...m.points } } : {}),
      ...(m.from.eggCycles === 'user' ? { eggCycles: m.eggCycles } : {}), from: { ...m.from },
      ...(m.action === 'update' && isRecord(m.match?.was) ? { was: clone(m.match.was) } : {}),
    }));
    const counts = Object.fromEntries(Object.entries(draft.bag).map(([itemId, e]) => [itemId, e.count]));
    const bag = Object.fromEntries([...new Set([...Object.keys(draft.base.bag), ...Object.keys(counts)])]
      .filter(itemId => (counts[itemId] ?? 0) !== (draft.base.bag[itemId] ?? 0)).map(itemId => [itemId, counts[itemId] ?? 0]));

    return { mons, bag, ...(draft.kind ? { kind: draft.kind } : {}), ...(Object.keys(draft.customItems ?? {}).length ? { customItems: itemsWithTags(clone(draft.customItems)) } : {}) };
  });
}

export const commitDebugHeal = (chat, { now = Date.now() } = {}) => appendImport(chat, now, 'heal', [], () => ({ mons: [], bag: {}, kind: DEBUG_KIND, heal: 'party' }));

export const commitDebugBadges = (chat, badges, { now = Date.now() } = {}) => appendImport(chat, now, `badges:${badges.join(',')}`, [],
  () => ({ mons: [], bag: {}, kind: DEBUG_KIND, badges: [...badges] }));

function appendImport(chat, now, key, held, body) {
  const { status, imports } = readImports(chat);
  if (isUnreadable(status)) throw failed('unreadable');
  const messages = chat?.message ?? [];
  let id = `imp${hashKey(`${now}:${imports.length}:${key}`)}`;
  for (let n = 2; imports.some(imp => imp.id === id); n++) id = `imp${hashKey(`${now}:${imports.length}:${n}`)}`;
  const imp = { id, time: now, at: anchorAtEnd(messages), ...body(id), ...(held?.length ? { held: clone(held) } : {}) };
  writeImports(chat, [...imports, imp]);
  return imp;
}

/** Whether an Import is applied (not canceled) */
export const inForce = imp => !imp.canceled;

export function cancelImport(chat, id, { now = Date.now() } = {}) {
  const { status, imports } = readImports(chat);
  if (status !== 'ok' || !imports.some(imp => imp.id === id && inForce(imp))) return false;
  writeImports(chat, imports.map(imp => (imp.id === id ? { ...imp, canceled: now } : imp)));
  return true;
}

export { ANCHOR_EARLIER, anchorAtEnd, importPlace } from './anchor.mjs';

function updatedMon(ctx, old, set) {
  const mon = { ...clone(old), set };
  mon.pp = Object.fromEntries(Object.entries(old.pp ?? {}).filter(([id]) => set.moves.includes(id)));
  const ppUps = Object.entries(old.ppUps ?? {}).filter(([id]) => set.moves.includes(id));
  if (ppUps.length) mon.ppUps = Object.fromEntries(ppUps); else delete mon.ppUps;
  if (old.set.nature !== set.nature) delete mon.natureOrig;
  if (!STATS.every(s => old.set.ivs?.[s] === set.ivs[s])) delete mon.hyper;

  if (!STATS.every(s => (old.set.evs?.[s] ?? 0) === (set.evs?.[s] ?? 0))) delete mon.statExp;

  if (toID(old.set.species) !== toID(set.species) || toID(old.set.ability) !== toID(set.ability)) {
    delete mon.abilitySlot;
    if (ruleValues(ctx).editedImports) delete mon.formAbility;
  }
  if (toID(old.set.species) === toID(set.species) && old.set.level === set.level) mon.pending = { ...old.pending, moves: old.pending.moves.filter(id => !set.moves.includes(id)) };
  else {
    const { exp, pending } = newMon(ctx, set, old.uid);
    Object.assign(mon, { exp, pending });
    delete mon.counts;
  }
  return mon;
}

const debugPoints = points => isRecord(points) && Object.entries(points).every(([s, n]) => STATS.includes(s) && Number.isInteger(n) && n >= 0 && n <= DEBUG_STAT_MAX);

export function applyImport(state, imp, ctx) {
  if (imp.kind === HANDBACK_KIND || imp.kind === SLOT_LOAD_KIND) {

    const back = clone(imp.state);
    if (back && back.abilityEra === undefined && state?.abilityEra !== undefined) back.abilityEra = state.abilityEra;
    return back;
  }
  const { sim } = ctx;
  const next = clone(state);
  const partyOrder = [];

  const fix = !!ruleValues(ctx).editedImports, slots = fix && !!ruleValues(ctx).eraAbilities;

  const choosing = abilityEraOf(ctx) !== true;
  for (const entry of imp.mons ?? []) {
    let mon;
    if (entry.action === 'update') {
      const list = [next.party, next.box].find(l => l.some(m => m.uid === entry.uid));
      if (!list) continue;
      const index = list.findIndex(m => m.uid === entry.uid);
      const old = list[index], set = clone(entry.set);

      const kept = entry.from?.ability === 'current';
      const moved = toID(old.set.species) !== toID(set.species);
      const restored = moved && entry.from?.species === 'current';
      const was = isRecord(entry.was) && typeof entry.was.ability === 'string' ? entry.was.ability : null;
      const behind = fix && kept && !restored && !!old.set.ability && (was !== null ? toID(old.set.ability) !== toID(was)
        : !!old.tookHidden && toID(old.set.ability) !== toID(set.ability));
      let keptSlot = null, unchosen = false;
      if (behind) set.ability = old.set.ability;
      else if (restored && kept && !!old.set.ability && sim?.Dex?.species.get(set.species)?.exists) {
        const dex = sim.Dex, now = abilityAs(dex, old.set.species, old.set.ability, old.abilitySlot, set.species);
        const hidden = !!old.tookHidden && !old.chosenAbility && sameLine(sim, old.set.species, set.species)
          && (old.abilitySlot === 'H' || toID(dex.species.get(old.set.species).abilities?.H) === toID(old.set.ability));
        const later = laterStage(dex, old.set.species, set.species);
        const changed = was !== null && later && toID(old.set.ability) !== toID(was) && toID(now.ability) !== toID(was);
        if (fix && now.ability && (hidden || changed)) { set.ability = now.ability; keptSlot = now.slot; }
        else if (toID(now.ability) === toID(set.ability)) keptSlot = now.slot;
        else unchosen = toID(old.set.ability) !== toID(set.ability);
      }
      mon = updatedMon(ctx, old, set);
      if (keptSlot && slots) mon.abilitySlot = keptSlot;
      if (unchosen) delete mon.chosenAbility;

      if (kept ? moved && !sameLine(sim, old.set.species, set.species) : toID(old.set.ability) !== toID(set.ability) || moved) delete mon.chosenAbility;
      if (choosing && entry.from?.ability === 'user') mon.chosenAbility = true;
      const target = entry.place === 'box' ? next.box : next.party;
      if (target === list) list[index] = mon;
      else { list.splice(index, 1); target.push(mon); }
    } else if (entry.action === 'add') {
      mon = newMon(ctx, clone(entry.set), uniqueUid(next, entry.uid));
      if (choosing && entry.from?.ability === 'user') mon.chosenAbility = true;
      (entry.place === 'box' ? next.box : next.party).push(mon);
    } else continue;
    mon.hp = hpFromPercent(sim, statSet(sim.Dex, mon, next), entry.hpPercent ?? 100, false, stateFormat(next));
    mon.status = mon.hp === 0 ? 'fnt' : entry.status || '';

    if (entry.friendship !== undefined && !isEgg(mon)) { mon.friendship = entry.friendship; delete mon.friendshipCarry; } // the value as typed: no part of a point left over
    if (entry.friendshipLocked !== undefined && !isEgg(mon)) {
      if (entry.friendshipLocked === true) mon.friendshipLocked = true; else delete mon.friendshipLocked;
    }

    if (debugPoints(entry.points) && !isEgg(mon)) mon.points = tidyPoints(entry.points);
    if (Object.hasOwn(BALLS, entry.ball ?? '') && !isEgg(mon)) mon.ball = entry.ball; // the ball changed in a debug edit (nothing else a ball does on a catch)
    if (entry.evolveLocked !== undefined && !isEgg(mon)) {
      if (entry.evolveLocked === true) mon.evolveLocked = true; else delete mon.evolveLocked;
    }

    if (!isEgg(mon)) dropStoppedEvolution(sim.Dex, mon, ctx);
    if (entry.eggCycles !== undefined && isEgg(mon)) {
      mon.egg.cycles = entry.eggCycles;
      if (mon.egg.cycles > 0) delete mon.egg.ready;
    }
    if (!isEgg(mon)) markDex(next, sim, mon.set.species, true); // what an egg hatches as is not seen yet
    if (entry.place !== 'box') partyOrder.push(mon.uid);
  }
  if (imp.kind !== DEBUG_KIND) {
    const first = partyOrder.map(uid => next.party.find(m => m.uid === uid)).filter(Boolean);
    next.party = [...first, ...next.party.filter(m => !partyOrder.includes(m.uid))];
  }
  next.box.push(...next.party.splice(PARTY_MAX));
  for (const [id, count] of Object.entries(imp.bag ?? {})) {
    if (count > 0) next.bag[id] = count; else delete next.bag[id];
  }

  for (const [id, info] of Object.entries(isRecord(imp.customItems) ? imp.customItems : {})) {
    const ownerMon = isRecord(info) && typeof info.owner === 'string' && info.owner.trim() && !info.ownerMon ? ownerMonOf(next, sim.Dex, info.owner) : null;
    addCustomItem(next, id, ownerMon ? { ...info, ownerMon } : info);
  }
  tidyCustomItems(next);
  tidyBreeding(next);
  if (imp.heal === 'party') healParty(next, ctx);
  if (imp.badges) next.badges = [...imp.badges];
  return next;
}
