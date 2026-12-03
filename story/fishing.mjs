import FISHING from '../data/fishing.json' with { type: 'json' };
import { seededIndex, messageId } from './blocks.mjs';
import { sceneAt, latestScene } from './scene.mjs';
import { placeMatcher, routeOf } from './shop.mjs';
import { norm } from './norm.mjs';
import { OUTSIDE_ITEMS, isRod, rodGrade } from './items.mjs';
import { SHINY_ODDS, STATS, MAX_IV } from '../engine/mon.mjs';
import { forgeAt, appendBlock } from './forge.mjs';
import { battlesOff } from './battles-off.mjs';
import { rulesAt } from './setting-changes.mjs';
import { badgeBand, withinBand } from './wild-bands.mjs';
import { fishStrength, rarityOf } from './fish-game.mjs';
import { WILD_MISS_PERCENT, wildLevel, wildMode, badgeCap } from './wild-level.mjs';
import { chatRowsAt } from './battle-rule.mjs';
import { otherBotChat } from './compat.mjs';

export const RODS = Object.freeze(Object.keys(OUTSIDE_ITEMS).filter(id => isRod(id)).sort((a, b) => rodGrade(a) - rodGrade(b)));

export const FISH_ITEM_PERCENT = 40;

export const JUNK_PERCENT = Object.freeze([70, 50, 30]);

export const FISH_ITEMS = Object.freeze({
  junk: Object.freeze([
    Object.freeze([['prettyfeather', 45], ['stardust', 30], ['pearl', 25]]),
    Object.freeze([['prettyfeather', 25], ['stardust', 30], ['pearl', 30], ['bigpearl', 15]]),
    Object.freeze([['stardust', 25], ['pearl', 35], ['bigpearl', 30], ['starpiece', 10]]),
  ]),
});

export const FISH_ITEMS_009 = Object.freeze({
  junk: Object.freeze([['prettyfeather', 45], ['stardust', 30], ['pearl', 25]]),
  good: Object.freeze([['bigpearl', 20], ['starpiece', 15], ['mysticwater', 15], ['waterstone', 12], ['deepseatooth', 8], ['deepseascale', 8], ['prismscale', 8],
    ['pearlstring', 6], ['bottlecap', 5], ['cometshard', 3]]),
});
/** The chain's most: AI messages in a row with a cast (about 10) */
export const CHAIN_MAX = 10;

const SHINY_ROLLS = 4;

export const LEVEL_BELOW = 5;

const ROD_MATCH = [[1, 0.5, 0.25], [0.5, 1, 0.5], [0.25, 0.5, 1]];

const ROD_BIAS = [0, 1.5, 3];

const LEVEL_SPAN = 10;

const CURVE = FISHING.evolveCurve;
export const evolvedShare = offset => (offset < 0 ? 0 : offset >= CURVE.topFrom ? CURVE.top : CURVE.start + ((CURVE.top - CURVE.start) * offset) / CURVE.topFrom) / 100;

// -- Where ---------------------------------------------------------

export const placeList = regions => Object.entries(regions).flatMap(([region, r]) => r.places.map(place => ({
  region, place, match: [...place.ko, ...place.en].filter(name => routeOf(name) === null).map(placeMatcher), length: Math.max(0, ...[...place.ko, ...place.en].map(n => norm(n).length)),
})));
const PLACES = placeList(FISHING.regions);

export function findPlace(list, region, names) {
  const here = list.filter(p => !region || p.region === region);
  for (const name of names.filter(n => norm(n))) {
    const route = routeOf(name);
    if (route !== null && region) {
      const hit = here.find(p => p.place.route === route);
      if (hit) return { region, place: hit.place };
    }
    const hits = here.filter(p => p.match.some(m => m(name))).sort((a, b) => b.length - a.length);
    if (hits.length) return { region: hits[0].region, place: hits[0].place };
  }
  return null;
}

export function fishPlace(chat, at, written = []) {
  const scene = sceneAt(chat);
  const status = scene.latest(at);
  const region = status?.region ?? scene.regionBefore(at + 1) ?? null;
  return findPlace(PLACES, region, [...written, status?.site, status?.location]) ?? { region: region && FISHING.regions[region] ? region : null, place: null };
}

export function fishRows({ region, place }, band = null) {
  const rows = (place?.rows ?? FISHING.regions[region]?.fallback ?? FISHING.everywhere).map(([i, ...rest]) => [FISHING.species[i], ...rest]);
  return place ? rows : withinBand(rows, FISHING.regions[region] ? region : null, band);
}
const GRADES = new Map(FISHING.species.map((s, i) => [s, FISHING.grades[i]]));
const EVOLVES = new Map(Object.entries(FISHING.evolves).map(([from, list]) => [FISHING.species[from], list.map(([to, level]) => [FISHING.species[to], level])]));

export const levelEvolutions = species => EVOLVES.get(species) ?? [];
const EVOLVE_INTO = new Map(Object.entries(FISHING.regions).map(([region, r]) => [region, new Set(r.evolveInto.map(i => FISHING.species[i]))]));

const evolvesHere = (region, species) => !region || !EVOLVE_INTO.has(region) || EVOLVE_INTO.get(region).has(species);
/** Our grade of a species 0-100 (data/fishing.json grades) */
export const fishGrade = species => GRADES.get(species) ?? 50;

export const levelFit = (min, max, level) => 1 / (1 + Math.max(0, min - level, level - max) / LEVEL_SPAN) ** 2;

export function fishWeights(rows, grade, level) {
  const sums = new Map();
  for (const [species, rod, min, max, share] of rows) {
    const match = rod === 3 ? 1 : ROD_MATCH[grade][rod];
    sums.set(species, (sums.get(species) ?? 0) + share * match * (level === null ? 1 : levelFit(min, max, level))); // level null: by share only (a games' table)
  }
  return [...sums].map(([species, sum]) => [species, sum * Math.exp(ROD_BIAS[grade] * (fishGrade(species) / 100 - 0.5))]).filter(([, w]) => w > 0);
}

// -- One cast ------------------------------------------------------

const UNIT = 1e6;
/** A number 0 <= x < 1 from a seed */
export const roll = seed => seededIndex(seed, UNIT) / UNIT;
/** One of [[value, weight]] by the seed */
export function pick(list, seed) {
  const total = list.reduce((sum, [, w]) => sum + w, 0);
  let r = roll(seed) * total;
  for (const [value, w] of list) { if (r < w) return value; r -= w; }
  return list.at(-1)[0];
}

export function fishLevel(levels, seed) {
  const list = (levels ?? []).filter(Number.isFinite);
  const average = list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : 5;
  return Math.max(1, Math.min(100, average - seededIndex(`${seed}:level`, LEVEL_BELOW + 1)));
}

export function evolvedWeights(weights, level, region = null, { evolutions = levelEvolutions, here = evolvesHere } = {}) {
  const w = new Map(weights);
  const line = s => [s, ...evolutions(s).filter(([into]) => here(region, into)).flatMap(([into]) => line(into))];
  const pairs = [], seen = new Set();
  for (const todo = [...w.keys()]; todo.length;) {
    const from = todo.pop();
    if (seen.has(from)) continue;
    seen.add(from);
    for (const [into, at] of evolutions(from)) {
      if (level < at || !here(region, into)) continue;
      pairs.push([from, into, at]);
      todo.push(into);
    }
  }
  for (const [from, into, at] of pairs.sort((x, y) => x[2] - y[2])) {
    const pre = w.get(from) ?? 0;
    if (pre <= 0) continue;
    const evolved = line(into).reduce((sum, s) => sum + (w.get(s) ?? 0), 0);
    const share = evolved / (pre + evolved), target = evolvedShare(level - at);
    if (share >= target) continue;
    const moved = (pre * (target - share)) / (1 - share);
    w.set(from, pre - moved);
    w.set(into, (w.get(into) ?? 0) + moved);
  }
  return [...w].filter(([, x]) => x > 0);
}

export function chainShiny(chain, seed) {
  const rolls = SHINY_ROLLS * Math.min(Math.max(0, chain), CHAIN_MAX);
  return rolls > 0 && roll(`${seed}:shiny`) < 1 - (1 - 1 / SHINY_ODDS) ** rolls;
}

export function castResult({ seed, rod, where, levels, chain = 1, band = null, junkOnly = false, wild = null }) {
  const grade = rodGrade(rod) ?? 0;

  if (roll(`${seed}:item`) * 100 < (junkOnly ? WILD_MISS_PERCENT : FISH_ITEM_PERCENT)) {
    if (junkOnly) return { item: pick(FISH_ITEMS.junk[grade], `${seed}:junk`) };
    const kind = roll(`${seed}:junk`) * 100 < JUNK_PERCENT[grade] ? 'junk' : 'good';
    return { item: pick(FISH_ITEMS_009[kind], `${seed}:${kind}`) };
  }
  const list = fishRows(where, band);

  const table = !!wild && !!where?.place;
  const level = !wild ? fishLevel(levels, seed) : table ? null : wildLevel({ mode: wild.mode, levels, seed, cap: wild.cap ?? Infinity });
  const pool = table ? fishWeights(list, grade, null) : evolvedWeights(fishWeights(list, grade, level), level, where?.region ?? null);
  const species = pick(pool, `${seed}:species`);
  if (table) {
    const own = list.filter(r => r[0] === species), forRod = own.filter(r => r[1] === grade || r[1] === 3);
    const span = forRod.length ? forRod : own;
    const min = Math.min(...span.map(r => r[2])), max = Math.max(...span.map(r => r[3]));
    const total = pool.reduce((sum, [, w]) => sum + w, 0);
    return { species, level: wildLevel({ mode: wild.mode, range: [min, max], levels, seed, cap: wild.cap ?? Infinity }), shiny: chainShiny(chain, seed), ivs: fishIvs(seed),
      share: total > 0 ? (pool.find(([s]) => s === species)?.[1] ?? 0) / total : 1 };
  }
  const total = pool.reduce((sum, [, w]) => sum + w, 0);

  return { species, level, shiny: chainShiny(chain, seed), ivs: fishIvs(seed), share: total > 0 ? (pool.find(([s]) => s === species)?.[1] ?? 0) / total : 1 };
}

export const fishIvs = seed => Object.fromEntries(STATS.map(stat => [stat, seededIndex(`${seed}:iv:${stat}`, MAX_IV + 1)]));

export function fishHook(result, { levels = [], bstOf = () => null } = {}) {
  if (result?.item) return { kind: 'item', item: result.item };
  const top = Math.max(0, ...(levels ?? []).filter(Number.isFinite));
  const rarity = rarityOf(result.share);
  return { kind: 'mon', species: result.species, level: result.level, shiny: !!result.shiny, rarity,
    S: fishStrength({ level: result.level, top: top || result.level, bst: bstOf(result.species), rarity, ivs: result.ivs }) };
}

export const fishSeed = (id, n) => `fish|${id}|${n}`;

const WATER = new Set(['sea', 'beach', 'lake', 'swamp', 'seabed', 'island']);

const fishWater = place => (WATER.has(place) ? place : 'lake');

const ivText = ivs => (ivs ? ` | ivs: ${STATS.map(stat => ivs[stat]).join('/')}` : '');

export function fishBlock({ name, level, shiny, ivs = null }, place) {
  return `<pkb-battle>\nopponent: wild\nplace: ${fishWater(place)}\npokemon: ${name} Lv${level}${shiny ? ' | shiny' : ''}${ivText(ivs)}\n</pkb-battle>`;
}

// -- Records: the casts and the chain ---------------------------------

export const fishAction = (rod, at, item = null) => ({ type: 'fish', item: rod, ops: [
  { op: 'item', item: rod, delta: 0, fish: { at, rod } }, ...(item ? [{ op: 'item', item, delta: 1 }] : []),
] });
/** Where an action was cast (its first op's fish.at) | null - not a cast */
const castAt = action => (action?.type === 'fish' ? action.ops?.[0]?.fish?.at ?? null : null);

export function castCounts(chat, actions, { counts = () => true } = {}) {
  const index = new Map((chat?.message ?? []).map((m, i) => [messageId(m, i), i]));
  const out = new Map();
  for (const action of actions) {
    const id = castAt(action);
    if (id === null || !index.has(id) || !counts(index.get(id), action)) continue;
    out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}

export const chainCounts = chat => { const at = rulesAt(chat); return (index, action) => at(index, action?.at).fishChain; };

export function fishChain(chat, at, casts) {
  const messages = chat?.message ?? [];
  let chain = 1;
  for (let i = at - 1; i >= 0 && chain < CHAIN_MAX; i--) {
    if (messages[i]?.role !== 'char') continue;
    if (!casts.has(messageId(messages[i], i))) break;
    chain++;
  }
  return chain;
}

// -- The cast now -------------------------------------------------

export const fishBand = (chat, at, where, state, now = Date.now()) => (!where.place && state && rulesAt(chat)(at, now).fishBand011 ? badgeBand(state, where.region) : null);

export const wildModeAt = (chat, at, { masked = false, now = Date.now() } = {}) =>
  wildMode(chatRowsAt(chat)(at, now, true)?.level ?? 'base', { other: !!otherBotChat(chat), masked });

export function fishCast(chat, { rod, bag = {}, quiet = true, levels = [], actions = [], speciesName = id => id, bstOf = () => null, state = null, now = Date.now(),
  masked = false }) {
  if (!isRod(rod)) return { why: 'unknown' };
  if (!(bag?.[rod] > 0)) return { rule: 'state.notInBag' };
  if (!quiet) return { why: 'replying' };
  if (battlesOff(chat)) return { why: 'battlesOff' };
  const at = forgeAt(chat);
  if (at < 0) return { why: 'noScene' };
  const id = messageId(chat.message[at], at);
  const n = castCounts(chat, actions).get(id) ?? 0;
  const where = fishPlace(chat, at);
  const chain = fishChain(chat, at, castCounts(chat, actions, { counts: chainCounts(chat) }));
  const seed = fishSeed(id, n);
  const rules = rulesAt(chat)(at, now);

  const wild = rules.wildLevel011 ? { cap: state ? badgeCap(state, where.region) : Infinity, mode: wildModeAt(chat, at, { masked, now }) } : null;
  const result = castResult({ seed, rod, where, levels, chain, band: fishBand(chat, at, where, state, now), junkOnly: rules.fishJunk011, wild });
  const place = fishWater(latestScene(chat, at)?.place);
  const block = result.species ? fishBlock({ name: speciesName(result.species), level: result.level, shiny: result.shiny, ivs: result.ivs }, place) : null;
  return { at, id, n, where, chain, result, place, hook: fishHook(result, { levels, bstOf }), action: fishAction(rod, id, result.item ?? null), block };
}

export function appendCast(chat, cast) {
  appendBlock(chat.message[cast.at], cast.block);
}
