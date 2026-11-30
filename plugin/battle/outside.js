import { battleNamesIn } from './names.js';
import { DEFAULT_LANG } from '../../director/lang.js';
import { showOutsideSummary, learnMoveOutside, evolveOutside, rememberMoveOutside, amieOutside, hatchOutside, trainingOutside, fishingOutside } from '../../director/outside.js';

export function createOutsideScreens({ sim, createView, fetchBytes, levelUp, exp, lang = DEFAULT_LANG, viewOptions = {}, trainer, battleFormat } = {}) {
  if (!sim?.Battle || typeof createView !== 'function') throw new TypeError('sim and createView are required');
  const names = battleNamesIn(lang, sim.Dex);
  const context = async () => ({ sim, names, lang, exp, battleFormat: typeof battleFormat === 'function' ? await battleFormat() : battleFormat, trainer: typeof trainer === 'function' ? await trainer() : trainer,
    levelUp: typeof levelUp === 'function' ? await levelUp() : await levelUp });

  async function withView({ parent, theme }, work) {
    if (!parent) throw new TypeError('parent is required');
    const ctx = await context();
    const view = await createView({ ...viewOptions, parent, fetchBytes, lang, ...(theme !== undefined ? { theme } : {}) });
    try { return await work(view, ctx); } finally { view.destroy(); }
  }

  const inStory = (ctx, battleGen, gimmicks) => ({ ...ctx, ...(Number.isInteger(battleGen) ? { battleGen } : {}), ...(Array.isArray(gimmicks) ? { gimmicks } : {}) });
  return {

    openSummary: ({ parent, mon, customItems, dynamaxShown = false, battleGen = null, gimmicks = null, theme, onRename, onEvolveLock }) => withView({ parent, theme }, (view, ctx) =>
      showOutsideSummary({ view, ctx: { ...inStory(ctx, battleGen, gimmicks), customItems, dynamaxShown }, mon, onRename, onEvolveLock })),

    openLearnMove: ({ parent, mon, move, party, battleGen = null, gimmicks = null, theme }) => withView({ parent, theme }, (view, ctx) =>
      learnMoveOutside({ view, ctx: inStory(ctx, battleGen, gimmicks), mon, move, party })),

    openEvolution: ({ parent, mon, into, learn, battleGen = null, gimmicks = null, theme }) => withView({ parent, theme }, (view, ctx) =>
      evolveOutside({ view, ctx: inStory(ctx, battleGen, gimmicks), mon, into, learn })),

    openRememberMove: ({ parent, mon, moves, party, battleGen = null, gimmicks = null, theme }) => withView({ parent, theme }, (view, ctx) =>
      rememberMoveOutside({ view, ctx: inStory(ctx, battleGen, gimmicks), mon, moves, party })),

    openAmie: ({ parent, mon, state, party, debug, awake, trainWhy, lock, scene, theme }) => withView({ parent, theme }, (view, ctx) => amieOutside({ view, ctx, mon, state, party, debug, awake, trainWhy, lock, scene })),

    openHatch: ({ parent, mon, theme }) => withView({ parent, theme }, (view, ctx) => hatchOutside({ view, ctx, mon })),

    openTraining: ({ parent, mon, scene, theme, meter }) => withView({ parent, theme }, (view, ctx) => trainingOutside({ view, ctx: meter ? { ...ctx, meter } : ctx, mon, scene })),

    openFishing: ({ parent, rod, first, cast, land, missed, tries, theme }) => withView({ parent, theme }, (view, ctx) => fishingOutside({ view, ctx, rod, first, cast, land, missed, tries })),
  };
}
