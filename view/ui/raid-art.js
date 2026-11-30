import { themeOf } from './theme.js';

export const RAID_THEME = Object.freeze({
  plugin: Object.freeze({ O: '#23435f', E: '#c8d8e4', F: '#789db7', T: '#23435f' }),
  legacy: Object.freeze({ O: '#213900', E: '#d6cebd', F: '#7b9484', T: '#404040' }),
  default: Object.freeze({ O: '#212121', E: '#636363', F: '#636363', T: '#f8f8f8' }),
});

export const CRYSTAL = Object.freeze({ W: '#ffffff', L: '#ff9cb0', K: '#ff6488', M: '#e8003c', P: '#b00030', R: '#78001e' });
export const STAR_GOLD = Object.freeze({ a: '#ffeec1', b: '#ffd977', c: '#ffc631', d: '#c18825' });

const CELL = {
  intact: [
    '.OOOO.',
    'OWLMMO',
    'OKMMMO',
    'OMMMPO',
    'OMMPRO',
    '.OOOO.',
  ],
  flash: [
    '.OOOO.',
    'OWWWWO',
    'OWWWWO',
    'OWWWWO',
    'OWWWWO',
    '.OOOO.',
  ],

  crack: [
    '.OOO..',
    'OWLME.',
    'OKMEMO',
    'OMEMPO',
    '.EMPRO',
    '..OOO.',
  ],
  // the empty socket (faint-line outline, empty inside)
  socket: [
    '.FFFF.',
    'FEEEEF',
    'FEEEEF',
    'FEEEEF',
    'FEEEEF',
    '.FFFF.',
  ],
};

const SHARDS = [
  'K........K',
  '..........',
  '...FFFF...',
  '..FEEEEF..',
  '..FEEEEF..',
  '..FEEEEF..',
  '..FEEEEF..',
  '...FFFF...',
  '..........',
  'K........K',
];

const STAR = [
  '...O...',
  '..OaO..',
  'OObccOO',
  'OcccccO',
  '.OccdO.',
  'OcOOOdO',
  'OO...OO',
];
// an unlit rank: a 3x3 dot of the empty colour in the middle
const STAR_OFF = [
  '.......',
  '.......',
  '..EEE..',
  '..EEE..',
  '..EEE..',
  '.......',
  '.......',
];

const FLOOR = ['K', 'W', 'W', 'K'];

export const RAID_ART = Object.freeze({
  raid_cell: { frames: CELL },
  raid_shards: { frames: { shards: SHARDS }, offset: [-2, -2] },
  raid_star: { frames: { on: STAR, off: STAR_OFF } },
  raid_floor: { frames: { mark: FLOOR } },
});

/** Every colour a raid icon may use in a theme, by letter */
export const raidColors = theme => ({ ...(RAID_THEME[theme] ?? RAID_THEME.plugin), ...CRYSTAL, ...STAR_GOLD });

export const artFrameSize = rows => [rows[0].length, rows.length];

/** [x, y, colour] of every drawn pixel of one frame */
export function framePixels(rows, colors) {
  const out = [];
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.') out.push([x, y, colors[c]]); }));
  return out;
}

export function raidTextures(scene) {
  const textures = scene.textures;
  if (!textures?.createCanvas) return;
  const colors = raidColors(themeOf(scene));
  for (const [key, { frames }] of Object.entries(RAID_ART)) {
    if (textures.exists(key)) continue;
    const list = Object.entries(frames), [w, h] = artFrameSize(list[0][1]);
    const canvas = textures.createCanvas(key, w * list.length, h);
    const ctx = canvas.getContext();
    list.forEach(([name, rows], i) => {
      for (const [x, y, color] of framePixels(rows, colors)) { ctx.fillStyle = color; ctx.fillRect(i * w + x, y, 1, 1); }
      canvas.add(name, 0, i * w, 0, w, h);
    });
    canvas.refresh();
  }
}
