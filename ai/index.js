// from pokerogue src/phases/enemy-command-phase.ts, src/field/pokemon.ts (getNextMove, getNextTargets), src/field/trainer.ts @ 7d7da4a8 (AGPL-3.0-only)
// Modified for PokeTale on 2026-12-02. See view/LICENSE-NOTE.md.

import { genHas } from '../engine/generation.mjs';
import { snapshot, restore, rolloutMove, tryChoice, applyGimmick, atSlot, activeMaxMove } from './engine-copy.js';
import { partyMatchupScores, getMatchupScore, sortScores, nextSummonIndex } from './matchup.js';
import { targetScore, targetWeight, combineScores, tableEntry, zPowerScore, maxEffectScore, maxEntry } from './move-score.js';
import { liveSeedText, deriveSeed, createRng } from './rng.js';
import { lookahead, switchChoices } from './lookahead.js';
import { DEFAULT_POLICY, bossHealItems } from './policy.js';
import { checkEnemyItem, toolsOn } from '../engine/bag.mjs';
import { trainerOf, twinSeat } from '../engine/seats.mjs';
import { usedMoves } from '../engine/used-moves.mjs';
import { holdDecision } from './commit.js';
import { moveTargets } from '../director/targets.js';
import { isReviving } from '../director/simple-ai.js';

export { DEFAULT_POLICY, bossHealItems };

/** Difficulties on the settings screen (in ascending order) */
export const DIFFICULTIES = ['easy', 'normal', 'hard', 'max'];

export function gimmickRules(foeGimmick, gen = null) {
  const rules = foeGimmick === 'tera' ? { mega: false, tera: 'ace', z: false, dynamax: false }
    : foeGimmick === 'mega' ? { mega: true, tera: 'never', z: false, dynamax: false }
      : foeGimmick === 'z' ? { mega: false, tera: 'never', z: true, dynamax: false }
        : foeGimmick === 'dynamax' ? { mega: false, tera: 'never', z: false, dynamax: true }
          : foeGimmick != null ? { mega: false, tera: 'never', z: false, dynamax: false } : {};
  if (gen == null) return rules;
  return { ...rules, ...(genHas(gen, 'mega') ? {} : { mega: false }), ...(genHas(gen, 'tera') ? {} : { tera: 'never' }),
    ...(genHas(gen, 'z') ? {} : { z: false }), ...(genHas(gen, 'dynamax') ? {} : { dynamax: false }) };
}

export function aiTier({ trainer = true, difficulty = 'normal', boss = false } = {}) {
  if (!trainer) return 'wild';
  const level = DIFFICULTIES.includes(difficulty) ? DIFFICULTIES.indexOf(difficulty) : 1;
  if (!boss) return DIFFICULTIES[level];
  return level === DIFFICULTIES.length - 1 ? 'hidden' : DIFFICULTIES[level + 1];
}

export function createEnemyAI(sim, options = {}) {
  const policy = options.policy ?? DEFAULT_POLICY;
  const opts = settle({ trainer: true, difficulty: 'normal', boss: false, bossPokemon: false, mega: policy.megaAsap, ...options, policy });

  const partnerOpts = settle({ ...opts, trainer: true, boss: false, bossTrainer: false, bossPokemon: false, healItems: false,
    tera: undefined, dynamax: false, difficulty: policy.partner.difficulty });

  const optsOf = (sideId, battle) => (sideId === 'p3' || (sideId === 'p1' && battle?.storyRaid) ? partnerOpts : opts);

  const states = new WeakMap();
  const fresh = () => ({ switchCounter: 0, itemsLeft: null });
  const stateOf = (battle, half) => {
    if (!states.has(battle)) states.set(battle, [fresh(), fresh()]);
    return states.get(battle)[half];
  };
  const halfOf = (battle, sideId) => battle.getSide(sideId).n % 2;

  const held = new WeakMap();
  const heldOf = battle => { if (!held.has(battle)) held.set(battle, [null, null]); return held.get(battle); };

  const healPlan = (sideId, liveSide, twin) => {
    if (!opts.trainer || !opts.boss || opts.healItems === false || (sideId !== 'p2' && !twin)) return null;
    const team = [...liveSide.team, ...(twin?.team ?? [])];
    return opts.healItems ?? bossHealItems(team.map(set => set.level || 100), policy);
  };
  const report = info => {
    if (opts.onDecision) opts.onDecision(info);
    else if (info.kind === 'error' || info.problems) console.warn('[enemy AI]', info.kind === 'error' ? `${info.stage}: ${info.error}` : info.problems);
  };

  // spent: gimmicks its twin seat has used this turn that its record does not show (director/plan.js, a choice re-decided after the engine turned one down)
  function enemyAI(battle, sideId, given = [], spent = {}) {
    const t0 = now();
    const liveSide = battle.getSide(sideId);
    const request = liveSide.activeRequest;
    if (!request || request.wait) throw new Error(`${sideId}: 기다리는 중인 요청에는 AI 를 부르지 않는다`);
    if (request.teamPreview) return 'default';
    const half = halfOf(battle, sideId), state = stateOf(battle, half), seatOpts = optsOf(sideId, battle), twin = twinSeat(liveSide);
    const plan = healPlan(sideId, liveSide, twin);
    if (plan && state.itemsLeft === null) state.itemsLeft = plan.count; // initial count (start value, independent of decisions)
    const forced = !!request.forceSwitch, turns = heldOf(battle);
    const earlier = !forced && turns[half]?.turn === battle.turn && !turns[half].sides.includes(sideId) ? turns[half] : null;
    const start = earlier?.state ?? { switchCounter: state.switchCounter, itemsLeft: state.itemsLeft };
    const problems = [];
    let ctx = null, decision;
    try {
      ctx = openDecision(sim, battle, sideId, request, liveSide, seatOpts, problems);

      decision = decide(ctx, start, plan, given, { gimmick: !!(twin && (earlier?.gimmickUsed || spent.gimmick)), z: !!(twin && (earlier?.zUsed || spent.z)),
        kinds: twin ? [...(earlier?.kinds ?? []), ...(spent.kinds ?? [])] : null });
    } catch (error) {

      decision = { info: { kind: 'error', stage: error?.stage ?? 'decide', error: String(error?.stack || error), choice: 'default' }, parts: null };
    } finally {
      ctx?.close();
    }
    const { info, parts } = decision;
    if (info.choice === 'default') info.choice = fallbackChoice(battle, liveSide, request, keptParts(info, given));
    if (problems.length) info.problems = problems;
    info.tier = seatOpts.tier;
    if (!forced) {
      turns[half] = { turn: battle.turn, sides: [...(earlier?.sides ?? []), sideId], state: parts ? parts.reduce(partState, start) : start,
        kinds: decision.kinds, gimmickUsed: !!(earlier?.gimmickUsed || decision.gimmickUsed), zUsed: !!(earlier?.zUsed || decision.zUsed) };
    }

    const decided = info.choice;
    holdDecision(battle, sideId, accepted => {
      if (forced) return;
      if (turns[half]?.sides.includes(sideId)) turns[half] = null;
      const live = stateOf(battle, half), base = { switchCounter: live.switchCounter, itemsLeft: live.itemsLeft };
      if (accepted !== decided) Object.assign(live, acceptedState(base, accepted));
      else if (parts) Object.assign(live, parts.reduce(partState, base));
    });
    info.ms = now() - t0;
    report(info);
    return info.choice;
  }

  enemyAI.saveState = battle => {
    const [mine, foes] = [stateOf(battle, 0), stateOf(battle, 1)];
    return { switchCounter: foes.switchCounter, ...(foes.itemsLeft !== null ? { itemsLeft: foes.itemsLeft } : {}),
      ...(battle.sides.length > 2 ? { partner: { switchCounter: mine.switchCounter } } : {}) };
  };
  enemyAI.loadState = (battle, saved) => {
    held.delete(battle);
    states.set(battle, [{ switchCounter: Number(saved?.partner?.switchCounter) || 0, itemsLeft: null },
      { switchCounter: Number(saved?.switchCounter) || 0, itemsLeft: Number.isInteger(saved?.itemsLeft) ? saved.itemsLeft : null }]);
  };
  // The gimmick this side's AI would add this turn to the move at a slot that the chat wrote for a position ('' for none - director/plan.js resolveFoe).
  // It decides nothing: no held decision, no turn record, no AI state
  enemyAI.gimmickFor = (battle, sideId, i, slot, used = {}, at = null) => {
    const liveSide = battle.getSide(sideId);
    const request = liveSide?.activeRequest;
    const active = request?.active?.[i];
    if (!active || request.wait || request.forceSwitch || request.teamPreview) return '';
    const raid = liveSide.n === 1 && !!battle.storyRaid;
    if (!raid && !active.canMegaEvo && !active.canUltraBurst && !active.canTerastallize && !active.canDynamax && !active.canZMove?.some?.(Boolean)) return '';
    const half = halfOf(battle, sideId), twin = twinSeat(liveSide), turns = heldOf(battle);
    const earlier = turns[half]?.turn === battle.turn && !turns[half].sides.includes(sideId) ? turns[half] : null;
    const problems = [];
    let ctx = null;
    try {
      ctx = openDecision(sim, battle, sideId, request, liveSide, optsOf(sideId, battle), problems);
      const turn = { parts: [], taken: new Set(), gimmickUsed: !!(used.gimmick || (twin && earlier?.gimmickUsed)), zUsed: !!(used.z || (twin && earlier?.zUsed)),
        kinds: new Set([...(used.kinds ?? []), ...(twin ? earlier?.kinds ?? [] : [])]) };
      const gimmick = gimmickOn(ctx, seatOf(ctx, i, turn), slot, at);
      if (problems.length) report({ kind: 'gimmick', position: i, slot, gimmick, problems });
      return gimmick;
    } catch (error) {
      report({ kind: 'error', stage: 'gimmick', error: String(error?.stack || error), choice: '' });
      return '';
    } finally {
      ctx?.close();
    }
  };
  enemyAI.tier = opts.tier;
  return enemyAI;
}

function settle(opts) {
  opts.bossTrainer ??= opts.boss;
  opts.tera ??= opts.bossTrainer ? opts.policy.tera.bossTrainer : opts.policy.tera.trainer;
  opts.z ??= opts.policy.zMove.use;
  opts.dynamax ??= opts.policy.dynamax.use;
  opts.tier = aiTier(opts);
  return opts;
}

const now = () => (globalThis.performance?.now ? globalThis.performance.now() : Date.now());

function openDecision(sim, battle, sideId, request, liveSide, opts, problems) {
  const json = snapshot(battle);
  const seed = deriveSeed(liveSeedText(battle), battle.turn, sideId, request.rqid ?? '');
  const probe = restore(sim, json, seed);
  const ctx = {
    sim, json, seed, sideId, request, liveSide, opts, problems, probe,
    side: probe.getSide(sideId),
    rng: createRng(deriveSeed('ai', ...seed)),
    rolls: new Map(),
    scenes: new Map(), // forms to score, by field position (after the gimmick: gimmickScene)

    raid: liveSide.n === 1 && battle.storyRaid ? battle.storyRaid : null,
    close() {
      probe.destroy();
      for (const scene of ctx.scenes.values()) if (scene.battle !== probe) scene.battle.destroy();
    },
  };
  return ctx;
}

function decide(ctx, start, plan, given, used) {
  const { request } = ctx;
  const turn = { parts: [], taken: new Set(), gimmickUsed: used.gimmick, zUsed: used.z, kinds: new Set(used.kinds), given: !!given[0] };
  for (const part of given) {
    if (/^switch /.test(part ?? '')) turn.taken.add(Number(part.slice(7))); // a later position's given switch too
    // a later position's given gimmick too (director/plan.js resolveFoe): it counts toward the turn's limits
    const kind = / (mega|terastallize|ultra|dynamax)$/.exec(part ?? '')?.[1];
    if (/ zmove$/.test(part ?? '')) turn.zUsed = true;
    else if (kind) { turn.gimmickUsed = true; turn.kinds.add(kind); }
  }
  let state = start;
  const slots = [];
  const count = (request.forceSwitch ?? request.active).length;
  for (let i = 0; i < count; i++) {
    const info = given[i] ? { kind: 'given', choice: given[i] }
      : request.forceSwitch ? forcedSlot(ctx, i, turn) : commandSlot(ctx, seatOf(ctx, i, turn), state, plan, turn);
    if (!['item', 'given'].includes(info.kind) && info.choice !== 'default') info.choice = validate(ctx, i, info, turn);
    slots.push(info);
    if (info.choice === 'default') break; // the engine's default from here on (enemyAI: fallbackChoice)
    turn.parts.push(info.choice);
    if (/^switch /.test(info.choice)) turn.taken.add(Number(info.choice.slice(7)));
    const kind = / (mega|terastallize|ultra|dynamax)$/.exec(info.choice)?.[1];
    if (kind) { turn.gimmickUsed = true; turn.kinds.add(kind); }
    if (/ zmove$/.test(info.choice)) turn.zUsed = true;
    state = partState(state, info.choice);
  }
  let choice = slots.at(-1).choice === 'default' ? 'default' : turn.parts.join(', ');
  const extras = choice !== 'default' && !request.forceSwitch ? raidExtras(ctx, turn) : [];
  if (extras.length) choice = [choice, ...extras.map(extra => extra.choice)].join(', ');
  const info = count === 1 ? (extras.length ? { ...slots[0], choice, extras } : slots[0]) : { kind: 'double', choice, slots, ...(extras.length ? { extras } : {}) };
  // parts: what changes the AI state once accepted (none for a forced switch)
  return { info, parts: request.forceSwitch ? null : turn.parts, kinds: [...turn.kinds], gimmickUsed: turn.gimmickUsed, zUsed: turn.zUsed };
}

function raidExtras(ctx, turn) {
  const { raid } = ctx;
  if (!raid || raid.actions <= 1) return [];
  const seat = seatOf(ctx, 0, turn);
  if (!seat.user || seat.user.fainted || seat.user.getLockedMove()) return [];
  const extras = [];

  let maxLeft = (raid.maxPerTurn ?? 1) - ((turn.given ? / dynamax$/.test(turn.parts[0] ?? '') : seat.max) ? 1 : 0); // a given first action: whether it is a Max Move
  for (let k = 1; k < raid.actions; k++) {
    const extra = chooseMove(ctx, { ...seat, max: maxLeft > 0 && raidMaxRoll(ctx, seat) });
    if (extra.choice === 'default') break;
    if (/ dynamax$/.test(extra.choice)) maxLeft--;
    extras.push(extra);
  }
  return extras;
}

function raidMaxRoll(ctx, seat) {
  const [num, den] = ctx.raid.maxMoveChance ?? [0, 1];
  return ctx.rng.int(den) < num && maxPool({ ...seat, max: true, raid: true }).length > 0;
}

function partState(s, part) {
  if (part === 'pass') return s;
  const lower = Math.max(s.switchCounter - 1, 0);
  if (part.startsWith('item ')) return { ...s, switchCounter: lower, ...(s.itemsLeft !== null ? { itemsLeft: Math.max(0, s.itemsLeft - 1) } : {}) };
  if (/^switch /.test(part)) return { ...s, switchCounter: s.switchCounter + 1 };
  return { ...s, switchCounter: lower };
}

/** State when a choice other than the AI's pick is accepted, part by part */
function acceptedState(state, choice) {
  const parts = typeof choice === 'string' ? choice.split(',').map(part => part.trim()) : [''];
  return parts.reduce(partState, { switchCounter: state.switchCounter, itemsLeft: state.itemsLeft });
}

function accepts(ctx, parts, what) {
  const result = tryChoice(ctx.sim, ctx.json, ctx.seed, ctx.sideId, parts);
  if (result.error) ctx.problems.push({ type: 'degraded', what, choice: parts.at(-1), error: result.error });
  return result.accepted;
}

function commandSlot(ctx, seat, s, plan, turn) {
  const { opts, probe } = ctx;

  if (!seat.user || seat.user.fainted || seat.active.commanding) return { kind: 'pass', choice: 'pass' };

  const tools = toolsOn(ctx.liveSide.battle, ctx.liveSide.active[seat.i]);
  if (tools.length) return { kind: 'move', tools, ...chooseMove(ctx, seat, { attackOnly: tools.includes('taunt'), wild: tools.includes('distract') }) };
  if (plan && s.itemsLeft > 0 && wantsHeal(ctx, seat, plan.item)) {

    const koCheck = knockOutCheck(ctx, seat);
    if (!koCheck.ko) return { kind: 'item', choice: `item ${plan.item}`, itemsLeft: s.itemsLeft - 1, koCheck };
    return { kind: 'move', healSkipped: 'ko', ...chooseMove(ctx, seat) };
  }
  if (opts.tier === 'hidden' && probe.activePerHalf === 1) return chooseByLookahead(ctx, seat);
  const switched = opts.trainer && considerSwitch(ctx, seat, s.switchCounter, turn);
  // If the engine blocks the switch (trapped by a hidden ability etc.), fall through to move selection
  if (switched?.choice && !accepts(ctx, [...turn.parts, switched.choice], 'switch')) {
    switched.rejected = switched.choice;
    delete switched.choice;
  }
  if (switched?.choice) return { kind: 'switch', ...switched };
  return { kind: 'move', switchCheck: switched || null, ...chooseMove(ctx, seat) };
}

function wantsHeal(ctx, seat, item) {
  const { user } = seat;
  if (user.hp > user.maxhp * ctx.opts.policy.bossHeal.hpBelow) return false;
  return checkEnemyItem(ctx.probe, { item, position: seat.i, side: ctx.sideId }).ok;
}

function forcedSlot(ctx, i, turn) {
  if (!ctx.request.forceSwitch[i]) return { kind: 'pass', choice: 'pass' };
  return { kind: 'forceSwitch', ...chooseReplacement(ctx, i, turn) };
}

function chooseReplacement(ctx, i, turn) {
  const { probe, side, rng, request, opts, liveSide } = ctx;

  if (isReviving(request)) {
    const trainer = trainerOf(side.active[i]);
    const fainted = side.pokemon.map((pokemon, k) => ({ pokemon, index: k + 1 }))
      .filter(({ pokemon, index }) => pokemon.fainted && trainerOf(pokemon) === trainer && !turn.taken.has(index));
    if (!fainted.length) return { choice: 'default', revive: true };
    return { choice: `switch ${fainted[rng.int(fainted.length)].index}`, revive: true };
  }
  const scores = partyMatchupScores(probe, side, false, i, turn.taken);
  if (!scores.length) return { choice: 'pass', scores };
  if (opts.tier === 'easy') {

    const teamIndex = index => liveSide.team.indexOf(liveSide.pokemon[index - 1]?.set);
    const next = scores.slice().sort((a, b) => teamIndex(a.index) - teamIndex(b.index))[0];
    return { choice: `switch ${next.index}`, scores, order: 'team' };
  }
  return { choice: `switch ${nextSummonIndex(scores, rng)}`, scores };
}

function considerSwitch(ctx, seat, counter, turn) {
  const { probe, side, opts, rng } = ctx;
  if (opts.tier === 'easy') return null;
  const { user } = seat;

  if (user.getLockedMove()) return null;
  // isTrapped()
  if (user.trapped || seat.active.trapped) return null;
  const partyScores = partyMatchupScores(probe, side, true, seat.i, turn.taken);
  if (!partyScores.length) return null;
  const opponents = user.foes();
  if (!opponents.length) return null;
  const matchupScore = opponents.reduce((sum, opp) => sum + getMatchupScore(probe, user, opp), 0) / opponents.length;
  const sorted = sortScores(partyScores);
  const switchMultiplier = 1 - (counter ? 0.1 ** (1 / counter) : 0);
  const threshold = matchupScore * ((opts.bossTrainer ? 2 : 3) + (opts.tier === 'normal' ? 1 : 0));
  const result = { activeScore: matchupScore, partyScores, switchMultiplier, threshold };
  if (sorted[0].score * switchMultiplier >= threshold) result.choice = `switch ${nextSummonIndex(partyScores, rng)}`;
  return result;
}

function usableMoves(active) {
  return (active?.moves || []).map((m, i) => ({ ...m, slot: i + 1 }))
    .filter(m => !m.disabled && (m.pp === undefined || m.pp > 0));
}

function maxPool(seat) {
  const { active } = seat, dynamaxed = !!seat.user?.volatiles['dynamax'];

  return (active?.maxMoves?.maxMoves ?? []).map((m, k) => (m.disabled || (dynamaxed && active.moves[k]?.disabled) || (seat.raid && m.move === 'maxguard') ? null
    : { ...active.moves[k], slot: k + 1, target: m.target, maxMove: m.move })).filter(Boolean);
}

const poolOf = seat => (seat.max ? maxPool(seat) : usableMoves(seat.active));

function seatOf(ctx, i, turn) {
  const seats = ctx.seats ??= [];
  if (!seats[i]) {
    const active = ctx.request.active[i], user = ctx.side.active[i];
    const pokemon = ctx.liveSide.active[i], marked = pokemon?.m.trainerGimmicks;
    const blocked = kind => marked ? turn.kinds.has(kind) : turn.gimmickUsed;
    const seat = { i, active, user, gimmick: chooseGimmick(active, pokemon, ctx.liveSide, ctx.opts, blocked) };
    if (!seat.gimmick && !blocked('dynamax') && mayDynamax(ctx.opts, active, pokemon)) {
      if (ctx.opts.tier === 'hidden' && ctx.probe.activePerHalf === 1) seat.dynamaxBranch = true;
      else {
        const held = ctx.opts.policy.dynamax.hold.includes(ctx.opts.tier) || ctx.opts.tier === 'hidden' ? dynamaxHold(ctx, seat) : null;
        if (held) seat.dynamaxHeld = held;
        else seat.gimmick = 'dynamax';
      }
    }
    seat.max = (seat.gimmick === 'dynamax' || !!user?.volatiles['dynamax']) && !!active?.maxMoves;

    if (ctx.raid && seat.max) { seat.raid = true; seat.max = raidMaxRoll(ctx, seat); }

    const z = marked ? marked.includes('z') : ctx.opts.z || pokemon?.m.heldGimmick === 'z';
    if (!seat.gimmick && !turn.zUsed && active?.canZMove && z && ctx.opts.trainer && !twinSeat(ctx.liveSide)?.zMoveUsed) seat.zMoves = active.canZMove;
    seats[i] = seat;
  }
  return seats[i];
}

const mayDynamax = (opts, active, livePokemon) => !!((livePokemon?.m.trainerGimmicks?.includes('dynamax') ?? opts.dynamax) && opts.trainer && active?.canDynamax && livePokemon?.m.dynamaxAce);

function dynamaxHold(ctx, seat, pool = usableMoves(seat.active)) {
  const { user } = seat;
  const foes = user?.foes() ?? [];
  if (!foes.length) return null;
  const ko = new Set(rollMoves(ctx, seat, pool).flatMap(e => knockedOut(e, user).map(t => t.pokemon.getSlot())));
  const why = foes.map(foe => (ko.has(foe.getSlot()) ? 'ko' : protectExpected(foe) ? 'protect' : ''));
  if (why.some(w => !w) || threatened(ctx, user)) return null;
  return { why: why.includes('ko') ? 'ko' : 'protect' };
}

function threatened(ctx, pokemon) {
  for (const foe of pokemon.foes()) {
    const shown = usedMoves(foe);
    for (const slot of foe.moveSlots) {
      if (!shown.includes(slot.id) || slot.disabled || slot.pp <= 0) continue;
      const roll = rolloutMove(ctx.sim, ctx.json, ctx.seed, foe.side.id, { position: foe.position, move: slot.id, target: pokemon.getSlot() });
      if (roll.error) ctx.problems.push({ type: 'degraded', what: 'threat', move: slot.id, error: roll.error });
      else if (roll.hits[pokemon.getSlot()]?.ko) return true;
    }
  }
  return false;
}

/** The gimmick the AI would add this turn to the move at slot, aimed at loc at when one is named (enemyAI.gimmickFor): its own timing, for that move */
function gimmickOn(ctx, seat, slot, at) {
  if (!seat.user || seat.user.fainted || seat.active?.commanding) return '';
  if (seat.raid) return seat.max && maxPool(seat).some(m => m.slot === slot) ? 'dynamax' : '';
  if (seat.gimmick) return seat.gimmick;
  const option = usableMoves(seat.active).find(m => m.slot === slot);
  if (seat.dynamaxHeld || seat.dynamaxBranch) {
    // held while another move could KO: this move decides it, and one that only works as a Max Move is played as one
    if (!option) return maxPool(seat).some(m => m.slot === slot) ? 'dynamax' : '';
    return dynamaxHold(ctx, seat, [option]) ? '' : 'dynamax';
  }
  // disabled as itself, open as a Z-Move (Showdown side.chooseMove) - unless a distract tool keeps the AI off Z-Moves (zBetter)
  if (!option) return seat.zMoves?.[slot - 1] && !toolsOn(ctx.liveSide.battle, ctx.liveSide.active[seat.i]).includes('distract') ? 'zmove' : '';
  return seat.zMoves?.[slot - 1] && zBetter(ctx, seat, option, at) ? 'zmove' : '';
}

/** Whether the AI would use this move as a Z-Move, at the target named (candidates spare it on the tiers that spare Z-Moves) */
function zBetter(ctx, seat, option, at) {
  const tools = toolsOn(ctx.liveSide.battle, ctx.liveSide.active[seat.i]);
  const opts = tools.includes('distract') ? { ...ctx.opts, tier: 'wild', bossPokemon: false } : ctx.opts;
  const { rows } = candidates(ctx, seat, [option], opts);
  const z = rows.find(row => row.e.z), plain = rows.find(row => !row.e.z);
  if (!z || !plain) return false;
  if (at != null && !z.e.aims.spread && z.e.aims.targets.some(t => t.loc === at) && !openTargets(z).some(t => t.loc === at)) return false; // spared for that target
  // the targets it goes at: the one named, for a move at one Pokemon
  const aim = row => { const open = openTargets(row); return at != null && !row.e.aims.spread && open.some(t => t.loc === at) ? open.filter(t => t.loc === at) : open; };
  const kos = [z, plain].map(row => { const aimed = new Set(aim(row).map(t => t.pokemon.getSlot())); return koOf(row, seat.user).filter(t => aimed.has(t.pokemon.getSlot())); });
  // as chooseMove: a move that KOs goes first (above easy), then the higher score
  const koOnly = kos.some(ko => ko.length) && opts.tier !== 'easy';
  if (koOnly && !kos[0].length !== !kos[1].length) return kos[0].length > 0;
  const score = (row, k) => scoreMove(ctx, seat, row.e, koOnly ? kos[k] : aim(row)).score;
  return score(z, 0) > score(plain, 1);
}

function aimsOf(ctx, seat, option, move) {
  const { user } = seat;
  const type = option.target ?? move.target;
  if (type === 'randomNormal' || type === 'scripted') {
    const foes = user.adjacentFoes();
    const targets = (type === 'randomNormal' && foes.length > 1 ? [foes[ctx.rng.int(foes.length)]] : foes.slice(0, 1))
      .map(pokemon => ({ loc: 0, pokemon }));
    return { spread: false, field: false, scripted: type === 'scripted', named: false, targets: targets.length ? targets : [{ loc: 0, pokemon: user }] };
  }
  const where = moveTargets(ctx.probe, user, type);
  const targets = where.targets.map(t => ({ loc: t.loc, pokemon: user.getAtLoc(t.loc) })).filter(t => t.pokemon && !t.pokemon.fainted);
  return { spread: where.spread, field: type === 'all', scripted: false, named: where.choose && option.target !== undefined && ctx.probe.activePerHalf > 1,
    targets: targets.length ? targets : [{ loc: user.getLocOf(user), pokemon: user }] };
}

function moveOf(ctx, seat, option) {
  const { max, gimmick } = seat;
  const key = `${seat.i}|${option.slot}${max ? '|max' : ''}`;
  let e = ctx.rolls.get(key);
  if (e) return e;

  let move;
  if (max) {
    const { battle, user } = gimmickScene(ctx, seat);
    move = activeMaxMove(battle, option.id, user, user.foes()[0] ?? null);
  } else move = ctx.probe.dex.moves.get(option.id);
  const aims = aimsOf(ctx, seat, option, move);
  const rollAt = pokemon => {
    const roll = rolloutMove(ctx.sim, ctx.json, ctx.seed, ctx.sideId, { position: seat.i, move: option.id, target: pokemon.getSlot(), gimmick,
      ...(seat.raid ? { max } : {}) });
    if (roll.error) ctx.problems.push({ type: 'degraded', what: 'rollout', move: option.id, ...(max ? { max: option.maxMove } : {}), error: roll.error });
    return roll;
  };
  let shared = null;
  const rollOf = target => (aims.spread ? (shared ??= rollAt(aims.targets[0].pokemon)) : (target.roll ??= rollAt(target.pokemon)));
  ctx.rolls.set(key, e = { option, move, aims, rollOf, ...(max ? { max: option.maxMove } : {}) });
  return e;
}

function zMoveOf(ctx, seat, option, z) {
  const key = `${seat.i}|${option.slot}|z`;
  let e = ctx.rolls.get(key);
  if (e) return e;
  const { probe } = ctx;
  const base = probe.dex.moves.get(option.id);
  const move = base.category === 'Status' ? base : probe.actions.getActiveZMove(probe.dex.getActiveMove(option.id), seat.user);
  const aims = aimsOf(ctx, seat, { ...option, target: z.target }, move);
  const rollAt = pokemon => {
    const roll = rolloutMove(ctx.sim, ctx.json, ctx.seed, ctx.sideId, { position: seat.i, move: option.id, target: pokemon.getSlot(), zmove: true });
    if (roll.error) ctx.problems.push({ type: 'degraded', what: 'rollout', move: option.id, zmove: true, error: roll.error });
    return roll;
  };
  let shared = null;
  const rollOf = target => (aims.spread ? (shared ??= rollAt(aims.targets[0].pokemon)) : (target.roll ??= rollAt(target.pokemon)));
  ctx.rolls.set(key, e = { option, move, aims, rollOf, z });
  return e;
}

const protects = (dex, id) => id !== 'endure' && !!dex.moves.get(id).stallingMove;

function protectExpected(pokemon) {
  const { dex } = pokemon.battle;
  if (pokemon.volatiles['stall'] || (pokemon.lastMove && protects(dex, pokemon.lastMove.id))) return false;
  const shown = usedMoves(pokemon).filter(id => protects(dex, id));
  if (pokemon.volatiles['dynamax']) {
    return shown.length > 0 && pokemon.moveSlots.some(slot => dex.moves.get(slot.id).category === 'Status' && !pokemon.maxMoveDisabled(slot.id));
  }
  return pokemon.moveSlots.some(slot => !slot.disabled && slot.pp > 0 && shown.includes(slot.id));
}

function hitOn(roll, pokemon) {
  if (roll.error) return roll;
  const hit = roll.hits[pokemon.getSlot()];
  return { failed: roll.failed, basePower: roll.basePower, damage: hit?.damage ?? 0, ko: hit?.ko ?? false, typeMod: hit?.typeMod };
}

const foeTargets = (e, user) => e.aims.targets.filter(t => !user.isAlly(t.pokemon));

function knockedOut(e, user) {
  if (e.move.category === 'Status' || e.aims.scripted) return [];
  return foeTargets(e, user).filter(t => { const hit = hitOn(e.rollOf(t), t.pokemon); return !hit.failed && !!hit.ko; });
}

function rollMoves(ctx, seat, pool) {
  const rows = pool.map(option => moveOf(ctx, seat, option));
  for (const e of rows) for (const target of e.aims.targets) e.rollOf(target);
  return rows;
}

function candidates(ctx, seat, pool, opts) {
  const plain = rollMoves(ctx, seat, pool);
  const rows = plain.map(e => ({ e })), spared = [];
  const zPool = opts.tier === 'wild' || !seat.zMoves ? [] : pool.filter(option => seat.zMoves[option.slot - 1]);
  if (!zPool.length) return { rows, spared };
  const sparing = opts.policy.zMove.spare.includes(opts.tier);
  const plainKO = sparing ? new Set(plain.flatMap(e => knockedOut(e, seat.user).map(t => t.pokemon.getSlot()))) : null;
  for (const option of zPool) {
    const e = zMoveOf(ctx, seat, option, seat.zMoves[option.slot - 1]);
    for (const target of e.aims.targets) e.rollOf(target);
    const foes = foeTargets(e, seat.user);
    if (!sparing || e.move.category === 'Status' || !foes.length) { rows.push({ e }); continue; }
    const open = foes.filter(t => !plainKO.has(t.pokemon.getSlot()) && !protectExpected(t.pokemon));
    if (open.length) rows.push({ e, ...(open.length < foes.length ? { only: new Set(open.map(t => t.pokemon.getSlot())) } : {}) });
    else spared.push({ slot: option.slot, why: foes.some(t => plainKO.has(t.pokemon.getSlot())) ? 'ko' : 'protect' });
  }
  return { rows, spared };
}

/** A candidate's targets (aims), only those it may go at (candidates only) */
const openTargets = row => (row.only ? row.e.aims.targets.filter(t => row.only.has(t.pokemon.getSlot())) : row.e.aims.targets);
/** The foes a candidate KOs this turn, among those it may go at */
const koOf = (row, user) => knockedOut(row.e, user).filter(t => !row.only || row.only.has(t.pokemon.getSlot()));

function knockOutCheck(ctx, seat) {
  const { rows } = candidates(ctx, seat, poolOf(seat), ctx.opts);
  const kos = rows.map(row => koOf(row, seat.user).length > 0);
  return { ko: kos.some(Boolean), moves: rows.map(({ e }, k) => {
    const error = e.aims.targets.map(t => e.rollOf(t).error).find(Boolean);
    return { move: e.option.id, ko: kos[k], ...(e.z ? { z: true } : {}), ...(error ? { error } : {}) };
  }) };
}

function gimmickScene(ctx, seat) {
  if (ctx.scenes.has(seat.i)) return ctx.scenes.get(seat.i);
  let battle = ctx.probe;
  if (seat.gimmick) {
    const copy = restore(ctx.sim, ctx.json, ctx.seed);
    try {
      applyGimmick(copy, ctx.sideId, seat.gimmick, seat.i);
      battle = copy;
    } catch (error) {
      copy.destroy();
      ctx.problems.push({ type: 'degraded', what: 'gimmick', gimmick: seat.gimmick, error: String(error?.message || error) });
    }
  }
  const scene = { battle, user: battle.getSide(ctx.sideId).active[seat.i] };
  ctx.scenes.set(seat.i, scene);
  return scene;
}

function scoring(ctx, seat, e, target) {
  const { battle, user } = gimmickScene(ctx, seat);
  const zAttack = e.z && e.move.category !== 'Status';
  // a Max Move is already the engine's active move, made on this scene (moveOf)
  const activeMove = e.max ? e.move : zAttack ? battle.actions.getActiveZMove(battle.dex.getActiveMove(e.option.id), user) : battle.dex.getActiveMove(e.option.id);
  return { ctx: { battle, user, move: e.move, activeMove, entry: e.max ? maxEntry(e.move) : tableEntry(e.move.id, e.move),
    roll: hitOn(e.rollOf(target), target.pokemon), options: ctx.opts }, pokemon: atSlot(battle, target.pokemon.getSlot()) };
}

function pickTarget(ctx, seat, e, candidates) {
  if (candidates.length === 1) return candidates[0];
  const rows = candidates.map(target => {
    const { ctx: c, pokemon } = scoring(ctx, seat, e, target);
    return { target, weight: targetWeight(c, pokemon) };
  }).sort((a, b) => (a.weight < b.weight ? 1 : a.weight > b.weight ? -1 : 0));
  let weights = rows.map(row => row.weight);
  const lowest = weights.at(-1);
  if (lowest < 1) weights = weights.map(w => w + Math.abs(lowest - 1));
  const cutoff = weights.findIndex(w => w < weights[0] / 2);
  if (cutoff > -1) weights = weights.slice(0, cutoff);
  if (weights.length === 1 || ctx.opts.tier === 'max' || ctx.opts.tier === 'hidden') return rows[0].target;
  const total = weights.reduce((sum, w) => sum + w, 0);
  const roll = ctx.rng.int(total);
  let sum = 0;
  return rows[weights.findIndex(w => roll < (sum += w))].target;
}

function scoreMove(ctx, seat, e, choices) {
  const { aims } = e;
  if (aims.scripted) return { score: combineScores([], false), targets: aims.targets };
  const targets = aims.spread ? aims.targets : [pickTarget(ctx, seat, e, choices)];
  const scores = targets.map(target => { const { ctx: c, pokemon } = scoring(ctx, seat, e, target); return targetScore(c, pokemon); });
  const score = combineScores(scores, aims.spread && !aims.field);
  if (e.max) return { score: score + maxEffectScore(e.rollOf(targets[0]).maxEffect), targets };
  return { score: e.z && e.move.category === 'Status' ? score + zPowerScore(e.rollOf(targets[0]).zPower) : score, targets };
}

const movePart = (seat, e, target) => `move ${e.option.slot}${e.aims.named ? ` ${target.loc}` : ''}${e.z ? ' zmove' : seat.gimmick ? ` ${seat.gimmick}`
  : seat.raid && e.max ? ' dynamax' : ''}`;

function rollSummary(e, user, targets) {
  const hits = targets.map(t => hitOn(e.rollOf(t), t.pokemon));
  const error = hits.find(hit => hit.error)?.error;
  if (error) return { error };
  const foes = hits.filter((hit, k) => !user.isAlly(targets[k].pokemon));
  return { damage: foes.reduce((sum, hit) => sum + hit.damage, 0), ko: foes.some(hit => hit.ko), failed: hits.some(hit => hit.failed) };
}

function chooseMove(ctx, seat, how = {}) {
  const { rng } = ctx;
  const opts = how.wild ? { ...ctx.opts, tier: 'wild', bossPokemon: false } : ctx.opts;
  const held = seat.dynamaxHeld ? { dynamaxHeld: seat.dynamaxHeld } : {};
  const usable = poolOf(seat);
  const attacks = how.attackOnly ? usable.filter(m => ctx.probe.dex.moves.get(m.id).category !== 'Status') : [];
  const pool = attacks.length ? attacks : usable;
  if (!pool.length) return { choice: 'default', reason: 'no usable move' };
  if (pool.length === 1 && (how.wild || !seat.zMoves?.[pool[0].slot - 1])) {

    const e = moveOf(ctx, seat, pool[0]);
    if (!e.aims.named) return { choice: movePart(seat, e, e.aims.targets[0]), pool: pool.map(m => m.id), ...held };
  }

  // Use each move (and Z-Move) once on an engine copy (per target)
  const { rows, spared } = candidates(ctx, seat, pool, opts);

  const ko = rows.filter(row => koOf(row, seat.user).length);
  const koOnly = ko.length > 0 && opts.tier !== 'easy';
  const scored = (koOnly ? ko : rows).map(row => {
    const { e } = row;
    const { score, targets } = scoreMove(ctx, seat, e, koOnly ? koOf(row, seat.user) : openTargets(row));
    return { e, score, targets, roll: rollSummary(e, seat.user, targets) };
  });
  const sorted = scored.sort((a, b) => (a.score < b.score ? 1 : a.score > b.score ? -1 : 0));
  const chosen = pickIndex(sorted, opts, rng);
  const pick = sorted[chosen];
  return {
    choice: movePart(seat, pick.e, pick.targets[0]),
    koOnly: ko.length > 0,
    rank: chosen,
    ...(seat.gimmick ? { gimmick: seat.gimmick } : {}),
    ...held,
    ...(spared.length ? { zSpared: spared } : {}),
    scores: sorted.map(({ e, score, targets, roll }) => ({ move: e.option.id, slot: e.option.slot, score, ...roll,
      ...(e.aims.named ? { target: targets[0].loc } : {}), ...(e.z ? zReport(e, targets) : {}), ...(e.max ? maxReport(e, targets) : {}) })),
  };
}

function maxReport(e, targets) {
  const effect = e.rollOf(targets[0]).maxEffect;
  return { max: e.max, ...(effect ? { maxEffect: effect, effect: maxEffectScore(effect) } : {}) };
}

function zReport(e, targets) {
  const zPower = e.move.category === 'Status' ? e.rollOf(targets[0]).zPower : null;
  return { z: true, zMove: e.z.move, ...(zPower && Object.keys(zPower).length ? { zPower } : {}) };
}

/** Which index to pick from candidates sorted by score (per tier) */
function pickIndex(sorted, opts, rng) {
  const smartRandom = () => {

    let chosen = 0;
    while (chosen < sorted.length - 1 && rng.int(8) >= 5) chosen++;
    return chosen;
  };
  switch (opts.tier) {
  case 'wild':
    // aiType: boss || hasTrainer ? SMART : SMART_RANDOM (pokemon.ts 6723)
    if (!opts.bossPokemon) return smartRandom();
    break;
  case 'easy': {
    const roll = rng.int(10);
    if (roll < 4) return rng.int(sorted.length); // any move
    if (roll < 7) {

      for (let i = sorted.length - 1; i > 0; i--) if (!sorted[i].roll.failed) return i;
      return 0;
    }
    return smartRandom();
  }
  case 'normal': {

    const best = sorted[0].score;
    if (!(best > 0)) return 0;
    const near = sorted.slice(0, 3).filter(e => e.score >= best / 3).length;
    return rng.int(near);
  }
  case 'max':
  case 'hidden':
    return 0;
  }

  let chosen = 0;
  while (chosen < sorted.length - 1) {
    const ratio = sorted[chosen + 1].score / sorted[chosen].score;
    if (!(ratio >= 0) || rng.int(100) >= Math.round(ratio * 50)) break;
    chosen++;
  }
  return chosen;
}

function chooseByLookahead(ctx, seat) {
  const { side, request } = ctx;
  const best = chooseMove(ctx, seat);
  const { user } = seat;
  const suffix = seat.gimmick ? ` ${seat.gimmick}` : '';
  const usable = poolOf(seat);
  const zMoves = seat.zMoves ? candidates(ctx, seat, usable, ctx.opts).rows.filter(row => row.e.z).map(row => `move ${row.e.option.slot} zmove`) : [];
  const dynamaxes = seat.dynamaxBranch ? maxPool(seat).map(m => `move ${m.slot} dynamax`) : [];
  const moves = best.scores
    ? [...best.scores.map(s => `move ${s.slot}${s.z ? ' zmove' : suffix}`), ...usable.map(m => `move ${m.slot}${suffix}`), ...zMoves, ...dynamaxes]
    : [best.choice, ...dynamaxes];
  const canSwitch = !user.getLockedMove() && !user.trapped && !request.active?.[0]?.trapped;
  const mine = [...new Set([...moves, ...(canSwitch ? switchChoices(ctx.probe, side) : [])])];
  if (mine.length === 1) return { kind: 'move', ...best };
  const allowMax = ctx.opts.trainer && (ctx.opts.dynamax || ctx.liveSide.pokemon.some(p => p.m.trainerGimmicks?.includes('dynamax')));
  const looked = lookahead({ sim: ctx.sim, json: ctx.json, seed: ctx.seed, probe: ctx.probe, sideId: side.id, mine,
    forcedSwitches: ctx.opts.policy.forcedSwitches, problems: ctx.problems, ...(seat.zMoves ? { z: true } : {}),
    ...(allowMax ? { dynamax: true } : {}) });
  if (!looked) return { kind: 'move', ...best };
  return { kind: looked.choice.startsWith('switch') ? 'switch' : 'move', ...best, choice: looked.choice, lookahead: looked };
}

function chooseGimmick(active, livePokemon, liveSide, opts, blocked) {
  if (!active) return '';
  const twin = twinSeat(liveSide);
  const held = livePokemon?.m.heldGimmick;
  const marked = livePokemon?.m.trainerGimmicks;
  if (!blocked('mega') && active.canMegaEvo && (marked?.includes('mega') ?? (opts.mega || held === 'mega')) && !twin?.pokemon.some(p => p.species.isMega)) return 'mega';
  if (!blocked('ultra') && active.canUltraBurst && (marked?.includes('ultra') ?? (opts.z || held === 'z')) && opts.trainer && !twin?.pokemon.some(p => p.species.name === 'Necrozma-Ultra')) return 'ultra';
  if (blocked('terastallize') || !active.canTerastallize || !opts.trainer || twin?.pokemon.some(p => p.terastallized)) return '';
  if (marked) return marked.includes('tera') ? 'terastallize' : '';
  if (opts.tera === 'never') return '';
  if (opts.tera === 'first') return 'terastallize';

  const teamIndex = livePokemon?.m.teamSlot ?? (livePokemon ? liveSide.team.indexOf(livePokemon.set) : -1);
  const teamSize = liveSide.team.length + (twin?.team.length ?? 0);
  const slots = opts.tera === 'ace' ? [opts.policy.aceSlot(teamSize)] : Array.isArray(opts.tera) ? opts.tera : [];
  return slots.includes(teamIndex) ? 'terastallize' : '';
}

function validate(ctx, i, info, turn) {
  const tries = [info.choice];
  if (/ (mega|terastallize|ultra|zmove|dynamax)$/.test(info.choice)) tries.push(info.choice.replace(/ (mega|terastallize|ultra|zmove|dynamax)$/, ''));
  if (ctx.request.active?.[i]) {
    const live = seatOf(ctx, i, turn);
    const seat = live.gimmick === 'dynamax' ? { ...live, gimmick: '', max: false } : live;
    const firstUsable = poolOf(seat)[0];
    if (firstUsable) {
      const e = moveOf(ctx, seat, firstUsable);
      tries.push(`move ${firstUsable.slot}${e.aims.named ? ` ${e.aims.targets[0].loc}` : ''}`);
    }
  }
  const choice = tries.find(choice => accepts(ctx, [...turn.parts, choice], 'validate')) ?? 'default';
  if (choice !== info.choice) {
    info.rejected = info.choice;
    ctx.problems.push({ type: 'rejected', choice: info.choice, fallback: choice });
  }
  return choice;
}

function keptParts(info, given) {
  const decided = (info.slots ?? []).slice(0, -1).map(slot => slot.choice);
  return [...decided, ...given.slice(decided.length)];
}

function fallbackChoice(battle, liveSide, request, kept) {
  const entries = request.forceSwitch ?? request.active;
  if (entries.length === 1 && !kept[0]) return 'default';
  const taken = new Set(kept.filter(part => /^switch /.test(part ?? '')).map(part => Number(part.slice(7))));
  const reviving = isReviving(request);
  return entries.map((entry, i) => {
    if (kept[i]) return kept[i];
    if (request.forceSwitch) {
      if (!entry) return 'pass';
      const trainer = trainerOf(liveSide.active[i]);
      const k = request.side.pokemon.findIndex((p, j) => !taken.has(j + 1) && !p.active && / fnt$/.test(p.condition) === reviving
        && trainerOf(liveSide.pokemon[j]) === trainer);
      if (k < 0) return 'pass';
      taken.add(k + 1);
      return `switch ${k + 1}`;
    }
    const pokemon = liveSide.active[i];
    if (!pokemon || pokemon.fainted || entry.commanding) return 'pass';
    const own = pokemon.getMoves();
    const slot = 1 + Math.max(0, entry.moves.findIndex((m, k) => !m.disabled && !(own[k]?.id === m.id && own[k].disabled)));
    const type = entry.moves[slot - 1]?.target;
    const where = type !== undefined && battle.activePerHalf > 1 ? moveTargets(battle, pokemon, type) : null;
    const to = where?.choose ? where.targets.find(t => !t.ally) ?? where.targets[0] : null;
    return `move ${slot}${to ? ` ${to.loc}` : ''}`;
  }).join(', ');
}
