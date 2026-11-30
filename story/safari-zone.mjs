import { placeMatcher } from './shop.mjs';
import { norm } from './norm.mjs';
import { sceneAt } from './scene.mjs';

const jp = (...codes) => String.fromCodePoint(...codes);

const MATCHERS = [
  ...['사파리존', 'Safari Zone', '대습초원', 'Great Marsh'].map(placeMatcher),
  ...[jp(0x30b5, 0x30d5, 0x30a1, 0x30ea, 0x30be, 0x30fc, 0x30f3), jp(0x5927, 0x6e7f, 0x539f), jp(0x3060, 0x3044, 0x3057, 0x3064, 0x3052, 0x3093)].map(norm).map(name => place => norm(place).includes(name)),
];

const OUTSIDE_EN = /\b(?:gate|gatehouse|entrance)\b|\bto\s+(?:the\s+)?(?:safari\s+zone|great\s+marsh)\b/i;
const OUTSIDE = ['게이트', '입구', '앞', '방면', jp(0x30b2, 0x30fc, 0x30c8), jp(0x5165, 0x53e3)].map(norm);
const outside = name => OUTSIDE_EN.test(String(name).normalize('NFKC')) || OUTSIDE.some(word => norm(name).includes(word));

const inZone = name => !!name && MATCHERS.some(hit => hit(name)) && !outside(name);

export const inSafariZone = scene => [scene?.location, scene?.site, scene?.area].some(inZone);

export function safariZoneAt(chat, at, own = null) {
  const messages = chat?.message ?? [];
  const scene = sceneAt(chat);
  let looked = 0;
  for (let i = Math.min(at, messages.length - 1); i >= 0 && looked < 2; i--) {
    if (messages[i]?.role !== 'char') continue;
    const here = scene.in(i, i === at ? own : null);
    if (here) return inSafariZone(here);
    looked++;
  }
  return false;
}
