import DENS_TABLE from '../data/dens.json' with { type: 'json' };
import { RAID, STARS, raidRule } from '../engine/raid.mjs';
import { STATS } from '../engine/mon.mjs';
import { hashKey, messageId } from './blocks.mjs';
import { isDen } from './zone-ledger.mjs';
import { latestScene } from './scene.mjs';
import { storyDay } from './shop.mjs';
import { machinesOf } from './item-info.mjs';
import { TR_STANDARD } from './machine-standards.mjs';
import { gimmicksFor } from './gimmicks.mjs';
import { eggMovesOf } from '../engine/breeding.mjs';
import { badgeCountIn } from './badges.mjs';
import { OUTSIDE_ITEMS, isTr } from './items.mjs';

export const DENS = Object.freeze({
  glow: Object.freeze({ one: 20, from: 5, most: 50 }),
  rare: 12.5,
  stars: Object.freeze([[0, [1]], [1, [1, 2]], [3, [1, 2, 3]], [4, [2, 3]], [6, [3, 4]], [8, [3, 4, 5]]].map(Object.freeze)),
  levelFix: 10,
  rarePerfect: 1,
  hidden: Object.freeze({ from: 3, normal: 'wild', rare: Object.freeze([1, 3]), dlcRare: Object.freeze([1, 1]) }),
  shiny: Object.freeze([1, 4096]),
  lostMessages: 10,
  windowMessages: 10,
  gmax: Object.freeze({ from: 4, normal: 11, rare: 22 }),
  eggMove: Object.freeze({ 1: 0, 2: 0, 3: 3, 4: 5, 5: 10 }),
});

const frozenTable = table => Object.freeze(Object.fromEntries(Object.entries(table).map(([k, v]) => [k, Object.freeze(v.map(pair => Object.freeze(pair)))])));
export const DEN_REWARDS = Object.freeze({
  candies: frozenTable({ 1: [['expcandyxs', 5], ['expcandys', 1]], 2: [['expcandys', 5], ['expcandym', 1]], 3: [['expcandym', 5], ['expcandyl', 1]],
    4: [['expcandym', 2], ['expcandyl', 3]], 5: [['expcandyl', 2], ['expcandyxl', 1]] }),
  rareCandies: frozenTable({ 1: [['expcandyxs', 7], ['expcandys', 2]], 2: [['expcandys', 7], ['expcandym', 2]], 3: [['expcandym', 7], ['expcandyl', 2]],
    4: [['expcandym', 3], ['expcandyl', 5]], 5: [['expcandyl', 3], ['expcandyxl', 3]] }),
  dynamaxCandy: Object.freeze({ 1: 1, 2: 1, 3: 1, 4: 1, 5: 2 }),
  rareDynamaxCandy: Object.freeze({ 1: 2, 2: 2, 3: 2, 4: 2, 5: 3 }),
  trs: Object.freeze({ 1: 1, 2: 1, 3: 2, 4: 3, 5: 3 }),
  bottleCap: Object.freeze({ 1: 0, 2: 0, 3: 1, 4: 2, 5: 3 }),
  rareCandy: Object.freeze({ from: 3, percent: 25 }),
  berries: Object.freeze({ count: 2, percent: 80, from: Object.freeze(['oranberry', 'sitrusberry', 'lumberry', 'leppaberry', 'cheriberry', 'chestoberry', 'pechaberry',
    'rawstberry', 'aspearberry', 'persimberry']) }),
  treasures: Object.freeze({ percent: Object.freeze({ 1: 20, 2: 25, 3: 30, 4: 35, 5: 50 }), from: Object.freeze(['nugget', 'pearl', 'bigpearl', 'starpiece', 'bignugget', 'cometshard']) }),
});

const roll = seed => parseInt(hashKey(seed), 36) / 36 ** 6 % 1;
const pickOf = (list, seed) => list[Math.floor(roll(seed) * list.length) % list.length];
const intIn = ([low, high], seed) => low + (Math.floor(roll(seed) * (high - low + 1)) % (high - low + 1));

/** A zone place's dens (data/dens.json) | null */
export const denZone = place => (place && Object.hasOwn(DENS_TABLE.zones, place) ? DENS_TABLE.zones[place] : null);

/** % of a day a zone of this many dens glows */
export function glowPercent(dens) {
  const { one, from, most } = DENS.glow;
  if (!(dens >= 1)) return 0;
  return dens >= from ? most : one + ((most - one) * (dens - 1)) / (from - 1);
}

/** The AI messages up to message i (counting it when it is one) */
const aiCount = (chat, i) => (chat?.message ?? []).slice(0, i + 1).filter(m => m?.role === 'char').length;

export function denDay(chat, i) {
  const day = storyDay(latestScene(chat, i)?.date);
  const ai = aiCount(chat, i);
  return day !== null ? { key: `d${day}`, dated: true, ai } : { key: `w${Math.floor(Math.max(0, ai - 1) / DENS.windowMessages)}`, dated: false, ai };
}

export function denStars(badges, top, seed) {
  const list = [...DENS.stars].reverse().find(([from]) => badges >= from)[1];
  let stars = pickOf(list, `${seed}:stars`);
  const [low, high] = RAID.levels.value[stars];
  if (Number.isFinite(top) && top >= high + DENS.levelFix && stars < 5) stars++;
  else if (Number.isFinite(top) && top < low - DENS.levelFix && stars > 1) stars--;
  return stars;
}

/** Species of a star table, by share (seeded) | null */
function drawSpecies(rows, seed) {
  const total = rows.reduce((sum, [, share]) => sum + share, 0);
  if (!total) return null;
  let at = roll(seed) * total;
  for (const [id, share] of rows) { at -= share; if (at < 0) return id; }
  return rows.at(-1)[0];
}

const isGmaxId = id => /gmax$/.test(id);
const gmaxBase = id => id.replace(/gmax$/, '');

const GMAX_SPECIES = new Set(Object.values(DENS_TABLE.zones).flatMap(zone => [zone.common, zone.rare].flatMap(Object.values).flat())
  .filter(([id]) => isGmaxId(id)).map(([id]) => gmaxBase(id)));

function folded(rows) {
  const out = new Map();
  for (const [id, share] of rows ?? []) out.set(gmaxBase(id), (out.get(gmaxBase(id)) ?? 0) + share);
  return [...out];
}

function rareRows(zone, stars) {
  const common = new Set(folded(zone.common[stars]).map(([id]) => id));
  const rows = folded(zone.rare[stars]).filter(([id]) => !common.has(id));
  return rows.length ? rows : folded(zone.rare[stars]);
}

/** 31 IVs at n stats (seeded), the others 0-31 */
function denIvs(n, seed) {
  const stats = [0, 1, 2, 3, 4, 5];
  const perfect = new Set();
  while (perfect.size < Math.min(6, n)) perfect.add(stats.filter(s => !perfect.has(s))[Math.floor(roll(`${seed}:iv${perfect.size}`) * (6 - perfect.size)) % (6 - perfect.size)]);
  return stats.map(s => (perfect.has(s) ? 31 : Math.floor(roll(`${seed}:ivs${s}`) * 32) % 32));
}

export function denContent(place, day, { badges = 0, top = null, dex = null, rare = null } = {}) {
  const zone = denZone(place);
  if (!zone) return null;
  const seed = `den|${place}|${day}`;
  let stars = denStars(badges, top, seed);
  // a star with no table here: the nearest one that has
  const has = s => (zone.common[s]?.length ?? 0) > 0;
  if (!has(stars)) stars = [1, 2, 3, 4, 5].filter(has).sort((a, b) => Math.abs(a - stars) - Math.abs(b - stars))[0] ?? null;
  if (!stars) return null;
  const isRare = rare ?? roll(`${seed}:rare`) * 100 < DENS.rare;

  const rows = isRare ? rareRows(zone, stars) : folded(zone.common[stars]);
  const gmaxRows = stars >= DENS.gmax.from ? rows.filter(([id]) => GMAX_SPECIES.has(id)) : [];
  const gigantamax = gmaxRows.length > 0 && roll(`${seed}:gmax`) * 100 < (isRare ? DENS.gmax.rare : DENS.gmax.normal);
  const species = drawSpecies(gigantamax ? gmaxRows : rows, `${seed}:species`);
  if (!species) return null;
  const level = intIn(RAID.levels.value[stars], `${seed}:level`);
  const { ivs, hidden, ability, shiny, eggMove } = denBoss(seed, { stars, rare: isRare, dlc: zone.dlc, species, dex });
  return { place, day, stars, rare: isRare, species, gigantamax, level, ivs, hidden, ...(ability ? { ability } : {}), shiny, ...(eggMove ? { eggMove: true } : {}),
    ...(zone.dlc ? { dlc: zone.dlc } : {}) };
}

function denBoss(seed, { stars, rare, dlc = null, species, dex = null }) {
  const eggMove = roll(`${seed}:eggmove`) * 100 < (DENS.eggMove[stars] ?? 0);
  const ivs = denIvs(RAID.perfectIvs.value[stars] + (rare ? DENS.rarePerfect : 0), seed);
  const odds = rare && dlc ? DENS.hidden.dlcRare : rare && stars >= DENS.hidden.from ? DENS.hidden.rare : null;
  const abilities = dex?.species.get(species)?.abilities ?? {}, hiddenName = abilities.H ?? null;
  const hidden = !!odds && !!hiddenName && roll(`${seed}:hidden`) * odds[1] < odds[0];

  const others = [abilities[0], abilities[1]].filter(Boolean);
  const ability = hidden ? hiddenName : odds && hiddenName && others.length ? pickOf(others, `${seed}:ability`) : null;
  const shiny = Math.floor(roll(`${seed}:shiny`) * DENS.shiny[1]) < DENS.shiny[0];
  return { ivs, hidden, ability, shiny, eggMove };
}

export const denGlows = (place, day) => { const zone = denZone(place); return !!zone && roll(`den|${place}|${day}:glow`) * 100 < glowPercent(zone.dens); };

function denRecords(chat, actions, place) {
  const index = new Map((chat?.message ?? []).map((m, i) => [messageId(m, i), i]));
  const out = { challenges: [], wishes: [] };
  for (const action of actions ?? []) {
    const record = action?.type === 'zone' ? action.ops?.[0]?.zone : null;
    if (!isDen(record) || record.place !== place || !index.has(record.at)) continue;
    (record.got === 'den' ? out.challenges : out.wishes).push({ record, index: index.get(record.at) });
  }
  return out;
}

export function denAt(chat, i, { place, region, state = null, actions = [], top = null, dex = null, battleOf = () => null, spec = null } = {}) {
  if (region !== 'galar' || !denZone(place)) return null;
  if (spec && !raidRule(spec).ok) return null;
  const day = denDay(chat, i);
  const { challenges, wishes } = denRecords(chat, actions, place);
  const today = challenges.filter(c => denDay(chat, c.index).key === day.key);
  const last = challenges.at(-1) ?? null;
  const caught = c => battleOf(c.record)?.outcome === 'capture';
  if (today.some(caught)) return null;

  const lostStays = last && !caught(last) && battleOf(last.record)?.phase !== 'discarded'
    && (day.dated ? denDay(chat, last.index).key === day.key : day.ai - denDay(chat, last.index).ai < DENS.lostMessages);
  const wished = wishes.some(w => denDay(chat, w.index).key === day.key);
  const lit = lostStays ? 'lost' : wished ? 'wish' : denGlows(place, day.key) ? 'day' : null;
  if (!lit) return null;

  const badges = state ? badgeCountIn(state, 'galar') : 0;
  const content = lostStays ? contentOf(last.record) : denContent(place, day.key, { badges, top, dex });
  if (!content) return null;
  const challenge = lostStays || today.length ? (lostStays ? last : today.at(-1)) : null;
  const battle = challenge ? battleOf(challenge.record) : null;
  return { ...content, lit, challenge: challenge?.record ?? null, battle: battle?.key ?? null, phase: battle?.phase ?? null, outcome: battle?.outcome ?? null };
}

/** The den's content kept in its challenge record */
const CONTENT_KEYS = ['place', 'day', 'stars', 'rare', 'species', 'gigantamax', 'level', 'ivs', 'hidden', 'ability', 'shiny', 'eggMove', 'dlc'];
export const contentOf = record => Object.fromEntries(CONTENT_KEYS.filter(k => record?.[k] !== undefined).map(k => [k, record[k]]));

function denMoves(den, { dex = null, learnset = null } = {}) {
  if (!den?.eggMove || !dex || !learnset) return null;
  const eggs = eggMovesOf(dex, den.species);
  if (!eggs.length) return null;
  const egg = pickOf(eggs, `${den.seed ?? `den|${den.place}|${den.day}`}:eggmoveid`);
  const recent = [];
  for (const [at, move] of learnset(den.species) ?? []) {
    if (at < 1 || at > den.level || move === egg) continue;
    const k = recent.indexOf(move);
    if (k >= 0) recent.splice(k, 1);
    recent.push(move);
  }
  const four = recent.slice(-4);
  return [egg, ...(four.length === 4 ? four.slice(1) : four)].map(m => dex.moves.get(m).name ?? m);
}

export function denBlock(den, { name, terrain, dex = null, learnset = null }) {
  const moves = denMoves(den, { dex, learnset });
  const fields = [den.ability && `ability ${den.ability}`, moves && `moves ${moves.join(', ')}`, `ivs ${den.ivs.join('/')}`, den.shiny && 'shiny'].filter(Boolean);
  const who = den.gigantamax ? `gigantamax ${name}` : name;
  return `<pkb-battle>\nopponent: wild\nplace: ${terrain}\npokemon: ${who} Lv${den.level}${fields.map(f => ` | ${f}`).join('')}\n</pkb-battle>`;
}

// -- A raid from the AI's battle block ---------------------

export function blockDen(battle, key, { dex = null, dlc = null } = {}) {
  const stars = battle?.raid, mon = battle?.team?.[0];
  if (!STARS.includes(stars) || battle.wild !== true || battle.team.length !== 1 || !mon?.species) return null;
  const seed = `raidblock|${key}`, rare = !!battle.raidRare, species = String(mon.species).toLowerCase().replace(/[^a-z0-9]/g, '');
  const { ivs, hidden, ability, shiny, eggMove } = denBoss(seed, { stars, rare, dlc, species, dex });
  return { place: null, day: null, seed, stars, rare, species, gigantamax: !!mon.gigantamax, level: mon.level, ivs, hidden, ...(ability ? { ability } : {}), shiny,
    ...(eggMove ? { eggMove: true } : {}), ...(rare && dlc ? { dlc } : {}) };
}

export function raidBlockBattle(battle, den, { dex = null, learnset = null } = {}) {
  if (!den || !battle?.team?.length) return battle;
  const [boss, ...rest] = battle.team;
  const moves = boss.moves?.length ? null : denMoves(den, { dex, learnset })?.map(name => dex.moves.get(name).id); // ids, as the block reads them
  const ability = den.ability && !boss.ability ? dex?.abilities.get(den.ability)?.id ?? null : null; // as the block reads it (an id)
  const set = { ...boss, ...(boss.ivs || boss.perfectIvs ? {} : { ivs: Object.fromEntries(STATS.map((s, i) => [s, den.ivs[i]])) }), ...(ability ? { ability } : {}),
    ...(moves ? { moves } : {}), ...(den.shiny && boss.shiny === undefined ? { shiny: true } : {}) };
  return { ...battle, team: [set, ...rest] };
}

export const denRecord = ({ at, key, den, block }) => ({ at, key, n: 0, got: 'den', ...contentOf(den), block });

export const denWishRecord = ({ at, key, place }) => ({ at, key, n: 0, got: 'denwish', place });

export function raidSpec(spec, den, { myRows = null, rule = null } = {}) {
  const mine = myRows ? gimmicksFor(myRows, { rule, region: 'galar', dynamax: true }) : null;

  const partners = (spec.partners?.length > 1 ? spec.partners : spec.partner ? [spec.partner] : []).filter(p => p?.team?.length).slice(0, RAID.partnerSlots.value.length - 1)
    .map(p => ({ ...p, team: p.team.map(({ heldGimmick: _, ...member }) => member) })); // a raid's partners use no gimmick of their own (director/index.js)
  const { partners: _, partner: __, double: ___, ...rest } = spec;
  return { ...rest, raid: { stars: den.stars, slots: RAID.slots.value }, wild: true, dynamaxHere: true, ...(partners.length ? { partner: partners } : {}),
    ...(mine ? { myGimmicks: mine, gimmicksOpen: [...new Set([...(spec.gimmicksOpen ?? []), ...mine, 'dynamax'])] } : {}) };
}

export function blockRaidSpec(spec, den, options) {
  const raid = raidSpec(spec, den, options);
  return raidRule(raid).ok ? raid : null;
}

const bagKnows = dex => id => Object.hasOwn(OUTSIDE_ITEMS, id) || isTr(id) || id === 'rarecandy' || !!dex?.items.get(id)?.exists;

export function denRewards(den, { seed, dex, bossTypes = [], known = bagKnows(dex) }) {
  const out = new Map();
  const add = (id, n = 1) => { if (id && n > 0 && known(id)) out.set(id, (out.get(id) ?? 0) + n); };
  const s = den.stars, rare = !!den.rare, chance = p => p;
  for (const [id, n] of (rare ? DEN_REWARDS.rareCandies : DEN_REWARDS.candies)[s]) add(id, n);
  add('dynamaxcandy', (rare ? DEN_REWARDS.rareDynamaxCandy : DEN_REWARDS.dynamaxCandy)[s]);

  const trs = machinesOf(TR_STANDARD).filter(m => m.kind === 'tr' && bossTypes.includes(dex?.moves.get(m.move)?.type));
  for (let k = 0, left = [...trs]; k < (DEN_REWARDS.trs[s] ?? 0) && trs.length; k++) {
    if (!left.length) left = [...trs];
    const tr = pickOf(left, `${seed}:tr${k ? k : ''}`);
    left = left.filter(m => m !== tr);
    add(tr.id, 1);
  }
  if (roll(`${seed}:bottlecap`) * 100 < (DEN_REWARDS.bottleCap[s] ?? 0)) add('bottlecap', 1);
  if (s >= DEN_REWARDS.rareCandy.from && roll(`${seed}:rarecandy`) * 100 < chance(DEN_REWARDS.rareCandy.percent)) add('rarecandy', 1);
  for (let k = 0; k < DEN_REWARDS.berries.count; k++) if (roll(`${seed}:berry${k}`) * 100 < chance(DEN_REWARDS.berries.percent)) add(pickOf(DEN_REWARDS.berries.from, `${seed}:berryid${k}`), 1);
  if (roll(`${seed}:treasure`) * 100 < chance(DEN_REWARDS.treasures.percent[s])) add(pickOf(DEN_REWARDS.treasures.from, `${seed}:treasureid`), 1);
  return [...out];
}

export const denBalls = (bag, isBall) => Object.entries(bag ?? {}).filter(([id, n]) => n > 0 && isBall(id));

export function raidCatch(result, ball, rewards = []) {
  const won = result?.raid?.won && result.raid.catch;
  if (!won || !ball) return result;
  const { uid, species } = result.raid.catch;
  return { ...result, captured: { uid, species, ball, raid: true }, itemsUsed: [...(result.itemsUsed ?? []), { item: ball, raid: true }], raidRewards: rewards.map(([id, n]) => [id, n]) };
}
