// from pokerogue src/data/battle-anims.ts @ 7d7da4a8 (AGPL-3.0-only)
// Modified for PokeTale on 2026-12-01. See view/LICENSE-NOTE.md.

export function focusPoint(mon, result = {}) { // result: an object to write into
  const { x, y } = mon.container, anchor = mon.placement?.anchor;
  if (anchor) { result.x = x + anchor[0]; result.y = y + anchor[1]; } else { result.x = x; result.y = y - mon.getSprite().displayHeight / 2; }
  return result;
}

export function framePosition(frame, u, t, stretch = false, result = {}) {
  let x = (frame.x ?? 0) + 106, y = (frame.y ?? 0) + 116;
  let scaleX = (frame.zoomX ?? 0) / 100 * (frame.mirror ? -1 : 1);
  const focus = frame.focus || 1;
  if (focus === 1) { x += t.x - 234; y += t.y - 52; }
  else if (focus === 2) { x += u.x - 106; y += u.y - 116; }
  else if (focus === 3) {
    // between the reference user (106, 116) and target (234, 52)
    x = u.x + (x - 106) / (234 - 106) * (t.x - u.x);
    y = u.y + (y - 116) / (52 - 116) * (t.y - u.y);
    if (frame.target === 2 && !(u.x < t.x)) scaleX *= -1; // the reference user is left of its target
  } else if (stretch) { x = ((frame.x ?? 0) - SCREEN.left) * STRETCH; scaleX *= STRETCH; }
  result.x = x; result.y = y; result.scaleX = scaleX; result.scaleY = (frame.zoomY ?? 0) / 100; result.angle = -(frame.angle ?? 0);
  return result;
}

export function copyPosition(pos, mon, focus = focusPoint(mon), sprite = mon.getSprite(), scale = mon.getSpriteScale(), result = {}) {
  const { x, y } = mon.container;
  result.x = pos.x + x + (0.5 - sprite.originX) * sprite.width * scale - focus.x;
  result.y = pos.y + y + (0.5 - sprite.originY) * sprite.height * scale - focus.y;
  return result;
}

const SCREEN = Object.freeze({ left: -64, right: 192, top: -112, bottom: 64 });
const STRETCH = 320 / 256, NEAR = 4;

const SAMPLE_STEP = 4, SAMPLE_OFFSET = SAMPLE_STEP / 2;
const SAMPLE_COLUMNS = Math.ceil((SCREEN.right - SCREEN.left - SAMPLE_OFFSET) / SAMPLE_STEP);
const SAMPLE_ROWS = Math.ceil((SCREEN.bottom - SCREEN.top - SAMPLE_OFFSET) / SAMPLE_STEP);
const WORD_BITS = 32, WORDS_PER_ROW = Math.ceil(SAMPLE_COLUMNS / WORD_BITS);
const covers = new WeakMap(); // frame (sprite list) -> Set of its sprites to stretch

export function screenCover(frame) {
  let found = covers.get(frame);
  if (found) return found;
  found = new Set();
  let sizes; // same zoom = same tile size (made only when a frame has a candidate tile)
  for (const s of frame) {
    if (!(s.target === 2 && s.focus === 4 && s.visible && (s.opacity ?? 0) > 0 && !((s.angle ?? 0) % 180))) continue;
    const key = `${s.zoomX},${s.zoomY}`, group = (sizes ??= new Map()).get(key);
    if (group) group.push(s); else sizes.set(key, [s]);
  }
  if (!sizes) { covers.set(frame, found); return found; }
  for (const same of sizes.values()) {
    const w = 96 * Math.abs(same[0].zoomX ?? 0) / 100, h = 96 * Math.abs(same[0].zoomY ?? 0) / 100;
    if (!w || !h) continue;
    if (same.length === 1) {
      const tile = same[0], x = +(tile.x ?? 0), y = +(tile.y ?? 0);
      if (x - w / 2 <= SCREEN.left + NEAR && x + w / 2 >= SCREEN.right - NEAR
        && y - h / 2 <= SCREEN.top + NEAR && y + h / 2 >= SCREEN.bottom - NEAR && painted(same, w, h) >= 0.75) found.add(tile);
      continue;
    }
    const dx = (a, b) => Math.abs((a.x ?? 0) - (b.x ?? 0)), dy = (a, b) => Math.abs((a.y ?? 0) - (b.y ?? 0));
    const overlaps = (a, b) => dx(a, b) < w - NEAR && dy(a, b) < h - NEAR;
    // rows: tiles side by side, one tile width apart
    const rows = [], inRow = new Set();
    for (const first of same) {
      if (inRow.has(first)) continue;
      const row = [first]; inRow.add(first);
      for (let i = 0; i < row.length; i++) for (const b of same) {
        if (!inRow.has(b) && Math.abs(dx(row[i], b) - w) <= NEAR && dy(row[i], b) <= NEAR) { inRow.add(b); row.push(b); }
      }

      for (let grown = row.length > 1; grown;) {
        grown = false;
        const ends = [row.reduce((a, b) => ((a.x ?? 0) <= (b.x ?? 0) ? a : b)), row.reduce((a, b) => ((a.x ?? 0) >= (b.x ?? 0) ? a : b))];
        for (const b of same) {
          if (inRow.has(b) || dy(ends[0], b) > NEAR) continue;
          const left = (b.x ?? 0) < (ends[0].x ?? 0) && dx(ends[0], b) < w - NEAR, right = (b.x ?? 0) > (ends[1].x ?? 0) && dx(ends[1], b) < w - NEAR;
          if (left || right) { inRow.add(b); row.push(b); grown = true; break; }
        }
      }
      rows.push(row);
    }
    rows.sort((a, b) => b.length - a.length);

    const used = new Set();
    for (const seed of rows) {
      if (used.has(seed)) continue;
      const group = [...seed]; used.add(seed);
      for (let added = true; added;) {
        added = false;
        for (const row of rows) {
          if (used.has(row) || !row.some(b => group.some(a => Math.abs(dy(a, b) - h) <= NEAR && dx(a, b) <= w))
            || row.some(b => group.some(a => overlaps(a, b)))) continue;
          group.push(...row); used.add(row); added = true;
        }
      }
      const xs = group.map(s => s.x ?? 0), ys = group.map(s => s.y ?? 0);
      if (Math.min(...xs) - w / 2 <= SCREEN.left + NEAR && Math.max(...xs) + w / 2 >= SCREEN.right - NEAR
        && Math.min(...ys) - h / 2 <= SCREEN.top + NEAR && Math.max(...ys) + h / 2 >= SCREEN.bottom - NEAR && painted(group, w, h) >= 0.75) {
        for (const s of group) found.add(s);
      }
    }
  }
  covers.set(frame, found);
  return found;
}

export function painted(tiles, w, h) {
  if (tiles.length > 1) return paintedGrouped(tiles, w, h);
  if (tiles.length === 1) { // one tile: the covered points are its sample columns x its sample rows
    const { x, y } = tiles[0];
    let columns = 0, rows = 0;
    for (let sample = SCREEN.left + SAMPLE_OFFSET; sample < SCREEN.right; sample += SAMPLE_STEP) if (Math.abs(sample - (x ?? 0)) <= w / 2) columns++;
    for (let sample = SCREEN.top + SAMPLE_OFFSET; sample < SCREEN.bottom; sample += SAMPLE_STEP) if (Math.abs(sample - (y ?? 0)) <= h / 2) rows++;
    return (columns * rows) / (SAMPLE_COLUMNS * SAMPLE_ROWS);
  }
  let inside = 0, all = 0;
  for (let y = SCREEN.top + SAMPLE_OFFSET; y < SCREEN.bottom; y += SAMPLE_STEP) for (let x = SCREEN.left + SAMPLE_OFFSET; x < SCREEN.right; x += SAMPLE_STEP) {
    all++;
    if (tiles.some(s => Math.abs(x - (s.x ?? 0)) <= w / 2 && Math.abs(y - (s.y ?? 0)) <= h / 2)) inside++;
  }
  return inside / all;
}

function paintedGrouped(tiles, w, h) {
  const coverage = new Uint32Array(SAMPLE_ROWS * WORDS_PER_ROW), columns = new Uint32Array(WORDS_PER_ROW);
  for (const tile of tiles) {
    const x = tile.x ?? 0, y = tile.y ?? 0;
    columns.fill(0);
    for (let col = 0; col < SAMPLE_COLUMNS; col++) {
      if (Math.abs(SCREEN.left + SAMPLE_OFFSET + col * SAMPLE_STEP - x) <= w / 2) columns[Math.floor(col / WORD_BITS)] |= 1 << (col % WORD_BITS);
    }
    for (let row = 0; row < SAMPLE_ROWS; row++) {
      if (Math.abs(SCREEN.top + SAMPLE_OFFSET + row * SAMPLE_STEP - y) > h / 2) continue;
      const offset = row * WORDS_PER_ROW;
      for (let word = 0; word < WORDS_PER_ROW; word++) coverage[offset + word] |= columns[word];
    }
  }
  let inside = 0;
  for (const word of coverage) inside += countBits(word);
  return inside / (SAMPLE_COLUMNS * SAMPLE_ROWS);
}

function countBits(word) {
  word -= (word >>> 1) & 0x55555555;
  word = (word & 0x33333333) + ((word >>> 2) & 0x33333333);
  return (((word + (word >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

export function backgroundPhase(h, bgY = 0) {
  const top = (284 - bgY) / 1.25, rows = 180 / 1.25;
  if (!(h >= rows) || Math.floor(top / h) === Math.floor((top + rows - 1e-6) / h)) return 0;
  return (h - top % h) % h;
}
