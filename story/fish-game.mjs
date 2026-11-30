export const FISH_GAME = Object.freeze({
  /** S = floor + (1 - floor) x (the weighted parts), each part 0..1 */
  strength: Object.freeze({
    level: 0.45, // (hooked level / the party's top level - levelFrom), cut to 0..1
    bst: 0.25,
    rarity: 0.22, // often 0 / some 0.5 / rare 1
    ivs: 0.08,
    floor: 0.12, // never easier than this, however strong the party (PLAN 1-3)
    levelFrom: 0.5, bstFrom: 200, bstSpan: 400, ivTotal: 186,
  }),

  rarity: Object.freeze({ often: 0.2, some: 0.05 }),
  rarityPart: Object.freeze({ often: 0, some: 0.5, rare: 1 }),

  band: Object.freeze({ base: 0.42, perS: 0.28, rod: Object.freeze({ oldrod: 0, goodrod: 0.05, superrod: 0.1 }), min: 0.12 }),
  /** Seconds the needle must stay in the band to land it: base + perS x S */
  hold: Object.freeze({ base: 2.5, perS: 5.5 }),

  drift: Object.freeze({ base: 0.04, perS: 0.22, turnMin: 0.6, turnMore: 0.9 }),

  tug: Object.freeze({ rate: 0.15, ratePerS: 0.85, size: 0.05, sizePerS: 0.1 }),

  reel: Object.freeze({ up: 0.85, down: 0.65 }),

  breakAfter: 2.0, slipAfter: 3.0,

  grace: 2.0,

  drain: 0.25, cool: 2,

  timing: Object.freeze({ waitMin: 1.2, waitMax: 4, nibbles: 2, dip: 0.25, window: 0.9, rareWindow: 0.6, hooked: 0.7 }),
  /** The game steps at this fixed time step (s) - the same on every frame rate */
  step: 1 / 60,
});

const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));

/** A species' share of the pool (0..1) -> 'often' | 'some' | 'rare' */
export function rarityOf(share) {
  const R = FISH_GAME.rarity;
  if (!(share >= 0)) return 'often';
  return share >= R.often ? 'often' : share >= R.some ? 'some' : 'rare';
}

export function fishStrength({ level, top, bst, rarity = 'often', ivs = null }) {
  const W = FISH_GAME.strength;
  const levelPart = top > 0 ? clamp(level / top - W.levelFrom) : 0;
  const bstPart = clamp(((bst ?? W.bstFrom) - W.bstFrom) / W.bstSpan);
  const rarityPart = FISH_GAME.rarityPart[rarity] ?? 0;
  const ivTotal = typeof ivs === 'number' ? ivs : ivs ? Object.values(ivs).reduce((a, b) => a + (Number(b) || 0), 0) : 0;
  const ivPart = clamp(ivTotal / W.ivTotal);
  const sum = W.level * levelPart + W.bst * bstPart + W.rarity * rarityPart + W.ivs * ivPart;
  return clamp(W.floor + (1 - W.floor) * sum, W.floor, 1);
}

export function tensionOf(S, rod = null) {
  const G = FISH_GAME, s = clamp(S, G.strength.floor, 1);
  return {
    S: s,
    width: Math.max(G.band.min, G.band.base - G.band.perS * s + (G.band.rod[rod] ?? 0)),
    need: G.hold.base + G.hold.perS * s,
    drift: G.drift.base + G.drift.perS * s,
    tugRate: G.tug.rate + G.tug.ratePerS * s,
    tugSize: G.tug.size + G.tug.sizePerS * s,
    up: G.reel.up, down: G.reel.down, breakAfter: G.breakAfter, slipAfter: G.slipAfter,
  };
}

export function castPlan(rng, { rare = false } = {}) {
  const T = FISH_GAME.timing;
  const wait = T.waitMin + rng() * (T.waitMax - T.waitMin);
  const count = Math.min(T.nibbles, Math.floor(rng() * (T.nibbles + 1)));

  const room = Math.max(0, wait - 0.3 - T.dip - 0.2);
  const nibbles = [];
  for (let i = 0; i < count && room > 0; i++) {
    const at = 0.3 + (room * (i + rng())) / count;
    if (!nibbles.length || at - nibbles.at(-1) > T.dip + 0.1) nibbles.push(at);
  }
  return { wait, nibbles, window: rare ? T.rareWindow : T.window };
}

export function timingAt(plan, t) {
  if (t < plan.wait) return { phase: 'wait', dip: plan.nibbles.some(at => t >= at && t < at + FISH_GAME.timing.dip) };
  return { phase: t <= plan.wait + plan.window ? 'bite' : 'late', dip: false };
}

export function pullAt(plan, t) {
  const { phase } = timingAt(plan, t);
  return phase === 'wait' ? 'early' : phase === 'bite' ? 'hooked' : 'late';
}

/** The tension's start: the band in the middle, the needle in it */
export function startTension(P) {
  const lo = (1 - P.width) / 2;
  return { lo, target: lo, next: 0, t: 0.5, prog: 0, over: 0, under: 0, clock: 0, tugged: false, result: null };
}

export function stepTension(g, P, { dt = FISH_GAME.step, held = false, rng = Math.random } = {}) {
  if (g.result) return g;
  const G = FISH_GAME, n = { ...g, clock: g.clock + dt, tugged: false };
  if (n.clock >= n.next) {
    n.target = rng() * (1 - P.width);
    n.next = n.clock + G.drift.turnMin + rng() * G.drift.turnMore;
  }
  n.lo += Math.sign(n.target - n.lo) * Math.min(Math.abs(n.target - n.lo), P.drift * dt);
  let jolt = 0;
  if (rng() < P.tugRate * dt) { jolt = (rng() < 0.5 ? -1 : 1) * P.tugSize; n.tugged = true; }
  n.t = clamp(n.t + (held ? P.up : -P.down) * dt + jolt);
  const hi = n.lo + P.width, inBand = n.t >= n.lo && n.t <= hi;
  n.prog = clamp(n.prog + ((inBand ? 1 : -G.drain) * dt) / P.need);
  const calm = n.clock <= G.grace; // the start's grace: the timers wait
  n.over = !calm && n.t > hi ? n.over + dt : Math.max(0, n.over - dt * G.cool);
  n.under = !calm && n.t < n.lo ? n.under + dt : Math.max(0, n.under - dt * G.cool);
  if (n.over >= P.breakAfter) n.result = 'broke';
  else if (n.under >= P.slipAfter) n.result = 'slipped';
  else if (n.prog >= 1) n.result = 'landed';
  return n;
}

/** Where the needle is now: 'hi' (red - too taut) | 'lo' (slack) | 'in' */
export const needleZone = (g, P) => (g.t > g.lo + P.width ? 'hi' : g.t < g.lo ? 'lo' : 'in');

export const ROUND_ENDS = Object.freeze(['landed', 'item', 'early', 'late', 'broke', 'slipped']);
export const MISSES = Object.freeze(['early', 'late', 'broke', 'slipped']);

export function createRound({ hook, rod = null, rng = Math.random }) {
  const T = FISH_GAME.timing;
  const P = hook?.kind === 'mon' ? tensionOf(hook.S, rod) : null;
  let phase = 'ready', since = 0, plan = null, g = null, held = false, armed = false, last = null, carry = 0, dipping = false;
  const end = (to, events) => { phase = to; events.push(to); return events; };

  function press(now) {
    held = true;
    const events = [];
    if (phase === 'ready') {
      plan = castPlan(rng, { rare: hook?.rarity === 'rare' });
      phase = 'wait'; since = now; armed = false; events.push('cast');
      return events;
    }
    if (phase === 'wait' || phase === 'bite') armed = true;
    return events;
  }

  function release(now) {
    held = false;
    const events = [];
    if ((phase !== 'wait' && phase !== 'bite') || !armed) return events;
    armed = false;
    const pulled = pullAt(plan, now - since);
    if (pulled === 'early') return end('early', events);
    if (pulled === 'late') return end('late', events);
    if (hook?.kind !== 'mon') return end('item', events);
    phase = 'hooked'; since = now; events.push('hook');
    return events;
  }

  function tick(now) {
    const events = [];
    if (phase === 'wait' || phase === 'bite') {
      const at = timingAt(plan, now - since);
      if (at.dip && !dipping) events.push('nibble');
      dipping = at.dip;
      if (at.phase === 'bite' && phase === 'wait') { phase = 'bite'; events.push('bite'); if (held) armed = true; } // held on from the cast: letting go now pulls
      if (at.phase === 'late') return end('late', events);
    } else if (phase === 'hooked' && now - since >= T.hooked) {
      phase = 'tension'; g = startTension(P); last = now; carry = 0;
    } else if (phase === 'tension') {
      carry += Math.min(0.25, Math.max(0, now - last)); // a hidden tab: no catching up past a quarter second
      last = now;
      while (carry >= FISH_GAME.step && !g.result) {
        carry -= FISH_GAME.step;
        g = stepTension(g, P, { held, rng });
        if (g.tugged) events.push('tug');
      }
      if (g.result) return end(g.result, events);
    }
    return events;
  }

  return {
    press, release, tick,
    get phase() { return phase; }, get held() { return held; }, get plan() { return plan; }, get params() { return P; }, get tension() { return g; },
    /** seconds since the cast / the hook */
    since: now => now - since,
    get done() { return ROUND_ENDS.includes(phase); },
  };
}
