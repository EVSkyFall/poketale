import { expTextBase64 } from './text-exp-source.js';
import { interpolate } from './text.js';
import { checkLang, DEFAULT_LANG } from './lang.js';
import { expForLevel, levelForExp, replaceMove } from '../engine/exp.mjs';
import { newMovePp } from '../engine/pp.mjs';
import { MAX_LEVEL, NON_HP_STATS, learnsetOf, spriteIdOf } from '../engine/mon.mjs';
import { createLedger } from './ledger.js';
import { identName, teamOf } from './read.js';
import { ownTemplate } from './own-text.js'; // own text (own.*) in one place
import { evolutionChoices, evolutionFlips } from '../engine/evolution.mjs';
import { levelUpAt, evolutionLevelMoves } from '../engine/levelup.mjs';
import { moveCategory } from '../engine/later-moves.mjs';
import { say as screenSay } from '../story/screen-text.mjs'; // the evolution screen's own question and choices
import { moveDescription, championsBattle } from './move-text.js';

/** Lines this module handles (steps.js dispatch table) */
export const EXP_KINDS = ['-story-exp', '-story-levelup', '-story-learnmove', '-story-movequeue', '-story-replacemove', '-story-skipmove'];
// Per language: the decompressed table, and the Promise of the one decompression
const loaded = {}, pending = {};

export function loadExpText(lang = DEFAULT_LANG) {
  return pending[checkLang(lang)] ??= (async () => {
    const bytes = Uint8Array.from(atob(expTextBase64(lang)), c => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    loaded[lang] = JSON.parse(await new Response(stream).text());
    return loaded[lang];
  })().catch(error => { delete pending[lang]; throw error; });
}

function requireExpText(lang) {
  if (!loaded[checkLang(lang)]) throw new Error('Exp text is not loaded: await loadExpText() first');
  return loaded[lang];
}

export function expText(key, values = {}, { keepCodes = false, lang = DEFAULT_LANG } = {}) {
  const phrases = requireExpText(lang);
  if (ownTemplate(key, lang)) return interpolate(ownTemplate(key, lang), values, lang);
  if (key === '_source' || !Object.hasOwn(phrases, key)) throw new Error(`Unknown exp text key: ${key}`);

  const result = interpolate(phrases[key], values, lang);
  return keepCodes ? result : result.replace(/@[ds]\{[^}]*\}/g, '');
}

/** One move slot for the learn-move screen (view-api.md LearnMoveOption) */
export function learnMoveOption(battle, names, id, pp, maxpp, lang = DEFAULT_LANG) {
  const phrases = requireExpText(lang);
  const move = battle.dex.moves.get(id);
  return {
    id: move.id, name: names.move(move.id), type: move.type, category: moveCategory(battle, move), pp, maxpp,

    power: move.category !== 'Status' && move.basePower > 0 ? move.basePower : null,
    accuracy: move.accuracy === true ? null : move.accuracy,
    description: moveDescription(phrases, move.id, battle.gen, championsBattle(battle)),
  };
}

const newMovePP = newMovePp;

export function createLearnSteps(view, lang = DEFAULT_LANG) {
  const say = (key, values, wait = true) => view.message(expText(key, values, { lang }), wait ? { wait } : { wait, hold: 0 });

  const sayTimed = (key, values, timing) => view.message(expText(key, values, { lang }), { wait: true, ...timing });

  const fanfare = () => { Promise.resolve(view.playFanfare()).catch(() => {}); };

  async function learnFlow({ mon, moves, newMove, commit, inEvolution = false }) {
    await loadExpText(lang);
    const pokemonName = mon.name, moveName = newMove.name;
    while (true) {
      await say('battle.learnMovePrompt', { pokemonName, moveName });
      await say('battle.learnMoveLimitReached', { pokemonName });
      await say('battle.learnMoveReplaceQuestion', { moveName }, false);
      if (await view.confirm()) {
        await say('battle.learnMoveForgetQuestion');

        const forgetQuestions = moves.map(move => expText('own.learnMoveForgetConfirm', { moveName: move.name }, { lang }));
        const slot = await view.chooseForgetMove({ mon, moves, newMove, forgetQuestions });
        if (Number.isInteger(slot) && slot >= 0 && slot < moves.length) {
          await commit(slot);
          // The pauses and the 'poof' sound of "1, 2, ... ... poof!" (@d/@s kept for the message window to handle)
          await view.message(expText('battle.countdownPoof', {}, { keepCodes: true, lang }), { wait: true });
          await say('battle.learnMoveForgetSuccess', { pokemonName, moveName: moves[slot].name });
          await say('battle.learnMoveAnd');
          await learned(pokemonName, moveName, inEvolution);
          return slot;
        }
      }
      // settings.general.levelMoveConfirmation defaults to true: confirm giving up
      await say('battle.learnMoveStopTeaching', { moveName }, false);
      if (await view.confirm()) {
        await commit(null);
        await say('battle.learnMoveNotLearned', { pokemonName, moveName });
        return null;
      }
    }
  }

  async function learned(pokemonName, moveName, inEvolution) {
    fanfare();
    if (inEvolution) await sayTimed('battle.learnMove', { pokemonName, moveName }, { hold: 1000 });
    else await say('battle.learnMove', { pokemonName, moveName });
  }

  async function chooseForm(choices) {
    await view.message(screenSay(lang, 'evolution.choiceAsk'), { wait: false, hold: 0 });
    const index = await view.pick(choices.map(c => screenSay(lang, `evolution.choice.${c.choice}`)));
    return index === null ? null : choices[index].species;
  }

  return { say, sayTimed, fanfare, learned, learnFlow, chooseForm };
}

export function createExpSteps({ battle, view, names, warn, ledger = createLedger({ battle, names }), options = {}, mode = {}, onInput, lang = DEFAULT_LANG }) {
  const table = options.exp, levelUp = options.levelUp;
  const party = () => battle.sides?.[0]?.pokemon ?? [];
  const byUid = uid => party().find(p => p.m?.uid === uid);
  const growthOf = p => {
    const row = table?.species?.[battle.dex.species.get(p.set.species).num];
    return row ? table.growthRates[row[1]] : null;
  };
  const statsOf = p => ({ hp: p.baseMaxhp, ...Object.fromEntries(NON_HP_STATS.map(s => [s, p.baseStoredStats[s]])) });

  const tracked = new Map();
  for (const p of party()) {
    if (p.m?.exp === undefined) continue;
    tracked.set(p.m.uid, { exp: p.m.exp, level: p.level, stats: statsOf(p), growth: growthOf(p) });
  }

  const expected = [];

  const displayName = p => (p.name === p.species.name || p.name === p.species.baseSpecies ? names.species(p.species.id) : p.name);
  const { say, sayTimed, fanfare, learned, learnFlow, chooseForm } = createLearnSteps(view, lang);

  function levelRatio(growth, exp) {
    if (!growth) return null;
    const level = levelForExp(growth, exp);
    if (level >= MAX_LEVEL) return { level, ratio: 0 };
    const low = expForLevel(growth, level), high = expForLevel(growth, level + 1);
    return { level, ratio: Math.max(0, Math.min(1, (exp - low) / (high - low))) };
  }

  const onField = uid => { const position = ledger.positionOfUid(uid); return position && teamOf(position) === 'player' ? position : null; };
  const nameOf = (uid, ident) => ledger.pokemon.get(uid)?.name ?? identName(ident);
  // Summary and learn-move screens (chosen now, so current engine values)
  const iconMon = p => ({ speciesId: p.species.id, spriteId: spriteIdOf(p.species), name: displayName(p), level: p.level,
    gender: p.gender || '', shiny: !!p.set.shiny, hp: p.hp, maxhp: p.maxhp, status: p.status || '' });

  function summonInfo(side, uid) {
    if (teamOf(side) !== 'player') return {};
    const record = tracked.get(uid);
    const shown = record && levelRatio(record.growth, record.exp);
    return shown ? { exp: shown.ratio } : {};
  }

  const mergedFrom = new Map(); // uid -> stats before the intermediate levels

  async function showLevelUp(ident, uid, level, stats, prev) {
    const next = { hp: stats.maxhp, ...Object.fromEntries(NON_HP_STATS.map(s => [s, stats[s]])) };
    fanfare();
    const message = say('battle.levelUp', { pokemonName: nameOf(uid, ident), level });
    if (onField(uid)) {
      await Promise.all([message, view.updateLevel(onField(uid), { level, hp: stats.hp, maxhp: stats.maxhp })]);
    } else await message;
    await view.showLevelUpStats({ prev, next });
  }

  function summaryMon(p) {
    return { ...iconMon(p), dexNumber: p.species.num, ball: p.pokeball };
  }

  /** View call for one handled line (steps.js dispatch table) */
  async function present(event) {
    const { kind, args: a } = event;

    await loadExpText(lang);
    switch (kind) {
    case '-story-exp': {

      const [ident, uid, gain, total] = a, record = tracked.get(uid), p = byUid(uid);
      if (!record || !p) { warn(`${kind}:unknown uid`); return; }
      const target = levelRatio(record.growth, Number(total));

      if (event.sharedFirst) await say('own.expShare');
      if (onField(uid)) {
        await say('battle.expGain', { pokemonName: nameOf(uid, ident), exp: Number(gain) });
        if (target) await view.gainExp(onField(uid), target);
      } else {
        const { tera, ...icon } = ledger.view(ledger.pokemon.get(uid)); // bench icons have no tera mark
        await view.partyExp(icon, Number(gain)); // bench: icon from the ledger's look (last shown form)
      }
      record.exp = Number(total);
      if (target) record.level = target.level;
      return;
    }
    case '-story-levelup': {
      const [ident, uid, level, json] = a, record = tracked.get(uid);
      const stats = JSON.parse(json), next = { hp: stats.maxhp, ...Object.fromEntries(NON_HP_STATS.map(s => [s, stats[s]])) };
      const prev = mergedFrom.get(uid) ?? record?.stats ?? next;
      if (record) { record.stats = next; record.level = Number(level); }
      if (event.merged) { mergedFrom.set(uid, prev); return; } // intermediate level (R5)
      mergedFrom.delete(uid);
      await showLevelUp(ident, uid, Number(level), stats, prev);
      return;
    }
    case '-story-learnmove': {
      const [ident, uid, moveName] = a;
      await learned(nameOf(uid, ident), names.move(battle.dex.toID(moveName)), false);
      return;
    }
    case '-story-movequeue': {
      if (mode.silent) return;

      const [, uid, moveName] = a, p = byUid(uid);
      if (!p) { warn(`${kind}:unknown uid`); return; }
      const move = battle.dex.moves.get(moveName);
      const pp = newMovePP(battle, move);
      const moves = p.baseMoveSlots.map(s => learnMoveOption(battle, names, s.id, s.pp, s.maxpp, lang));
      await learnFlow({ mon: summaryMon(p), moves, newMove: learnMoveOption(battle, names, move.id, pp, pp, lang), commit: slot => {
        onInput?.(['learn', uid, slot, move.id]);
        replaceMove(battle, uid, slot, move.id);
        expected.push(`${slot === null ? '-story-skipmove' : '-story-replacemove'}|${uid}|${move.name}`);
      } });
      return;
    }
    case '-story-replacemove':
    case '-story-skipmove': {
      const key = `${kind}|${a[1]}|${a.at(-1)}`, at = expected.indexOf(key);
      if (at >= 0) { expected.splice(at, 1); return; }
      // replaceMove called from elsewhere: result text only
      const pokemonName = nameOf(a[1], a[0]);
      const moveName = names.move(battle.dex.toID(a.at(-1)));
      if (kind === '-story-skipmove') await say('battle.learnMoveNotLearned', { pokemonName, moveName });
      else {
        if (a[2]) await say('battle.learnMoveForgetSuccess', { pokemonName, moveName: names.move(battle.dex.toID(a[2])) });
        fanfare();
        await say('battle.learnMove', { pokemonName, moveName });
      }
      return;
    }
    }
  }

  async function afterBattle(result) {
    const team = result?.sides?.[0]?.team ?? [];

    const evolving = (result?.evolutions ?? []).filter(e => !e.unsupported && team.some(m => m.uid === e.uid) && byUid(e.uid));
    if (evolving.length) await view.waitEnd?.();
    for (const evolution of evolving) {
      const member = team.find(m => m.uid === evolution.uid);
      const outcome = await evolveScreen(member, evolution);
      if (outcome) Object.assign(member, outcome);
      evolution.evolved = !!outcome;
    }
    if (evolving.length) await view.showEnd?.();
  }

  async function evolveScreen(member, evolution) {
    await loadExpText(lang);
    const from = battle.dex.species.get(evolution.from);
    const choices = evolutionChoices(battle.dex, from.name, evolution.to);
    const nicknamed = !(member.name === from.name || member.name === from.baseSpecies);
    const preName = nicknamed ? member.name : names.species(from.id);
    const mon = sp => ({ speciesId: sp.id, spriteId: spriteIdOf(sp), name: nicknamed ? member.name : names.species(sp.id), level: member.level,
      gender: member.gender || '', shiny: !!member.shiny, hp: member.hp, maxhp: member.maxhp, status: member.status === 'fnt' ? '' : member.status || '' });
    await view.startEvolution(mon(from));
    const picked = choices.length ? await chooseForm(choices) : evolution.to;
    if (picked) evolution.to = picked;
    const to = battle.dex.species.get(evolution.to);
    if (picked) await say('menu.evolving', { pokemonName: preName }, false);
    if (!picked || !await view.evolve(mon(to), { canCancel: true, flip: evolutionFlips(battle.dex, to.name) })) {
      await say('menu.stoppedEvolving', { pokemonName: preName });
      await view.endEvolution();
      return null;
    }
    await sayTimed('menu.evolutionDone', { pokemonName: preName, evolvedPokemonName: mon(to).name }, { promptDelay: 4000 });
    const outcome = { species: to.name, baseSpecies: to.baseSpecies, name: nicknamed ? member.name : to.name, moves: member.moves.map(m => ({ ...m })) };

    const learnGen = byUid(member.uid)?.m?.learnGen;
    for (const id of [...new Set(evolutionLevelMoves(learnsetOf(levelUpAt(levelUp, learnGen), to), member.level, learnGen))]) {
      if (outcome.moves.some(m => m.id === id)) continue;
      const move = battle.dex.moves.get(id);
      if (!move.exists) continue;
      const pp = newMovePP(battle, move), slot = { id: move.id, pp, maxpp: pp };
      const pokemonName = mon(to).name;
      if (outcome.moves.length < 4) {
        outcome.moves.push(slot);
        await learned(pokemonName, names.move(move.id), true);
        continue;
      }
      const summary = { ...mon(to), dexNumber: to.num, ball: byUid(member.uid)?.pokeball };
      const moves = outcome.moves.map(m => learnMoveOption(battle, names, m.id, m.pp, m.maxpp, lang));
      await learnFlow({ mon: summary, moves, newMove: learnMoveOption(battle, names, move.id, pp, pp, lang), inEvolution: true,
        commit: index => { if (index !== null) outcome.moves[index] = slot; } });
    }
    await view.endEvolution(); // EndEvolutionPhase: back to the battle screen after learning the moves
    return outcome;
  }

  return { present, summonInfo, afterBattle, learnFlow, state: { tracked } };
}
