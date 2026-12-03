import { createStoryBattle, extractResult } from '../engine/core.mjs';
import { createProtocolReader } from './parse.js';
import { createSteps } from './steps.js';
import { arrange } from './order.js'; // grouping + ordering table (R1-R6)
import { text, nameWithAffix, screenLog, recordingView } from './text.js';
import { checkLang, DEFAULT_LANG } from './lang.js';
import { simpleAI, isReviving, lockedTurn } from './simple-ai.js';
import { monView } from './mon.js';
import { gimmickOptions, gimmickSuffix, specGimmicks, zMoveOptions, maxMoveOptions, maxEntries, maxDeniedSource, prefetchCutIns } from './steps-mega.js'; // Mega Evolution, Terastallization, Z-Moves, Ultra Burst, Dynamax
import { createBag } from './bag.js';
import { createRun } from './run.js'; // running away
import { summaryView } from './summary.js'; // summary screen
import { loadExpText } from './steps-exp.js';
import { effectText } from './steps-effects.js'; // blocked-move and hidden-trap text (text-effects-<lang>.json)
import { pokemonName } from './bag.js';
import { moveMenuInfo } from './move-info.js';
import { replaceMove } from '../engine/exp.mjs'; // snapshot input 'learn'
import { chooseEnemyParts, hasEnemyItem } from '../engine/bag.mjs'; // boss healing items (ai/index.js 'item <item>' parts)
import { formatRules } from '../engine/rules.mjs'; // Champions rules: no Key Stone asked (steps-mega.js specGimmicks)
import { battleRuleGen } from '../engine/generation.mjs'; // the battle's rule generation (0.1.0 G2 - steps-mega.js specGimmicks)
import { commitChoice } from '../ai/commit.js'; // AI state reflects only choices the engine accepted
import { chooseDouble } from './double.js';
import { moveTargets } from './targets.js';

export function partySlots(battle, names, lang, request, { trapped = false, reviving = false, options } = {}) {
  const side = battle.sides[0];

  const mine = battle.storyRaid?.owners ? i => !side.pokemon[i]?.m?.partner : () => true;
  return request.side.pokemon.flatMap((pokemon, i) => (mine(i) ? [{ pokemon, i }] : [])).map(({ pokemon, i }) => {

    const mon = monView(battle, names, pokemon.ident, pokemon.details, pokemon.condition, side.pokemon[i]?.maxhp);
    const slot = { ...mon, active: !!pokemon.active, fainted: / fnt$/.test(pokemon.condition) };
    // Slot menu "check summary" -> summary screen values (not shown in the menu without an engine Pokemon)
    if (side.pokemon[i]) slot.summary = summaryView(battle, names, pokemon, side.pokemon[i], options, lang);

    if (reviving) { if (!slot.fainted) slot.blocked = text('party-ui-handler.hasEnergy', { pokemonName: mon.name }, lang); }
    else if (slot.fainted) slot.blocked = text('party-ui-handler.noEnergy', { pokemonName: mon.name }, lang);
    else if (trapped && !slot.active) slot.blocked = text('battle.noEscapeSwitch', {}, lang);
    if (battle.storyRaid?.owners) slot.index = i;
    return slot;
  });
}

function partnerParty(battle, names) {

  const raid = !!battle.storyRaid?.owners, side = raid ? battle.sides[0] : battle.sides[0].allySide;
  if (!side?.pokemon.some(p => p.m.partner)) return null;
  const all = side.getRequestData().pokemon.map((pokemon, i) => ({ pokemon, i }));
  const party = list => list.slice(0, 6).map(({ pokemon, i }) => ({
    ...monView(battle, names, pokemon.ident, pokemon.details, pokemon.condition, side.pokemon[i]?.maxhp),
    active: !!pokemon.active, fainted: / fnt$/.test(pokemon.condition) }));
  if (!raid) return { name: side.name, party: party(all) };
  const pages = [...new Set(battle.storyRaid.owners.filter(Boolean))]
    .map(name => ({ name, party: party(all.filter(({ i }) => side.pokemon[i]?.m?.partner === name)) })).filter(page => page.party.length);
  return pages.length ? pages : null;
}

async function partnerPart(battle, enemyAI, request, i, memo) {
  if (request.forceSwitch) return 'switch';
  if (!memo.parts) {
    let choice = '';
    try { choice = await enemyAI(battle, 'p1'); } catch { choice = ''; }
    memo.parts = typeof choice === 'string' ? choice.split(',').map(part => part.trim()) : [];
  }
  const part = (memo.parts[i] ?? '').replace(/ (dynamax|mega|megax|megay|ultra|zmove|terastallize)$/, '');
  if (/^move \d+( -?\d+)?$/.test(part)) return part;
  const pokemon = battle.sides[0].active[i], active = request.active?.[i];
  if (!pokemon || pokemon.fainted || !active) return 'pass';
  const slot = active.moves.findIndex(option => !option.disabled && (option.pp ?? 1) > 0);
  const option = active.moves[Math.max(0, slot)];
  const where = moveTargets(battle, pokemon, option.target ?? battle.dex.moves.get(option.id).target);
  const foe = where.targets.find(t => !t.ally) ?? where.targets[0];
  return `move ${Math.max(0, slot) + 1}${where.choose && foe ? ` ${foe.loc}` : ''}`;
}

export { isReviving };

function switchChoice(choice, party, { reviving = false } = {}) {
  const slot = party[choice?.slot];
  if (choice?.kind !== 'switch' || !Number.isInteger(choice.slot) || !slot || slot.blocked
    || (reviving ? !slot.fainted : slot.active || slot.fainted)) {
    throw new Error('Invalid player choice');
  }
  return `switch ${(slot.index ?? choice.slot) + 1}`;
}

const DENIED = {
  disable: 'battle.moveDisabled', encore: 'battle.moveDisabled', // DisabledTag :463, EncoreTag :1798
  taunt: 'own.moveDisabledTaunt', torment: 'battle.moveDisabledTorment', imprison: 'battle.moveDisabledImprison', // :3543 :3496 :3600
  healblock: 'battle.moveDisabledHealBlock', throatchop: 'battle.moveCannotBeSelected', // :3137 ThroatChoppedTag :391
  gravity: 'battle.moveDisabledGravity', belch: 'battle.moveDisabledBelch', stuffcheeks: 'battle.moveDisabledNoBerry',
  bloodmoon: 'battle.moveDisabledConsecutive', gigatonhammer: 'battle.moveDisabledConsecutive',
  choiceband: 'battle.canOnlyUseMove', choicescarf: 'battle.canOnlyUseMove', choicespecs: 'battle.canOnlyUseMove', // GorillaTacticsTag :539
  gorillatactics: 'battle.canOnlyUseMove',

  eragimmick: 'own.eraGimmickDisabled',
};
export function moveDeniedText(battle, names, option, lang = DEFAULT_LANG, pokemon = battle.sides[0].active[0]) {
  const name = pokemon ? pokemonName(names, pokemon) : '';
  const moveName = names.move(option.id);
  if ((option.pp ?? 1) <= 0) return effectText('battle.moveNoPp', {}, lang);
  const source = battle.dex.toID(option.disabledSource || pokemon?.moveSlots.find(slot => slot.id === option.id)?.disabledSource || '');
  const key = DENIED[source] ?? 'battle.moveCannotBeSelected';

  const locked = source === 'gorillatactics' ? pokemon?.abilityState?.choiceLock : pokemon?.volatiles?.choicelock?.move;
  const values = { pokemonName: name, pokemonNameWithAffix: name, moveName: key === 'battle.canOnlyUseMove' && locked ? names.move(locked) : moveName };
  return effectText(key, values, lang).trimEnd(); // trailing \n in the moveDisabledTorment source text
}

export function hiddenTrapText(battle, names, lang = DEFAULT_LANG, wild = false) {
  const trapper = battle.sides[1].active.find(foe => foe && !foe.fainted && foe.hp && battle.dex.abilities.get(foe.ability).onFoeTrapPokemon
    && foe.hasAbility(foe.ability));
  if (!trapper) return text('battle.noEscapeSwitch', {}, lang);
  const name = nameWithAffix(lang, wild, !!battle.storyRaid)(pokemonName(names, trapper), 'enemy');
  return effectText('ability-trigger.arenaTrap', { pokemonNameWithAffix: name, pokemonName: name, abilityName: names.ability(trapper.ability) }, lang);
}

export const SNAPSHOT_VERSION = 1;

const unresumable = reason => Object.assign(new Error(`복원할 수 없는 스냅샷입니다 (${reason})`),
  { why: 'unresumable', unresumable: true });

function hashText(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function fingerprint(battle) {
  const parts = [battle.format.id];
  for (const side of battle.sides) {
    for (const p of side.pokemon) {
      const moves = p.baseMoveSlots.map(slot => {
        const m = battle.dex.moves.get(slot.id);
        return [m.id, m.type, m.category, m.basePower, m.accuracy, m.pp, m.priority];
      });
      parts.push([p.species.id, p.species.types, p.species.baseStats, p.baseAbility, p.item, moves]);
    }
  }
  return hashText(JSON.stringify(parts));
}

export const stateCheck = battle => hashText(battle.log.filter(line => !line.startsWith('|t:|')).join('\n'));

export const battlePoint = battle => ({ turn: battle.turn, check: stateCheck(battle) });

function seedText(seed) {
  const text = Array.isArray(seed) ? seed.join(',') : String(seed ?? '');
  if (!/^(sodium,|gen5,|[0-9])/.test(text)) throw new TypeError(`PRNG 씨앗이 아닙니다: ${text}`);
  return text;
}

export function rerollSnapshot(snapshot, seed) {
  checkSnapshot(snapshot);
  return { ...structuredClone(snapshot), reseeds: [...(snapshot.reseeds ?? []), { at: snapshot.inputs.length, seed: seedText(seed) }] };
}

export function buildEngine(sim, spec, options, names, lang) {
  const battle = createStoryBattle(sim, spec, options);
  try {
    const wild = isWild(spec);

    const bag = spec.raid ? null : createBag({ sim, battle, names, spec: spec.bag, wild, lang });
    // Command menu "Run" (engine/run.mjs). In a trainer battle, a forfeit confirmation
    const run = createRun({ sim, battle, names, wild, lang });
    return { battle, wild, bag, run };
  } catch (error) {
    battle.destroy();
    throw error;
  }
}

export function replaySnapshot(battle, from, fp, input) {
  if (from.fp !== undefined && from.fp !== fp) throw unresumable('규칙·자료가 저장할 때와 다름');

  const reseeds = from.reseeds ?? [];
  const reseedAt = count => { for (const r of reseeds) if (r.at === count) battle.prng.setSeed(r.seed); };
  from.inputs.forEach((entry, i) => { reseedAt(i); input(entry); });
  reseedAt(from.inputs.length);

  if (from.check !== undefined && (battle.turn !== from.turn || stateCheck(battle) !== from.check)) {
    throw unresumable(`턴 ${from.turn} 상태가 다시 넣은 판(턴 ${battle.turn})과 다름`);
  }
}

export function snapshotResult(sim, snapshot, options = {}) {
  checkSnapshot(snapshot);
  const { battle, bag, run } = buildEngine(sim, snapshot.spec, options, null, DEFAULT_LANG);
  try {
    replaySnapshot(battle, snapshot, fingerprint(battle), entry => applyInput({ battle, bag, run }, entry));
    return extractResult(sim, battle);
  } finally {
    battle.destroy();
  }
}

export async function snapshotLines(sim, snapshot, { lang = DEFAULT_LANG, names, options = {} } = {}) {
  checkSnapshot(snapshot);
  checkLang(lang);
  await loadExpText(lang);
  const { battle, wild, bag, run } = buildEngine(sim, snapshot.spec, options, names, lang);
  try {
    replaySnapshot(battle, snapshot, fingerprint(battle), entry => applyInput({ battle, bag, run }, entry));
    const screen = screenLog(), marks = {};
    const view = recordingView(screen.add);
    const step = createSteps({ battle, view, names, warn: () => {}, bag, options, run, mode: { silent: true }, wild, lang, onInput: () => {} });
    for (const item of arrange(createProtocolReader().read(battle.log, battle.storyLogMeta))) {
      await step(item);
      if (item.kind === 'turn') marks[Number(item.args[0])] = screen.lines.length;
    }
    await step.flush();
    return { lines: screen.lines, hp: screen.hp, marks };
  } finally {
    battle.destroy();
  }
}

export function applyInput({ battle, bag, run }, input) {
  const [who, choice] = input;
  if (who === 'p1') return run.owns(choice) ? run.commit(choice) : bag?.owns(choice) ? bag.commit(choice) : battle.choose('p1', choice);

  if ((who === 'p2' || who === 'p4') && hasEnemyItem(choice)) return chooseEnemyParts(battle, choice, who).ok;

  if (who === 'p2' || who === 'p3' || who === 'p4') return battle.choose(who, choice);
  if (who === 'learn') { replaceMove(battle, input[1], input[2], input[3]); return true; }
  throw new Error(`Unknown snapshot input: ${who}`);
}

function filledSpec(battle, spec) {
  const copy = JSON.parse(JSON.stringify(spec));
  copy.seed = battle.prngSeed;

  for (const [key, half] of [['p1', 0], ['p2', 1], ['partner', 0], ['foePartner', 1]]) {
    if (!copy[key]) continue;
    const engine = battle.sides.filter(side => side.n % 2 === half).flatMap(side => side.pokemon)
      .filter(p => (key === 'partner' ? !!p.m.partner : key === 'foePartner' ? !!p.m.trainer || (p.side.n === 3 && !p.m.split) : !p.m.partner && !p.m.trainer && (p.side.n < 2 || p.m.split)));
    const waiting = key === 'foePartner' ? battle.storyWaiting : null;

    for (const seat of Array.isArray(copy[key]) ? copy[key] : [copy[key]]) seat.team = seat.team.map((member, i) => {
      const pokemon = engine.find(p => p.m.uid === member.uid);
      if (!pokemon && !waiting) return member;

      const given = pokemon && (({ dynamaxLevel, gigantamax, ...rest }) => rest)(pokemon.set);
      const set = pokemon ? { ...JSON.parse(JSON.stringify(given)), ...pokemon.m.start } : JSON.parse(JSON.stringify(waiting[i]));

      set.shiny = !!set.shiny;
      return { ...member, set };
    });
  }
  return copy;
}

export function restartSpec(from, seed) {
  const spec = from?.v === SNAPSHOT_VERSION ? from.spec : from;
  if (!spec?.p1?.team?.length || !spec?.p2?.team?.length) throw new Error('다시 시작할 수 없는 spec 입니다');
  return { ...structuredClone(spec), seed: seedText(seed) };
}

export function checkSnapshot(from) {
  if (!from || typeof from !== 'object' || from.v !== SNAPSHOT_VERSION || !from.spec || !Array.isArray(from.inputs)) {
    throw unresumable(`판 ${from?.v ?? '없음'}, 지금 ${SNAPSHOT_VERSION}`);
  }
  if (from.reseeds !== undefined && (!Array.isArray(from.reseeds)
    || from.reseeds.some(r => !Number.isInteger(r?.at) || r.at < 0 || r.at > from.inputs.length || typeof r.seed !== 'string'))) {
    throw unresumable('reseeds');
  }
}

export const isWild = spec => !!(spec?.wild ?? spec?.bag?.wild);

export const silentView = new Proxy({}, { get: (_, key) => (key === 'then' ? undefined : async () => undefined) });

export async function runBattle({ sim, spec, options = {}, view, names, lang = DEFAULT_LANG, enemyAI = simpleAI,
  warnings = [], development = true, from, onTurn, onBattle, replayView = silentView, commands = null }) {
  checkLang(lang);
  if (from) { checkSnapshot(from); spec = from.spec; }
  for (const side of [spec.p1, spec.p2]) {
    if (!side.team.length || side.team.length > 6) throw new Error('Each side needs 1–6 Pokemon (singles)');
  }

  await loadExpText(lang);
  const { battle, wild, bag, run } = buildEngine(sim, spec, options, names, lang);

  try {
    // Snapshot: initial state + input log (SNAPSHOT_VERSION above)
    const baseSpec = from ? from.spec : filledSpec(battle, spec);
    const fp = fingerprint(battle); // before any input (teams before form changes)
    const inputs = [];
    const input = entry => { inputs.push(structuredClone(entry)); return applyInput({ battle, bag, run }, entry); };
    const reseeds = from?.reseeds ?? [];
    if (from) {
      replaySnapshot(battle, from, fp, input);
      enemyAI.loadState?.(battle, from.ai);
    }
    let latest = null, final = null;
    let asking = false; // waiting on the player's choice (command menu or a forced switch)
    let shown = 0;
    const takeSnapshot = () => ({ v: SNAPSHOT_VERSION, spec: baseSpec, inputs: structuredClone(inputs),
      ai: enemyAI.saveState?.(battle) ?? null, turn: battle.turn, fp, check: stateCheck(battle),
      ...(reseeds.length ? { reseeds: structuredClone(reseeds) } : {}) });
    onBattle?.({

      progress: () => final ?? { turn: battle.turn, ended: battle.ended, log: [...battle.log], result: extractResult(sim, battle), shown },
      /** Snapshot from the latest command choice (null if none) */
      snapshot: () => latest,

      position: () => (asking ? { point: battlePoint(battle), snapshot: takeSnapshot() } : null),
    });

    const battleOptions = spec.dynamaxShown === true ? { ...options, dynamaxShown: true } : options;

    const gimmicks = specGimmicks(spec, { champions: formatRules(sim, battle.format).champions, gen: battleRuleGen(battle), battle }); // the generation rule's table too (0.1.0 G2)
    const seen = new Set(warnings);
    const warn = kind => {
      if (seen.has(kind)) return;
      seen.add(kind);
      warnings.push(kind);
      if (development) console.warn(`[director] Unhandled protocol: ${kind}`);
    };

    const moveInfo = (moveId, user, target, as = false) => moveMenuInfo(battle, moveId, user, target,
      { sim, abilityShown: uid => step.abilityShown(uid), z: as === true || as === 'z', max: as === 'max' });
    // a raid partner's AI parts: once per request
    let memo = { request: null };
    const turnMemo = request => (memo.request === request ? memo : (memo = { request }));
    async function choosePlayer(request) {

      if (battle.activePerHalf > 1) {
        return chooseDouble({ battle, view, names, lang, run, bag, gimmicks, switchChoice, moveDeniedText, moveInfo,
          partySlots: (req, extra) => partySlots(battle, names, lang, req, { ...extra, options: battleOptions }),
          partner: () => partnerParty(battle, names),
          ...(battle.storyRaid?.owners ? { ownerAt: i => battle.storyRaid.owners[i] ?? null, partnerPart: (req, i) => partnerPart(battle, enemyAI, req, i, turnMemo(req)) } : {}) }, request);
      }
      if (request.forceSwitch) {

        const reviving = isReviving(request);
        const party = partySlots(battle, names, lang, request, { reviving, options: battleOptions });
        return switchChoice(await view.chooseSwitch({ party, forced: true, ...(reviving ? { revive: true } : {}) }), party, { reviving });
      }
      const options = request.active?.[0]?.moves;
      if (!options?.length) throw new Error('No player move request');
      // A locked turn: no menu (showing it would stall - with no pp the view blocks that slot as "no PP")
      if (lockedTurn(request.active[0])) return 'move 1';

      const user = battle.sides[0].active[0], maxed = maxEntries(request, user);
      const moves = options.map((option, i) => {
        const blocked = maxed ? (maxed[i]?.disabled ? { ...option, disabledSource: maxDeniedSource(user) } : null)
          : option.disabled || (option.pp ?? 1) <= 0 ? option : null;
        return {
          id: option.id, name: names.move(option.id),

          pp: option.pp, maxpp: option.maxpp, disabled: maxed ? !!maxed[i]?.disabled : !!option.disabled,

          ...(blocked ? { blocked: moveDeniedText(battle, names, blocked, lang) } : {}),

          ...moveInfo(option.id, user, battle.sides[1].active[0]),
        };
      });
      const party = partySlots(battle, names, lang, request, { trapped: !!request.active[0].trapped, options: battleOptions });

      const z = zMoveOptions({ names, lang, moveInfo }, request, gimmicks, 0, user, () => battle.sides[1].active[0]);
      prefetchCutIns(battle, view, request, gimmicks);

      const dynamax = maxMoveOptions({ names, moveInfo }, request, gimmicks, 0, user, () => battle.sides[1].active[0]);
      const choice = await view.chooseAction({ moves, canSwitch: true, party, ...gimmickOptions(request, gimmicks), ...(z ? { z } : {}), ...dynamax,
        ...(bag ? { bag: bag.menu(party) } : {}), run: run.menu() }); // run
      if (choice?.kind === 'switch') return switchChoice(choice, party);
      if (choice?.kind === 'run') return run.choice();
      if (choice?.kind === 'item' && bag) return bag.choice(choice, party);

      if (choice?.kind !== 'move' || !Number.isInteger(choice.index) || !moves[choice.index] || (!choice.dynamax && moves[choice.index].disabled)) {
        throw new Error('Invalid player choice');
      }
      return `move ${choice.index + 1}${gimmickSuffix(choice, request, gimmicks)}`; // ' mega' / ' terastallize' / ' ultra' / ' zmove' / ' dynamax'
    }
    const reader = createProtocolReader();

    const mode = { silent: !!from };
    let current = from ? replayView : view;
    const stepView = new Proxy({}, { get: (_, key) => current[key] });
    const step = createSteps({ battle, view: stepView, names, warn, bag, options, run, mode, wild, lang, // run
      onInput: entry => inputs.push(structuredClone(entry)) });
    let turns = 0;
    if (from) {
      for (const item of arrange(reader.read(battle.log, battle.storyLogMeta))) await step(item);
      await step.flush();
      shown = reader.cursor; // past logs are already over
      mode.silent = false; current = view;

      if (!battle.ended) await view.restore?.(step.restoreState());
    }
    while (true) {

      const events = reader.read(battle.log, battle.storyLogMeta);
      const waiting = new Set(events);
      for (const item of arrange(events)) {
        if (!item.cue) {
          waiting.delete(item);
          const firstWaiting = events.find(e => waiting.has(e));
          const upto = firstWaiting ? events[events.indexOf(firstWaiting) - 1] : events.at(-1);
          shown = Math.max(shown, (upto && reader.endOf(upto)) ?? shown);
        }
        await step(item);
      }
      await step.flush();
      if (battle.ended) {
        // The single final result. After the evolution screens modify it, progress() publishes this same object
        const result = { ...extractResult(sim, battle), log: [...battle.log] };

        try { await step.afterBattle(result); }
        catch (error) {
          if (error?.name === 'AbortError') throw error;
          result.evolutionError = String(error?.message ?? error);
          if (development) console.warn('[director] evolution failed; battle result kept', error);
          try { await view.endEvolution?.(); await view.showEnd?.(); } catch { /* already closed: leave it */ } // end text + down-arrow
        }
        final = { turn: battle.turn, ended: true, log: result.log, result, shown: result.log.length };
        return result;
      }
      if (++turns > 1000) throw new Error('Battle did not finish within 1000 choices');
      const request = battle.sides[0].activeRequest;

      const others = battle.sides.slice(1).filter(side => side.activeRequest && !side.activeRequest.wait).map(side => side.id);

      if (request && !request.wait && !request.forceSwitch && request.active) {
        latest = takeSnapshot();
        if (onTurn) {
          try { Promise.resolve(onTurn(latest)).catch(error => { if (development) console.warn('[director] onTurn failed', error); }); }
          catch (error) { if (development) console.warn('[director] onTurn failed', error); }
        }
      }
      const planned = request && !request.wait ? commands?.take(battlePoint(battle)) : null;
      if (planned) {
        for (const entry of planned.inputs) if (!input(entry)) throw new Error(`Engine rejected planned input: ${JSON.stringify(entry)}`);
        enemyAI.loadState?.(battle, planned.ai);
        continue;
      }
      asking = !request?.wait;
      const playerChoice = request?.wait ? undefined : await choosePlayer(request ?? {}).finally(() => { asking = false; });
      // Forfeit: ends at once (the foe is not asked)
      if (playerChoice && run.ends(playerChoice)) {
        if (!input(['p1', playerChoice])) throw new Error('Engine rejected forfeit');
        continue;
      }

      const otherChoices = [];
      for (const id of others) otherChoices.push([id, await enemyAI(battle, id)]);
      if (!playerChoice && !otherChoices.length) throw new Error('Both sides are waiting without an update');

      if (playerChoice && !input(['p1', playerChoice])) {

        const parts = typeof playerChoice === 'string' ? playerChoice.split(', ') : (playerChoice.parts ?? []).map(part => (typeof part === 'string' ? part : ''));
        const retried = battle.sides[0].activeRequest?.active ?? [];
        const trapped = parts.findIndex((part, i) => part.startsWith('switch') && retried[i]?.trapped);
        if (trapped >= 0) {
          await view.message(hiddenTrapText(battle, names, lang, wild), { wait: true });
          continue;
        }

        const blocked = parts.map((part, i) => ({ i, option: retried[i]?.moves?.[(/^move (\d+)/.exec(part)?.[1] ?? 0) - 1] }))
          .find(({ option }) => option?.disabled);
        if (blocked) {
          await view.message(moveDeniedText(battle, names, blocked.option, lang, battle.sides[0].active[blocked.i]), { wait: true });
          continue;
        }
        throw new Error(`Engine rejected player choice: ${playerChoice} (${battle.sides[0].choice.error})`);
      }

      if (playerChoice) commitChoice(battle, 'p1', playerChoice);
      for (const [id, choice] of otherChoices) {
        if (!input([id, choice])) throw new Error(`Engine rejected ${id === 'p3' ? 'partner' : 'enemy'} choice: ${choice}`);
        commitChoice(battle, id, choice);
      }
    }
  } finally {

    battle.destroy();
  }
}
