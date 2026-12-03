import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { OUTSIDE_ITEMS } from '../story/items.mjs';
import { FIELD_ITEMS, BAG_ITEMS, onNoPokemon } from '../engine/bag.mjs';
import { learnGens, learnKey, MACHINE_STANDARDS, isMachineId } from '../story/machine-standards.mjs';
import { usable } from '../engine/usable.mjs';
import { csv, englishID, toID, machineTables, fetchMachines } from './sources.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
if (process.argv.includes('--fetch')) console.log('data/sources/pokeapi-machines:', await fetchMachines());
const require = createRequire(import.meta.url);
const { Dex } = require(resolve(root, 'vendor/pokemon-showdown/dist/sim'));

const COMPOSED = {
  linkingcord: '통신교환으로 진화하는 포켓몬에게 쓰면 진화하게 하는 신기한 끈.',
  gimmighoulcoin: '모으령이 모으는 금색 코인. 많이 모으면 좋은 일이 생길지도 모른다.',

  teraorb: '포켓몬을 테라스탈시킬 수 있는 신비한 오브. 가지고 있으면 배틀에서 내 포켓몬을 테라스탈시킬 수 있다.',

  healthmochi: '포켓몬에게 사용하는 떡. 포켓몬 1마리의 HP 기초 포인트를 올린다.',
  musclemochi: '포켓몬에게 사용하는 떡. 포켓몬 1마리의 공격 기초 포인트를 올린다.',
  resistmochi: '포켓몬에게 사용하는 떡. 포켓몬 1마리의 방어 기초 포인트를 올린다.',
  geniusmochi: '포켓몬에게 사용하는 떡. 포켓몬 1마리의 특수공격 기초 포인트를 올린다.',
  clevermochi: '포켓몬에게 사용하는 떡. 포켓몬 1마리의 특수방어 기초 포인트를 올린다.',
  swiftmochi: '포켓몬에게 사용하는 떡. 포켓몬 1마리의 스피드 기초 포인트를 올린다.',
  freshstartmochi: '포켓몬에게 사용하는 떡. 포켓몬 1마리의 기초 포인트를 모두 0으로 되돌린다.',

  ...Object.fromEntries(Object.entries({ normal: '노말', fire: '불꽃', water: '물', electric: '전기', grass: '풀', ice: '얼음', fighting: '격투', poison: '독',
    ground: '땅', flying: '비행', psychic: '에스퍼', bug: '벌레', rock: '바위', ghost: '고스트', dragon: '드래곤', dark: '악', steel: '강철', fairy: '페어리',
    stellar: '스텔라' }).map(([type, ko]) => [`${type}terashard`, `테라스탈 에너지가 굳은 결정 조각. 50개를 모으면 포켓몬의 테라 타입을 ${ko} 타입으로 바꿀 수 있다.`])),
};
// Written where the games have no text of their own (data/sources/items-written.json: { ko: { id: text }, en: { id: text } })
let WRITTEN = { ko: {}, en: {} };
try {
  const read = JSON.parse(readFileSync(resolve(root, 'data/sources/items-written.json'), 'utf8'));
  WRITTEN = { ko: read?.ko ?? {}, en: read?.en ?? {} };
} catch (error) {
  console.warn(`data/sources/items-written.json 을 읽지 못해 지은 설명 없이 만듭니다: ${error.message}`);
}
// Line breaks stand for spaces between words (wrapped to the game window width)
const clean = text => text.replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
const written = (lang, id) => (Object.hasOwn(WRITTEN[lang], id) && typeof WRITTEN[lang][id] === 'string' ? clean(WRITTEN[lang][id]) : undefined);
// Some rows are only a placeholder ("- - -")
const placeholder = text => !/[\p{L}\p{N}]/u.test(String(text ?? ''));
const latestFlavor = file => {
  const rows = new Map();
  for (const r of csv(file)) {
    if (placeholder(r.flavor_text)) continue;
    const old = rows.get(r.item_id);
    if (!old || Number(r.version_group_id) > Number(old.version_group_id)) rows.set(r.item_id, r);
  }
  return rows;
};
const flavor = latestFlavor('item_flavor_text.ko.csv');
const flavorEn = latestFlavor('item_flavor_text.en.csv');
const listed = (map, key, value) => (map.get(key) ?? map.set(key, []).get(key)).push(value);
// PokeAPI rows by identifier, then by English name (one name or identifier can have several rows: Legends Arceus balls, Z-Crystals' bag copies)
const ownRows = new Map();
for (const r of csv('items.csv')) listed(ownRows, toID(r.identifier.replace(/--held$/, '')), r.id);
const english = new Map();
for (const r of csv('item_names.csv')) if (r.local_language_id === '9') listed(english, englishID(r.name), r.item_id);
const text = {};

const officialBag = Object.fromEntries(Object.entries(BAG_ITEMS).filter(([, item]) => onNoPokemon(item) || item.reusable));
const items = { ...FIELD_ITEMS, ...OUTSIDE_ITEMS, ...officialBag };
// Every other named item a Bag can hold (held items, balls, evolution items): text when the games or WRITTEN have one
const named = Object.fromEntries(Object.entries(JSON.parse(readFileSync(resolve(root, 'data/names/items.json'), 'utf8')))
  .filter(([id, row]) => !Object.hasOwn(items, id) && !isMachineId(id) && row.en && usable(Dex.items.get(id)))
  .map(([id, row]) => [id, { name: row.en }]));

const ROW_OF = { meteorite: '537',

  dnasplicers: '671', nsolarizer: '989', nlunarizer: '990', reinsofunity: '1641',
  // The ferry ticket of no one region, and the Silph Co. Card Key (a story can be set anywhere)
  ssticket: '933', cardkey: '1023' };
function rowOf(id, item, rows) {
  if (Object.hasOwn(ROW_OF, id) && rows.has(ROW_OF[id])) return rows.get(ROW_OF[id]);
  const found = [...ownRows.get(id) ?? [], ...english.get(englishID(item.name)) ?? []].find(row => rows.has(row));
  return found && rows.get(found);
}
for (const [id, item] of Object.entries(items)) {
  const row = rowOf(id, item, flavor);
  const line = row ? clean(row.flavor_text) : COMPOSED[id] ?? written('ko', id);
  if (!line) throw new Error(`설명이 없습니다: ${id} (${item.name}) — COMPOSED 나 data/sources/items-written.json 에 더하세요`);
  if (row && COMPOSED[id]) throw new Error(`본가 문구가 생겼습니다: ${id} — COMPOSED 에서 빼세요`);
  text[id] = line;
}

const textEn = {};
const noEnglish = [];
for (const [id, item] of Object.entries(items)) {
  const row = rowOf(id, item, flavorEn);
  if (row) { textEn[id] = clean(row.flavor_text); continue; }
  if (written('en', id)) { textEn[id] = written('en', id); continue; }
  if (Object.hasOwn(officialBag, id)) throw new Error(`영어 설명이 없습니다: ${id} (${item.name})`);
  noEnglish.push(id);
}
const unnamed = { ko: [], en: [] };
for (const [lang, rows, table] of [['ko', flavor, text], ['en', flavorEn, textEn]]) for (const [id, item] of Object.entries(named)) {
  const row = rowOf(id, item, rows);
  const line = row ? clean(row.flavor_text) : written(lang, id);
  if (line) table[id] = line;
  else unnamed[lang].push(id);
}
// Written text the games have since given text of their own (theirs is used)
const byLang = { ko: text, en: textEn };
const writtenUnused = ['ko', 'en'].flatMap(lang => Object.keys(WRITTEN[lang]).filter(id => byLang[lang][id] !== written(lang, id)).map(id => `${lang}:${id}`));

const HELD_ROWS = { expshare: '193' };

const COMPOSED_HELD = { ko: { expshare: '지니게 하면 배틀에 나가지 않아도 배틀에서 얻은 경험치를 나눠 받는다.' } };
const textHeld = { ko: {}, en: {} };
for (const r of csv('item_flavor_text.gen2-5.csv')) {
  const id = Object.keys(HELD_ROWS).find(key => HELD_ROWS[key] === r.item_id);
  const lang = { 3: 'ko', 9: 'en' }[r.language_id];
  if (!id || !lang) throw new Error(`2~5세대 설명 표에 모르는 줄: ${r.item_id} ${r.language_id}`);
  const old = textHeld[lang][id];
  if (!old || Number(r.version_group_id) > old.vg) textHeld[lang][id] = { vg: Number(r.version_group_id), text: clean(r.flavor_text) };
}
for (const lang of Object.keys(textHeld)) textHeld[lang] = Object.fromEntries(Object.entries(textHeld[lang]).map(([id, { text }]) => [id, text]));
for (const [lang, table] of Object.entries(COMPOSED_HELD)) for (const [id, text] of Object.entries(table)) {
  if (textHeld[lang][id]) throw new Error(`2~5세대 원작 설명이 있는데 지은 글이 있습니다: ${lang} ${id}`);
  textHeld[lang][id] = text;
}
if (!textHeld.en.expshare || !textHeld.ko.expshare) throw new Error('학습장치의 2~5세대 설명이 없습니다');

const OldDex = Dex.mod('gen2');

function learnsetOf(species, GameDex = Dex) {
  const base = GameDex.species.getLearnsetData(species.id).learnset, old = OldDex.species.getLearnsetData(species.id)?.learnset;
  if (!base && !old) return null;
  const merged = {};
  for (const [move, sources] of Object.entries(base ?? {})) merged[move] = sources.filter(s => Number(s[0]) >= 3);
  for (const [move, sources] of Object.entries(old ?? {})) (merged[move] ??= []).push(...sources.filter(s => Number(s[0]) <= 2));
  return merged;
}
/** Generation of a machine source ('8M' -> 8), else null */
const machineGen = source => { const m = /^(\d)M/.exec(source); return m ? Number(m[1]) : null; };
/** Moves a learnset has from a machine of one of these generations */
const machineMoves = (learnset, gens) => Object.entries(learnset).filter(([, sources]) => sources.some(s => gens.includes(machineGen(s)))).map(([move]) => move);

const otherGens = gens => Array.from({ length: 9 }, (_, i) => i + 1).filter(g => !gens.includes(g)).sort((a, b) => Math.abs(a - gens[0]) - Math.abs(b - gens[0]) || b - a);

function formeChain(species) {
  const chain = [], seen = new Set();
  for (let s = species; s.exists && !seen.has(s.id); s = Dex.species.get(s.changesFrom || s.baseSpecies)) seen.add(s.id), chain.push(s);
  return chain;
}

const sameBattler = (s, parent) => !!parent && s.types.join('/') === parent.types.join('/') && STAT_IDS.every(stat => s.baseStats[stat] === parent.baseStats[stat]);
const STAT_IDS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

function machineMovesOf(species, gens, GameDex) {
  const chain = formeChain(species);
  const hasData = learnset => !!learnset && Object.values(learnset).some(sources => sources.some(src => machineGen(src) !== null));
  const nearest = (learnset, from) => {
    for (const g of otherGens(gens)) { const other = machineMoves(learnset, [g]); if (other.length) return { moves: other, own: false, from }; }
    return null;
  };
  let first = null;
  for (const [from, s] of chain.entries()) {
    const learnset = learnsetOf(s, GameDex);
    if (!hasData(learnset)) continue;
    first ??= { learnset, from };
    const moves = machineMoves(learnset, gens);
    if (moves.length) return { moves, own: true, from };
    if (!sameBattler(s, chain[from + 1])) return nearest(learnset, from);
  }
  return first && nearest(first.learnset, first.from);
}

const allSpecies = [...Dex.species.all()].filter(s => s.isNonstandard !== 'CAP' && s.isNonstandard !== 'Custom').sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
const tables = machineTables();

const groups = new Map();
for (const [std, list] of Object.entries(tables)) for (const { kind, move } of list) {
  const key = learnKey(kind, std), mod = MACHINE_STANDARDS[std].learnset;
  if (!groups.has(key)) groups.set(key, { gens: learnGens(kind, std), moves: [], stds: new Set(), GameDex: mod ? Dex.mod(mod) : Dex });
  const group = groups.get(key);
  group.stds.add(std);
  if (!group.moves.includes(move)) group.moves.push(move);
}
const learn = {}, report = [], learnedIn = new Map();

const SAME = '~';
const sameSet = (a, b) => !!a && !!b && a.size === b.size && [...a].every(move => b.has(move));
for (const [key, { gens, moves, stds, GameDex }] of groups) {
  const bits = new Map(), learned = new Map();
  let other = 0, alike = 0;
  for (const species of allSpecies) {
    const got = machineMovesOf(species, gens, GameDex);
    if (!got || got.from > 0) continue;
    if (!got.own) other++;
    learned.set(species.id, new Set(got.moves));
  }

  const tables = GameDex === Dex ? [] : [...groups].filter(([k, g]) => g.GameDex === Dex && gens.every(gen => g.gens.includes(gen))).map(([k]) => k);
  if (GameDex !== Dex && (!tables.length || tables.some(k => !learnedIn.has(k)))) throw new Error(`${key}: 세대 표 ${tables} 가 먼저 있어야 함`);
  const viaOf = keys => id => (keys.every(k => learnedIn.get(k).has(id))
    ? new Set(moves.filter(move => keys.some(k => learn[k].moves.includes(move) && learnedIn.get(k).get(id).has(move)))) : null);
  const own = set => new Set(moves.filter(move => set.has(move)));
  const alikeIn = keys => { const via = viaOf(keys); return [...learned].filter(([id, set]) => sameSet(via(id), own(set))).length; };
  const same = [...tables.map(k => [k]), ...(tables.length > 1 ? [tables] : [])].sort((a, b) => alikeIn(b) - alikeIn(a))[0] ?? [];
  const viaSame = viaOf(same);
  for (const [id, set] of learned) {
    if (same.length && sameSet(viaSame(id), own(set))) { bits.set(id, SAME); alike++; continue; }
    const row = new Uint8Array(Math.ceil(moves.length / 8));
    moves.forEach((move, i) => { if (set.has(move)) row[i >> 3] |= 1 << (i & 7); });
    bits.set(id, Buffer.from(row).toString('base64').replace(/=+$/, ''));
  }
  learnedIn.set(key, learned);
  let dropped = 0;
  for (const [id, code] of bits) {
    const species = Dex.species.get(id);
    const parent = Dex.toID(species.changesFrom || species.baseSpecies);
    if (parent === id || bits.get(parent) !== code) continue;
    if (code === SAME && !sameSet(viaSame(id), viaSame(parent))) continue;
    bits.delete(id); dropped++;
  }
  learn[key] = { moves, bits, ...(same.length ? { same } : {}) };
  report.push(`${/^\d/.test(key) ? `${key}세대` : key}(${[...stds].join('·')}) 기술 ${moves.length}개·호환 ${bits.size}종(다른 세대 표 ${other}, 뺀 폼 ${dropped}${same.length ? `, ${same.join('·')} 표와 같음 ${alike}` : ''})`);
}

const learnSpecies = [...new Set(Object.values(learn).flatMap(m => [...m.bits.keys()]))].sort();
const out = {
  _source: 'PokeAPI item_flavor_text(한국어·영어, 없는 도구는 data/sources/items-written.json)·machines(규격마다 한 게임 - story/machine-standards.mjs) @ 2bf639e5 (레츠고·BDSP·Z-A 는 @ de6760be - data/sources/pokeapi-machines), Showdown learnsets (레츠고·BDSP·Z-A 는 그 게임의 mod) (tools/build-items-outside.mjs). '
    + 'machines.<규격>.slots = [종류, 번호, 기술], learn.<세대>.rows[i] = learnSpecies[i] 가 배울 수 있는 learn.<세대>.moves 순서 비트(base64, 빈 값 = 바뀌기 전 폼을 따름). '
    + '자기 습득표가 있는 게임(레츠고·BDSP·Z-A)은 learn.<규격>, ~ = 그 종은 learn.<same> (그 세대 표 중 하나라도 배우면 배움)에서 찾음',
  text, textEn, textHeld, learnSpecies,
  machines: Object.fromEntries(Object.entries(tables).map(([std, list]) => [std, { slots: list.map(({ kind, number, move }) => [kind, number, move]) }])),
  learn: Object.fromEntries(Object.entries(learn).map(([key, m]) => [key, { moves: m.moves, ...(m.same ? { same: m.same } : {}), rows: learnSpecies.map(id => m.bits.get(id) ?? '') }])),
};
const json = JSON.stringify(out) + '\n';
writeFileSync(resolve(root, 'data/items-outside.json'), json);
console.log(`data/items-outside.json: 설명 ${Object.keys(text).length}개(지은 문구 ${Object.keys(COMPOSED).length}, items-written 한국어 ${Object.keys(WRITTEN.ko).length}·영어 ${Object.keys(WRITTEN.en).length}${writtenUnused.length ? `, 안 쓰인 글 ${writtenUnused.join(' ')}` : ''}), 설명 없는 도구 한국어 ${unnamed.ko.length}·영어 ${unnamed.en.length}${unnamed.ko.length + unnamed.en.length ? ` (${[...new Set([...unnamed.ko, ...unnamed.en])].join(' ')})` : ''}, 영어 공식 설명 ${Object.keys(textEn).length}개(없음 ${noEnglish.length}: ${noEnglish.join(' ')}), 2~5세대 설명 영어 ${Object.keys(textHeld.en).length}·한국어 ${Object.keys(textHeld.ko).length}, 디스크 ${report.join(', ')}, `
  + `${Buffer.byteLength(json)} bytes, gzip ${gzipSync(json, { level: 9 }).length} bytes`);
