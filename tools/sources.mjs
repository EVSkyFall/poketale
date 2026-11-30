import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MACHINE_STANDARDS, MACHINE_KINDS, DEFAULT_STANDARD, TR_STANDARD } from '../story/machine-standards.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = path => readFileSync(resolve(root, path), 'utf8');
const require = createRequire(import.meta.url);

export const toID = text => String(text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function speciesWithCosmeticFormes(Dex) {
  const all = Dex.species.all(), have = new Set(all.map(s => s.id));
  return [...all, ...all.flatMap(s => (s.cosmeticFormes ?? []).map(name => Dex.species.get(name)).filter(c => c.exists && !have.has(c.id)))];
}
export const englishID = text => toID(String(text).normalize('NFD').replace(/\p{M}/gu, '').replace(/♀/g, '-F').replace(/♂/g, '-M'));

const sourceOf = {};

export function csv(file, dir = 'pokeapi') {
  sourceOf[dir] ??= JSON.parse(read(`data/sources/${dir}/source.json`));
  const raw = read(`data/sources/${dir}/${file}`);
  if (createHash('sha256').update(raw.replace(/\r\n/g, '\n')).digest('hex') !== sourceOf[dir].sha256[file]) throw new Error(`PokeAPI 원본 체크섬 불일치: ${dir}/${file}`);
  const text = raw.replace(/^﻿/, '');
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (c === ',' || c === '\n')) {
      row.push(field.replace(/\r$/, '')); field = '';
      if (c === '\n') { rows.push(row); row = []; }
    } else field += c;
  }
  if (quoted) throw new Error(`Unclosed CSV quote: ${file}`);
  if (field || row.length) { row.push(field.replace(/\r$/, '')); rows.push(row); }
  const headers = rows.shift();
  return rows.filter(r => r.some(Boolean)).map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])));
}

export function speciesIds() {
  const ids = new Map();
  let n = -1;
  for (const m of read('vendor/pokerogue/src/enums/species-id.ts').matchAll(/^\s*([A-Z][A-Z0-9_]*)(?:\s*=\s*(\d+))?,/gm)) {
    n = m[2] ? Number(m[2]) : n + 1;
    ids.set(m[1], n);
  }
  if (ids.get('PIKACHU') !== 25 || ids.get('ALOLA_NINETALES') !== 2038) throw new Error('PokeRogue species-id.ts 형식이 바뀜');
  return ids;
}

const MACHINES_DIR = 'pokeapi-machines';
const MACHINES_COMMIT = 'de6760be38b60a3024f1d9054330ff265f0dc619';
export async function fetchMachines() {
  const sha = text => createHash('sha256').update(text).digest('hex');
  const url = `https://raw.githubusercontent.com/PokeAPI/pokeapi/${MACHINES_COMMIT}/data/v2/csv/machines.csv`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const full = (await res.text()).replace(/\r\n/g, '\n');
  const vgs = Object.values(MACHINE_STANDARDS).filter(s => s.source === MACHINES_DIR).map(s => s.vg);
  const [head, ...lines] = full.trim().split('\n');
  const kept = `${[head, ...lines.filter(line => vgs.includes(line.split(',')[1]))].join('\n')}\n`;
  const dir = resolve(root, `data/sources/${MACHINES_DIR}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, 'machines.csv'), kept);
  writeFileSync(resolve(dir, 'source.json'), `${JSON.stringify({
    repository: 'https://github.com/PokeAPI/pokeapi', commit: MACHINES_COMMIT, files: ['machines.csv'], sha256: { 'machines.csv': sha(kept) },
    derived: { 'machines.csv': { from: 'data/v2/csv/machines.csv', sha256_of_source: sha(full),
      rule: `version_group_id ${vgs.join('·')} (MACHINE_STANDARDS source = ${MACHINES_DIR}) 행만. 행 내용은 그대로 (기술·도구 번호는 2bf639e5 의 move_names·item_names 에 모두 있음)` } },
    normalization: 'UTF-8, CRLF normalized to LF before hashing', license: 'PokeAPI data - see data/sources/pokeapi/LICENSE.md',
  }, null, 2)}\n`);
  return { rows: lines.length, kept: kept.split('\n').length - 2 };
}

export function machineTables() {
  const { Dex } = require(resolve(root, 'vendor/pokemon-showdown/dist/sim'));
  const groups = new Map(csv('version_groups.csv').map(r => [r.id, r.identifier]));
  const moveEnglish = new Map(csv('move_names.csv').filter(r => r.local_language_id === '9').map(r => [r.move_id, r.name]));
  const itemEnglish = new Map(csv('item_names.csv').filter(r => r.local_language_id === '9').map(r => [r.item_id, r.name]));
  const rowsIn = new Map();
  const rowsOf = dir => { if (!rowsIn.has(dir)) rowsIn.set(dir, csv('machines.csv', dir)); return rowsIn.get(dir); };
  const tables = {};
  for (const [std, { vg, versionGroup, source = 'pokeapi' }] of Object.entries(MACHINE_STANDARDS)) {
    if (groups.get(vg) !== versionGroup) throw new Error(`기술머신 규격 ${std}: PokeAPI version group ${vg} 은 ${groups.get(vg)} (${versionGroup} 이어야 함)`);
    const list = rowsOf(source).filter(r => r.version_group_id === vg).map(r => {
      const name = itemEnglish.get(r.item_id) ?? '';
      const m = /^(TM|HM|TR)(\d+)$/.exec(name);
      if (!m || !MACHINE_KINDS.includes(m[1].toLowerCase())) throw new Error(`기술머신 규격 ${std}: 이름을 읽을 수 없는 도구 ${r.item_id} (${name})`);
      const move = Dex.moves.get(englishID(moveEnglish.get(r.move_id) ?? ''));
      if (!move.exists) throw new Error(`기술머신 규격 ${std} ${name}: Showdown 에 없는 기술 (PokeAPI move ${r.move_id})`);
      return { kind: m[1].toLowerCase(), number: Number(m[2]), move: move.id, item: r.item_id };
    }).sort((a, b) => MACHINE_KINDS.indexOf(a.kind) - MACHINE_KINDS.indexOf(b.kind) || a.number - b.number);
    const seen = new Set();
    for (const { kind, number } of list) {
      if (seen.has(`${kind}${number}`)) throw new Error(`기술머신 규격 ${std}: ${kind}${number} 가 둘입니다`);
      seen.add(`${kind}${number}`);
      if (kind === 'tr' && std !== TR_STANDARD) throw new Error(`기술머신 규격 ${std}: 기술레코드는 ${TR_STANDARD} 에만 (${kind}${number})`);
    }
    tables[std] = list;
  }
  const svTms = tables[DEFAULT_STANDARD].filter(d => d.kind === 'tm'), trs = tables[TR_STANDARD].filter(d => d.kind === 'tr');
  svTms.forEach((tm, i) => { if (tm.number !== i + 1) throw new Error(`기술머신 번호가 비었습니다: ${i + 1}`); });
  if (svTms.length !== tables[DEFAULT_STANDARD].length) throw new Error('스칼렛·바이올렛에 기술머신이 아닌 디스크가 있습니다');
  trs.forEach((tr, i) => { if (tr.number !== i) throw new Error(`기술레코드 번호가 비었습니다: ${i}`); });
  if (trs.length !== 100) throw new Error(`기술레코드가 100개가 아닙니다: ${trs.length}`);
  return tables;
}
