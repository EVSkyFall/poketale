import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { rows, readSources as fishingSources, pokeapiSpecies } from './build-fishing.mjs';
import { englishID } from './sources.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
export const OUT = 'data/encounters.json';
const SRC = game => `data/sources/encounters-${game}`;

const PKHEX_COMMIT = '6c9583883c7551ac74a4b74180cead249d4277b8';
const PKHEX = `https://raw.githubusercontent.com/kwsch/PKHeX/${PKHEX_COMMIT}/PKHeX.Core/Resources`;
/** The same PokeAPI commit as data/sources/zone and data/sources/fishing */
const POKEAPI_COMMIT = '2bf639e5572812a67d2b94903fdcb9d095f5aeb2';
const POKEAPI = `https://raw.githubusercontent.com/PokeAPI/pokeapi/${POKEAPI_COMMIT}/data/v2/csv`;

export const ORAS_SLOTS = Object.freeze([
  ['grass', 12, [10, 10, 10, 10, 10, 10, 10, 10, 10, 5, 4, 1]],
  ['tall-grass', 12, [10, 10, 10, 10, 10, 10, 10, 10, 10, 5, 4, 1]],
  ['dexnav', 3, null],
  ['surf', 5, [50, 30, 15, 4, 1]],
  ['old-rod', 3, [60, 35, 5]],
  ['good-rod', 3, [60, 35, 5]],
  ['super-rod', 3, [60, 35, 5]],
]);

export const ORAS_UNDERWATER = Object.freeze([216, 250, 254, 258, 260, 262]);
const ORAS_STANDARD = 0;

const BDSP_TYPES = Object.freeze({ 1: 'grass', 2: 'surf', 3: 'old-rod', 4: 'good-rod', 5: 'super-rod' });

const LGPE_METHODS = Object.freeze({ 38: 'overworld', 39: 'overworld-water', 40: 'overworld-flying', 41: 'overworld-special', 42: 'overworld-flying-special',
  43: 'overworld-water-special' });

export const SV_TIMES = Object.freeze(['day', 'night', 'evening', 'morning']); // bit 0 lunchtime mark, 1 sleepy time, 2 dusk, 3 dawn
const SV_WEATHERS = Object.freeze(['normal', 'overcast', 'raining', 'thunderstorm', 'mist', 'snowing', 'snowstorm', 'sandstorm']);

const SV_PARTS = Object.freeze({ kitakami: [132, 171], blueberry: [172, 199] });

/** The parts (methods) of a place, in this order */
export const PARTS = Object.freeze(['land', 'underwater', 'dexnav', 'surf', 'old-rod', 'good-rod', 'super-rod', 'flying', 'rare', 'rare-flying',
  'rare-water', 'wild', 'alpha']);

export const GAMES = Object.freeze({
  oras: { std: 'oras', gen: 6, region: 'hoenn', name: 'Omega Ruby / Alpha Sapphire', rates: 'percent (the game\'s fixed slot rates; DexNav-only slots null)',
    pkhex: { or: 'legality/wild/Gen6/encounter_or.pkl', as: 'legality/wild/Gen6/encounter_as.pkl' }, names: ['fishing', 'pkhex/text_xy_00000'] },
  lgpe: { std: 'lgpe', gen: 7, region: 'kanto', name: 'Let\'s Go, Pikachu! / Let\'s Go, Eevee!', rates: 'none (PokeAPI rarity 100 on every row)',
    pokeapi: [31, 32], names: ['encounters-lgpe', 'text_gg_00000'], pkhexText: 'text/locations/gen7/text_gg_00000' },
  bdsp: { std: 'bdsp', gen: 8, region: 'sinnoh', name: 'Brilliant Diamond / Shining Pearl', rates: 'none (PKHeX merges the slots)',
    pkhex: { bd: 'legality/wild/Gen8/encounter_bd.pkl', sp: 'legality/wild/Gen8/encounter_sp.pkl' }, names: ['encounters-bdsp', 'text_bdsp_00000'],
    pkhexText: 'text/locations/gen8b/text_bdsp_00000' },
  sv: { std: 'sv', gen: 9, region: 'paldea', name: 'Scarlet / Violet + The Teal Mask + The Indigo Disk', rates: 'none (the game\'s biome weights are not in the source)',
    pkhex: { sv: 'legality/wild/Gen9/encounter_wild_paldea.pkl' }, names: ['fishing', 'pkhex/text_sv_00000'] },
  za: { std: 'za', gen: 9, region: 'kalos', name: 'Legends: Z-A', rates: 'none (spawn points, no rate in the source)',
    pkhex: { za: 'legality/wild/Gen9/encounter_za.pkl' }, names: ['encounters-za', 'text_za_00000'], pkhexText: 'text/locations/gen9a/text_za_00000' },
});

const sha = text => createHash('sha256').update(typeof text === 'string' ? text.replace(/\r\n/g, '\n') : text).digest('hex');
const unrows = list => (list.length ? `${Object.keys(list[0]).join(',')}\n${list.map(r => Object.values(r).join(',')).join('\n')}\n` : '');

async function get(url, binary = false) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return binary ? Buffer.from(await response.arrayBuffer()) : (await response.text()).replace(/\r\n/g, '\n');
}

export function binLinker(buf) {
  const count = buf.readUInt16LE(2);
  return Array.from({ length: count }, (_, i) => buf.subarray(buf.readInt32LE(4 + 4 * i), buf.readInt32LE(8 + 4 * i)));
}
/** The same with 16-bit offsets (Legends: Z-A) */
export function binLinker16(buf) {
  const count = buf.readUInt16LE(2);
  return Array.from({ length: count }, (_, i) => buf.subarray(buf.readUInt16LE(4 + 2 * i), buf.readUInt16LE(6 + 2 * i)));
}
const slots = (body, size) => Array.from({ length: Math.floor(body.length / size) }, (_, i) => body.subarray(i * size, (i + 1) * size));
/** Gen 6 / 8b slot: species in the low 10 bits, form in the high 5 */
const speciesForm = word => [word & 0x3ff, word >> 11];

function mergeVersions(byVersion, key) {
  const out = new Map();
  for (const [version, list] of Object.entries(byVersion)) for (const r of list) {
    const k = key(r);
    if (out.has(k)) { if (!out.get(k).versions.split('|').includes(version)) out.get(k).versions += `|${version}`; }
    else out.set(k, { ...r, versions: version });
  }
  return [...out.values()];
}

export function decodeOras(files) {
  const byVersion = {};
  for (const [version, buf] of Object.entries(files)) {
    byVersion[version] = [];
    binLinker(buf).forEach((area, index) => {
      if (area[2] !== ORAS_STANDARD) return;
      const location = area.readUInt16LE(0);
      slots(area.subarray(4), 4).forEach((s, slot) => {
        const [species, form] = speciesForm(s.readUInt16LE(0));
        if (species) byVersion[version].push({ location, area: index, slot, species, form, min: s[2], max: s[3] });
      });
    });
  }
  return mergeVersions(byVersion, r => `${r.area}|${r.slot}|${r.species}|${r.form}|${r.min}|${r.max}`);
}

function decodeBdsp(files) {
  const byVersion = {};
  for (const [version, buf] of Object.entries(files)) {
    byVersion[version] = [];
    binLinker(buf).forEach((area, index) => {
      if (!BDSP_TYPES[area[2]]) return;
      const location = area.readUInt16LE(0);
      for (const s of slots(area.subarray(4), 4)) {
        const [species, form] = speciesForm(s.readUInt16LE(0));
        if (species) byVersion[version].push({ location, area: index, type: area[2], species, form, min: s[2], max: s[3] });
      }
    });
  }
  return mergeVersions(byVersion, r => `${r.area}|${r.type}|${r.species}|${r.form}|${r.min}|${r.max}`);
}

export function decodeSv(files) {
  const out = [];
  binLinker(files.sv).forEach((area, index) => {
    if (area[2] !== 0) return;
    for (const s of slots(area.subarray(4), 8)) out.push({ location: area[0], area: index, species: s.readUInt16LE(0), form: s[2], gender: s[3], min: s[4], max: s[5], time: s[6], weather: s[7] });
  });
  return out;
}

export function decodeZa(files) {
  const out = [];
  binLinker16(files.za).forEach((area, index) => {
    for (const s of slots(area.subarray(4), 8)) out.push({ location: area.readUInt16LE(0), area: index, species: s.readUInt16LE(0), form: s[2], gender: s[3], min: s[4], max: s[5], alpha: s[6], shiny: s[7] });
  });
  return out;
}
const DECODE = { oras: decodeOras, bdsp: decodeBdsp, sv: decodeSv, za: decodeZa };

async function fetchSources() {
  const fishing = fishingSources();
  for (const [game, g] of Object.entries(GAMES)) {
    const dir = SRC(game);
    mkdirSync(resolve(root, dir), { recursive: true });
    const files = {}, derived = {};
    if (g.pkhex) {
      const bins = {};
      for (const [version, path] of Object.entries(g.pkhex)) bins[version] = await get(`${PKHEX}/${path}`, true);
      files['slots.csv'] = unrows(DECODE[game](bins));
      derived['slots.csv'] = { from: Object.values(g.pkhex), sha256_of_source: Object.fromEntries(Object.entries(g.pkhex).map(([v, p]) => [p, sha(bins[v])])),
        rule: `PKHeX BinLinker 묶음을 tools/build-encounters.mjs (decode${game[0].toUpperCase()}${game.slice(1)}) 로 풀어 칸 값 그대로 CSV 로 (${{
          oras: '표준 지역(41칸)만 - 무리·바위깨기 뺌, 빈 칸(종 0) 뺌, 두 판에 같은 줄은 versions "or|as" 한 줄',
          bdsp: '풀숲·파도타기·낚싯대 셋만 - 바위깨기·꿀나무 뺌, 두 판에 같은 줄은 versions "bd|sp" 한 줄',
          sv: '자기 지역 줄만 (CrossFrom 0) - 이웃 지역에서 넘어오는 줄 뺌',
          za: '모든 줄 (와일드존·거리), 이차원(DLC) 파일은 받지 않음',
        }[game]})` };
    }
    if (g.pokeapi) {
      const versions = new Set(g.pokeapi.map(String));
      const methodOf = new Map(rows(fishing['encounter_slots.csv']).map(r => [r.id, r.encounter_method_id]));
      const encounters = await get(`${POKEAPI}/encounters.csv`);
      const kept = rows(encounters).filter(r => versions.has(r.version_id) && Object.hasOwn(LGPE_METHODS, methodOf.get(r.encounter_slot_id)));
      files[`encounters.${game}.csv`] = unrows(kept);
      derived[`encounters.${game}.csv`] = { from: 'encounters.csv', sha256_of_source: sha(encounters),
        rule: `version_id 가 ${[...versions].join('·')} 이고 encounter_slot 의 방법이 필드(${Object.entries(LGPE_METHODS).map(([id, name]) => `${name} ${id}`).join(', ')})인 줄만. 줄 내용은 그대로` };
      const ids = new Set(kept.map(r => r.id));
      const conditions = await get(`${POKEAPI}/encounter_condition_value_map.csv`);
      files[`encounter_condition_value_map.${game}.csv`] = unrows(rows(conditions).filter(r => ids.has(r.encounter_id)));
      derived[`encounter_condition_value_map.${game}.csv`] = { from: 'encounter_condition_value_map.csv', sha256_of_source: sha(conditions),
        rule: `encounters.${game}.csv 에 있는 encounter_id 의 줄만. 줄 내용은 그대로` };
    }
    if (g.pkhexText) for (const lang of ['en', 'ko']) files[`${g.pkhexText.split('/').pop()}_${lang}.txt`] = await get(`${PKHEX}/${g.pkhexText}_${lang}.txt`);
    for (const [file, text] of Object.entries(files)) writeFileSync(resolve(root, dir, file), text);
    const source = {
      game: `${g.name} (story/machine-standards.mjs ${g.std})`,
      ...(g.pkhex || g.pkhexText ? { pkhex: { repository: 'https://github.com/kwsch/PKHeX', commit: PKHEX_COMMIT, path: 'PKHeX.Core/Resources',
        license: 'GPL-3.0 (PKHeX 저장소) - 우리 AGPL-3.0 와 함께 쓸 수 있음. 게임에서 뽑은 만남 표·장소 이름 글만 쓰고 PKHeX 코드는 쓰지 않음 (풀기는 tools/build-encounters.mjs)' } } : {}),
      ...(g.pokeapi ? { pokeapi: { repository: 'https://github.com/PokeAPI/pokeapi', commit: POKEAPI_COMMIT, path: 'data/v2/csv', license: 'BSD-3-Clause - data/sources/pokeapi/LICENSE.md' } } : {}),
      shared: g.names[0] === 'fishing' || g.pokeapi ? '장소 이름 글이나 PokeAPI encounter_slots·location_areas·locations·encounter_condition_values·location_names.en 는 낚시 원본(data/sources/fishing, 같은 커밋)을 같이 씀' : undefined,
      files: Object.keys(files),
      sha256: Object.fromEntries(Object.entries(files).map(([file, text]) => [file, sha(text)])),
      derived,
      normalization: 'UTF-8, CRLF normalized to LF before hashing',
    };
    writeFileSync(resolve(root, dir, 'source.json'), `${JSON.stringify(source, null, 2)}\n`);
  }
}

export function readSources() {
  const out = { fishing: fishingSources() };
  for (const game of Object.keys(GAMES)) {
    const source = JSON.parse(readFileSync(resolve(root, SRC(game), 'source.json'), 'utf8'));
    out[game] = Object.fromEntries(source.files.map(file => {
      const text = readFileSync(resolve(root, SRC(game), file), 'utf8');
      if (sha(text) !== source.sha256[file]) throw new Error(`만남 원본 체크섬 불일치: encounters-${game}/${file}`);
      return [file, text];
    }));
  }
  return out;
}

const round1 = x => Math.round(10 * x) / 10;
const lines = text => text.replace(/^﻿/, '').split('\n');

function placeNames(sources, game) {
  const [dir, base] = GAMES[game].names;
  const files = dir === 'fishing' ? sources.fishing : sources[game];
  const en = lines(files[`${base}_en.txt`]), ko = lines(files[`${base}_ko.txt`]);
  return id => ({ en: (en[id] ?? '').trim(), ko: (ko[id] ?? '').trim() });
}

const ANY_FORMS = new Set([30, 31]);

export function speciesOf(Dex) {
  const byNum = new Map();
  for (const s of Dex.species.all()) if (s.exists && s.num > 0 && !s.forme && s.isNonstandard !== 'CAP' && !byNum.has(s.num)) byNum.set(s.num, s);
  return (num, form) => {
    const base = byNum.get(num);
    if (!base) throw new Error(`종 번호 ${num}: Showdown 에 없음`);
    if (!form || ANY_FORMS.has(form) || !base.formeOrder) return base.id; // no form in Showdown: a hidden one (Scatterbug's and Spewpa's pattern)
    const name = base.formeOrder?.[form];
    const s = name ? Dex.species.get(name) : null;
    if (!s?.exists) throw new Error(`종 ${base.name} 폼 ${form}: Showdown formeOrder 에 없음`);
    return s.id;
  };
}

function partRows(tables) {
  const sums = new Map();
  for (const t of tables) {
    const total = t.every(r => r.rate !== null) ? t.reduce((sum, r) => sum + r.rate, 0) : null;
    for (const r of t) {
      const s = sums.get(r.species) ?? { share: 0, known: true, min: Infinity, max: -Infinity };
      if (total) s.share += (100 * r.rate) / total; else s.known = false;
      s.min = Math.min(s.min, r.min); s.max = Math.max(s.max, r.max);
      sums.set(r.species, s);
    }
  }
  return [...sums].map(([species, s]) => [species, s.min, s.max, s.known ? round1(s.share / tables.length) : null])
    .sort((a, b) => (b[3] ?? 0) - (a[3] ?? 0) || a[0].localeCompare(b[0]));
}

const partsOf = byPart => Object.fromEntries(Object.entries(byPart).map(([part, tables]) => [part, partRows([...tables.values()])]));
const routeOf = en => /^(?:Sea )?Route (\d+)$/.exec(en)?.[1];

function placeBook() {
  const book = new Map();
  return {
    at(key, head) {
      if (!book.has(key)) book.set(key, { ...head, ids: [], byPart: {}, raw: [], extra: {} });
      return book.get(key);
    },
    table(place, id, part, key, row) {
      if (!place.ids.includes(id)) place.ids.push(id);
      place.byPart[part] ??= new Map();
      if (!place.byPart[part].has(key)) place.byPart[part].set(key, []);
      place.byPart[part].get(key).push(row);
    },
    list: () => [...book.values()].map(({ byPart, raw, extra, ...head }) => ({ ...head, ...(routeOf(head.en) ? { route: Number(routeOf(head.en)) } : {}),
      ...partsOf(Object.fromEntries(PARTS.filter(part => byPart[part]).map(part => [part, byPart[part]]))), ...extra,
      ...(raw.length ? { raw } : {}) })),
  };
}
/** Raw rows once (the same values from two areas or versions) */
const pushOnce = (list, row) => { if (!list.some(r => r.join() === row.join())) list.push(row); };

function buildOras(sources, species) {
  const names = placeNames(sources, 'oras');
  const ranges = [];
  let at = 0;
  for (const [part, count, rates] of ORAS_SLOTS) { ranges.push({ part, from: at, to: at + count, rates }); at += count; }
  const partOf = slot => ranges.find(r => slot >= r.from && slot < r.to);
  const all = rows(sources.oras['slots.csv']);
  const notGrassOnly = new Set(all.filter(r => Number(r.slot) >= ORAS_SLOTS[0][1]).map(r => r.area));
  const book = placeBook();
  for (const r of all) {
    const location = Number(r.location), slot = Number(r.slot), range = partOf(slot);
    if (!range) throw new Error(`ORAS 칸 ${slot}: 41칸 밖`);
    const name = names(location), place = book.at(name.en, name);
    const rate = range.rates ? range.rates[slot - range.from] : null;
    const part = range.part === 'tall-grass' ? 'land' : range.part !== 'grass' ? range.part : ORAS_UNDERWATER.includes(location) && !notGrassOnly.has(r.area) ? 'underwater' : 'land';
    const row = { species: species(Number(r.species), Number(r.form)), min: Number(r.min), max: Number(r.max), rate };
    for (const version of r.versions.split('|')) book.table(place, location, part, `${version}|${r.area}|${range.part}`, row);
    pushOnce(place.raw, [part === 'underwater' ? part : range.part, slot - range.from, row.species, row.min, row.max, rate, r.versions.includes('|') ? null : r.versions]);
  }
  return book.list();
}

function buildBdsp(sources, species) {
  const names = placeNames(sources, 'bdsp');
  const book = placeBook();
  for (const r of rows(sources.bdsp['slots.csv'])) {
    const location = Number(r.location), part = BDSP_TYPES[r.type] === 'grass' ? 'land' : BDSP_TYPES[r.type];
    const name = names(location), place = book.at(name.en, name);
    const row = { species: species(Number(r.species), Number(r.form)), min: Number(r.min), max: Number(r.max), rate: null };
    for (const version of r.versions.split('|')) book.table(place, location, part, `${version}|${r.area}`, row);
    if (!r.versions.includes('|')) pushOnce(place.raw, [part, row.species, row.min, row.max, r.versions]);
  }
  return book.list();
}

function buildLgpe(sources, Dex) {
  const files = { ...sources.fishing, ...sources.lgpe };
  const slotsById = new Map(rows(files['encounter_slots.csv']).map(r => [r.id, r]));
  const areas = new Map(rows(files['location_areas.csv']).map(r => [r.id, r]));
  const locations = new Map(rows(files['locations.csv']).map(r => [r.id, r]));
  const values = new Map(rows(files['encounter_condition_values.csv']).map(r => [r.id, r.identifier]));
  const english = new Map(rows(files['location_names.en.csv']).map(r => [r.location_id, r.name]));
  const conditionsOf = new Map();
  for (const r of rows(files['encounter_condition_value_map.lgpe.csv'])) {
    if (!conditionsOf.has(r.encounter_id)) conditionsOf.set(r.encounter_id, []);
    conditionsOf.get(r.encounter_id).push(values.get(r.encounter_condition_value_id));
  }
  const en = lines(files['text_gg_00000_en.txt']), ko = lines(files['text_gg_00000_ko.txt']);
  const koOf = new Map();
  en.forEach((name, i) => { const k = (ko[i] ?? '').trim(); if (name.trim() && k && !koOf.has(englishID(name))) koOf.set(englishID(name), k); });
  const PART = { overworld: 'land', 'overworld-water': 'surf', 'overworld-flying': 'flying', 'overworld-special': 'rare', 'overworld-flying-special': 'rare-flying',
    'overworld-water-special': 'rare-water' };
  const VERSION = { 31: 'pikachu', 32: 'eevee' };
  const showdown = pokeapiSpecies(Dex);
  const book = placeBook();
  const seen = new Map(); // place|part|species|min|max|conditions -> the raw row and its versions
  for (const r of rows(files['encounters.lgpe.csv'])) {
    const part = PART[LGPE_METHODS[slotsById.get(r.encounter_slot_id).encounter_method_id]];
    const location = locations.get(areas.get(r.location_area_id).location_id);
    const name = english.get(location.id) ?? location.identifier;
    // a Sea Route is the plain Route of the Let's Go text (as data/zone.json)
    const ko = koOf.get(englishID(name)) ?? koOf.get(englishID(name.replace(/^Sea Route/, 'Route').replace(/^Kanto /, ''))) ?? '';
    const place = book.at(location.identifier, { en: name, ko, pokeapi: location.identifier });
    const row = { species: showdown(r.pokemon_id), min: Number(r.min_level), max: Number(r.max_level), rate: null };
    book.table(place, Number(location.id), part, `${r.version_id}|${r.location_area_id}`, row);
    const conditions = (conditionsOf.get(r.id) ?? []).join('+') || null;
    const key = [location.id, part, row.species, row.min, row.max, conditions].join('|');
    if (!seen.has(key)) seen.set(key, { place, raw: [part, row.species, row.min, row.max, conditions], versions: new Set() });
    seen.get(key).versions.add(VERSION[r.version_id]);
  }
  for (const { place, raw, versions } of seen.values()) if (raw[4] || versions.size === 1) place.raw.push([...raw, versions.size === 1 ? [...versions][0] : null]);
  return book.list();
}

function buildSv(sources, species) {
  const names = placeNames(sources, 'sv');
  const by = ['morning', 'day', 'evening', 'night'];
  const partOf = id => Object.entries(SV_PARTS).find(([, [from, to]]) => id >= from && id <= to)?.[0] ?? 'paldea';
  const book = placeBook();
  for (const r of rows(sources.sv['slots.csv'])) {
    const location = Number(r.location), part = partOf(location);
    const name = names(location), place = book.at(`${part}|${name.en}`, { ...name, part, region: part === 'kitakami' ? 'kitakami' : 'paldea' });
    if (!place.ids.includes(location)) place.ids.push(location);
    const id = species(Number(r.species), Number(r.form));
    place.extra.times ??= new Map();
    const s = place.extra.times.get(id) ?? { min: Infinity, max: -Infinity, times: new Set() };
    s.min = Math.min(s.min, Number(r.min)); s.max = Math.max(s.max, Number(r.max));
    SV_TIMES.forEach((t, bit) => { if (!(Number(r.time) & (1 << bit))) s.times.add(t); });
    place.extra.times.set(id, s);
    const same = place.raw.find(x => x[0] === id && x[3] === Number(r.time) && x[4] === Number(r.weather));
    if (same) { same[1] = Math.min(same[1], Number(r.min)); same[2] = Math.max(same[2], Number(r.max)); }
    else place.raw.push([id, Number(r.min), Number(r.max), Number(r.time), Number(r.weather)]);
  }
  return book.list().map(({ times, raw, ...head }) => {
    const list = [...times].sort(([a], [b]) => a.localeCompare(b));
    const wild = list.every(([, s]) => s.times.size === by.length) ? list.map(([s, r]) => [s, r.min, r.max, null])
      : { by, rows: list.map(([s, r]) => [s, r.min, r.max, by.map(t => (r.times.has(t) ? null : 0))]) };
    return { ...head, wild, raw };
  });
}

function buildZa(sources, species) {
  const names = placeNames(sources, 'za');
  const book = placeBook();
  for (const r of rows(sources.za['slots.csv'])) {
    const location = Number(r.location);
    const name = names(location), place = book.at(name.en, name);
    const row = { species: species(Number(r.species), Number(r.form)), min: Number(r.min), max: Number(r.max), rate: null };
    book.table(place, location, r.alpha === '1' ? 'alpha' : 'wild', r.area, row);
    pushOnce(place.raw, [row.species, row.min, row.max, Number(r.alpha), Number(r.gender), Number(r.shiny)]);
  }
  return book.list();
}

export function buildEncounters(sources, Dex) {
  const species = speciesOf(Dex);
  const games = {
    oras: buildOras(sources, species),
    lgpe: buildLgpe(sources, Dex),
    bdsp: buildBdsp(sources, species),
    sv: buildSv(sources, species),
    za: buildZa(sources, species),
  };
  // one species list, rows by index (as data/zone.json)
  const all = new Set();
  const listOf = part => (Array.isArray(part) ? part : part.rows);
  for (const places of Object.values(games)) for (const p of places) {
    for (const part of PARTS) if (p[part]) for (const [s] of listOf(p[part])) all.add(s);
  }
  const list = [...all].sort();
  const index = new Map(list.map((s, i) => [s, i]));
  const pack = part => (Array.isArray(part) ? part.map(([s, ...rest]) => [index.get(s), ...rest]) : { by: part.by, rows: part.rows.map(([s, ...rest]) => [index.get(s), ...rest]) });
  const rawSpecies = { oras: 2, lgpe: 1, bdsp: 1, sv: 0, za: 0 }; // the species' place in a raw row
  return {
    source: `PKHeX ${PKHEX_COMMIT.slice(0, 12)} legality/wild (ORAS·BDSP·SV·Z-A) + PokeAPI ${POKEAPI_COMMIT.slice(0, 12)} encounters (레츠고) + PKHeX 장소 이름 글 (tools/build-encounters.mjs)`,
    note: '게임마다의 야생 만남 표 (0.1.1 - 제품은 읽지 않음, tools/build-zone.mjs 가 data/zone.json 에 넣음). row = [species 번호, 최저 레벨, 최고 레벨, 그 장소·방법에서 차지한 몫 % 또는 null (원본에 비율 없음)]. '
      + 'games.<게임> = { std (story/machine-standards.mjs), gen, region, rates (비율이 어떻게 나오는지), places }. place = { id (PKHeX 장소 번호, 레츠고는 PokeAPI 장소 이름), en, ko, route, 방법별 줄, raw }. '
      + '방법: land(풀숲·동굴·땅) surf(파도타기) old-rod·good-rod·super-rod(낚싯대) tall-grass(ORAS 긴 풀) dexnav(ORAS 도감내비만, 비율 null) flying·rare·rare-flying·rare-water(레츠고 하늘·드문 출현) '
      + 'wild(SV·Z-A - 땅·물 구분 없는 필드 출현) alpha(Z-A 오야붕). SV wild 는 시간대가 다르면 { by: [morning, day, evening, night], rows: [[종, 최저, 최고, [시간대마다 null=나옴 / 0=안 나옴]]] }. '
      + 'raw = 원본 값 그대로 (게임마다 칸 순서는 tools/build-encounters.mjs 각 build 함수 주석) - 종은 species 번호. tools/build-encounters.mjs 로 만든다 (손으로 고치지 않는다)',
    species: list,
    games: Object.fromEntries(Object.entries(games).map(([game, places]) => {
      const g = GAMES[game];
      return [game, { std: g.std, gen: g.gen, region: g.region, name: g.name, rates: g.rates,
        places: places.map(p => {
          const out = { ...p };
          for (const part of PARTS) if (out[part]) out[part] = pack(out[part]);
          if (p.raw) out.raw = p.raw.map(r => r.map((v, i) => (i === rawSpecies[game] ? index.get(v) : v)));
          return out;
        }) }];
    })),
  };
}

/** One line per place (a short diff when the sources change) */
export const serialize = table => `{"source":${JSON.stringify(table.source)},"note":${JSON.stringify(table.note)},\n"species":${JSON.stringify(table.species)},\n"games":{\n`
  + Object.entries(table.games).map(([game, { places, ...rest }]) => `${JSON.stringify(game)}:{${Object.entries(rest).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',')},"places":[\n`
    + places.map(p => JSON.stringify(p)).join(',\n') + '\n]}').join(',\n') + '\n}}\n';

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (process.argv.includes('--fetch')) await fetchSources();
  const { Dex } = require(resolve(root, 'vendor/pokemon-showdown/dist/sim/index.js'));
  const table = buildEncounters(readSources(), Dex);
  const text = serialize(table);
  writeFileSync(resolve(root, OUT), text);
  const counts = Object.entries(table.games).map(([game, { places }]) => `${game} ${places.length}곳`).join(', ');
  console.log(`${OUT}: ${(text.length / 1024).toFixed(1)}KB, 종 ${table.species.length} — ${counts}`);
}
