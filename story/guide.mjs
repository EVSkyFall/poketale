import { GUIDE_AT, GUIDE_HEAD, GUIDE_CORE, GUIDE_SUMMARY, GUIDE_ENDED, GUIDE_ONGOING, GUIDE_AMOUNT, GUIDE_SHOWS } from './guide-prompts.mjs';

const FORMS = ['summary', 'key', 'log'];

export function guideLines(info) {
  if (!FORMS.includes(info?.form)) return null;
  const count = info.turns ? info.turns[1] - info.turns[0] + 1 : 0;
  const amount = count > 0 ? [GUIDE_AMOUNT.find(tier => count <= tier.upTo).text] : [];
  const base = info.form === 'summary' ? GUIDE_SUMMARY : [...GUIDE_CORE, ...amount];
  return [...base, ...shownLines(info.shows), ...(info.result ? GUIDE_ENDED : GUIDE_ONGOING)];
}

/** The happenings a guide line is for (GUIDE_SHOWS), in its order */
export const SHOWS = Object.freeze(Object.keys(GUIDE_SHOWS));

const shownLines = shows => {
  const said = new Set(String(shows ?? '').split(/\s+/));
  return SHOWS.filter(key => said.has(key)).map(key => GUIDE_SHOWS[key]);
};

export function guideShows(read, { raid = false } = {}) {
  const found = new Set();
  for (const e of (read?.turns ?? []).flatMap(t => t.events)) {
    if (e.type === 'tool' && !e.failed && SHOWS.includes(e.tag)) found.add(e.tag);
    else if (e.type === 'move' && e.z) found.add('zmove');
    else if (['mega', 'burst', 'dynamax', 'tera'].includes(e.type)) found.add(e.type);
  }
  if (raid) found.add('raid');
  return SHOWS.filter(key => found.has(key)).join(' ');
}

export function withGuide(ooc, info) {
  const lines = guideLines(info);
  if (!lines) return ooc;
  const guide = [GUIDE_HEAD, ...lines.map(line => `- ${line}`)].join('\n');
  if (GUIDE_AT === 'before') return `(OOC: ${guide})\n${ooc}`;
  if (GUIDE_AT === 'after') return `${ooc}\n(OOC: ${guide})`;
  return ooc.endsWith(')') ? `${ooc.slice(0, -1)}\n${guide})` : `${ooc}\n${guide}`;
}
