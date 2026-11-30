import { straightRuns, cutLines } from './compact-box.js';

const range = n => [...Array(n).keys()];
const EMPTY = '-';

function pixelGrid(W, H, px) {
  return { W, H, px, at: (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return EMPTY; const i = (y * W + x) * 4; return px[i + 3] ? `${px[i]},${px[i + 1]},${px[i + 2]},${px[i + 3]}` : EMPTY; } };
}
/** A pixel reader from rows of letters ('.' clear) - for tests */
export function letterGrid(rows) {
  return { W: rows[0].length, H: rows.length, at: (x, y) => (rows[y]?.[x] && rows[y][x] !== '.' ? rows[y][x] : EMPTY) };
}

export const colSig = (g, x, ys = range(g.H)) => ys.map(y => g.at(x, y)).join('|');
export const rowSig = (g, y, xs = range(g.W)) => xs.map(x => g.at(x, y)).join('|');

export function fitLines(sigs, target, options) {
  const n = sigs.length;
  if (target <= n) { const gone = new Set(cutLines(sigs, n - target, options)); return range(n).filter(i => !gone.has(i)); }
  const runs = straightRuns(sigs).sort((a, b) => b[1] - a[1]);
  if (!runs.length) throw new Error('fitLines: no straight run to stretch');
  const total = runs.reduce((sum, [, l]) => sum + l, 0), add = target - n, extra = new Map();
  let left = add;
  for (const [s, l] of runs) {
    const k = Math.min(left, Math.ceil(add * l / total));
    if (k > 0) { extra.set(s + Math.floor(l / 2), k); left -= k; }
  }
  return range(n).flatMap(i => Array(1 + (extra.get(i) ?? 0)).fill(i));
}

export function fitOrSplice(sigs, target, share = 0.6, options) {
  const kept = fitLines(sigs, target, options);
  if (kept.length <= target) return kept;
  const head = Math.round(target * share);
  return [...kept.slice(0, head), ...kept.slice(kept.length - (target - head))];
}

export function taillessPlan(enemy, player) {
  const firstX = (g, y) => range(g.W).find(x => g.at(x, y) !== EMPTY);
  const top = range(enemy.H).find(y => firstX(enemy, y) !== undefined);
  const off = firstX(player, top) - firstX(enemy, top);
  const sigs = range(enemy.W).map(x => colSig(enemy, x));

  for (const [s, l] of straightRuns(sigs)) {
    if (l < 8) continue;
    const join = s + Math.floor(l / 2), body = range(enemy.H).filter(y => enemy.at(join, y) !== EMPTY);
    const bottom = body.at(-1), rows = range(bottom + 1);
    if (colSig(enemy, join, rows) !== colSig(player, join + off, rows)) continue;
    return { off, join, top, width: player.W - off, height: bottom + 1 };
  }
  throw new Error('taillessPlan: no column where the two boxes match');
}
export const taillessAt = (enemy, player, plan) => (x, y) => (x < plan.join ? enemy.at(x, y) : player.at(x + plan.off, y));

export function hpSlot(grid, join) {
  const plain = colSig(grid, join);
  let x = join;
  while (x < grid.W && colSig(grid, x) === plain) x++;
  const start = x;
  while (x < grid.W && colSig(grid, x) !== plain) x++;
  return [start, x];
}

export function framePlan(grid, join, width, height) {
  const [a, b] = hpSlot(grid, join);
  const cols = range(grid.W).filter(x => (x < a || x >= b) && range(grid.H).some(y => grid.at(x, y) !== EMPTY)); // clear columns go too
  const body = range(grid.H).filter(y => cols.some(x => grid.at(x, y) !== EMPTY));
  const rows = range(body.at(-1) - body[0] + 1).map(i => body[0] + i);
  const xs = fitLines(cols.map(x => colSig(grid, x, rows)), width).map(i => cols[i]);
  const ys = fitLines(rows.map(y => rowSig(grid, y, xs)), height).map(i => rows[i]);
  return { xs, ys, slot: [a, b] };
}

// --- canvas side ---

function readFrame(scene, key, frameName) {
  if (typeof document === 'undefined' || !scene.textures?.exists?.(key)) return null;
  const frame = scene.textures.getFrame(key, frameName);
  if (!frame) return null;
  const W = frame.cutWidth, H = frame.cutHeight, canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(frame.source.image, frame.cutX, frame.cutY, W, H, 0, 0, W, H);
  return pixelGrid(W, H, ctx.getImageData(0, 0, W, H).data);
}

function paint(W, H, grid, source) {
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d'), image = ctx.createImageData(W, H), d = image.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const from = source(x, y);
    if (!from) continue;
    const [sx, sy, g = grid] = from;
    if (sx < 0 || sy < 0 || sx >= g.W || sy >= g.H) continue;
    const i = (sy * g.W + sx) * 4, o = (y * W + x) * 4;
    for (let c = 0; c < 4; c++) d[o + c] = g.px[i + c];
  }
  ctx.putImageData(image, 0, 0);
  return out;
}

const made = new Map();
function once(scene, id, build) {
  if (made.has(id) && scene.textures.exists(made.get(id)?.key ?? id)) return made.get(id);
  const result = build();
  if (result) made.set(id, result);
  return result;
}

export function taillessBox(scene) {
  return once(scene, 'pbinfo_tailless', () => {
    const enemy = readFrame(scene, 'pbinfo_enemy_mini'), player = readFrame(scene, 'pbinfo_player_mini');
    if (!enemy || !player) return null;
    const plan = taillessPlan(enemy, player);
    const canvas = paint(plan.width, plan.height, null, (x, y) => (x < plan.join ? [x, y, enemy] : [x + plan.off, y, player]));
    if (scene.textures.exists('pbinfo_tailless')) scene.textures.remove('pbinfo_tailless');
    scene.textures.addCanvas('pbinfo_tailless', canvas);
    return { key: 'pbinfo_tailless', width: plan.width, height: plan.height, off: plan.off, join: plan.join, top: plan.top };
  });
}

export function boxFrame(scene, width, height) {
  const id = `pbinfo_frame:${width}x${height}`;
  return once(scene, id, () => {
    const box = taillessBox(scene), grid = box && readFrame(scene, box.key);
    if (!grid) return null;
    const { xs, ys } = framePlan(grid, box.join, width, height);
    if (scene.textures.exists(id)) scene.textures.remove(id);
    scene.textures.addCanvas(id, paint(xs.length, ys.length, grid, (x, y) => [xs[x], ys[y]]));
    return { key: id, width: xs.length, height: ys.length };
  });
}

// --- the party screen with four on the field (spec 9-2) ---

export const FIELD_SLOT = Object.freeze({ width: 110, height: 30, x: 9, ys: Object.freeze([12, 46, 80, 114]) });
const SLOT_FRAMES = Object.freeze(['', '_sel', '_fnt', '_fnt_sel', '_swap', '_swap_sel']);

export function partySlotField(scene) {
  return once(scene, 'party_slot_field', () => {
    const frames = SLOT_FRAMES.map(f => readFrame(scene, 'party_slot_main', `party_slot_main${f}`));
    if (frames.some(f => !f)) return null;
    const { W, H } = frames[0];
    const ys = fitOrSplice(range(H).map(y => frames.map(f => rowSig(f, y)).join('/')), FIELD_SLOT.height);
    const sheet = document.createElement('canvas');
    sheet.width = W; sheet.height = ys.length * frames.length;
    const ctx = sheet.getContext('2d');
    frames.forEach((f, i) => ctx.drawImage(paint(W, ys.length, f, (x, y) => [x, ys[y]]), 0, i * ys.length));
    if (scene.textures.exists('party_slot_field')) scene.textures.remove('party_slot_field');
    const texture = scene.textures.addCanvas('party_slot_field', sheet);
    SLOT_FRAMES.forEach((f, i) => texture.add(`party_slot_field${f}`, 0, 0, i * ys.length, W, ys.length));
    return { key: 'party_slot_field', width: W, height: ys.length, rows: ys };
  });
}

export function partyHpBarShort(scene, width = 76) {
  return once(scene, 'party_slot_hp_bar_short', () => {
    const bar = readFrame(scene, 'party_slot_hp_bar');
    if (!bar) return null;
    const xs = fitLines(range(bar.W).map(x => colSig(bar, x)), width);
    if (scene.textures.exists('party_slot_hp_bar_short')) scene.textures.remove('party_slot_hp_bar_short');
    scene.textures.addCanvas('party_slot_hp_bar_short', paint(xs.length, bar.H, bar, (x, y) => [xs[x], y]));
    return { key: 'party_slot_hp_bar_short', width: xs.length, height: bar.H, cols: xs };
  });
}

export function doubleMarks() {
  const main = [0, 1].map(i => [9, 24 + 64 * i, 110, 49]), bench = [2, 3, 4, 5].map(i => [143, -56 + 36 * i + 0, 175, 24]);
  return [...main, ...bench].map(([x, y, w, h]) => [x - 2, y - 2, x + w + 1, y + h + 1]);
}

export function raidBgPlan(bg, { marks = doubleMarks(), keepBench = [2, 3], field = FIELD_SLOT } = {}) {
  const inside = (x, y, list) => list.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
  const erase = marks.filter((_, i) => !keepBench.includes(i));
  const erasedFrom = (x, y) => {
    if (!inside(x, y, erase)) return [x, y];
    for (const sign of [-1, 1]) for (let d = 2; d < bg.H; d += 2) { // upward first: below the panel comes the message band
      const r = y + sign * d;
      if (r < 0 || r >= bg.H) break;
      if (!inside(x, r, marks)) return [x, r];
    }
    return [x, y];
  };
  // the first main mark: the pixels that differ from its erased picture
  const [x0, y0, x1, y1] = marks[0], at = (x, y) => bg.at(...erasedFrom(x, y));
  const markRows = range(y1 - y0 + 1).map(i => y0 + i).filter(y => range(x1 - x0 + 1).some(i => bg.at(x0 + i, y) !== at(x0 + i, y)));
  const markCols = range(x1 - x0 + 1).map(i => x0 + i).filter(x => markRows.some(y => bg.at(x, y) !== at(x, y)));
  const [top, bottom, left, right] = [markRows[0], markRows.at(-1), markCols[0], markCols.at(-1)];

  const rows = range(bottom - top + 1).map(i => top + i), sig = y => rowSig(bg, y, markCols);
  let best = null;
  for (let i = 0; i < rows.length; i++) {
    let j = i;
    while (j + 2 < rows.length && sig(rows[j]) === sig(rows[j + 2])) j++;
    if (j > i && (!best || j - i > best[1] - best[0])) best = [i, j + 1];
  }
  const slotTop = 24 - 0.5; // the double screen's first slot (slotPosition -156.5) against its mark
  const drop = Math.max(0, 49 - field.height);
  const keepRows = best ? rows.filter((_, i) => !(i >= best[1] - drop && i < best[1])) : rows;
  const dy = top - slotTop - 0.5; // mark top against the slot (rounded down: 0)
  const placed = field.ys.map(y => [left, y + dy]);
  return {
    erase, mark: { top, bottom, left, right, rows: keepRows }, placed,
    source(x, y) {
      for (const [px, py] of placed) {
        const i = y - py;
        if (x < left || x > right || i < 0 || i >= keepRows.length) continue;
        const sy = keepRows[i];
        if (bg.at(x, sy) !== at(x, sy)) return [x, sy];
      }
      return erasedFrom(x, y);
    },
  };
}

export function partyBgRaid(scene) {
  return once(scene, 'party_bg_raid', () => {
    const bg = readFrame(scene, 'party_bg_double');
    if (!bg) return null;
    const plan = raidBgPlan(bg);
    if (scene.textures.exists('party_bg_raid')) scene.textures.remove('party_bg_raid');
    scene.textures.addCanvas('party_bg_raid', paint(bg.W, bg.H, bg, (x, y) => plan.source(x, y)));
    return { key: 'party_bg_raid', width: bg.W, height: bg.H, plan };
  });
}
