import { STATS } from '../engine/mon.mjs';
import { POINT_STAT_MAX, POINT_TOTAL_MAX } from '../engine/rules.mjs';
import { seededIndex } from './blocks.mjs';

export { POINT_STAT_MAX, POINT_TOTAL_MAX };

/** Speed base at or above this: a fast Pokemon (Speed 32 + HP 2) */
export const FAST_SPEED = 80;
/** Attack and Sp. Atk base both below this ... */
export const WALL_ATTACK = 80;

export const WALL_DEFENCE = 100;

const SMALL = 2;

export const pointsTotal = points => STATS.reduce((sum, s) => sum + (points?.[s] ?? 0), 0);

/** Only the stats above 0, in STATS order (the stored shape) */
export const tidyPoints = points => Object.fromEntries(STATS.filter(s => (points?.[s] ?? 0) > 0).map(s => [s, points[s]]));

export function basePoints(species) {
  const b = species?.baseStats;
  if (!b) return {};
  const defence = b.spd > b.def ? 'spd' : 'def', other = defence === 'def' ? 'spd' : 'def';
  if (b.atk < WALL_ATTACK && b.spa < WALL_ATTACK && Math.max(b.def, b.spd) >= WALL_DEFENCE) return tidyPoints({ hp: POINT_STAT_MAX, [defence]: POINT_STAT_MAX, [other]: SMALL });
  const attack = b.spa > b.atk ? 'spa' : 'atk';
  if (b.spe >= FAST_SPEED) return tidyPoints({ [attack]: POINT_STAT_MAX, spe: POINT_STAT_MAX, hp: SMALL });
  return tidyPoints({ [attack]: POINT_STAT_MAX, hp: POINT_STAT_MAX, [defence]: SMALL });
}

export function wildPoints(key) {
  const open = [...STATS];
  const take = tag => open.splice(seededIndex(`${key}|points|${tag}`, open.length), 1)[0];
  const [a, b, c] = [take(0), take(1), take(2)];
  return tidyPoints({ [a]: POINT_STAT_MAX, [b]: POINT_STAT_MAX, [c]: SMALL });
}

export function pointsOf(dex, mon, auto) {
  if (mon?.points && typeof mon.points === 'object') return mon.points;
  return auto && mon?.set?.species ? basePoints(dex.species.get(mon.set.species)) : null;
}

export function keptPoints(dex, mon, to, auto) {
  if (!auto || (mon?.points && typeof mon.points === 'object')) return null;
  const was = pointsOf(dex, mon, true) ?? {}, now = basePoints(dex.species.get(to));
  return STATS.every(s => (was[s] ?? 0) === (now[s] ?? 0)) ? null : { ...was };
}

export function statSet(dex, mon, state) {
  const points = pointsOf(dex, mon, !!state?.autoPoints);
  return points ? { ...mon.set, points } : mon.set;
}

/** What is wrong with a spread (the op 'points'): null when it is fine */
export function pointsWrong(points) {
  if (!points || typeof points !== 'object' || Array.isArray(points)) return 'pointsBad';
  for (const [stat, n] of Object.entries(points)) {
    if (!STATS.includes(stat) || !Number.isInteger(n) || n < 0) return 'pointsBad';
    if (n > POINT_STAT_MAX) return 'pointsStat';
  }
  return pointsTotal(points) > POINT_TOTAL_MAX ? 'pointsTotal' : null;
}
