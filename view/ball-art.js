// Balls PokeRogue has no picture of (its images/pb.png holds six). Each is drawn at load time from the
// closest of the six: the base ball's closed / opening / open frames are copied to the right of the sheet
// and recoloured by region (upper shell, band line, lower shell). Nothing is drawn into this file.

/** The row where the upper and lower shells meet, in each frame's 16-row source box (pb.json spriteSourceSize).
 * In the closed ball it is the band line; in the opening and open ones, the rim around the empty inside. */
const RIM_ROW = Object.freeze({ '': 11, _opening: 10, _open: 9 });
export const BALL_FRAME_SUFFIXES = Object.freeze(Object.keys(RIM_ROW));
const WHITE = 0xffffff, GREY = 0x949494, LINE = 0x202020;

// base: the PokeRogue ball whose drawing (and open particles) this ball reuses.
// top: the base's upper-shell colours -> this ball's (the button keeps its white and grey).
// bottom: the lower shell's white and grey. band: the closed ball's band line.
// tint: the colour a Pokemon flashes going into or out of the ball.
export const BALL_ART = Object.freeze({
  premierball: { base: 'pb', tint: 0xe8e8f0, band: 0xd52929,
    top: { 0x830000: 0x5a5a6a, 0xac0000: 0xb4b4c6, 0xd52929: 0xe4e4ee, 0xff9c7b: 0xffffff } },
  healball: { base: 'gb', tint: 0xf58cbc, band: 0x64a0f4,
    top: { 0x303bdf: 0x9e3670, 0x236ec1: 0xd8609c, 0x409bf4: 0xf88cc0, 0xb4cde6: 0xffd2e8, 0xbd295a: 0xd0a840, 0xde4173: 0xfce888, 0xff628b: 0xffffc8 },
    bottom: { [WHITE]: 0xffe4f0, [GREY]: 0xd89cc0 } },
  friendball: { base: 'gb', tint: 0x7cc040,
    top: { 0x303bdf: 0x2a5a1a, 0x236ec1: 0x4c8c2a, 0x409bf4: 0x7cc040, 0xb4cde6: 0xf4ec64, 0xbd295a: 0x9c1c18, 0xde4173: 0xe03428, 0xff628b: 0xff7058 } },
  cherishball: { base: 'pb', tint: 0xd82838,
    top: { 0x830000: 0x620010, 0xac0000: 0x9c1020, 0xd52929: 0xd82838, 0xff9c7b: 0xff8c8c },
    bottom: { [WHITE]: 0xc82838, [GREY]: 0x881424 } },
  sportball: { base: 'pb', tint: 0xf26428,
    top: { 0x830000: 0x8c2408, 0xac0000: 0xc83c10, 0xd52929: 0xf25e20, 0xff9c7b: 0xffffff } },
  safariball: { base: 'gb', tint: 0x98a850,
    top: { 0x303bdf: 0x34461a, 0x236ec1: 0x687a30, 0x409bf4: 0x98a850, 0xb4cde6: 0xd4dca0, 0xbd295a: 0x2c5a20, 0xde4173: 0x3e7a2a, 0xff628b: 0x5a9a3a } },
  netball: { base: 'ub', tint: 0x40c0d0,
    top: { 0xab7807: 0x167484, 0xeaab1d: 0x2aa0b2, 0xfcdb3a: 0x40c8d8, 0xfaf559: 0x98f0f8, 0x5c5966: 0x2a2e38, 0x414141: 0x1a1e26, 0x949494: 0x3e4652 } },
  diveball: { base: 'gb', tint: 0x7ab8f8,
    top: { 0x303bdf: 0x3268b8, 0x236ec1: 0x589ce8, 0x409bf4: 0x8cc8ff, 0xb4cde6: 0xeaf6ff, 0xbd295a: 0xa4d0fa, 0xde4173: 0xdcf0ff, 0xff628b: 0xffffff },
    bottom: { [WHITE]: 0x5eaaf4, [GREY]: 0x2e6ec8 } },
  lureball: { base: 'ub', tint: 0x30bce0,
    top: { 0xab7807: 0x105c74, 0xeaab1d: 0x1c96b4, 0xfcdb3a: 0x30bce0, 0xfaf559: 0x90e8ff, 0x5c5966: 0xdc2838, 0x414141: 0x146e88, 0x949494: 0xff9484 } },
  nestball: { base: 'gb', tint: 0x9ad040,
    top: { 0x303bdf: 0x386610, 0x236ec1: 0x62961e, 0x409bf4: 0x8ec834, 0xb4cde6: 0xdcf488, 0xbd295a: 0xb09038, 0xde4173: 0xecd86c, 0xff628b: 0xfff4a8 } },
  repeatball: { base: 'ub', tint: 0xe85820,
    top: { 0xab7807: 0x881c0c, 0xeaab1d: 0xcc3814, 0xfcdb3a: 0xf05820, 0xfaf559: 0xff9c58, 0x5c5966: 0xf8d428, 0x414141: 0x9c240c, 0x949494: 0x44444c } },
  timerball: { base: 'gb', tint: 0xf0f0f6,
    top: { 0x303bdf: 0x5a5a66, 0x236ec1: 0xc8c8d4, 0x409bf4: 0xf0f0f6, 0xb4cde6: 0xffffff, 0xbd295a: 0xa01818, 0xde4173: 0xd83030, 0xff628b: 0xf06060 } },
  quickball: { base: 'gb', tint: 0x4a8af0,
    top: { 0x303bdf: 0x1a3aa0, 0x236ec1: 0x2a5ad0, 0x409bf4: 0x4a8af0, 0xb4cde6: 0xb0d0ff, 0xbd295a: 0xc8a010, 0xde4173: 0xf0d020, 0xff628b: 0xfff060 },
    bottom: { [WHITE]: 0xfff6c0, [GREY]: 0xd0b848 } },
  duskball: { base: 'ub', tint: 0x50c040, band: 0xd04020,
    top: { 0xab7807: 0x1a5a1a, 0xeaab1d: 0x30a030, 0xfcdb3a: 0x50c040, 0xfaf559: 0x90e070, 0x5c5966: 0x243026, 0x414141: 0x161e18, 0x949494: 0x3a483e },
    bottom: { [WHITE]: 0x344a36, [GREY]: 0x1e2e20 } },
  dreamball: { base: 'ub', tint: 0xdc78e8,
    top: { 0xab7807: 0x9c487c, 0xeaab1d: 0xe890c4, 0xfcdb3a: 0xffb8e0, 0xfaf559: 0xffe8f4, 0x5c5966: 0xdc2c94, 0x414141: 0xc4649c, 0x949494: 0xf874c0 },
    bottom: { [WHITE]: 0xc884e8, [GREY]: 0x804cb0 } },
  fastball: { base: 'gb', tint: 0xf8b020,
    top: { 0x303bdf: 0x8e2e08, 0x236ec1: 0xc84c10, 0x409bf4: 0xf0741c, 0xb4cde6: 0xffbc68, 0xbd295a: 0xd49c08, 0xde4173: 0xfce028, 0xff628b: 0xffff80 } },
  moonball: { base: 'ub', tint: 0x58b8e8,
    top: { 0xab7807: 0x222a38, 0xeaab1d: 0x38485c, 0xfcdb3a: 0xfce040, 0xfaf559: 0xffff98, 0x5c5966: 0x3888b8, 0x414141: 0x2878a8, 0x949494: 0x6cc8f0 } },
  levelball: { base: 'ub', tint: 0xf0b458,
    top: { 0xab7807: 0x2e2624, 0xeaab1d: 0xc88840, 0xfcdb3a: 0xf4bc68, 0xfaf559: 0xffe4a8, 0x5c5966: 0xd82c24, 0x414141: 0x3c322e, 0x949494: 0xf46c54 } },
  loveball: { base: 'pb', tint: 0xf8a0c8,
    top: { 0x830000: 0x98245c, 0xac0000: 0xd44c88, 0xd52929: 0xf278b0, 0xff9c7b: 0xfff2f8 } },
  heavyball: { base: 'gb', tint: 0x98b4d8,
    top: { 0x303bdf: 0x465062, 0x236ec1: 0x707e94, 0x409bf4: 0x9aa8be, 0xb4cde6: 0xd4e0ec, 0xbd295a: 0x1c3a8c, 0xde4173: 0x3464d8, 0xff628b: 0x70a0ff } },
  beastball: { base: 'ub', tint: 0x4c94ff,
    top: { 0x5c5966: 0x2a4ad0, 0x414141: 0x1a2a90, 0x949494: 0x6cb4ff },
    bottom: { [WHITE]: 0x4a6ae0, [GREY]: 0x2a3aa0 } },
});

export const hasBallArt = id => Object.hasOwn(BALL_ART, id);

const hasFrames = (byName, key) => BALL_FRAME_SUFFIXES.every(s => byName.has(key + s));
// frames named after `id` that show the `from` ball
const aliasFrames = (byName, id, from) => BALL_FRAME_SUFFIXES.filter(s => byName.has(from + s))
  .map(s => ({ ...structuredClone(byName.get(from + s)), filename: id + s }));

/**
 * The sheet with every BALL_ART ball added: the old sheet on the left, one column per ball on the right.
 * pixels: RGBA of the sheet; frames: its atlas frames (TexturePacker array items).
 * A ball whose base frames are missing shows the Poke Ball's frames.
 */
export function addBallArt({ width, height, pixels }, frames) {
  const byName = new Map(frames.map(f => [f.filename, f]));
  const jobs = Object.entries(BALL_ART).filter(([, art]) => hasFrames(byName, art.base));
  const sizes = jobs.map(([, art]) => BALL_FRAME_SUFFIXES.map(s => byName.get(art.base + s).frame));
  const colW = Math.max(0, ...sizes.flat().map(f => f.w));
  const outW = width + jobs.length * colW;
  const outH = Math.max(height, ...sizes.map(list => list.reduce((sum, f) => sum + f.h, 0)));
  const out = new Uint8ClampedArray(outW * outH * 4);
  for (let y = 0; y < height; y++) out.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), y * outW * 4);
  const added = Object.keys(BALL_ART).filter(id => !jobs.some(([job]) => job === id)).flatMap(id => aliasFrames(byName, id, 'pb'));
  jobs.forEach(([id, art], n) => {
    const x0 = width + n * colW;
    let y0 = 0;
    for (const suffix of BALL_FRAME_SUFFIXES) {
      const src = byName.get(art.base + suffix);
      const { x, y, w, h } = src.frame;
      const top = src.spriteSourceSize?.y ?? 0;
      const at = (i, j) => (i < 0 || j < 0 || i >= w || j >= h ? -1 : ((y + j) * width + x + i) * 4);
      const read = { pixels, at, closed: suffix === '' };
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const from = at(i, j), to = ((y0 + j) * outW + x0 + i) * 4;
        out.set(pixels.subarray(from, from + 4), to);
        if (pixels[from + 3] < 128) continue;
        const colour = colourAt(art, rgbAt(pixels, from), top + j, RIM_ROW[suffix], read, i, j);
        if (colour === null) continue;
        out[to] = colour >> 16; out[to + 1] = (colour >> 8) & 255; out[to + 2] = colour & 255;
      }
      added.push({ ...structuredClone(src), filename: id + suffix, frame: { x: x0, y: y0, w, h } });
      y0 += h;
    }
  });
  return { width: outW, height: outH, pixels: out, frames: [...frames, ...added] };
}

/** Frames for BALL_ART balls that show their base ball (or the Poke Ball): what is shown when the sheet cannot be redrawn */
export function baseBallFrames(frames) {
  const byName = new Map(frames.map(f => [f.filename, f]));
  return Object.entries(BALL_ART).flatMap(([id, art]) => aliasFrames(byName, id, hasFrames(byName, art.base) ? art.base : 'pb'));
}

const rgbAt = (pixels, o) => (pixels[o] << 16) | (pixels[o + 1] << 8) | pixels[o + 2];
// Colours match within a few steps per channel: some browsers nudge the pixels a page reads back (anti-fingerprinting)
const NEAR = 3;
const near = (a, b) => Math.abs((a >> 16) - (b >> 16)) <= NEAR && Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) <= NEAR && Math.abs((a & 255) - (b & 255)) <= NEAR;
const pick = (map, rgb) => {
  if (!map) return null;
  if (Object.hasOwn(map, rgb)) return map[rgb];
  const key = Object.keys(map).find(k => near(Number(k), rgb));
  return key === undefined ? null : map[key];
};
const opaque = (read, i, j) => { const o = read.at(i, j); return o >= 0 && read.pixels[o + 3] >= 128; };
const lineAt = (read, i, j) => opaque(read, i, j) && near(rgbAt(read.pixels, read.at(i, j)), LINE);
// a pixel beside a transparent one (or the frame's edge) belongs to the outline
const outlineAt = (read, i, j) => opaque(read, i, j) && [[-1, 0], [1, 0], [0, -1], [0, 1]].some(([di, dj]) => !opaque(read, i + di, j + dj));
const shellGrey = rgb => near(rgb, WHITE) || near(rgb, GREY);

function colourAt(art, rgb, row, rimRow, read, i, j) {
  if (row < rimRow) {
    // the button: white and grey with the dark line right beside it
    if (shellGrey(rgb) && (lineAt(read, i - 1, j) || lineAt(read, i + 1, j))) return null;
    return pick(art.top, rgb);
  }
  if (row === rimRow) {
    if (near(rgb, LINE)) return read.closed && art.band !== undefined && !outlineAt(read, i, j) ? art.band : null; // open: the empty inside
    // the lower shell's top corners, beside the outline (the button's lower half stays)
    return shellGrey(rgb) && (outlineAt(read, i - 1, j) || outlineAt(read, i + 1, j)) ? pick(art.bottom, rgb) : null;
  }
  return pick(art.bottom, rgb);
}

// The atlas's frame list: TexturePacker multi-atlas (textures[0].frames, PokeRogue's) or a plain frames array
function framesIn(atlas) {
  if (Array.isArray(atlas?.textures?.[0]?.frames)) {
    const sheet = atlas.textures[0];
    return { frames: sheet.frames, with: (frames, size) => ({ ...atlas, textures: [{ ...sheet, ...(size ? { size } : {}), frames }, ...atlas.textures.slice(1)] }) };
  }
  if (Array.isArray(atlas?.frames)) return { frames: atlas.frames, with: frames => ({ ...atlas, frames }) };
  return null;
}

// A read-back sheet that is blank or one flat colour (a browser that hides canvas pixels) cannot be recoloured
function readable(pixels) {
  let clear = false, solid = false;
  const colours = new Set();
  for (let o = 0; o < pixels.length; o += 4) {
    if (pixels[o + 3] < 128) clear = true;
    else { solid = true; if (colours.size < 3) colours.add(rgbAt(pixels, o)); }
    if (clear && solid && colours.size >= 3) return true;
  }
  return false;
}

/**
 * The pb sheet image and its atlas with the BALL_ART balls added (view/assets.js). The six PokeRogue balls are
 * drawn from the image itself; only the added columns come from the read-back pixels.
 * When the picture cannot be read back (a canvas error, or blank pixels), the added balls show their base ball.
 */
export function withBallArt(img, atlas) {
  const list = framesIn(atlas);
  if (!list) return { source: img, atlas };
  try {
    const width = img.naturalWidth || img.width, height = img.naturalHeight || img.height;
    const read = document.createElement('canvas');
    read.width = width; read.height = height;
    const readCtx = read.getContext('2d', { willReadFrequently: true });
    readCtx.drawImage(img, 0, 0);
    const pixels = readCtx.getImageData(0, 0, width, height).data;
    if (!readable(pixels)) throw new Error('the sheet read back blank');
    const drawn = addBallArt({ width, height, pixels }, list.frames);
    const canvas = document.createElement('canvas');
    canvas.width = drawn.width; canvas.height = drawn.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    ctx.putImageData(new ImageData(drawn.pixels, drawn.width, drawn.height), 0, 0, width, 0, drawn.width - width, drawn.height);
    return { source: canvas, atlas: list.with(drawn.frames, { w: drawn.width, h: drawn.height }) };
  } catch (error) {
    console.warn('[poke-battle] ball pictures not drawn; those balls show their base ball', error);
    try { return { source: img, atlas: list.with([...list.frames, ...baseBallFrames(list.frames)]) }; } catch { return { source: img, atlas }; }
  }
}
