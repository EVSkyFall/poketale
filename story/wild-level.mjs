import { seededIndex } from './blocks.mjs';
import { levelChoices } from './chat-rules.mjs';
import { badgeCount, badgeCountIn, earnedBadges, badgeById, isChampion, statusRegionOf } from './badges.mjs';

/** The numbers (one block, easy to change) */
export const WILD_LEVEL = Object.freeze({
  follow: Object.freeze({ from: 20, to: 80, low: 0.8 }),
  spread: Object.freeze({ base: 3, per: 10 }),
  cap: Object.freeze({ start: 15, badge: 6, champion: 70 }),
  original: Object.freeze({ near: 6, far: 28, top: 0.9 }),
  wide: Object.freeze({ span: 10, power: 3 }),
  min: 2,
});

export const WILD_MISS_PERCENT = 25;

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
/** The party's average level (none: 5) */
export const partyAverage = levels => {
  const list = (levels ?? []).filter(Number.isFinite);
  return list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : 5;
};

export function followShare(average) {
  const { from, to, low } = WILD_LEVEL.follow;
  return average <= from ? 1 : average >= to ? low : 1 - ((1 - low) * (average - from)) / (to - from);
}

export function badgeCap(state, region = null) {
  const { start, badge, champion } = WILD_LEVEL.cap;
  const champ = earnedBadges(state).some(id => { const b = badgeById(id); return b && isChampion(b) && (!region || statusRegionOf(b) === region); });
  if (champ) return champion;
  return start + badge * badgesOn8(state, region);
}

export function badgesOn8(state, region = null) {
  const count = region ? badgeCountIn(state, region) : badgeCount(state);
  return Math.min(8, region === 'alola' ? Math.floor((count * 8) / 12) : count);
}

export const wildTarget = (levels, cap = Infinity) => clamp(Math.round(partyAverage(levels) * followShare(partyAverage(levels))), WILD_LEVEL.min, cap);

export function fallbackLevel(levels, seed, cap = Infinity) {
  const average = partyAverage(levels);
  const spread = WILD_LEVEL.spread.base + Math.floor(average / WILD_LEVEL.spread.per);
  return clamp(wildTarget(levels, cap) - seededIndex(`${seed}:level`, spread + 1), WILD_LEVEL.min, Math.max(WILD_LEVEL.min, cap));
}

export function tableLevel(min, max, seed) {
  const lo = Math.max(1, Math.min(min, max)), hi = Math.max(lo, max), span = hi - lo;
  const off = span > WILD_LEVEL.wide.span ? Math.min(span, Math.floor((span + 1) * (seededIndex(`${seed}:level`, 1e6) / 1e6) ** WILD_LEVEL.wide.power)) : seededIndex(`${seed}:level`, span + 1);
  return Math.min(100, lo + off);
}

export const wildMode = (level, { other = false, masked = false } = {}) => (level !== 'base' && levelChoices({ other, masked }).includes(level) ? level : 'base');

export function wildLevel({ mode = 'base', range = null, levels, seed, cap = Infinity }) {
  if (mode === 'match') return fallbackLevel(levels, seed);
  if (!range) return fallbackLevel(levels, seed, cap);
  const own = tableLevel(range[0], range[1], seed);
  if (mode === 'original') return own;
  const party = fallbackLevel(levels, `${seed}:party`, cap);
  return clamp(Math.round(party + originalWeight(own - wildTarget(levels, cap)) * (own - party)), 1, 100);
}

export function originalWeight(gap) {
  const { near, far, top } = WILD_LEVEL.original;
  const x = clamp((Math.abs(gap) - near) / (far - near), 0, 1);
  return top * x * x * (3 - 2 * x);
}
