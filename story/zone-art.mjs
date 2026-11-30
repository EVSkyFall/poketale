export const ZONE_MS = Object.freeze({ rustle: 480, found: 720, exclaimAt: 240, reducedRustle: 300, reducedFound: 600 });

export const ZONE_PALETTE = Object.freeze(['#e3f3e8', '#a9d6b6', '#7cc35a', '#4f9d3c', '#3f8a5a', '#2b7a48', '#356e2a', '#245a37', '#fbf0d9', '#e0c48a',
  '#c2b39c', '#9a8b78', '#8a6a3f', '#6e6152', '#5c4426', '#ffffff', '#bfe6ff', '#7fc4f0', '#2f86b8', '#1d5a80', '#9fc1d8', '#dbe8f2', '#1c2a36', '#b8e07a']);
export const ZONE_NEW_COLOURS = Object.freeze(['#2c4a44', '#3d6658', '#5f8a6e', '#93b08a', '#3a3226', '#4a3f2e', '#6b5a3e', '#8a7a52', '#a9b8a0',
  '#2a1f14', '#3e2d1c', '#7a5c36', '#141c24', '#3a3f48', '#5c5f66', '#7a7d84']);

const ink = (O, D, M, L, H) => ({ O, D, M, L, ...(H ? { H } : {}) });

export const ZONE_INKS = Object.freeze({
  grass: ink('#245a37', '#356e2a', '#4f9d3c', '#7cc35a', '#b8e07a'),
  forest: ink('#245a37', '#2b7a48', '#3f8a5a', '#7cc35a', '#a9d6b6'),
  canopy: ink('#1c2a36', '#245a37', '#2b7a48', '#3f8a5a', '#7cc35a'),
  trunk: ink('#2a1f14', '#3e2d1c', '#5c4426', '#7a5c36'),
  swamp: ink('#1c2a36', '#2c4a44', '#3d6658', '#5f8a6e', '#93b08a'),
  pond: ink('#3a3226', '#4a3f2e', '#6b5a3e', '#8a7a52', '#a9b8a0'),
  beach: ink('#245a37', '#4f9d3c', '#7cc35a', '#b8e07a', '#fbf0d9'),
  sand: ink('#9a8b78', '#c2b39c', '#e0c48a', '#fbf0d9', '#ffffff'),
  cave: ink('#5c4426', '#6e6152', '#9a8b78', '#c2b39c', '#fbf0d9'),
  wall: ink('#141c24', '#1c2a36', '#3a3f48', '#5c5f66', '#7a7d84'),
  mountain: ink('#5c4426', '#6e6152', '#8a6a3f', '#9a8b78', '#c2b39c'),
  sea: ink('#1d5a80', '#2f86b8', '#7fc4f0', '#bfe6ff', '#ffffff'),
  lake: ink('#1c2a36', '#1d5a80', '#2f86b8', '#7fc4f0', '#bfe6ff'),
});

export const ZONE_EDGES = Object.freeze({ grass: '#245a37', forest: '#1c2a36', swamp: '#2c4a44', beach: '#9a8b78', cave: '#3a3f48', mountain: '#5c4426',
  sea: '#1d5a80', lake: '#1d5a80' });

const grid = (w, h) => Array.from({ length: h }, () => Array(w).fill('.'));
const rowsOf = g => g.map(r => r.join(''));
const hash = (a, b) => (((a + 11) * 73856093) ^ ((b + 7) * 19349663)) >>> 0;

function outline(g, clear = () => true) {
  const h = g.length, w = g[0].length, add = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (g[y][x] !== '.' || !clear(x, y)) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => g[y + dy]?.[x + dx] && g[y + dy][x + dx] !== '.' && g[y + dy][x + dx] !== 'O')) add.push([x, y]);
  }
  for (const [x, y] of add) g[y][x] = 'O';
  return g;
}

function clump(kind, pieces, w, h = 34, { shift = () => 0, move = () => [0, 0] } = {}) {
  const leaf = kind === 'leaf', own = Array.from({ length: h }, () => Array(w).fill(null));
  pieces.forEach(([bx, bw, ph, dx], i) => {
    const [mx, up] = move(i);
    for (let t = 0; t < ph; t++) {
      const f = t / ph, c = leaf ? bx + dx * f * f : bx + dx * f;
      const ww = leaf ? Math.max(1, Math.round(bw * (1 - f) ** 0.6)) : Math.max(2, Math.round(bw * Math.sqrt(1 - f ** 2.5)));
      const x0 = Math.round(c - ww / 2) + (leaf ? shift(t, f, i) : mx), y = h - 1 - t - up;
      for (let x = x0; x < x0 + ww; x++) if (y >= 0 && x >= 0 && x < w) own[y][x] = { i, t, f, ph, bw };
    }
  });

  const fillT = (leaf ? 0.55 : 0.4) * Math.min(...pieces.map(p => p[2]));
  for (let t = 0; t < fillT; t++) {
    const row = own[h - 1 - t], xs = row.flatMap((o, x) => (o ? [x] : []));
    for (let x = xs[0]; xs.length && x <= xs.at(-1); x++) row[x] ??= { fill: true, t };
  }
  const g = grid(w, h), of = (x, y) => own[y]?.[x], other = (o, n) => !n || n.fill || n.i !== o.i;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = own[y][x];
    if (!o) continue;
    if (o.fill) { g[y][x] = 'D'; continue; }
    let c = o.f < (leaf ? 0.4 : 0.35) ? 'D' : 'M';
    if (other(o, of(x - 1, y)) && o.f >= (leaf ? 0.3 : 0.2)) c = 'L';
    if (leaf) {
      const r = of(x + 1, y);
      if (r && !r.fill && r.i !== o.i) c = 'D'; // the seam between two leaves of the clump
      if (o.t >= o.ph - 2) c = 'H'; else if (o.t === o.ph - 3) c = 'L';
    } else {
      if (o.t >= o.ph - 2) c = 'L';
      const front = [[1, 0], [-1, 0], [0, -1], [0, 1]].some(([dx, dy]) => { const n = of(x + dx, y + dy); return n && !n.fill && n.i > o.i; });
      if (front) c = 'O'; // stones apart: the back stone's dots along a stone in front
      else if (other(o, of(x + 1, y)) && o.f >= 0.35) c = 'D';
    }
    if (o.t <= 2 && c !== 'O') c = 'D';
    g[y][x] = c;
  }
  const dotsOf = i => own.flatMap((row, y) => row.flatMap((o, x) => (o && !o.fill && o.i === i ? [[x, y, o]] : [])));
  if (leaf) {

    const hs = () => g.flat().filter(c => c === 'H').length;
    const short = pieces.map((p, i) => [p[2], i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
    for (const i of short) { if (hs() <= 8) break; for (const [x, y, o] of dotsOf(i)) if (o.t === o.ph - 2 && g[y][x] === 'H') g[y][x] = 'L'; }
    const tall = pieces.reduce((best, p, i) => (p[2] > pieces[best][2] ? i : best), 0);
    for (const [x, y, o] of dotsOf(tall)) if (hs() < 8 && g[y][x] === 'L' && o.f >= 0.6 && o.f <= 0.75 && other(o, of(x - 1, y))) { g[y][x] = 'H'; break; }
  } else {
    pieces.forEach(([bx, bw, ph, dx], i) => {
      const dots = dotsOf(i), on = (x, y) => dots.some(([dx2, dy2]) => dx2 === x && dy2 === y);
      if (bw >= 12) { // a crack: from the middle at half height, 3 dots down to the right
        const t0 = Math.round(ph / 2), cx = Math.round(bx + dx * 0.5) + move(i)[0], cy = h - 1 - t0 - move(i)[1];
        for (let k = 0; k < 3; k++) if (on(cx + k, cy + k) && g[cy + k][cx + k] !== 'O') g[cy + k][cx + k] = 'D';
      }
      if (bw >= 10) { // the shine: 2 rows under the top, 2 dots in from the left
        const row = dots.filter(([, , o]) => o.t === ph - 3), x0 = Math.min(...row.map(([x]) => x));
        for (const [x, y] of row) if (x === x0 + 2 || x === x0 + 3) g[y][x] = 'H';
      }
    });
  }
  return outline(g);
}

function wave(x0, len, wh, w, h = 34, { lift = 0, lip = 2 } = {}) {
  const g = grid(w, h), ys = [];
  for (let k = 0; k < len; k++) {
    const u = k / (len - 1);
    let y = Math.max(1, Math.round(u <= 0.75 ? wh * Math.sin((Math.PI / 2) * (u / 0.75)) : wh * (1 - ((u - 0.75) / 0.25) ** 1.5)));
    if (lift && y >= (2 * wh) / 3) y += lift;
    ys.push(y);
    for (let t = 0; t < y; t++) g[h - 1 - t][x0 + k] = t < wh / 2 || (u > 0.8 && t < y - 1) ? 'D' : 'M';
    g[h - y][x0 + k] = u >= 0.5 && u <= 0.85 ? 'H' : 'L';
    if (u >= 0.55 && u <= 0.8 && y >= 2) g[h - y + 1][x0 + k] = 'H';
  }
  const top = Math.max(...ys), kp = ys.lastIndexOf(top);
  for (let j = 1; j <= lip; j++) if (x0 + kp + j < w) g[h - top][x0 + kp + j] = 'H';
  const ts = Math.round(0.6 * wh);
  for (let x = x0 + 2, n = 0; n < 4 && x < w; x++, n++) if (g[h - 1 - ts][x] === 'M') g[h - 1 - ts][x] = 'L';
  for (let t = 0; t < 3; t++) for (let x = 0; x < w; x++) if (g[h - 1 - t][x] !== '.') g[h - 1 - t][x] = 'D';
  return outline(g);
}

function strip(w, h, placed, { wrap = true, foot = true } = {}) {
  const g = grid(w, h);
  for (const [cell, x] of placed) cell.forEach((row, y) => row.forEach((c, cx) => {
    const at = wrap ? (((x - 2 + cx) % w) + w) % w : x - 2 + cx;
    if (c !== '.' && at >= 0 && at < w) g[y][at] = c;
  }));
  if (foot) for (let y = h - 3; y < h; y++) for (let x = 0; x < w; x++) if (g[y][x] === '.') g[y][x] = 'D';
  return g;
}

// the clumps (spec 3-2, 4-1, 4-2)
const K = {
  K1: [34, [[5, 6, 18, -3], [9, 7, 28, 4], [14, 7, 31, 9], [19, 6, 22, 8]]],
  K2: [30, [[5, 6, 16, -2], [10, 7, 26, 6], [15, 6, 20, 7]]],
  K3: [38, [[5, 6, 20, -3], [9, 7, 27, 3], [14, 7, 32, 10], [19, 7, 26, 9], [23, 5, 15, 5]]],
  K4: [28, [[5, 6, 17, -1], [10, 7, 23, 6], [14, 5, 15, 5]]],
};
const T = [[3, 3, 8, 1], [7, 4, 9, 3], [11, 3, 6, 2]];
const R3 = [[6, 13, 15, 0], [17, 15, 26, 1], [26, 10, 13, 0], [12, 8, 7, 0]];

const LEAN = {
  0: () => 0,
  1: (t, f) => -(f >= 0.75 ? 2 : f >= 0.45 ? 1 : 0),
  2: (t, f, ph) => (t >= ph - 2 ? 3 : f >= 0.75 ? 2 : f >= 0.45 ? 1 : 0),
};
const MEET_LEAN = s => (t, f, ph) => s * (t >= ph - 2 ? 3 : f >= 0.7 ? 2 : f >= 0.4 ? 1 : 0);
const kClump = (k, lean = LEAN[0]) => clump('leaf', K[k][1], K[k][0], 34, { shift: (t, f, i) => lean(t, f, K[k][1][i][2]) });
const grassStrip = (w, order, lean) => strip(w, 34, order.map(([k, x]) => [kClump(k, lean), x]));

function trunk() {
  const g = grid(18, 16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 18; x++) g[y][x] = x === 0 || x === 17 ? 'O' : x <= 2 ? 'L' : x >= 12 ? 'D' : 'M';
  for (const [x, y0, n, c] of [[5, 0, 6, 'D'], [8, 7, 7, 'D'], [10, 2, 3, 'D'], [6, 11, 5, 'D'], [4, 8, 3, 'L'], [9, 14, 2, 'L'], [3, 1, 2, 'L'], [14, 9, 6, 'O']])
    for (let k = 0; k < n; k++) g[(y0 + k) % 16][x] = c;
  for (const [x, y] of [[12, 4], [13, 3], [14, 4], [13, 5], [12, 5]]) g[y][x] = 'O';
  g[4][13] = 'M';
  return g;
}

/** A seeded number in [0, 1) */
const rnd = (a, b) => (hash(a, b) % 10007) / 10007;

function canopy() {
  const w = 256, h = 26, g = grid(w, h), owner = grid(w, h);
  const masses = [[[10, 3, 15], [36, 8, 16], [62, 3, 13], [26, 15, 9]], [[128, 1, 9], [142, 3, 7]],
    [[192, 2, 12], [216, 8, 13], [242, 2, 11]]];
  let i = 0;
  for (const lobes of masses) for (const [cx, cy, r] of lobes) {
    for (let y = 0; y < h; y++) for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++) {
      const dx = x - cx, dy = y - cy, d = dx * dx + dy * dy;
      if (d > r * r + r * 0.6) continue;
      const rim = d > (r - 2) * (r - 2);
      g[y][x] = rim && dx + dy < -r * 0.5 ? 'L' : rim && dx + dy > r * 0.4 ? 'D' : 'M';
      owner[y][x] = i;
    }
    i++;
  }

  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = owner[y][x];
    if (o !== '.' && [[1, 0], [0, -1], [-1, 0]].some(([dx, dy]) => { const n = owner[y + dy]?.[x + dx]; return n !== undefined && n !== '.' && n < o; })) g[y][x] = 'D';
  }
  for (const [x, y] of [[28, 4], [137, 2], [208, 5]]) g[y][x] = 'H';
  return outline(g);
}
/** The outline of a strip that repeats across: its neighbours wrap round */
function outlineWrap(g) {
  const h = g.length, w = g[0].length, add = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (g[y][x] !== '.') continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const c = g[y + dy]?.[(x + dx + w) % w]; return c && c !== '.' && c !== 'O'; })) add.push([x, y]);
  }
  for (const [x, y] of add) g[y][x] = 'O';
  return g;
}

function floor() {
  const w = 256, h = 20, g = grid(w, h), wave = (x, a, b, c) => a * Math.sin((2 * Math.PI * x * b) / w + c);
  for (let x = 0; x < w; x++) {
    const top = 4 + Math.round(wave(x, 1.6, 3, 0) + wave(x, 1.1, 7, 1)), low = 13 + Math.round(wave(x, 1.2, 5, 2));
    for (let y = top; y < h; y++) g[y][x] = y === top ? 'O' : y === top + 1 ? 'L' : y >= low ? 'D' : 'M';
  }
  for (const [x0, sw, sh, top] of [[18, 34, 6, 1], [104, 22, 4, 4], [160, 42, 7, 2], [226, 18, 4, 5]]) {
    for (let y = top; y <= top + sh; y++) for (let x = x0; x < x0 + sw; x++) {
      const corner = (y === top || y === top + sh) && (x === x0 || x === x0 + sw - 1);
      if (corner) continue;
      g[y][x] = y === top || y === top + sh || x === x0 || x === x0 + sw - 1 ? 'O' : y === top + 1 ? 'L' : y === top + sh - 1 ? 'D' : 'M';
    }
  }
  g[2][24] = 'H'; g[3][170] = 'H';
  for (const [x, y] of [[66, 12], [138, 15], [200, 11], [246, 16], [6, 16]]) { g[y][x] = 'D'; g[y][x + 1] = 'D'; g[y - 1][x] = 'L'; }
  return g;
}

function rockAt(w, h, { seed, count, rmin, rmax, wrapX = false, wrapY = false }) {
  const stones = Array.from({ length: count }, (_, i) => {
    const rx = rmin + rnd(seed + 2, i) * (rmax - rmin);
    return { x: rnd(seed, i) * w, y: rnd(seed + 1, i) * h, rx, ry: rx * (0.65 + 0.3 * rnd(seed + 3, i)) };
  }).sort((p, q) => p.y - q.y);
  const near = (a, b, n, wrap) => { let d = a - b; if (wrap) d -= n * Math.round(d / n); return d; };
  const own = Array.from({ length: h }, () => Array(w).fill(null)), g = grid(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) stones.forEach((s, i) => {
    const u = near(x, s.x, w, wrapX) / s.rx, v = near(y, s.y, h, wrapY) / s.ry, d = u * u + v * v;
    if (d <= 1) own[y][x] = { i, u, v, d };
  });
  const at = (x, y) => own[wrapY ? (y + h) % h : y]?.[wrapX ? (x + w) % w : x];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = own[y][x];
    if (!o) { g[y][x] = 'D'; continue; }
    const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const n = at(x + dx, y + dy); return n !== undefined && (!n || n.i < o.i); });
    g[y][x] = edge ? 'O' : o.d > 0.5 && o.u + o.v < -0.45 ? 'L' : o.d > 0.45 && o.u + o.v > 0.5 ? 'D' : 'M';
  }
  stones.forEach((s, i) => {
    if (s.rx < rmin + (rmax - rmin) * 0.6) return;
    const hx = Math.round(s.x - s.rx * 0.4), hy = Math.round(s.y - s.ry * 0.4);
    if (at(hx, hy)?.i === i && g[(hy + h) % h][(hx + w) % w] === 'L') g[(hy + h) % h][(hx + w) % w] = 'H';
    if (i % 3 === 0) for (let k = 0; k < 4; k++) { const cx = Math.round(s.x) + k, cy = Math.round(s.y) + k - 1; if (at(cx, cy)?.i === i && g[(cy + h) % h][(cx + w) % w] === 'M') g[(cy + h) % h][(cx + w) % w] = 'D'; }
  });
  return g;
}
const WALL_ROCK = rockAt(44, 64, { seed: 31, count: 20, rmin: 8, rmax: 14, wrapY: true });
const CORNER_ROCK = rockAt(72, 28, { seed: 47, count: 10, rmin: 8, rmax: 14 });
const CEIL_ROCK = rockAt(256, 10, { seed: 59, count: 12, rmin: 12, rmax: 20, wrapX: true });

function caveWall() {
  const g = grid(44, 64);
  for (let y = 0; y < 64; y++) {
    const edge = 38 + Math.round(2.5 * Math.sin((2 * Math.PI * y) / 64) + 1.5 * Math.sin((6 * Math.PI * y) / 64 + 1));
    for (let x = 0; x < edge; x++) g[y][x] = x === edge - 1 ? 'D' : WALL_ROCK[y][x];
  }
  return outline(g, x => x < 43);
}

function caveCorner() {
  const w = 72, h = 28, g = grid(w, h), wall = caveWall();
  for (let y = 0; y < h; y++) {
    const edge = y === h - 1 ? wall[0].lastIndexOf('D') + 1 : Math.round(72 - 34 * Math.sqrt(Math.max(0, 1 - ((28 - y) / 28) ** 2))) + (hash(y, 5) % 2);
    for (let x = 0; x < Math.min(w, edge); x++) g[y][x] = x === edge - 1 ? 'D' : CORNER_ROCK[y][x];
  }
  return outline(g, (x, y) => y > 0 && x < w - 1);
}

function caveCeiling() {
  const w = 256, h = 10, g = grid(w, h);
  for (let x = 0; x < w; x++) {
    const edge = 7 + Math.round(1.4 * Math.sin((2 * Math.PI * x * 3) / w) + Math.sin((2 * Math.PI * x * 7) / w));
    for (let y = 0; y < edge; y++) g[y][x] = y === edge - 1 ? 'D' : CEIL_ROCK[y][x];
  }
  return outlineWrap(g);
}

function stalactite() {
  const g = grid(8, 24);
  for (let y = 0; y < 23; y++) {
    const ww = Math.max(1, Math.round(6 * (1 - y / 23) ** 1.1)), x0 = Math.round(3.5 - ww / 2);
    for (let x = x0; x < x0 + ww; x++) g[y][x] = ww > 2 && x === x0 ? 'L' : ww > 2 && x === x0 + ww - 1 ? 'D' : 'M';
  }
  g[21][3] = 'H';
  return outline(g);
}

function swell() {
  const w = 256, h = 16, g = grid(w, h), base = 12;
  for (let x = 0; x < w; x++) for (let y = base; y < h; y++) g[y][x] = 'M';
  for (const [x0, len, wh] of [[6, 52, 9], [84, 34, 5], [134, 60, 11], [214, 30, 6]]) {
    const ys = [];
    for (let k = 0; k < len; k++) {
      const u = k / (len - 1);
      const y = Math.max(0, Math.round(u <= 0.75 ? wh * Math.sin((Math.PI / 2) * (u / 0.75)) : wh * (1 - ((u - 0.75) / 0.25) ** 1.5)));
      ys.push(y);
      for (let t = 1; t <= y; t++) g[base - t][x0 + k] = u > 0.8 && t < y ? 'D' : 'M';
      if (y) g[base - y][x0 + k] = u >= 0.5 && u <= 0.85 ? 'H' : 'L';
    }

    const top = Math.max(...ys), kp = ys.lastIndexOf(top);
    for (let j = 1; j <= 2; j++) g[base - top][x0 + kp + j] = 'H';
  }
  for (const [x0, n] of [[30, 5], [100, 4], [168, 6]]) for (let k = 0; k < n; k++) g[14][x0 + k] = 'L';
  return outlineWrap(g);
}

function foam() {
  const w = 256, h = 6, g = grid(w, h);
  for (let x = 0; x < w; x++) {
    const edge = 3 + Math.round(1.3 * Math.sin((2 * Math.PI * x * 5) / w + 1) + 0.8 * Math.sin((2 * Math.PI * x * 11) / w));
    for (let y = 0; y < edge; y++) g[y][x] = 'H';
    if (edge < h) g[edge][x] = 'L';
  }
  return g;
}

function sand() {
  const w = 256, h = 24, g = grid(w, h), tops = [];
  for (let x = 0; x < w; x++) {
    const top = 3 + Math.round(1.2 * Math.sin((2 * Math.PI * x * 2) / w) + 0.7 * Math.sin((2 * Math.PI * x * 5) / w + 1));
    tops.push(top);
    for (let y = top; y < h; y++) g[y][x] = y === top ? 'O' : y <= top + 2 ? 'L' : 'M';
  }
  for (const [x, d] of [[22, 7], [118, 11], [196, 8], [246, 15]]) { g[tops[x] + d][x] = 'D'; g[tops[x] + d][x + 1] = 'D'; }
  for (const [x, d] of [[70, 3], [160, 4]]) g[tops[x] + d][x] = 'H';
  for (const [x, d] of [[88, 12], [220, 16]]) {
    const y = tops[x] + d;
    g[y][x + 1] = 'H'; g[y + 1][x] = 'H'; g[y + 1][x + 1] = 'L'; g[y + 1][x + 2] = 'H'; g[y + 2][x] = 'D'; g[y + 2][x + 1] = 'D'; g[y + 2][x + 2] = 'D';
  }
  return g;
}

function pond(frame) {
  const w = 256, h = 20, g = grid(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y][x] = y === 0 ? 'O' : y === 1 ? 'L' : y >= 11 ? 'D' : 'M';
  for (const [x0, y, n] of [[14, 5, 4], [72, 8, 3], [128, 4, 5], [176, 13, 3], [222, 7, 4]]) {
    const sx = frame === 1 ? 1 : frame === 2 ? -1 : 0;
    for (let k = 0; k < n; k++) g[y][(x0 + k + sx + w) % w] = 'H';
    if (frame) for (const k of frame === 1 ? [-2, n + 1] : [-3, n + 2]) g[y][(x0 + k + sx + w) % w] = 'L';
    if (frame === 2) for (const k of [-1, n]) g[y - 1][(x0 + k + w) % w] = 'L';
  }
  return g;
}

function lakeLines() {
  const g = grid(256, 84);
  for (let y = 2, i = 0; y < 84; y += 5 + (hash(y, 1) % 5), i++) for (let j = 0; j < 2; j++) {
    const x0 = Math.floor(rnd(y, j + 3) * 248), n = 3 + (hash(y, j) % 6), c = (i + j) % 7 === 3 ? 'D' : 'L';
    for (let k = 0; k < n; k++) g[y][x0 + k] = c;
    if ((i + j) % 9 === 4) g[y][x0 + 1] = 'H';
  }
  return g;
}

function rings(radii) {
  const g = grid(96, 18), cx = 47.5, cy = 8.5;
  for (const [a, b] of radii) {
    const dots = new Set();
    for (let dx = -a; dx <= a; dx += 0.25) { const dy = b * Math.sqrt(Math.max(0, 1 - (dx / a) ** 2)); dots.add(`${Math.round(cx + dx)},${Math.round(cy - dy)}`).add(`${Math.round(cx + dx)},${Math.round(cy + dy)}`); }
    for (const d of dots) { const [x, y] = d.split(',').map(Number); if (g[y]?.[x]) g[y][x] = y <= cy ? 'H' : 'L'; }
  }
  return g;
}

const tile = (...frames) => ({ w: frames[0][0].length, h: frames[0].length, frames: frames.map(f => (typeof f[0] === 'string' ? f : rowsOf(f))) });
const ORDER_A = [['K1', 0], ['K2', 16], ['K3', 30], ['K4', 50]];
const RING = [[14, 3], [28, 5], [44, 8]];
export const ZONE_TILES = Object.freeze({
  grass_a: tile(...[0, 1, 2].map(f => grassStrip(64, ORDER_A, LEAN[f]))),
  grass_b: tile(grassStrip(80, [['K3', 0], ['K4', 22], ['K1', 36], ['K2', 54], ['K4', 68]])),
  grass_meet: tile(...[0, -1, 1].map(s => strip(34, 34, [[clump('leaf', K.K3[1], 38, 34, { shift: s ? (t, f, i) => MEET_LEAN(s)(t, f, K.K3[1][i][2]) : undefined }), 1]], { wrap: false, foot: false }))),
  grass_tuft: tile(...[0, 1, 2].map(f => clump('leaf', T, 20, 10, { shift: (t, fr, i) => LEAN[f](t, fr, T[i][2]) }))),
  leaf2: tile(['..OOO.', '.OLLHO', 'OMMLO.', '.OOO..'], ['.OOO..', 'OMMLO.', '.OLLHO', '..OOO.']),
  trunk: tile(trunk()),
  canopy: tile(canopy()),
  rock_big: tile(clump('rock', [[12, 20, 24, 0], [32, 30, 44, 1], [52, 20, 30, 0], [20, 14, 14, 0], [44, 12, 12, 0], [60, 10, 9, 0]], 68, 48)),
  rock_small: tile(clump('rock', [[10, 14, 16, 0], [24, 18, 26, 1], [34, 8, 10, 0]], 40, 30)),

  rock_huge: tile(clump('rock', [[18, 30, 34, 0], [46, 40, 58, 1], [74, 28, 40, 0], [60, 16, 14, 0]], 92, 64)),
  rock_meet: tile(...[[0, 0], [-1, 1], [1, 1]].map(m => strip(34, 34, [[clump('rock', R3, 40, 34, { move: i => (i === 1 ? m : [0, 0]) }), 1]], { wrap: false, foot: false }))),
  rock_tuft: tile(clump('rock', [[5, 7, 6, 0], [11, 9, 8, 1], [16, 6, 5, 0]], 20, 10)),
  chip2: tile(['.OO.', 'OLDO', '.OO.'], ['OO..', 'OLDO', '..OO']),
  floor: tile(floor()),
  cave_wall: tile(caveWall()),
  cave_corner: tile(caveCorner()),
  cave_ceil: tile(caveCeiling()),
  stalactite: tile(stalactite()),
  swell: tile(swell()),
  wave_meet: tile(...[[0, 2], [1, 2], [2, 3]].map(([lift, lip]) => strip(34, 34, [[wave(2, 30, 24, 38, 34, { lift, lip }), 1]], { wrap: false, foot: false }))),
  wave_tuft: tile(wave(2, 16, 7, 20, 10)),
  drop2: tile(['..O..', '.OHO.', 'OHLMO', 'OLMDO', '.OOO.']),
  lake_lines: tile(lakeLines()),
  ring: tile(rings([RING[0]]), rings(RING.slice(0, 2)), rings(RING.slice(1)), rings([RING[2]])),
  foam: tile(foam()),
  sand: tile(sand()),
  pond: tile(pond(0), pond(1), pond(2)),
});

const SCENE_OF = {
  forest: ['forest', 'jungle', 'snowy_forest'],
  swamp: ['swamp'],
  beach: ['beach'],
  cave: ['cave', 'ice_cave', 'fairy_cave', 'seabed', 'abyss'],
  mountain: ['mountain', 'badlands', 'volcano', 'desert', 'wasteland', 'construction_site', 'ruins'],
  sea: ['sea'],
  lake: ['lake'],
};
const SCENE_BY_TERRAIN = new Map(Object.entries(SCENE_OF).flatMap(([scene, terrains]) => terrains.map(t => [t, scene])));
export const sceneOf = terrain => SCENE_BY_TERRAIN.get(terrain) ?? 'grass';

const GRASS_ROWS = ink => [['back', 'grass_a', ink], ['mid', 'grass_b', ink], ['front', 'grass_a', ink]];
const GRASSY = ink => ({ meet: ['grass_meet', ink], cover: ['grass_tuft', ink], bit: ['leaf2', ink], bang: 66 });
const ROCKY = ink => ({ meet: ['rock_meet', ink], cover: ['rock_tuft', ink], bit: ['chip2', ink], bang: 56, low: true });
export const ZONE_SCENES = Object.freeze({
  grass: { layers: GRASS_ROWS('grass'), press: 'rustle', ...GRASSY('grass') },
  forest: { layers: [['trunk1', 'trunk', 'trunk'], ['trunk2', 'trunk', 'trunk'], ['trunk3', 'trunk', 'trunk'], ['canopy', 'canopy', 'canopy'], ...GRASS_ROWS('forest')],
    press: 'rustle', ...GRASSY('forest') },
  swamp: { layers: [['back', 'grass_a', 'swamp'], ['mid', 'grass_b', 'swamp'], ['pond', 'pond', 'pond']], press: 'rustle', ...GRASSY('swamp') },
  beach: { layers: [['sea', 'swell', 'sea'], ['sand', 'sand', 'sand'], ['foam', 'foam', 'sea']], press: 'wash',
    meet: ['grass_meet', 'beach'], cover: ['grass_tuft', 'beach'], bit: ['chip2', 'sand'], bang: 66 },
  cave: { layers: [['dark'], ['ceil', 'cave_ceil', 'wall'], ['corner', 'cave_corner', 'wall'], ['cornerr', 'cave_corner', 'wall'], ['wall', 'cave_wall', 'wall'],
    ['wallr', 'cave_wall', 'wall'], ['stal1', 'stalactite', 'wall'], ['stal2', 'stalactite', 'wall'], ['stal3', 'stalactite', 'wall'], ['stal4', 'stalactite', 'wall'],
    ['floor', 'floor', 'cave']], press: 'still', ...ROCKY('cave') },
  mountain: { layers: [['floor', 'floor', 'mountain'], ['rockl', 'rock_big', 'mountain'], ['rockr', 'rock_small', 'mountain']], press: 'jolt', ...ROCKY('mountain') },
  sea: { layers: [['swell', 'swell', 'sea'], ['calm', 'lake_lines', 'sea']], press: 'swell',
    meet: ['wave_meet', 'sea'], cover: ['wave_tuft', 'sea'], bit: ['drop2', 'sea'], bang: 52 },
  lake: { layers: [['lake', 'lake_lines', 'lake']], press: 'rings', meet: ['wave_meet', 'lake'], cover: ['wave_tuft', 'lake'], bit: ['drop2', 'lake'], bang: 52 },
});

const R = (prop, expr) => `${prop}:calc(${expr});${prop}:round(nearest,${expr},2px);`;
const PARTS = {
  back: { css: `left:0;right:0;bottom:0;${R('height', '68%')}z-index:1;--mx:-80px;`, fill: 'D' },
  mid: { css: `left:-2px;right:-2px;bottom:0;${R('height', '34% + 34px')}z-index:2;`, fill: 'D' },
  front: { css: 'left:0;right:0;bottom:0;height:68px;z-index:3;', fill: 'D' },
  swell: { css: `left:0;right:0;top:calc(46% - 26px);top:calc(round(nearest,46%,2px) - 26px);bottom:-4px;z-index:1;`, fill: 'M' },
  calm: { css: `left:0;right:0;top:calc(46% + 6px);top:calc(round(nearest,46%,2px) + 6px);bottom:0;z-index:2;--mx:-60px;`, full: true },
  trunk1: { css: 'left:4%;top:0;bottom:0;width:36px;z-index:0;', repeat: 'repeat-y', full: true },
  trunk2: { css: 'left:31%;top:0;bottom:0;width:36px;z-index:0;', repeat: 'repeat-y', full: true },
  trunk3: { css: 'left:73%;top:0;bottom:0;width:36px;z-index:0;', repeat: 'repeat-y', full: true },
  canopy: { css: 'left:0;top:0;width:512px;height:52px;z-index:0;', repeat: 'no-repeat' }, // 256 dots: wider than any field, not repeated
  pond: { css: 'left:0;right:0;bottom:0;height:40px;z-index:3;' },
  sea: { css: `left:0;right:0;${R('top', '36%')}bottom:0;z-index:1;`, fill: 'M' },
  sand: { css: `left:0;right:0;bottom:0;${R('height', '34%')}z-index:2;`, fill: 'M' },
  foam: { css: `left:0;right:0;bottom:calc(34% - 8px);bottom:calc(round(nearest,34%,2px) - 8px);height:12px;z-index:2;` },
  floor: { css: 'left:0;right:0;bottom:0;height:40px;z-index:2;', fill: 'D' },
  rockl: { css: 'left:-8px;bottom:14px;width:136px;height:96px;z-index:3;', repeat: 'no-repeat' },
  rockr: { css: 'right:-6px;bottom:16px;width:80px;height:60px;z-index:3;', repeat: 'no-repeat' },
  dark: { css: 'left:22%;right:22%;top:0;height:30%;z-index:0;background:#141c24;box-shadow:0 8px 0 -4px #141c24;' },
  stal1: { css: 'left:30%;top:-4px;width:16px;height:48px;z-index:1;', repeat: 'no-repeat' },
  stal2: { css: 'left:42%;top:-14px;width:16px;height:48px;z-index:1;', repeat: 'no-repeat' },
  stal3: { css: 'left:55%;top:0;width:16px;height:48px;z-index:1;', repeat: 'no-repeat' },
  stal4: { css: 'left:65%;top:-10px;width:16px;height:48px;z-index:1;', repeat: 'no-repeat' },
  ceil: { css: 'left:0;right:0;top:0;height:20px;z-index:1;' },
  corner: { css: 'left:0;top:0;width:144px;height:56px;z-index:1;', repeat: 'no-repeat' },
  cornerr: { css: 'right:0;top:0;width:144px;height:56px;z-index:1;transform:scaleX(-1);', repeat: 'no-repeat' },
  wall: { css: 'left:0;top:56px;bottom:0;width:88px;z-index:1;', repeat: 'repeat-y', full: true },
  wallr: { css: 'right:0;top:56px;bottom:0;width:88px;z-index:1;transform:scaleX(-1);', repeat: 'repeat-y', full: true },
  lake: { css: `left:0;right:0;${R('top', '34%')}bottom:0;z-index:1;background:var(--zM);box-shadow:inset 0 2px var(--zL);`, full: true },
  meet: { css: 'left:calc(75% + 8px);bottom:0;width:68px;height:68px;z-index:6;', repeat: 'no-repeat' },
  cover: { css: 'width:40px;height:20px;z-index:5;', repeat: 'no-repeat' },
  ring: { css: 'left:calc(50% - 96px);bottom:38px;width:192px;height:36px;z-index:7;', repeat: 'no-repeat' },
};

const P = 'x-risu-pkb-';

const LAYERS = ['D', 'M', 'L', 'H', 'O'];
const lettersOf = name => [...new Set(ZONE_TILES[name].frames.flat().join(''))].filter(c => c !== '.').sort((a, b) => LAYERS.indexOf(a) - LAYERS.indexOf(b));

function layer(part, name, inkName, { style = '', cls = '' } = {}) {
  if (!name) return `<i class="${P}znl ${P}zn-${part}"></i>`;
  const fill = PARTS[part]?.fill ? `<i class="${P}znfl"></i>` : '';
  return `<i class="${P}znl ${P}zn-${part} ${P}znt-${name} ${P}znk-${inkName}${cls}"${style ? ` style="${style}"` : ''}>${fill}${lettersOf(name).map(c => `<i class="${P}zl${c}"></i>`).join('')}</i>`;
}

/** The rustle's bits (spec 8-4): [left %, direction, high path, delay ms] */
export const ZONE_BITS = Object.freeze([[6, -1, 1, 0], [15, 1, 0, 40], [24, -1, 0, 20], [33, 1, 1, 60], [42, -1, 1, 0], [56, 1, 0, 80], [65, -1, 1, 40], [74, 1, 0, 20],
  [84, -1, 1, 60], [93, 1, 0, 0]]);

const MEET_BITS = [[20, -1, 0], [32, -1, 20], [48, 1, 40], [60, 1, 60]];
const bitHtml = (s, { left, bottom = '', dir, high, delay }) => layer('bit', s.bit[0], s.bit[1], {
  cls: ` ${P}znb${high && !s.low ? 'h' : 'l'}`, style: `left:${left};${bottom}--s:${dir};--d:${delay}ms` });

const ZONE_TIMES = Object.freeze(['morning', 'day', 'dusk', 'night']);
export const fieldTime = (scene, time) => (scene === 'cave' || !ZONE_TIMES.includes(time) ? 'day' : time);

export function fieldArt(scene, { moment = null, time = 'day' } = {}) {
  const s = ZONE_SCENES[scene] ?? ZONE_SCENES.grass, key = ZONE_SCENES[scene] ? scene : 'grass', when = fieldTime(key, time);
  let html = s.layers.map(([part, name, inkName]) => layer(part, name, inkName)).join('');
  if (moment === 'found') {
    html += layer('meet', ...s.meet) + `<i class="${P}znbang"></i>`;
    const bottom = `bottom:${s.low ? 44 : s.bit[0] === 'drop2' ? 40 : 56}px;`;
    html += MEET_BITS.map(([px, dir, delay]) => bitHtml(s, { left: `calc(75% + ${px}px)`, bottom, dir, high: 1, delay })).join('');
  }
  if (moment === 'rustle') {
    if (s.press === 'rings') html += layer('ring', 'ring', 'lake');
    else html += ZONE_BITS.map(([left, dir, high, delay]) => bitHtml(s, { left: `${left}%`, dir, high, delay })).join('');
  }
  if (when !== 'day') html += `<i class="${P}zntint"></i>`;
  return { cls: `${P}zs-${key}${when === 'day' ? '' : ` ${P}zt-${when}`}`, html };
}

export const coverArt = (scene, style) => { const s = ZONE_SCENES[scene] ?? ZONE_SCENES.grass; return layer('cover', ...s.cover, { style }); };

// -- the dropped item's spot (spec 10-2) --

export function dropSpotCss({ side, u, v }) {
  if (side === 'U') {

    const left = `50% - min(85px,28%) + (2 * min(85px,28%) - 48px) * ${u / 8}`, bottom = `52px + max(0px, 68% - 98px) * ${v / 8}`;
    return `${R('left', left)}${R('bottom', bottom)}`;
  }
  return `${R('left', `6px + (50% - 137px) * ${u / 8}`)}bottom:${14 + 2 * v}px;`;
}

function runsOf(g, letter, down) {
  const runs = [], h = g.length, w = g[0].length, over = LAYERS.slice(LAYERS.indexOf(letter) + 1);
  const at = (i, j) => (down ? g[j][i] : g[i][j]);
  for (let i = 0; i < (down ? w : h); i++) for (let j = 0, len = down ? h : w; j < len;) {
    if (at(i, j) !== letter) { j++; continue; }
    let n = 1, end = 1;
    while (j + n < len && (at(i, j + n) === letter || over.includes(at(i, j + n)))) { n++; if (at(i, j + n - 1) === letter) end = n; }
    runs.push(down ? [i, j, end] : [j, i, end]);
    j += n;
  }
  return runs;
}

function linePath(runs, down) {
  let d = '', px = 0, py = 0;
  for (const [x, y, n] of runs) {
    d += d ? `m${x - px} ${y - py}${down ? 'v' : 'h'}${n}` : down ? `M${x}.5 ${y}v${n}` : `M${x} ${y}.5h${n}`;
    [px, py] = down ? [x, y + n] : [x + n, y];
  }
  return d;
}

const SIDEWAYS = new Set(['trunk', 'cave_wall']);

export function maskSvg(name) {
  const t = ZONE_TILES[name], g = t.frames.flat().map(r => [...r]), H = g.length, side = SIDEWAYS.has(name);
  const d = LAYERS.map((c, k) => {
    const across = runsOf(g, c, false), down = runsOf(g, c, true);
    if (!across.length) return '';
    const [ox, oy] = side ? [k * t.w, 0] : [0, k * H], move = runs => runs.map(([x, y, n]) => [x + ox, y + oy, n]);
    const a = linePath(move(across), false), b = linePath(move(down), true);
    return b.length < a.length ? b : a;
  }).join('');
  return `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${side ? t.w * 5 : t.w} ${side ? H : H * 5}' shape-rendering='crispEdges'><path stroke='black' d='${d}'/></svg>`;
}
export const maskUrl = name => `data:image/svg+xml,${maskSvg(name).replaceAll('<', '%3C').replaceAll('>', '%3E')}`;

const sec = ms => `${ms / 1000}s`;
const pct = (ms, of) => +((ms / of) * 100).toFixed(3);

const kf = (name, steps) => {
  const by = new Map();
  for (const [at, rule] of steps) by.set(rule, [...(by.get(rule) ?? []), `${at}%`]);
  return `@keyframes ${name}{${[...by].map(([rule, ats]) => `${ats.join(',')}{${rule}}`).join(' ')}}`;
};

const SLOT = '--px:calc(var(--mx,0px) - var(--k) * var(--sw,0px));--py:calc(var(--k) * var(--sh,0px) * -1);';
const frameRule = f => { const at = `var(--px) ${f ? `calc(var(--py) - var(--fh) * ${f})` : 'var(--py)'}`; return `-webkit-mask-position:${at};mask-position:${at};`; };
const frames = (name, steps) => kf(name, steps.map(([at, f]) => [at, frameRule(f)]));
/** Move keyframes: [percent, x, y] in px */
const moves = (name, steps) => kf(name, steps.map(([at, x, y = 0]) => [at, x || y ? `transform:translate(${x}px,${y}px);` : 'transform:none;']));
const FIVE = [0, 20, 40, 60, 80];
const five = (vals, axis = 'x') => [...FIVE.map((at, i) => (axis === 'x' ? [at, vals[i]] : [at, 0, vals[i]])), [100, 0, 0]];
const K_ = n => `x-risu-pkbz${n}`;
const run = (name, ms, extra = '') => `animation:${K_(name)} ${sec(ms)} step-end ${extra}both;`;

const SHARED = ['rock_big', 'rock_huge'];
/** A tile's picture and sizes as the variables its layer reads */
function tileVars(name) {
  const t = ZONE_TILES[name], w = t.w * 2, h = t.h * 2 * t.frames.length, side = SIDEWAYS.has(name);
  return `--m:${SHARED.includes(name) ? `var(--zm-${name})` : `url("${maskUrl(name)}")`};--mw:${side ? w * 5 : w}px;--mh:${side ? h : h * 5}px;--fh:${t.h * 2}px;${side ? `--sw:${w}px;` : `--sh:${h}px;`}`;
}

function artCss() {
  const css = [], R_ = ZONE_MS.rustle, F = ZONE_MS.found, sel = (...parts) => parts.map(p => `.${P}${p}`).join(' ');
  // the masks: one rule per tile letter, the tile's sizes on its class
  for (const [name, t] of Object.entries(ZONE_TILES)) {
    const w = t.w * 2, h = t.h * 2 * t.frames.length, side = SIDEWAYS.has(name);
    css.push(`.${P}znt-${name}{${tileVars(name)}}`);
  }
  css.push(`.${P}znfield{${SHARED.map(name => `--zm-${name}:url("${maskUrl(name)}");`).join('')}}`);
  for (const [scene, edge] of Object.entries(ZONE_EDGES)) css.push(`.${P}znwin-${scene}{border-color:${edge};}`);
  for (const [name, colours] of Object.entries(ZONE_INKS)) css.push(`.${P}znk-${name}{${Object.entries(colours).map(([c, v]) => `--z${c}:${v};`).join('')}}`);
  LAYERS.forEach((c, k) => css.push(`.${P}zl${c}{--k:${k};background-color:var(--z${c});}`));
  // the parts
  css.push(`.${P}znl{position:absolute;display:block;pointer-events:none;}`,
    `.${P}znl>i{position:absolute;left:0;top:0;display:block;width:100%;height:var(--ch,var(--fh));image-rendering:pixelated;`
    + `${SLOT}-webkit-mask:var(--m) var(--px) var(--py)/var(--mw) var(--mh) var(--mr,repeat-x);mask:var(--m) var(--px) var(--py)/var(--mw) var(--mh) var(--mr,repeat-x);}`,
    `.${P}znl>.${P}znfl{top:calc(var(--fh) - 6px);bottom:0;height:auto;-webkit-mask:none;mask:none;background:var(--zF,var(--zD));}`);
  for (const [part, { css: rule, fill, repeat, full }] of Object.entries(PARTS))
    css.push(`.${P}zn-${part}{${rule}${repeat ? `--mr:${repeat};` : ''}${full ? '--ch:100%;' : ''}${fill === 'M' ? '--zF:var(--zM);' : ''}}`);
  css.push(`.${P}zs-forest{background:#a9d6b6;}`,
    // a wide card (PC): the mountain's boulders one size bigger (17-4)
    `@container (min-width:420px){ .${P}zn-rockl{${tileVars('rock_huge')}width:184px;height:128px;} .${P}zn-rockr{${tileVars('rock_big')}width:136px;height:96px;} }`,
    `.${P}zs-sea .${P}zn-bit{bottom:calc(54% + 4px);bottom:calc(round(nearest,54%,2px) + 4px);}`, `.${P}zs-cave{background:#1c2a36;}`,
    // the swamp's overcast: a pale grey-blue band low in the sky
    `.${P}zs-swamp{background:linear-gradient(#dbe8f2 0 0) 0 100%/100% 76% no-repeat;}`);

  const path = pts => kf(K_(pts === 'h' ? 'ph' : 'pl'), [...(pts === 'h' ? [[0, 0], [1, 5], [2, 8], [4, 9], [6, 7]] : [[0, 0], [1, 3], [2, 5], [4, 5], [6, 4]])
    .map(([x, y], i) => [i * 20, `visibility:visible;transform:translate(calc(var(--s) * ${x * 2}px),${y ? -y * 2 : 0}px);`]), [100, 'visibility:hidden;']]);
  css.push(`.${P}zn-bit{${R('bottom', '34% + 20px')}z-index:7;width:var(--bw);height:var(--fh);visibility:hidden;--mr:no-repeat;--ch:var(--fh);}`,
    `.${P}znbh{animation:${K_('ph')} .4s step-end var(--d) forwards;}`, `.${P}znbl{animation:${K_('pl')} .4s step-end var(--d) forwards;}`,
    `.${P}zn-bit.${P}znt-leaf2>i,.${P}zn-bit.${P}znt-chip2>i{animation:${K_('fb')} .4s step-end var(--d) both;}`,
    path('h'), path('l'), frames(K_('fb'), [[0, 0], [20, 1], [40, 0], [60, 1], [80, 0], [100, 0]]));
  for (const [name, t] of Object.entries(ZONE_TILES)) if (['leaf2', 'chip2', 'drop2'].includes(name)) css.push(`.${P}znt-${name}{--bw:${t.w * 2}px;}`);

  const on = `.${P}znrustle`;
  css.push(
    `${on} .${P}zn-front>i,${on} .${P}znt-grass_tuft>i,${on} .${P}zn-pond>i{${run('f12', R_)}}`, `${on} .${P}zn-back>i{${run('f21', R_)}}`,
    `${on} .${P}zn-mid,${on} .${P}zn-rockl,.${P}zs-mountain${on} .${P}zn-cover{${run('jx', R_)}}`, `${on} .${P}zn-rockr{${run('jb', R_)}}`,
    `${on} .${P}zn-swell,.${P}zs-sea${on} .${P}zn-cover{${run('sf', R_)}}`,
    `${on} .${P}zn-foam{${run('wash', R_)}}`, `${on} .${P}zn-ring>i{${run('fr', R_)}}`, `${on} .${P}zn-ring{${run('rv', R_)}}`,
    frames(K_('f12'), [[0, 1], [20, 2], [40, 1], [60, 2], [80, 0], [100, 0]]), frames(K_('f21'), [[0, 2], [20, 1], [40, 2], [60, 1], [80, 0], [100, 0]]),
    moves(K_('jx'), five([-2, 2, -2, 2, 0])), moves(K_('jb'), five([2, -2, 2, -2, 0])),
    moves(K_('sf'), five([-2, -4, -2, 0, 0], 'y')),
    moves(K_('wash'), five([2, 4, 4, 2, 0], 'y')),
    frames(K_('fr'), [[0, 0], [25, 1], [50, 2], [75, 3], [100, 3]]), kf(K_('rv'), [[0, 'visibility:visible;'], [100, 'visibility:hidden;']]),
  );

  css.push(`.${P}znfound .${P}zn-meet>i{${run('fc', F)}}`,
    frames(K_('fc'), [[0, 0], ...[1, 2, 1, 2, 1, 2, 1].map((f, i) => [pct(60 * (i + 1), F), f]), [pct(480, F), 0], [100, 0]]),
    `.${P}znbang{position:absolute;bottom:66px;left:calc(75% + 26px);z-index:9;display:block;width:32px;height:32px;image-rendering:pixelated;pointer-events:none;${run('bang', F)}}`,
    `.${P}zs-cave .${P}znbang,.${P}zs-mountain .${P}znbang{bottom:56px;}`, `.${P}zs-sea .${P}znbang,.${P}zs-lake .${P}znbang{bottom:52px;}`,
    kf(K_('bang'), [[0, 'visibility:hidden;'], [pct(ZONE_MS.exclaimAt, F), 'visibility:visible;transform:translateY(4px);'],
      [pct(ZONE_MS.exclaimAt + 60, F), 'visibility:visible;transform:none;'], [100, 'visibility:visible;transform:none;']]));

  css.push(`.${P}zntint{position:absolute;left:0;top:0;right:0;bottom:0;z-index:8;display:block;pointer-events:none;mix-blend-mode:multiply;}`,
    `.${P}zt-morning .${P}zntint{background:#fff1d6;}`,
    `.${P}zt-dusk .${P}zntint{background:#f4bf94;box-shadow:inset 0 0 0 4px rgba(107,47,58,.22),inset 0 0 0 8px rgba(107,47,58,.12);}`,
    `.${P}zt-night .${P}zntint{background:#7a8ac0;box-shadow:inset 0 0 0 4px rgba(15,24,48,.35),inset 0 0 0 8px rgba(15,24,48,.18);}`);

  const RR = ZONE_MS.reducedRustle;
  css.push(`@media (prefers-reduced-motion:reduce){ ${on} .${P}znl,${on} .${P}znl>i,.${P}znfound .${P}znl>i,.${P}znbang{animation:none;} .${P}zn-bit{display:none;} `
    + `${on} .${P}zn-front>i{${run('rf', RR)}} ${on} .${P}zn-rockl{${run('rx', RR)}} ${on} .${P}zn-swell{${run('ry', RR)}} ${on} .${P}zn-ring>i{animation:none;${frameRule(1)}} ${on} .${P}zn-ring{${run('rv', 200)}} }`,
    frames(K_('rf'), [[0, 1], [33.333, 2], [66.667, 0], [100, 0]]), moves(K_('rx'), [[0, -2], [33.333, 2], [66.667, 0], [100, 0]]),
    moves(K_('ry'), [[0, 0, -2], [33.333, 0, -2], [66.667, 0, 0], [100, 0, 0]]));
  return css.join(' ');
}

export const ZONE_ART_CSS = artCss();
