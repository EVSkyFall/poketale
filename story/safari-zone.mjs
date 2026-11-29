import { placeMatcher } from './shop.mjs';
import { norm } from './norm.mjs';
import { statusIn } from './compat.mjs';

// Where the games hand out Safari Balls and take every other ball away: the Safari Zones and Sinnoh's Great Marsh.
// Korean and English names go through the shop's place reading; Japanese ones are found as they are written.
const MATCHERS = [
  ...['사파리존', 'Safari Zone', '대습초원', 'Great Marsh'].map(placeMatcher),
  ...['サファリゾーン', '大湿原', 'だいしつげん'].map(norm).map(name => place => norm(place).includes(name)),
];
// A place named after the zone but outside it (HGSS's Safari Zone Gate town, an entrance, the road there):
// when in doubt the Bag keeps every ball (the chat decides the rest)
const OUTSIDE_EN = /\b(?:gate|gatehouse|entrance)\b|\bto\s+(?:the\s+)?(?:safari\s+zone|great\s+marsh)\b/i;
const OUTSIDE = ['게이트', '입구', '앞', '방면', 'ゲート', '入口'].map(norm);
const outside = name => OUTSIDE_EN.test(String(name).normalize('NFKC')) || OUTSIDE.some(word => norm(name).includes(word));

const inZone = name => !!name && MATCHERS.some(hit => hit(name)) && !outside(name);

/** Whether a status window (compat.mjs readStatusWindow) puts the scene in a Safari Zone */
export const inSafariZone = status => [status?.location, status?.site, status?.area].some(inZone);

/**
 * Whether the battle written in message `at` is in a Safari Zone: that message's status window, or when it has
 * none, the one of the AI message just before it. An older window does not carry on (a chat that stopped
 * writing status windows is not held in the zone).
 */
export function safariZoneAt(chat, at) {
  const messages = chat?.message ?? [];
  let looked = 0;
  for (let i = Math.min(at, messages.length - 1); i >= 0 && looked < 2; i--) {
    if (messages[i]?.role !== 'char') continue;
    const status = statusIn(messages[i]);
    if (status) return inSafariZone(status);
    looked++;
  }
  return false;
}
