import ZONE_TABLE from '../data/zone.json' with { type: 'json' };
import { badgeCount, badgeCountIn } from './badges.mjs';

export const BANDS = Object.freeze({
  caps: Object.freeze([[1, 15], [3, 25], [5, 35], [7, 45]].map(Object.freeze)),
  top: 8,
  scale: Object.freeze({ alola: 12 }),
});

const FIRST = new Map(Object.entries(ZONE_TABLE.regions).map(([region, r]) => [region, new Map(r.first.map(([i, level]) => [ZONE_TABLE.species[i], level]))]));
const EVERYWHERE = new Map(ZONE_TABLE.everywhereFirst.map(([i, level]) => [ZONE_TABLE.species[i], level]));

export const firstLevel = (region, species) => (region ? FIRST.get(region)?.get(species) : null) ?? EVERYWHERE.get(species) ?? null;

export function badgeBand(state, region) {
  const count = region ? badgeCountIn(state, region) : badgeCount(state);
  const on8 = Math.min(BANDS.top, Math.floor((count * BANDS.top) / (BANDS.scale[region] ?? BANDS.top)));
  const band = BANDS.caps.findIndex(([most]) => on8 <= most);
  return band < 0 ? BANDS.caps.length : band;
}

/** The highest first level a band lets in */
export const bandCap = band => BANDS.caps[band]?.[1] ?? Infinity;

export function withinBand(list, region, band, speciesOf = row => row[0], levelOf = null) {
  if (band === null || band === undefined) return list;
  const cap = bandCap(band);
  const level = levelOf ?? (row => firstLevel(region, speciesOf(row)) ?? Infinity);
  const kept = list.filter(row => level(row) <= cap);
  if (kept.length || !list.length) return kept;
  const lowest = Math.min(...list.map(level));
  return list.filter(row => level(row) === lowest);
}
