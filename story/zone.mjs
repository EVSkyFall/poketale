import ZONE_TABLE from '../data/zone.json' with { type: 'json' };
import BREEDING from '../data/breeding.json' with { type: 'json' };
import { seededIndex, messageId, zonesIn, battlesIn, parseBattle, blockScene } from './blocks.mjs';
import { sceneAt, latestScene } from './scene.mjs';
import { placeList, findPlace, levelFit, evolvedWeights, castCounts, roll, pick, wildModeAt } from './fishing.mjs';
import { forgeAt, appendBlock } from './forge.mjs';
import { battlesOff } from './battles-off.mjs';
import { rulesAt } from './setting-changes.mjs';
import { repelOn } from './state.mjs';
import { surveyBattles } from './chat.mjs';
import { badgeBand, withinBand, firstLevel } from './wild-bands.mjs';
import { wildLevel, tableLevel, badgeCap, badgesOn8 } from './wild-level.mjs';
import { toID } from '../engine/mon.mjs';
import { zoneRecordOf, isTry, isTell, isPick, blockHash, zoneLedger } from './zone-ledger.mjs';
import { denAt, denZone, denBlock, denRecord, denWishRecord, denDay } from './dens.mjs';
import { originStandard, MACHINE_STANDARDS } from './machine-standards.mjs';
import { foldCtxAt } from './battle-rule.mjs';
import { discWorld } from './compat-world.mjs';

export const ZONE = Object.freeze({
  tries: 5,
  often: 20,
  some: 5,
  search: Object.freeze({ times: 3, levels: Object.freeze([[25, 3.5], [100, 4]]), most: 60 }),
  fallbackSize: 10,
  more: Object.freeze({ share: 2, span: 10 }),
  water: Object.freeze(['sea', 'lake']),

  drop: Object.freeze({ percent: 50,
    grades: Object.freeze([
      ['common', 60, [['potion', 25], ['antidote', 15], ['paralyzeheal', 15], ['awakening', 10], ['burnheal', 10], ['iceheal', 5], ['tinymushroom', 20]]],
      ['uncommon', 30, [['superpotion', 30], ['greatball', 25], ['stardust', 25], ['pearl', 20]]],
      ['rare', 10, [['nugget', 30], ['bigpearl', 25], ['rarecandy', 20], ['starpiece', 15], ['ppup', 10]]],
    ].map(([grade, share, items]) => Object.freeze({ grade, share, items: Object.freeze(items.map(Object.freeze)) }))),
    rareBadge: 1 }),

  repelFind: 50,
  dexnav: Object.freeze([[0, 0, 20, [0, 0, 0]], [5, 0, 50, [0, 0, 10]], [10, 5, 55, [0, 10, 15]], [25, 15, 60, [5, 15, 20]], [50, 20, 65, [5, 20, 15]],
    [100, 25, 80, [10, 25, 10]]].map(Object.freeze)),

  dexnavShare: 1,
});

export const zoneSeed = (id, key, n) => `zone|${id}|${key}|${n}`;

// -- Where ---------------------------------------------------------------

const S = i => ZONE_TABLE.species[i];
const REGIONS = Object.keys(ZONE_TABLE.regions);

export function zoneGame(region, world = null) {
  if (!region) return null;
  const std = originStandard(region, world);
  return std && MACHINE_STANDARDS[std].regions.includes(region) ? std : originStandard(region, { ...world, anime: null });
}

export function zoneGamesAt(chat, at, ctx = null) {
  const here = foldCtxAt(chat, ctx ?? {})(at);
  const world = discWorld(here.world ?? null, here.formGen ?? null, here.battleRule);
  return region => (ZONE_TABLE.regions[region] ? zoneGame(region, world) : null);
}

const gameTable = (game, region) => (game ? ZONE_TABLE.games[game]?.[region] ?? null : null);
const hasRows = part => (Array.isArray(part) ? part.length : (part?.rows ?? part?.weights)?.length) > 0;
const placeCache = new Map();

function placesOf(region, game, part) {
  const key = `${game}|${region}|${part}`;
  if (!placeCache.has(key)) placeCache.set(key, placeList({ [region]: { places: (gameTable(game, region)?.places ?? []).filter(p => hasRows(p[part])) } }));
  return placeCache.get(key);
}

export function zonePlace(chat, at, written = '', { surf = false, ctx = null } = {}) {

  const scene = sceneAt(chat);
  const status = scene.latest(at, scene.ours ? zoneOwn(chat, at) : null);
  const region = status?.region ?? scene.regionBefore(at + 1) ?? null;
  const gameOf = zoneGamesAt(chat, at, ctx);
  const part = surf ? 'surf' : 'land';
  const list = (region ? [region] : REGIONS).flatMap(r => placesOf(r, gameOf(r), part));
  const found = findPlace(list, region, [written, status?.site, status?.location]);
  if (found) return { ...found, game: gameOf(found.region) };
  const known = region && ZONE_TABLE.regions[region] ? region : null;
  return { region: known, place: null, game: known ? gameOf(known) : null };
}

function zoneOwn(chat, at) {
  const message = chat?.message?.[at];
  if (message?.role !== 'char') return null;
  const reading = rulesAt(chat)(at);
  const block = zonesIn(message, at, reading).at(-1);
  return block ? blockScene('zone', block.body, reading) : null;
}

function keyOf(by, { time = null, weather = null } = {}) {
  const wanted = by.includes('day') ? ((time === 'dusk' && !by.includes('dusk')) || !time ? 'day' : time) : weather ?? 'none';
  return by.includes(wanted) ? wanted : by.includes('none') ? 'none' : by[0];
}

const normalized = rows => {
  const total = rows.reduce((sum, r) => sum + r[3], 0);
  return total > 0 ? rows.map(([s, min, max, share, ...flag]) => [s, min, max, (100 * share) / total, ...flag])
    .sort((a, b) => b[3] - a[3] || a[0].localeCompare(b[0]) || (a[4] ?? 0) - (b[4] ?? 0)) : [];
};

/** n species of the rows drawn by weight (without putting back), seeded */
function drawn(rows, n, seed) {
  const left = [...rows], out = [];
  for (let k = 0; k < n && left.length; k++) {
    const total = left.reduce((sum, r) => sum + r[3], 0);
    let x = roll(`${seed}:${k}`) * total, at = left.length - 1;
    for (let j = 0; j < left.length; j++) { if (x < left[j][3]) { at = j; break; } x -= left[j][3]; }
    out.push(...left.splice(at, 1));
  }
  return out;
}

function fallbackRows(region, lists = null) {
  const r = lists ?? (region ? ZONE_TABLE.regions[region] : null);
  const own = (r ? r.fallback ?? [] : ZONE_TABLE.everywhere).map(([i, ...rest]) => [S(i), ...rest]);
  const more = (r?.more ?? []).map(i => { const first = firstLevel(region, S(i)) ?? 5; return [S(i), first, first + ZONE.more.span, ZONE.more.share]; });
  return [...own, ...more];
}

const zoneLists = ({ region, game }) => (gameTable(game, region)?.fallback ? gameTable(game, region) : null);

export function zoneRows(where, { band = null, time = null, weather = null, id = '', surf = false, search = null, caught = null } = {}) {
  const { region, place } = where;
  const out = afterCaught(where.game, caught);
  if (place) {
    const land = surf ? place.surf ?? [] : place.land;
    const k = Array.isArray(land) ? -1 : land.by.indexOf(keyOf(land.by, { time, weather }));

    const rows = Array.isArray(land) ? land.map(([i, ...rest]) => [S(i), ...rest])
      : land.weights ? land.weights.filter(([, , , , mask]) => mask === undefined || mask & (1 << k)).map(([i, min, max, weight]) => [S(i), min, max, weight])
        : land.rows.map(([i, min, max, shares, ...flag]) => [S(i), min, max, shares[k], ...flag]).filter(r => r[3] > 0);
    const hidden = !surf && search ? place.dexnav?.find(([i]) => S(i) === search) : null;
    return normalized(out(hidden ? [...rows, [search, hidden[1], hidden[2], ZONE.dexnavShare]] : rows));
  }
  const lists = zoneLists(where);
  const list = out(surf ? surfFallbackRows(region, lists) : fallbackRows(region, lists));
  return normalized(drawn(withinBand(list, region, band, undefined, lists ? row => row[1] : undefined), ZONE.fallbackSize, `zone|${id}|list`));
}

export const CAUGHT_FIRST = Object.freeze({ lgpe: Object.freeze(['articuno', 'zapdos', 'moltres']) });

const afterCaught = (game, caught) => {
  const first = CAUGHT_FIRST[game];
  if (!first) return rows => rows;
  const have = new Set(caught ?? []);
  return rows => rows.filter(([s]) => !first.includes(s) || have.has(s));
};

export const dexnavOf = (where, surf = false) => (surf ? [] : (where?.place?.dexnav ?? []).map(([i]) => S(i)));

function surfFallbackRows(region, lists = null) {
  const r = lists ?? (region ? ZONE_TABLE.regions[region] : null);
  return ((r ? r.surfFallback : ZONE_TABLE.everywhereSurf) ?? []).map(([i, ...rest]) => [S(i), ...rest]);
}

export const frequency = share => (share >= ZONE.often ? 'often' : share >= ZONE.some ? 'some' : 'rare');

// -- Search ---------------------------------------------------------------

/** The search level of a species: the times it was met (metCounts) */
export const searchLevel = (met, species) => (species ? met?.get(species) ?? 0 : 0);

export function searchWeights(weights, target, level = 0, isTarget = s => s === target) {
  const at = weights.findIndex(([s]) => isTarget(s));
  if (!target || at < 0) return weights;
  const times = ZONE.search.levels.reduce((x, [from, t]) => (level >= from ? t : x), ZONE.search.times);
  const others = weights.reduce((sum, [s, w]) => (isTarget(s) ? sum : sum + w), 0);
  const most = others > 0 ? (others * ZONE.search.most) / (100 - ZONE.search.most) : Infinity;

  const mine = weights.filter(([s]) => isTarget(s));
  if (mine.length > 1) {
    const sum = mine.reduce((a, [, w]) => a + w, 0), scale = Math.min(sum * times, most) / sum;
    return weights.map(([s, w]) => [s, isTarget(s) ? w * scale : w]);
  }
  return weights.map(([s, w]) => [s, isTarget(s) ? Math.min(w * times, most) : w]);
}

export function dexnavRoll(seed, level) {
  const [, hidden, egg, ivs] = [...ZONE.dexnav].reverse().find(([from]) => level >= from);
  const r = roll(`${seed}:ivs`) * 100;
  const perfect = r < ivs[0] ? 3 : r < ivs[0] + ivs[1] ? 2 : r < ivs[0] + ivs[1] + ivs[2] ? 1 : 0;
  return { hidden: roll(`${seed}:hidden`) * 100 < hidden, eggMove: roll(`${seed}:egg`) * 100 < egg, perfect };
}

const metCache = new Map(), MET_CACHE = 2000;

export function metCounts(chat) {
  const out = new Map();
  const readAt = rulesAt(chat);
  for (const info of surveyBattles(chat).battles.values()) {
    if (info.phase !== 'done') continue;
    let met = metCache.get(info.key);
    if (!met) {
      const block = battlesIn(chat.message[info.index], info.index, readAt(info.index)).find(b => b.key === info.key);
      const spec = block ? parseBattle(block.body, readAt(info.index)).spec : null;
      met = spec?.wild ? spec.team.map(m => toID(m.species)).filter(Boolean) : [];
      if (metCache.size >= MET_CACHE) metCache.delete(metCache.keys().next().value);
      metCache.set(info.key, met);
    }
    for (const s of met) out.set(s, (out.get(s) ?? 0) + 1);
  }
  return out;
}

const EVOLVES = new Map(Object.entries(ZONE_TABLE.evolves).map(([from, list]) => [S(from), list.map(([to, level]) => [S(to), level])]));
const EVOLVE_INTO = new Map(Object.entries(ZONE_TABLE.regions).map(([region, r]) => [region, new Set(r.evolveInto.map(S))]));
const ZONE_EVOLUTIONS = { evolutions: s => EVOLVES.get(s) ?? [], here: (region, s) => !region || !EVOLVE_INTO.has(region) || EVOLVE_INTO.get(region).has(s) };

export function searchedFields(good, species, level, seed, { dex = null, learnset = null } = {}) {
  const out = {};
  if (good.hidden && dex) { const h = dex.species.get(species).abilities?.H; if (h) out.ability = h; }
  const eggs = BREEDING.eggMoves[species] ?? BREEDING.eggMoves[toID(dex?.species.get(species).baseSpecies)] ?? [];
  if (good.eggMove && learnset && eggs.length) {
    const egg = eggs[seededIndex(`${seed}:eggmove`, eggs.length)];
    const moves = [];
    for (const [at, move] of learnset(species) ?? []) { if (at < 1 || at > level || moves.includes(move) || move === egg) continue; moves.push(move); }
    out.moves = [...moves.slice(-3), egg].map(m => dex?.moves.get(m).name ?? m);
  }
  if (good.perfect) {
    const stats = [0, 1, 2, 3, 4, 5].map(i => [i, roll(`${seed}:iv${i}`)]).sort((a, b) => a[1] - b[1]).slice(0, good.perfect).map(([i]) => i);
    out.ivs = [0, 1, 2, 3, 4, 5].map(i => (stats.includes(i) ? 31 : seededIndex(`${seed}:ivv${i}`, 32)));
  }
  return out;
}

export function exploreResult({ seed, rows, levels, region = null, search = null, met = new Map(), repel = false, table = false, cap = Infinity, badges = 0, mode = 'base' }) {
  if (repel) return repelResult(seed, badges);
  let species, level, boss = false;
  if (table) {

    const k = pick(searchWeights(rows.map(([, , , share], k) => [k, share]).filter(([, w]) => w > 0), search, searchLevel(met, search), k => rows[k][0] === search), `${seed}:species`);
    const row = rows[k];
    species = row[0]; boss = row[4] === 1;

    level = wildLevel({ mode, range: [row[1], row[2]], levels, seed, cap });
    if (boss) level = Math.max(level, tableLevel(row[1], row[2], seed));
  } else {
    level = wildLevel({ mode, levels, seed, cap });
    const weights = evolvedWeights(rows.map(([s, min, max, share]) => [s, share * levelFit(min, max, level)]).filter(([, w]) => w > 0), level, region, ZONE_EVOLUTIONS);
    species = pick(searchWeights(weights, search, searchLevel(met, search)), `${seed}:species`);
  }
  const wild = boss ? { got: 'battle', species, level, boss: true } : { got: 'battle', species, level };
  if (species !== search) return wild;
  const good = dexnavRoll(seed, searchLevel(met, search));
  return { ...wild, ...(good.hidden ? { hidden: true } : {}), ...(good.eggMove ? { eggMove: true } : {}), ...(good.perfect ? { perfect: good.perfect } : {}) };
}

export function zoneBlock({ name, level, ability = null, moves = null, ivs = null, shiny = false, boss = false }, terrain) {
  const fields = [ability && `ability ${ability}`, moves?.length && `moves ${moves.join(', ')}`, ivs && `ivs ${ivs.join('/')}`, shiny && 'shiny'].filter(Boolean);
  return `<pkb-battle>\nopponent: wild\n${boss ? 'rank: boss\n' : ''}place: ${terrain}\npokemon: ${name} Lv${level}${fields.map(f => ` | ${f}`).join('')}\n</pkb-battle>`;
}

export const ZONE_CARRIER = 'pokeball';
export const zoneAction = zone => ({ type: 'zone', ops: [{ op: 'item', item: ZONE_CARRIER, delta: 0, zone },
  ...(zone.got === 'item' ? [{ op: 'item', item: zone.item, delta: 1 }] : [])] });

export const zoneTellAction = ({ at, key, n, on }) => ({ type: 'zone', ops: [{ op: 'item', item: ZONE_CARRIER, delta: 0, zone: { at, key, n, got: 'tell', on: !!on } }] });

const zonePickAction = ({ at, key, item, place = '', terrain = '' }) => ({ type: 'zone', ops: [{ op: 'item', item: ZONE_CARRIER, delta: 0,
  zone: { at, key, n: 0, got: 'pick', item, place, ...(terrain ? { terrain } : {}) } },
  { op: 'item', item, delta: 1 }] });

export function dropOf(id, key, badges = 0) {
  const seed = `zone|${id}|${key}|drop`;
  if (roll(`${seed}:on`) * 100 >= ZONE.drop.percent) return null;
  return pick(dropGrade(badges, `${seed}:grade`).items, `${seed}:item`);
}

const repelResult = (seed, badges) => (roll(`${seed}:repel`) * 100 < ZONE.repelFind
  ? { got: 'item', item: pick(dropGrade(badges, `${seed}:repel:grade`).items, `${seed}:repel:item`) } : { got: 'none' });

export const dropShares = badges => {
  const more = ZONE.drop.rareBadge * Math.max(0, Math.min(8, badges ?? 0));
  return ZONE.drop.grades.map(g => [g.grade, g.share + (g.grade === 'rare' ? more : g.grade === 'common' ? -more : 0)]);
};
const dropGrade = (badges, seed) => { const grade = pick(dropShares(badges), seed); return ZONE.drop.grades.find(g => g.grade === grade); };

export function dropSpotOf(id, key) {
  const seed = `zone|${id}|${key}|drop:spot`, side = seededIndex(`${seed}:side`, 2) ? 'U' : 'L';
  return { side, u: seededIndex(`${seed}:u`, 9), v: seededIndex(`${seed}:v`, side === 'L' ? 14 : 9) };
}

const FIELD_TIMES = ['morning', 'day', 'dusk', 'night'];
const fieldTimeOf = status => (!status || status.indoors || !FIELD_TIMES.includes(status.timeOfDay) ? 'day' : status.timeOfDay);

/** A zone action's try record | null (a tell or a pick is not a try) */
const zoneOf = action => { const zone = zoneRecordOf(action); return isTry(zone) ? zone : null; };

export function zoneCounts(chat, actions) {
  const ids = new Set((chat?.message ?? []).map((m, i) => messageId(m, i)));
  const out = new Map();
  for (const action of actions ?? []) {
    const zone = zoneOf(action);
    if (zone && ids.has(zone.at)) out.set(zone.key, (out.get(zone.key) ?? 0) + 1);
  }
  return out;
}

export function bagCasts(chat, actions, id) {
  const casts = (actions ?? []).filter(a => a?.type === 'fish');

  return castCounts(chat, casts, { counts: (index, action) => !hookedItem(action) }).get(id) ?? 0;
}

const hookedItem = action => (action?.ops ?? []).some(op => op?.op === 'item' && op.delta > 0);

const UNFINISHED = new Set(['ready', 'open']);

function historyOf(chat, results, { ledger, survey }) {
  const messages = chat?.message ?? [];
  const rows = results.map(r => {
    const battle = ledger?.battles.get(r.n) ?? null;
    const info = battle ? survey.battles.get(battle) : null;
    return { n: r.n, got: r.got, species: r.species ?? null, level: r.level ?? null, item: r.item ?? null, battle,
      phase: info ? info.phase : null, result: info?.result ?? null, told: !!ledger?.told.has(r.n) };
  });
  const later = k => rows.slice(k + 1).filter(r => r.battle && r.phase !== 'discarded');
  for (const [k, row] of rows.entries()) {
    row.redo = null;
    if (row.phase !== 'done' || !row.result) continue;
    if (messages.slice(row.result.index + 1).some(m => m?.role === 'char')) continue;
    const cancels = later(k).map(r => r.battle);
    const blocked = [...survey.battles.values()].some(o => o.key !== row.battle && !cancels.includes(o.key) && o.phase !== 'discarded' && o.result && o.result.at > row.result.at);
    if (!blocked) row.redo = { cancels };
  }
  return rows;
}

export const zoneView = (chat, options = {}) => zoneState(chat, options)?.view ?? null;

function zoneState(chat, { at = null, state = null, actions = [], search = null, survey: surveyed = null, replying = false, raids = false, dex = null, ctx = null } = {}) {
  const messages = chat?.message ?? [];
  const i = at ?? messages.findLastIndex(m => m?.role === 'char');
  const message = messages[i];
  if (!message || message.role !== 'char') return null;
  const reading = rulesAt(chat)(i);
  const block = zonesIn(message, i, reading).at(-1);
  if (!block) return null;
  const id = messageId(message, i);
  const status = latestScene(chat, i, blockScene('zone', block.body, reading));
  const terrain = block.zone.terrain ?? status?.place ?? 'grass';
  const water = ZONE.water.includes(terrain);

  const where = zonePlace(chat, i, block.zone.place, { surf: water, ctx });
  const rows = zoneRows(where, { band: where.place ? null : badgeBand(state, where.region), time: status?.timeOfDay, weather: status?.weather, id, surf: water,
    caught: state?.dex?.caught });
  const seen = new Set(state?.dex?.seen ?? []);

  const shares = new Map();
  for (const [species, , , share] of rows) shares.set(species, (shares.get(species) ?? 0) + share);
  const hidden = dexnavOf(where, water).filter(s => !shares.has(s));
  const searching = search && ((seen.has(search) && shares.has(search)) || hidden.includes(search)) ? search : null;
  const listed = [...[...shares].filter(([s]) => seen.has(s)).map(([species, share]) => ({ species, freq: frequency(share), seen: true, searching: species === searching })),
    ...hidden.map(species => ({ species, freq: 'rare', seen: true, dexnav: true, searching: species === searching })),
    ...[...shares.keys()].filter(s => !seen.has(s)).map(() => ({ seen: false }))];
  const results = (actions ?? []).map(zoneOf).filter(z => z?.at === id && z.key === block.key).sort((a, b) => a.n - b.n);
  const own = zoneCounts(chat, actions).get(block.key) ?? 0;
  const used = own + bagCasts(chat, actions, id);
  const survey = surveyed ?? surveyBattles(chat);
  const whole = zoneLedger(chat, actions);
  const ledger = whole.zones.get(block.key) ?? null;
  const history = historyOf(chat, results, { ledger, survey });
  const unfinished = battlesIn(message, i, reading).filter(b => UNFINISHED.has(survey.battles.get(b.key)?.phase));
  const locked = unfinished.length > 0;
  const mine = history.find(r => r.battle && unfinished.some(b => b.key === r.battle));
  const fighting = history.some(r => r.phase === 'open');

  const later = messages.slice(i + 1);
  const sent = later.some(m => m?.role === 'user');
  const coming = replying && sent && later.at(-1)?.role === 'char' ? later.slice(0, -1) : later;
  const past = coming.some(m => m?.role === 'char');
  const waiting = replying && sent && !past;
  const left = Math.max(0, ZONE.tries - used);
  const why = past ? 'past' : !left ? 'usedUp' : locked ? 'locked' : null;
  const picked = ledger?.picked ?? null, drop = dropOf(id, block.key, badgesOn8(state, where.region));
  const den = raids ? denOf(chat, i, { where, state, actions, survey, raids: whole.raids, dex }) : null;
  const wish = raids && !den && !past && where.region === 'galar' && !!denZone(where.place?.id) && (state?.bag?.wishingpiece ?? 0) > 0;

  const view = { at: i, id, key: block.key, zone: block.zone, place: where.place, region: where.region, game: where.game, terrain, water, rows: listed, search: searching,
    tries: { used, max: ZONE.tries, left }, n: own, results, history, battle: mine ? { key: mine.battle, phase: mine.phase, n: mine.n } : null, ended: !left, locked,
    fighting, drop: drop && !picked && !past ? drop : null, dropSpot: drop && !picked && !past ? dropSpotOf(id, block.key) : null, time: fieldTimeOf(status), picked, repel: repelOn(state) ? state.repel.item : null, past, sent, waiting, why, den, wish };
  return { view, where, status };
}

function denOf(chat, i, { where, state, actions, survey, raids, dex }) {
  const keyOf = new Map([...raids].map(([key, r]) => [r.record, key]));
  const battleOf = record => {
    const key = keyOf.get(record);
    if (!key) return null;
    const info = survey.battles.get(key);
    return { key, phase: info?.phase ?? 'ready', outcome: info?.result?.outcome ?? (info?.phase === 'story' ? info.ended?.outcome ?? null : null) };
  };
  const levels = (state?.party ?? []).filter(m => !m?.egg).map(m => m.set?.level ?? 0);
  return denAt(chat, i, { place: where.place?.id ?? null, region: where.region, state, actions, top: levels.length ? Math.max(...levels) : null, dex, battleOf });
}

export function denNow(chat, { state = null, actions = [], raids = false, dex = null, ctx = null, survey = null } = {}) {
  const at = (chat?.message ?? []).length - 1;
  if (!raids || at < 0 || battlesOff(chat) || rulesAt(chat)(at)?.zoneBlock011 === false) return null;
  const where = zonePlace(chat, at, '', { ctx });
  if (where.region !== 'galar' || !denZone(where.place?.id)) return null;
  const den = denOf(chat, at, { where, state, actions, survey: survey ?? surveyBattles(chat), raids: zoneLedger(chat, actions).raids, dex });
  if (!den || den.outcome === 'win' || (den.battle && (den.phase === 'ready' || den.phase === 'open'))) return null;
  return { stars: den.stars, rare: !!den.rare };
}

const placeName = (view, where) => where?.place?.en?.[0] ?? view.zone.place ?? '';

export function zoneExplore(chat, { state, actions = [], quiet = true, levels = [], search = null, speciesName = id => id, dex = null, learnset = null, key = null,
  waited = false, ctx = null, masked = false, now = Date.now() } = {}) {
  if (battlesOff(chat)) return { why: 'battlesOff' };

  const at = key ? zoneAt(chat, key) : quiet ? forgeAt(chat) : -1;
  const found = at < 0 ? null : zoneState(chat, { at, state, actions, search, replying: !quiet, ctx });
  const view = found?.view ?? null;
  if (!quiet && !view?.waiting) return { why: 'replying' };
  if (!view) return { why: 'noZone' };
  if (view.why === 'usedUp' || view.why === 'locked' || (view.why === 'past' && !waited)) return { why: view.why };
  const n = view.n, seed = zoneSeed(view.id, view.key, n);
  const met = view.search ? metCounts(chat) : new Map();
  const { where, status } = found;
  const rows = zoneRows(where, { band: where.place ? null : badgeBand(state, view.region), time: status?.timeOfDay, weather: status?.weather, id: view.id, surf: view.water,
    search: view.search, caught: state?.dex?.caught });
  const result = exploreResult({ seed, rows, levels, region: view.region, search: view.search, met, repel: !!view.repel, table: !!where.place, cap: badgeCap(state, view.region),
    badges: badgesOn8(state, where.region), mode: wildModeAt(chat, at, { masked, now }) });
  const block = result.got === 'battle' ? zoneBlock({ name: speciesName(result.species), level: result.level, shiny: result.shiny, ivs: result.ivs ?? null, boss: !!result.boss,
    ...searchedFields(result, result.species, result.level, seed, { dex, learnset }) }, view.terrain) : null;

  const zone = { at: view.id, key: view.key, n, place: placeName(view, where), ...(view.terrain ? { terrain: view.terrain } : {}), got: result.got, ...(result.item ? { item: result.item } : {}),
    ...(result.species ? { species: result.species, level: result.level } : {}), ...(result.boss ? { boss: true } : {}), ...(view.repel ? { repel: true } : {}), ...(view.search ? { search: view.search } : {}),
    ...(view.water ? { surf: true } : {}), ...(block ? { block: blockHash(block) } : {}), ...(view.sent || waited ? { after: true } : {}) };
  return { at, id: view.id, n, view, result, action: zoneAction(zone), block };
}

export function zoneAt(chat, key) {
  const messages = chat?.message ?? [];
  const readAt = rulesAt(chat);
  for (let at = messages.length - 1; at >= 0; at--) if (messages[at]?.role === 'char' && zonesIn(messages[at], at, readAt(at)).at(-1)?.key === key) return at;
  return -1;
}

function openZone(chat, { key = null, quiet = true, latest = false, ...options }) {
  if (!quiet) return { why: 'replying' };
  if (battlesOff(chat)) return { why: 'battlesOff' };
  const at = latest || !key ? forgeAt(chat) : zoneAt(chat, key);
  const found = at < 0 ? null : zoneState(chat, { ...options, at });
  if (!found || (latest && found.view.key !== key)) return { why: 'noZone' };
  if (found.view.past) return { why: 'past' };
  return { at, ...found };
}

export function zoneTell(chat, { actions = [], key, n, on = true, survey = null, ctx = null } = {}) {
  const open = openZone(chat, { key, latest: true, actions, survey, ctx });
  if (open.why) return open;
  const { view } = open;
  if (view.fighting) return { why: 'inBattle' }; // a zone battle started and not over: its rows wait
  if (!view.results.some(r => r.n === n)) return { why: 'noRow' };
  return { action: zoneTellAction({ at: view.id, key, n, on }) };
}

export function zonePick(chat, { state = null, actions = [], key, quiet = true, survey = null, ctx = null } = {}) {
  const open = openZone(chat, { key, quiet, latest: true, state, actions, survey, ctx });
  if (open.why) return open;
  const { view, where } = open;
  if (!view.drop) return { why: 'noRow' };
  if (view.locked) return { why: 'locked' };
  return { item: view.drop, action: zonePickAction({ at: view.id, key: view.key, item: view.drop, place: placeName(view, where), terrain: view.terrain ?? '' }) };
}

export function zoneDen(chat, { state = null, actions = [], key = null, quiet = true, dex = null, raids = true, speciesName = id => id, learnset = null, ctx = null } = {}) {
  const open = openZone(chat, { key, quiet, state, actions, raids, dex, ctx });
  if (open.why) return open;
  const { at, view } = open;
  if (view.locked) return { why: 'locked' };
  if (!view.den) return { why: 'noDen' };
  const block = denBlock(view.den, { name: speciesName(view.den.species), terrain: view.terrain, dex, learnset });
  const record = denRecord({ at: view.id, key: view.key, den: view.den, block: blockHash(block) });
  return { at, id: view.id, view, den: view.den, block, action: { type: 'zone', ops: [{ op: 'item', item: ZONE_CARRIER, delta: 0, zone: record }] } };
}

export function zoneWish(chat, { state = null, actions = [], key = null, quiet = true, dex = null, ctx = null } = {}) {
  const open = openZone(chat, { key, quiet, state, actions, raids: true, dex, ctx });
  if (open.why) return open;
  const { at, view } = open;
  if (!view.wish) return { why: 'noDen' };
  const record = denWishRecord({ at: view.id, key: view.key, place: view.place.id });
  return { day: denDay(chat, at).key, action: { type: 'zone', ops: [{ op: 'item', item: ZONE_CARRIER, delta: 0, zone: record }, { op: 'item', item: 'wishingpiece', delta: -1, fromBag: true }] } };
}

export function appendZone(chat, explore) {
  appendBlock(chat.message[explore.at], explore.block);
}
