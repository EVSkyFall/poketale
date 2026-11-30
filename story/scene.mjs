import { statusIn, latestStatus, earlierRegion, statusPlacesIn, otherBotChat } from './compat.mjs';
import { findBlocks, blockScene } from './blocks.mjs';
import { rulesAt, SETTING_CHANGES_VAR } from './setting-changes.mjs';

const GROUPS = Object.freeze([['region'], ['place'], ['location', 'site'], ['timeOfDay', 'hour'], ['weather'], ['date']]);

const READ = new WeakMap();
const flagsOf = reading => ['sceneFields011', 'zoneBlock011', 'blockEdges', 'battleRegion'].map(name => (reading?.[name] === false ? 0 : 1)).join('');

function textScene(text, reading) {
  let out = null;
  for (const block of findBlocks(String(text ?? ''), reading)) {
    const fields = blockScene(block.kind, block.body, reading);
    if (fields) out = { ...out, ...fields };
  }
  return out;
}

function messageScene(message, readAt, k) {
  if (message?.role !== 'char' || typeof message !== 'object') return null;
  const data = String(message.data ?? '');
  if (!data.includes('<')) return null;
  const reading = readAt(k), flags = flagsOf(reading);
  const kept = READ.get(message);
  if (kept && kept.data === data && kept.flags === flags) return kept.fields;
  const fields = textScene(data, reading);
  READ.set(message, { data, flags, fields });
  return fields;
}

const WINDOWS = new WeakMap();
function windowIn(message) {
  if (message?.role !== 'char' || typeof message !== 'object') return null;
  const data = String(message.data ?? '');
  const kept = WINDOWS.get(message);
  if (kept && kept.data === data) return kept.status;
  const status = statusIn(message);
  WINDOWS.set(message, { data, status });
  return status;
}

const READINGS = new WeakMap();

function readingsOf(chat) {
  const messages = chat?.message ?? [];
  const key = JSON.stringify([chat?.scriptstate?.[SETTING_CHANGES_VAR] ?? null, messages.length, messages.map(m => m?.chatId ?? null)]);
  const kept = chat && typeof chat === 'object' ? READINGS.get(chat) : null;
  if (kept?.key === key) return kept.readAt;
  const rules = rulesAt(chat), read = [];
  const readAt = i => (read[i + 1] ??= rules(i)); // i from -1
  if (chat && typeof chat === 'object') READINGS.set(chat, { key, readAt });
  return readAt;
}

function carriedOf(chat, readAt) {
  const messages = chat?.message ?? [];
  const carried = [];
  let ours = null, status = null;
  return i => {
    const upto = Math.min(i, messages.length - 1);
    for (let k = carried.length; k <= upto; k++) {
      const fields = messageScene(messages[k], readAt, k);
      if (fields) ours = onto(ours, fields);
      status = windowIn(messages[k]) ?? status;
      carried[k] = { ours, status };
    }
    return upto < 0 ? { ours: null, status: null } : carried[upto];
  };
}

const movesRegion = (scene, fields) => !!fields?.region && !!scene?.region && fields.region !== scene.region;
const DROPPED = Object.freeze({ place: null, location: null, site: null });

const onto = (scene, fields) => ({ ...scene, ...(movesRegion(scene, fields) ? DROPPED : {}), ...fields });

function merged(status, ours, own) {
  if (!ours && !own) return status;
  const out = { timeOfDay: null, hour: null, weather: null, region: null, place: null, location: null, site: null, date: null, money: null, indoors: false, ...status };
  let any = !!status;
  for (const from of [ours, own]) {
    if (movesRegion(out, from)) Object.assign(out, DROPPED, { indoors: false });
    for (const group of GROUPS) {
      if (!from || !group.some(key => Object.hasOwn(from, key))) continue;
      for (const key of group) out[key] = from[key] ?? null;
      if (group[0] === 'location') out.indoors = false;
      any = true;
    }
  }
  return any ? out : null;
}

export function sceneAt(chat) {
  const messages = chat?.message ?? [];
  if (!otherBotChat(chat)) {
    return { ours: false, in: i => statusIn(messages[i]), latest: (upto = Infinity) => latestStatus(chat, upto), regionBefore: index => earlierRegion(chat, index),
      placesIn: i => statusPlacesIn(messages[i]), placesKey: () => '' };
  }
  const readAt = readingsOf(chat);
  const carried = carriedOf(chat, readAt);
  const latest = (upto = Infinity, own = null) => { const at = carried(Math.min(upto, messages.length - 1)); return merged(at.status, at.ours, own); };
  return {
    ours: true,
    in: (i, own = null) => latest(i, own),
    latest,
    regionBefore: index => (index > 0 ? carried(Math.min(index, messages.length) - 1).ours?.region : null) ?? earlierRegion(chat, index),

    placesKey: i => `ours:${flagsOf(readAt(i))}`,
    placesIn: i => {
      const message = messages[i];
      if (message?.role !== 'char') return [];
      const reading = readAt(i);
      const named = findBlocks(String(message.data ?? ''), reading).map(block => blockScene(block.kind, block.body, reading)?.location).filter(Boolean)
        .reverse().map(location => ({ location, site: null }));
      return [...named, ...statusPlacesIn(message)];
    },
  };
}

/** The scene of message i (sceneAt in) */
export const sceneIn = (chat, i, own = null) => sceneAt(chat).in(i, own);
/** The latest scene up to message upto (sceneAt latest) */
export const latestScene = (chat, upto = Infinity, own = null) => sceneAt(chat).latest(upto, own);
/** The latest region before message index (sceneAt regionBefore) */
export const sceneRegionBefore = (chat, index) => sceneAt(chat).regionBefore(index);

export function sceneOfText(chat, text, reading) {
  const status = statusIn({ role: 'char', data: text });
  return otherBotChat(chat) ? merged(status, textScene(text, reading ?? rulesAt(chat)((chat?.message ?? []).length)), null) : status;
}
