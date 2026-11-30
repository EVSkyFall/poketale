import { wrapOoc, findOocs } from './chat.mjs';
import { readLog, turnSpan, hasEvents } from './narrate.mjs';
import { storyOoc, sentFormat, RESULT_LINE_RE } from './prompts.mjs';
import { outcomeOf } from './outcome.mjs';
import { hashKey, findTags, findMarks } from './blocks.mjs';
import { say } from './screen-text.mjs';
import { guideShows } from './guide.mjs';

// What the plugin puts in a message besides OOC: action tags, marks, and a result line with its tag
const RESULT_WITH_TAG = new RegExp(String.raw`${RESULT_LINE_RE.source}(?=\s*<pkb#)`, 'g');
const ourParts = text => [...findOocs(text), ...findTags(text), ...findMarks(text)].sort((a, b) => b.start - a.start);
/** The text left when our parts are taken out (my own words) */
function ownWords(text) {
  let out = String(text ?? '').replace(RESULT_WITH_TAG, '');
  for (const part of ourParts(out)) out = out.slice(0, part.start) + out.slice(part.end);
  return out.trim();
}

export const sendWait = lang => ({ text: say(lang, 'notice.sendWait'), kind: 'info' });

export const isOurOoc = message => message?.role === 'user' && findOocs(message?.data ?? '').length > 0 && !ownWords(message.data);

function legacyEnd(log, upto) {
  if (!Number.isInteger(upto) || upto < 0) return 0;
  const next = log.findIndex(line => line === `|turn|${upto + 1}`);
  return next < 0 ? log.length : next;
}

export function sendRange({ sent = { upto: -1 }, log = [], to = log.length, ended = false, dex = null, illusions = null }) {
  const first = !(sent?.count > 0 || sent?.upto >= 0);
  const from = first ? 0 : Number.isInteger(sent?.logEnd) ? sent.logEnd : legacyEnd(log, sent?.upto);
  const end = Math.min(Math.max(to ?? 0, 0), log.length);
  if (ended && sent?.ended && from >= end) return null; // everything already sent
  const read = readLog(log, { from, to: end, dex, illusions });
  if (!hasEvents(read) && !(ended && !sent?.ended)) return null; // the end (result) of a finished battle is sent once even with no new events
  return { from, to: end, first, read };
}

export const ownStarts = spec => (Array.isArray(spec?.p1?.team) ? spec.p1.team : [])
  .map(member => ({ species: String(member?.set?.species ?? ''), ability: String(member?.set?.ability ?? '') }));

export function screenSlice(lines = [], hp = [], from = 0, to = lines.length, ended = false) {
  const end = to ?? lines.length;
  const out = [];
  const between = at => (hp ?? []).filter(line => line?.at === at && typeof line.text === 'string').map(line => line.text);
  for (let i = from; i < end && i < lines.length; i++) out.push(...between(i), lines[i]);
  if (ended && end >= lines.length) out.push(...(hp ?? []).filter(line => line?.at >= Math.max(lines.length, from) && typeof line.text === 'string').map(line => line.text));
  return out;
}

export const illusionsOf = source => source?.illusions ?? source?.result?.illusions ?? null;

export function buildOoc(format, source, range, { screenFrom = 0, screenTo, lang = 'ko', en = null, guide = false } = {}) {
  const ended = !!source.result;
  const form = sentFormat(format, ended);

  const whole = form === 'result' && Array.isArray(source.log) ? readLog(source.log, { illusions: illusionsOf(source) }) : null;
  const text = storyOoc(form, { battle: source.battle, own: source.own ?? null, result: source.result, ended, first: range.first, read: range.read, whole,
    screen: screenSlice(source.screen ?? [], source.screenHp ?? [], screenFrom, screenTo, ended), stage: source.stage, lang, en });
  const span = turnSpan(range.read);

  const shows = guide ? guideShows(range.read, { raid: !!source.raid && ended }) : '';
  return { text, info: { battle: source.key ?? '', turns: span ? [span.fromTurn, span.toTurn] : null, result: ended ? outcomeOf(source.result) : '', ...(guide ? { form } : {}),
    ...(shows ? { shows } : {}) } };
}

export function newUuid(crypto = globalThis.crypto) {
  if (typeof crypto?.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function markOoc(text, info = {}, newId = () => newUuid()) {
  const mark = hashKey(newId());
  return { wrapped: wrapOoc(text, { ...info, mark }), mark };
}

export const oocAhead = (wrapped, text) => `${wrapped}\n\n${String(text ?? '').replace(/^\s+/, '')}`;

export function insertOoc(chat, { text, info = {}, tail = '', newId = () => newUuid(), now = Date.now() }) {
  chat.message ??= [];
  const messages = chat.message;
  const { wrapped, mark } = markOoc(text, info, newId);
  const end = tail ? `\n${tail}` : '';
  const last = messages.at(-1);
  if (isOurOoc(last)) {
    last.data = `${String(last.data).replace(/\s+$/, '')}\n\n${wrapped}${end}`;
    last.chatId ??= newId();
    return { index: messages.length - 1, chatId: last.chatId, appended: true, mark };
  }
  const message = { role: 'user', data: `${wrapped}${end}`, chatId: newId(), time: now };
  messages.push(message);
  return { index: messages.length - 1, chatId: message.chatId, appended: false, mark };
}

export function replyTo(messages, mark) {
  const at = (messages ?? []).findIndex(m => findOocs(String(m?.data ?? '')).some(ooc => ooc.info.mark === mark));
  if (at < 0) return 'over';
  const below = messages[at + 1];
  if (!below) return 'waiting';
  return below.role === 'char' ? 'reply' : 'over';
}
