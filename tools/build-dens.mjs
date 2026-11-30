import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { rows, pokeapiSpecies } from './build-fishing.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
export const OUT = 'data/dens.json';
const SRC = 'data/sources/dens';
const FISHING = 'data/sources/fishing';
const COMMIT = '2bf639e5572812a67d2b94903fdcb9d095f5aeb2';
const POKEAPI = `https://raw.githubusercontent.com/PokeAPI/pokeapi/${COMMIT}/data/v2/csv`;
const MAX_RAID = '61';

const VERSIONS = Object.freeze({ 33: null, 34: null, 35: 'armor', 50: 'armor', 36: 'crown', 51: 'crown' });
const RARITY = Object.freeze({ 'max-den-rarity-common': 'common', 'max-den-rarity-rare': 'rare' });
const STAR = /^max-den-rating-([1-5])-star$/;
/** the zone sources' record of the whole files' sha256 (the same commit) */
const zoneSource = () => JSON.parse(readFileSync(resolve(root, 'data/sources/zone/source.json'), 'utf8'));

const sha = text => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');
const unrows = list => (list.length ? `${Object.keys(list[0]).join(',')}\n${list.map(r => Object.values(r).join(',')).join('\n')}\n` : '');
const read = (dir, file) => readFileSync(resolve(root, dir, file), 'utf8').replace(/\r\n/g, '\n');

async function get(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return (await response.text()).replace(/\r\n/g, '\n');
}

async function keepSources(from) {
  const whole = file => (from ? Promise.resolve(readFileSync(resolve(from, file), 'utf8').replace(/\r\n/g, '\n')) : get(`${POKEAPI}/${file}`));
  const known = zoneSource().derived;
  const encounters = await whole('encounters.csv'), conditions = await whole('encounter_condition_value_map.csv');
  if (sha(encounters) !== known['encounters.zone.csv'].sha256_of_source) throw new Error('encounters.csv: 고정 커밋의 체크섬이 아님');
  if (sha(conditions) !== known['encounter_condition_value_map.zone.csv'].sha256_of_source) throw new Error('encounter_condition_value_map.csv: 고정 커밋의 체크섬이 아님');
  const methodOf = new Map(rows(read(FISHING, 'encounter_slots.csv')).map(r => [r.id, r.encounter_method_id]));
  const dens = rows(encounters).filter(r => methodOf.get(r.encounter_slot_id) === MAX_RAID);
  const ids = new Set(dens.map(r => r.id));
  const files = { 'encounters.dens.csv': unrows(dens), 'encounter_condition_value_map.dens.csv': unrows(rows(conditions).filter(r => ids.has(r.encounter_id))) };
  mkdirSync(resolve(root, SRC), { recursive: true });
  for (const [file, text] of Object.entries(files)) writeFileSync(resolve(root, SRC, file), text);
  const source = {
    pokeapi: { repository: 'https://github.com/PokeAPI/pokeapi', commit: COMMIT, path: 'data/v2/csv', license: 'BSD-3-Clause - data/sources/pokeapi/LICENSE.md' },
    shared: 'encounter_slots·location_areas·locations·encounter_condition_values 는 낚시 원본(data/sources/fishing, 같은 커밋)을, pokemon 표는 data/sources/pokeapi 를 같이 씀',
    files: Object.keys(files),
    sha256: Object.fromEntries(Object.entries(files).map(([file, text]) => [file, sha(text)])),
    derived: {
      'encounters.dens.csv': { from: 'encounters.csv', sha256_of_source: sha(encounters), rule: `encounter_slot 의 방법이 max-raid(${MAX_RAID})인 줄만. 줄 내용은 그대로` },
      'encounter_condition_value_map.dens.csv': { from: 'encounter_condition_value_map.csv', sha256_of_source: sha(conditions),
        rule: 'encounters.dens.csv 에 있는 encounter_id 의 줄만. 줄 내용은 그대로' },
    },
  };
  writeFileSync(resolve(root, SRC, 'source.json'), `${JSON.stringify(source, null, 2)}\n`);
}

export function readSources() {
  const source = JSON.parse(read(SRC, 'source.json'));
  return Object.fromEntries(source.files.map(file => {
    const text = read(SRC, file);
    if (sha(text) !== source.sha256[file]) throw new Error(`굴 원본 체크섬 불일치: ${file}`);
    return [file, text];
  }));
}

/** The dens table from the kept rows */
export function buildDens(files, Dex) {
  const areas = new Map(rows(read(FISHING, 'location_areas.csv')).map(r => [r.id, r]));
  const locations = new Map(rows(read(FISHING, 'locations.csv')).map(r => [r.id, r.identifier]));
  const values = new Map(rows(read(FISHING, 'encounter_condition_values.csv')).map(r => [r.id, r.identifier]));
  const conditions = new Map();
  for (const r of rows(files['encounter_condition_value_map.dens.csv'])) {
    if (!conditions.has(r.encounter_id)) conditions.set(r.encounter_id, []);
    conditions.get(r.encounter_id).push(values.get(r.encounter_condition_value_id));
  }
  const speciesOf = pokeapiSpecies(Dex);
  const zones = new Map();
  for (const r of rows(files['encounters.dens.csv'])) {
    const cond = conditions.get(r.id) ?? [];
    const rarity = cond.map(c => RARITY[c]).find(Boolean), star = cond.map(c => STAR.exec(c)?.[1]).find(Boolean);
    if (!rarity || !star || !Object.hasOwn(VERSIONS, r.version_id)) continue; // special dens, the Regigigas den
    const area = areas.get(r.location_area_id), place = locations.get(area.location_id);
    let zone = zones.get(place);
    if (!zone) zones.set(place, zone = { dens: new Set(), versions: new Set(), dlc: new Set(), common: {}, rare: {} });
    zone.dens.add(area.id);
    zone.versions.add(r.version_id);
    zone.dlc.add(VERSIONS[r.version_id]);
    const table = (zone[rarity][star] ??= new Map());
    const id = speciesOf(r.pokemon_id);
    table.set(id, (table.get(id) ?? 0) + Number(slotRarity(files, r)));
  }
  const out = {};
  for (const [place, zone] of [...zones].sort(([a], [b]) => a.localeCompare(b))) {

    const whole = zone.dens.size * zone.versions.size;
    const pack = tables => Object.fromEntries(Object.entries(tables).sort(([a], [b]) => a - b).map(([star, table]) => [star,
      [...table].map(([id, sum]) => [id, Math.round((sum / whole) * 10) / 10]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))]));
    const dlc = [...zone.dlc].filter(Boolean);
    out[place] = { dens: zone.dens.size, ...(dlc.length ? { dlc: dlc[0] } : {}), common: pack(zone.common), rare: pack(zone.rare) };
  }
  return {
    source: `PokeAPI ${COMMIT.slice(0, 12)} data/v2/csv encounters (max-raid 줄, tools/build-dens.mjs)`,
    note: '레이드 굴 표. zones = 구역(PokeAPI location, data/zone.json 장소 id) → dens (굴 수), dlc (armor·crown: 갑옷섬·왕관설원), common·rare = 별(1~5) → [[Showdown 종 id, 그 별 표에서 차지한 몫 %]] (굴·판 평균). 거다이맥스는 종 id 의 gmax 꼴',
    zones: out,
  };
}

let slotTable = null;
function slotRarity(files, r) {
  slotTable ??= new Map(rows(read(FISHING, 'encounter_slots.csv')).map(s => [s.id, s.rarity]));
  return slotTable.get(r.encounter_slot_id) ?? 0;
}

/** One line per zone */
export const serialize = table => `{"source":${JSON.stringify(table.source)},"note":${JSON.stringify(table.note)},\n"zones":{\n`
  + Object.entries(table.zones).map(([place, zone]) => `${JSON.stringify(place)}:${JSON.stringify(zone)}`).join(',\n') + '\n}}\n';

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const at = process.argv.indexOf('--from');
  if (process.argv.includes('--fetch') || at > 0) await keepSources(at > 0 ? process.argv[at + 1] : null);
  const { Dex } = require(resolve(root, 'vendor/pokemon-showdown/dist/sim/index.js'));
  const table = buildDens(readSources(), Dex);
  const text = serialize(table);
  writeFileSync(resolve(root, OUT), text);
  const zones = Object.values(table.zones);
  console.log(`${OUT}: ${(text.length / 1024).toFixed(1)}KB, 구역 ${zones.length}곳, 굴 ${zones.reduce((n, z) => n + z.dens, 0)}개`);
}
