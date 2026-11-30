export const MOVE_GENS_KEY = '@moveGens';

export const championsBattle = battle => String(battle?.dex?.currentMod ?? '').startsWith('champions');

// The text of the range holding the generation, or null
export function rangeText(ranges, gen) {
  if (!Array.isArray(ranges) || !Number.isInteger(gen)) return null;
  for (const range of ranges) if (Array.isArray(range) && gen >= range[0] && gen <= range[1] && typeof range[2] === 'string') return range[2];
  return null;
}

// The text for a battle: of its generation, or of Champions
export const rangedText = (ranges, gen, champions) => rangeText(ranges, champions ? 0 : gen);

export function moveDescription(phrases, id, gen, champions = false) {
  const ranged = rangedText(phrases?.[MOVE_GENS_KEY]?.[id], gen, champions);
  return ranged ?? phrases?.[`move.${id}`] ?? '';
}
