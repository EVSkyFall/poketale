import TABLE from '../data/prize-money.json' with { type: 'json' };
import { CHAMPIONS_GAME_GEN, MACHINE_STANDARDS } from './machine-standards.mjs';
import POOL from '../data/trainer-pool.json' with { type: 'json' };
import { classKeyword } from './trainer-pool.mjs';
import { prizeItem } from './prompts.mjs';
import { DEFAULT_GEN } from '../engine/rules.mjs';

export const START_MONEY = TABLE.startMoney;

export const walletGen = (battleRule, formGen) => (battleRule === 'champions' ? CHAMPIONS_GAME_GEN : Number.isInteger(formGen) ? formGen : DEFAULT_GEN);

export const walletGame = (gen, game) => (game && MACHINE_STANDARDS[game]?.gen === gen ? game : null);

// -- Trainer classes -----------------------------------------------------

const fold = text => ` ${String(text ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
const latin = word => /^[a-z0-9 ]+$/.test(word);
const wordsOf = entries => entries.flatMap(([id, c]) => c.words.map(word => [id, fold(word).trim(), latin(fold(word).trim())]));

const RANK_WORDS = wordsOf(Object.entries(TABLE.classes).filter(([, c]) => c.rank));

const GROUP_WORDS = wordsOf(Object.entries(TABLE.classes).filter(([, c]) => c.group)).sort((a, b) => b[1].replace(/ /g, '').length - a[1].replace(/ /g, '').length);
const TEAM_WORDS = TABLE.teamWords.map(word => ['team', fold(word).trim(), latin(fold(word).trim())]);
const said = (text, [, word, isLatin]) => (isLatin ? text.includes(` ${word} `) : text.replace(/ /g, '').includes(word.replace(/ /g, '')));

const TEAM_END = new RegExp(`\\p{Script=Hangul}{2,}${TABLE.teamEnd}(?=원| )`, 'u');

const poolOf = id => (POOL.keywords[id]?.team ? TABLE.teams : TABLE.pool[id] ?? null);

export function prizeClass({ trainerClass = null, name = null, boss = false } = {}) {
  const text = fold(`${trainerClass ?? ''} ${name ?? ''}`);
  const hit = RANK_WORDS.find(word => said(text, word)) ?? GROUP_WORDS.find(word => said(text, word));
  if (hit) return hit[0];
  const pool = [classKeyword(trainerClass), classKeyword(name)].map(k => (k ? poolOf(k.id) : null));
  const kept = pool.find(id => id && id !== TABLE.teams);
  if (kept) return kept;
  if (boss) return TABLE.boss;
  return pool.includes(TABLE.teams) || TEAM_WORDS.some(word => said(text, word)) || TEAM_END.test(text) ? TABLE.teams : 'default';
}

const rowOf = id => { const c = TABLE.classes[id === 'default' ? TABLE.default : id]; return c?.same ? TABLE.classes[c.same] : c; };

export function basePrize(id, gen, game = null) {
  const base = rowOf(id)?.base ?? {};
  for (let g = gen; g >= 1; g--) {
    const value = base[String(g)];
    if (value === undefined) continue;
    if (typeof value === 'number') return value;
    const own = g === gen && game && Object.hasOwn(value, game) ? value[game] : Object.values(value)[0];
    return own;
  }
  return 0;
}

// -- Battle money --------------------------------------------------------

const lastLevel = team => { const levels = (team ?? []).map(mon => mon?.level).filter(Number.isInteger); return levels.at(-1) ?? 0; };

function trainersOf(battle) {
  const main = { id: prizeClass(battle), team: battle?.team ?? [] };
  if (!battle?.foePartner) return [main];
  const own = prizeClass({ name: battle.foePartner.name });
  return [main, { id: own === 'default' ? main.id : own, team: battle.foePartner.team ?? [] }];
}

export function payDayOf(result, gen) {
  const log = result?.log ?? [], team = result?.sides?.[0]?.team ?? [];
  let money = 0;
  log.forEach((line, i) => {
    const [, cmd, who, move] = String(line).split('|');
    if (cmd !== 'move' || move !== 'Pay Day' || !/^p1[a-z]?:/.test(who ?? '')) return;
    let hit = false;
    for (let k = i + 1; k < log.length; k++) {
      const next = String(log[k]);
      if (/^\|(?:move|turn|upkeep)\|/.test(next) || next === '|') break;
      if (/^\|-damage\|p2/.test(next)) { hit = true; break; }
    }
    const name = who.replace(/^p1[a-z]?:\s*/, '');
    const level = team.find(m => m?.name === name)?.level;
    if (hit && Number.isInteger(level)) money += level * (gen <= 2 ? 2 : 5);
  });
  return money;
}

/** Happy Hour used on my side (the engine's log): the prize doubled */
export const happyHourIn = result => (result?.log ?? []).some(line => /^\|-activate\|p1[a-z]?:[^|]*\|move: Happy Hour/.test(String(line)));

export const lossStep = (badges, gen) => [8, 16, 24, 36, 48, gen <= 4 ? 60 : 64, 80, 100, 120][Math.max(0, Math.min(8, badges | 0))];

export const halfMoneyLoss = (gen, game) => gen <= 2 || (gen === 3 && game !== 'frlg');

export function lossOf({ money, gen, game = null, levels = [], badges = 0, wild = false }) {
  if (!(money > 0) || (wild && game === 'lgpe')) return 0;
  if (halfMoneyLoss(gen, game)) return Math.floor(money / 2);
  const top = Math.max(0, ...levels.filter(Number.isInteger));
  return Math.min(money, top * lossStep(badges, gen));
}

export function prizeOf({ battle, outcome, stages = null, results = [], gen, game = null }) {
  if (!battle || battle.wild || battle.raid) return 0;
  const trainers = trainersOf(battle);
  const one = ({ id, team }) => basePrize(id, gen, game) * lastLevel(team);
  let prize = 0;
  if (stages?.length) stages.forEach((won, k) => { if (won === 'win') prize += one(trainers[Math.min(k, trainers.length - 1)]); });
  else if (outcome === 'win') prize = gen >= 7 ? trainers.reduce((sum, trainer) => sum + one(trainer), 0) : one({ id: trainers[0].id, team: trainers.flatMap(t => t.team) });
  if (!prize) return 0;
  return prize * (prizeItem(results) ? 2 : 1) * (happyHourIn(results.at(-1)) ? 2 : 1);
}

export function battleMoney({ battle, outcome, stages = null, results = [], money = 0, gen, game = null, levels = [], badges = 0 }) {
  if (battle?.raid) return { prize: 0, picked: 0, lost: 0, delta: 0 };
  const prize = prizeOf({ battle, outcome, stages, results, gen, game });
  const picked = outcome === 'win' || (outcome === 'capture' && gen >= 5) ? payDayOf(results.at(-1), gen) : 0;
  const lost = outcome === 'lose' || outcome === 'forfeit' ? lossOf({ money: Math.max(0, money + prize + picked), gen, game, levels, badges, wild: !!battle?.wild }) : 0;
  return { prize, picked, lost, delta: prize + picked - lost };
}

// -- The AI's line -------------------------------------------------------

const yen = n => `¥${Number(n).toLocaleString('en-US')}`;

export const WALLET_FIELDS = Object.freeze({
  prize: n => `Prize Money: +${yen(n)}`,
  lost: n => `Money Lost: -${yen(n)}`,
});

export function walletField({ delta = 0 } = {}) {
  return delta > 0 ? WALLET_FIELDS.prize(delta) : delta < 0 ? WALLET_FIELDS.lost(-delta) : null;
}
