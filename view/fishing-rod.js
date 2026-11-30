const ROD_INK = '#1c2a36';

export const BOBBER = Object.freeze({
  rows: ['....kk....', '....kk....', '..kkkkkk..', '.kRRRRrRk.', 'kRRRRRRrRk', 'kRRRRRRRRk', 'kkkkkkkkkk', 'kWWWWWWWwk', 'kWWWWWWWwk', '.kWWWWWwk.', '..kkkkkk..', '..........'],
  colors: { k: ROD_INK, R: '#e0413f', r: '#ff8a7a', W: '#f4f7fa', w: '#c3ced8' },
});

export const ROD_LENGTH = 44;
const LEAN = (50 * Math.PI) / 180;

const MAX_TURN = (95 * Math.PI) / 180, STIFF = 0.4;

const BEND_STEPS = 16;
export const KNOB_STEPS = 4;

const STYLES = {
  oldrod: {
    cap: ['#8a5a35', '#6b4426', '#4a2f1d'], grip: ['#a87a4a', '#7a5230', '#55381f'], blank: ['#e2bf7a', '#c8964f', '#9a6a35'], tip: ['#e2bf7a', '#c8964f', '#9a6a35'],
    band: s => (s > 15 && (s - 15) % 7 < 1 ? ['#9a6a35', '#7a5230', '#5a3a22'] : null),
    reel: { r: 1.8, rim: '#c3ced8', face: '#9aa9b5', hub: '#5d6f7e', knob: '#e2bf7a' }, guide: '#9aa9b5', guides: [24, 33, 41],
    gripWrap: true,
  },
  goodrod: {
    cap: ['#ff8a7a', '#e0413f', '#a82a30'], grip: ['#ffffff', '#e8eef3', '#b9c6d0'], blank: ['#ff8a7a', '#e0413f', '#a82a30'], tip: ['#ffffff', '#f4f7fa', '#c3ced8'],
    band: s => (s > 15 && s < ROD_LENGTH - 4 && (s - 15) % 9 < 1.2 ? ['#ffffff', '#f4f7fa', '#c3ced8'] : null),
    reel: { r: 2, rim: '#ffffff', face: '#e0413f', hub: '#f4f7fa', knob: '#f4f7fa' }, guide: '#c3ced8', guides: [23, 32, 40],
  },
  superrod: {
    cap: ['#ffe48a', '#f2c84b', '#c9971d'], grip: ['#4a6a9a', '#2c4a78', '#1d3356'], blank: ['#5a86c8', '#2f5a98', '#1d3a6a'], tip: ['#ffe48a', '#f2c84b', '#c9971d'],
    band: s => (s > 15 && s < ROD_LENGTH - 4 && (s - 15) % 10 < 1.2 ? ['#ffe48a', '#f2c84b', '#c9971d'] : null),
    reel: { r: 2.6, rim: '#f2c84b', face: '#2f5a98', hub: '#ffe48a', knob: '#f2c84b', trim: '#c9971d' }, guide: '#f2c84b', guides: [21, 28, 34, 40],
  },
};
export const ROD_KINDS = Object.freeze(Object.keys(STYLES));
const styleOf = rod => STYLES[rod] ?? STYLES.goodrod;

function widthAt(s) {
  if (s < 2) return 7;
  if (s < 13) return 6;
  if (s < 15.5) return 5;
  return Math.max(2, Math.round(4 - (2 * (s - 15.5)) / (ROD_LENGTH - 19)));
}

export function rodArt(rod, bend = 0, knob = 0) {
  const S = styleOf(rod), L = ROD_LENGTH;
  const dir = [-Math.cos(LEAN), -Math.sin(LEAN)], down = [-Math.sin(LEAN), Math.cos(LEAN)]; // down: the rod's underside (toward the water)
  const turn = MAX_TURN * Math.max(0, Math.min(1, bend));

  const raw = [[0, 0]], ds = L / 400;
  for (let i = 1; i <= 400; i++) {
    const s = (i - 0.5) * ds, share = Math.max(0, (s - STIFF * L) / (L - STIFF * L)), a = turn * share ** 1.6;
    const head = [dir[0] * Math.cos(a) + down[0] * Math.sin(a), dir[1] * Math.cos(a) + down[1] * Math.sin(a)], [px, py] = raw[i - 1];
    raw.push([px + head[0] * ds, py + head[1] * ds]);
  }
  const xs = raw.map(p => p[0]), ys = raw.map(p => p[1]);

  let run = 0;
  const pts = raw.map((p, i) => {
    if (i) run += Math.hypot(p[0] - raw[i - 1][0], p[1] - raw[i - 1][1]);
    const q = raw[Math.min(raw.length - 1, i + 1)], o = raw[Math.max(0, i - 1)], len = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1;
    const d = [(q[0] - o[0]) / len, (q[1] - o[1]) / len];
    return { x: p[0], y: p[1], s: run, d, n: [-d[1], d[0]].map(v => v * Math.sign(-d[1] * down[0] + d[0] * down[1] || 1)) }; // d: along, n: the underside normal
  });
  const scale = L / run;
  for (const p of pts) p.s *= scale; // cut to the rod's length in dots
  const at = s => pts[Math.min(pts.length - 1, Math.max(0, Math.round((s / L) * (pts.length - 1))))];

  const fill = new Map(), hole = new Set();
  const put = (x, y, colour) => fill.set(`${x},${y}`, colour);

  const box = { x0: Math.floor(Math.min(...xs)) - 9, x1: Math.ceil(Math.max(...xs)) + 9, y0: Math.floor(Math.min(...ys)) - 9, y1: Math.ceil(Math.max(...ys)) + 12 };
  for (let y = box.y0; y <= box.y1; y++) {
    for (let x = box.x0; x <= box.x1; x++) {
      const cx = x + 0.5, cy = y + 0.5;
      let best = null, bestD = Infinity;
      for (let i = 0; i < pts.length; i += 2) {
        const p = pts[i], dd = (cx - p.x) ** 2 + (cy - p.y) ** 2;
        if (dd < bestD) { bestD = dd; best = p; }
      }
      const w = widthAt(best.s), along = (cx - best.x) * best.d[0] + (cy - best.y) * best.d[1];
      if (best.s <= 0.01 && along < -0.2) continue; // nothing behind the butt (it runs off the screen's edge)
      if (best.s >= L - 0.01 && along > 0.5) continue;
      const side = (cx - best.x) * best.n[0] + (cy - best.y) * best.n[1]; // + = underside
      if (Math.abs(side) > w / 2 || Math.sqrt(bestD) > w / 2 + 0.6) continue;
      const s = best.s;
      let part = s < 2 ? S.cap : s < 13 ? S.grip : s < 15.5 ? S.cap : s > L - 3 ? S.tip : S.blank;
      if (s >= 15.5 && s <= L - 3) part = S.band(s) ?? part;
      if (S.gripWrap && s >= 2 && s < 13 && Math.floor(s) % 2 === 0) part = [part[1], part[2], part[2]]; // the Old Rod's cord wrap
      const tone = w <= 1 ? 1 : side < -w / 2 + 1 ? 0 : side > w / 2 - 1 ? 2 : 1;
      put(x, y, part[tone]);
    }
  }

  for (const gs of S.guides) {
    const p = at(gs), w = widthAt(gs), foot = [Math.floor(p.x + p.n[0] * (w / 2 + 0.5)), Math.floor(p.y + p.n[1] * (w / 2 + 0.5))];
    const gx = Math.floor(p.x + p.n[0] * (w / 2 + 2.6)), gy = Math.floor(p.y + p.n[1] * (w / 2 + 2.6));
    if (!fill.has(`${foot[0]},${foot[1]}`)) put(foot[0], foot[1], S.guide);
    for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) if (!fill.has(`${gx + dx},${gy + dy}`)) put(gx + dx, gy + dy, S.guide);
    hole.add(`${gx},${gy}`);
  }
  // the reel: a disc under the grip on a short foot, its handle turned by knob
  const R = S.reel, rp = at(8.5), rc = [rp.x + rp.n[0] * (3.5 + R.r), rp.y + rp.n[1] * (3.5 + R.r)];
  for (let k = 3; k < 3.5; k += 0.5) put(Math.floor(rp.x + rp.n[0] * k), Math.floor(rp.y + rp.n[1] * k), R.trim ?? R.hub);
  for (let y = Math.floor(rc[1] - R.r - 1); y <= rc[1] + R.r + 1; y++) {
    for (let x = Math.floor(rc[0] - R.r - 1); x <= rc[0] + R.r + 1; x++) {
      const d = Math.hypot(x + 0.5 - rc[0], y + 0.5 - rc[1]);
      if (d > R.r) continue;
      put(x, y, d > R.r - 0.9 ? R.rim : d < 0.8 ? R.hub : R.face);
    }
  }
  const a = (knob % KNOB_STEPS) * ((2 * Math.PI) / KNOB_STEPS) - Math.PI / 4;
  for (let k = 1; k <= R.r + 1; k += 0.5) {
    const x = Math.floor(rc[0] + Math.cos(a) * k), y = Math.floor(rc[1] + Math.sin(a) * k);
    put(x, y, k > R.r ? R.knob : ROD_INK);
  }

  const dots = new Map();
  for (const key of fill.keys()) {
    const [x, y] = key.split(',').map(Number);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!fill.has(`${x + dx},${y + dy}`)) dots.set(`${x + dx},${y + dy}`, ROD_INK);
  }
  for (const key of hole) if (!fill.has(key)) dots.delete(key); // the ring's hole stays open (the water shows)
  for (const [key, colour] of fill) dots.set(key, colour);
  // into a box from (0, 0)
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const key of dots.keys()) {
    const [x, y] = key.split(',').map(Number);
    minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  const moved = new Map();
  for (const [key, colour] of dots) { const [x, y] = key.split(',').map(Number); moved.set(`${x - minX},${y - minY}`, colour); }
  const tipAt = at(L);
  return { w: maxX - minX + 1, h: maxY - minY + 1, dots: moved, butt: [-minX, -minY], tip: [tipAt.x - minX, tipAt.y - minY] };
}

/** The bend cut to a kept step (0..BEND_STEPS-1) */
export const bendStep = bend => Math.max(0, Math.min(BEND_STEPS - 1, Math.round(bend * (BEND_STEPS - 1))));

export function rodTexture(scene, rod, step, knob = 0) {
  const key = `fish-rod-${rod}-${step}-${knob}`;
  const cache = (scene.fishRodArt ??= new Map());
  if (cache.has(key) && scene.textures.exists(key)) return cache.get(key);
  const art = rodArt(rod, step / (BEND_STEPS - 1), knob);
  if (!scene.textures.exists(key)) {
    const canvas = scene.textures.createCanvas(key, art.w, art.h), ctx = canvas.getContext();
    for (const [at, colour] of art.dots) { const [x, y] = at.split(',').map(Number); ctx.fillStyle = colour; ctx.fillRect(x, y, 1, 1); }
    canvas.refresh();
  }
  const out = { key, w: art.w, h: art.h, butt: art.butt, tip: art.tip };
  cache.set(key, out);
  return out;
}
