export const NOT_POKETALE = Object.freeze(new Set(['CAP', 'Custom']));

export const usable = entry => !!entry?.exists && !NOT_POKETALE.has(entry.isNonstandard);

export const usableItem = entry => !entry?.exists || usable(entry);
