import { isRecord } from './stored.mjs';
import { failed } from './failure.mjs';
import { chatRulesNow, writeChatRules, BATTLE_RULES } from './battle-rule.mjs';
import { isChatRow, CHAT_ROW_KEYS, CHAT_RULES_DEFAULT } from './chat-rules.mjs';
import { setGameWorld, gameWorldOf, GAME_WORLDS } from './game-world.mjs';
import { battlesOff, setBattlesOff } from './battles-off.mjs';
import { readImports, inForce, DEBUG_KIND } from './import.mjs';
import { clone } from './state.mjs';
import { spriteIdOf } from '../engine/mon.mjs';

const SLOT_COUNT = 3;

// Rows added after save slots: a slot leaves one out at its default (the plugin before it refuses a slot with a row it does not know)
// and gets the default when it is applied
const ROWS_LEFT_AT_DEFAULT = Object.freeze(['myHeldGimmicks']);

export const SLOT_KIND = 'poketale-save';
export const SLOT_VERSION = 1;

export const SLOT_MAX = 2_000_000;
export const slotKey = n => `pkb_slot_${n}`;
const SLOT_NUMBERS = Object.freeze(Array.from({ length: SLOT_COUNT }, (_, i) => i + 1));

const isText = value => typeof value === 'string';
const isCount = value => Number.isInteger(value) && value >= 0;
const isMon = mon => isRecord(mon) && isText(mon.uid) && !!mon.uid && isRecord(mon.set) && isText(mon.set.species) && !!mon.set.species
  && (mon.egg !== undefined || (Number.isInteger(mon.set.level) && mon.set.level >= 1 && mon.set.level <= 100 && Array.isArray(mon.set.moves) && mon.set.moves.every(isText)));

function stateProblem(state, sim) {
  if (!isRecord(state) || state.v !== 1) return 'shape';
  if (!Array.isArray(state.party) || !Array.isArray(state.box) || !isRecord(state.bag) || !isRecord(state.dex)) return 'shape';
  if (!Array.isArray(state.dex.seen) || !Array.isArray(state.dex.caught) || ![...state.dex.seen, ...state.dex.caught].every(isText)) return 'shape';
  if (!(state.money === null || state.money === undefined || Number.isFinite(state.money)) || (state.trainers !== undefined && !isRecord(state.trainers))) return 'shape';
  if (!Object.values(state.bag).every(isCount)) return 'shape';
  if (state.party.length > 6) return 'shape';
  const mons = [...state.party, ...state.box];
  if (!mons.every(isMon) || new Set(mons.map(mon => mon.uid)).size !== mons.length) return 'shape';
  if (sim && !mons.every(mon => sim.Dex.species.get(mon.set.species).exists)) return 'shape';
  return null;
}

function settingsProblem(settings) {
  if (settings === null) return null;
  if (!isRecord(settings) || !BATTLE_RULES.includes(settings.battleRule) || !isRecord(settings.rows)) return 'shape';
  // A row this version does not know (a later version's) is left out when the slot is applied (chat-rules.mjs recordChatRules)
  if (!Object.entries(settings.rows).every(([key, value]) => !CHAT_ROW_KEYS.includes(key) || isChatRow(key, value))) return 'shape';
  if (settings.gameWorld !== undefined && settings.gameWorld !== null && !GAME_WORLDS.includes(settings.gameWorld)) return 'shape';
  if (settings.battlesOff !== undefined && typeof settings.battlesOff !== 'boolean') return 'shape';
  return null;
}

export function slotProblem(slot, sim = null) {
  if (!isRecord(slot) || slot.kind !== SLOT_KIND) return 'kind';
  if (slot.v !== SLOT_VERSION) return 'version';
  if (typeof slot.savedAt !== 'number' || !isText(slot.char) || !isText(slot.chat)) return 'shape';
  return stateProblem(slot.state, sim) ?? settingsProblem(slot.settings ?? null);
}

export const fileFailure = why => failed(why === 'version' ? 'slotVersion' : why === 'big' ? 'slotBig' : 'slotFile');

/** A slot's file / stored text */
export const slotText = slot => JSON.stringify(slot);

export function readSlotText(text, sim = null) {
  if (!isText(text) || !text.trim()) return { why: 'json' };
  if (text.length > SLOT_MAX) return { why: 'big' };
  let value;
  try { value = JSON.parse(text); } catch { return { why: 'json' }; }
  const why = slotProblem(value, sim);
  return why ? { why } : { slot: value };
}

export function chatSettingsOf(chat, settings, { gameWorld = false } = {}) {
  const now = chatRulesNow(chat, settings);
  if (!now.values) return null;
  const rows = CHAT_ROW_KEYS.filter(key => !(ROWS_LEFT_AT_DEFAULT.includes(key) && now.values[key] === CHAT_RULES_DEFAULT[key]));
  return { battleRule: now.battleRule, rows: Object.fromEntries(rows.map(key => [key, now.values[key]])),
    ...(gameWorld ? { gameWorld: gameWorldOf(chat) } : {}), battlesOff: battlesOff(chat) };
}

export function makeSlot({ state, settings = null, char = '', chat = '', now = Date.now() }) {
  return { kind: SLOT_KIND, v: SLOT_VERSION, savedAt: now, char: String(char ?? ''), chat: String(chat ?? ''), state: clone(state), settings: settings ? clone(settings) : null };
}

// -- The plugin's storage ------------------------------------------

export async function readSlots(storage, sim = null) {
  return Promise.all(SLOT_NUMBERS.map(async n => {
    let raw;
    try { raw = await storage?.getItem?.(slotKey(n)); } catch { return { n, why: 'read' }; }
    if (raw === null || raw === undefined || raw === '') return { n, slot: null };
    const read = readSlotText(raw, sim);
    return read.slot ? { n, slot: read.slot } : { n, why: read.why };
  }));
}

export const slotSeen = entry => (entry?.slot ? `slot:${slotText(entry.slot)}` : entry?.why ? `bad:${entry.why}` : 'empty');

export const SLOT_CHANGED = 'changed';

export async function writeSlot(storage, n, slot) {
  if (!SLOT_NUMBERS.includes(n)) throw new Error(`No slot ${n}`);
  if (slotProblem(slot)) throw failed('slotFile');
  const text = slotText(slot);
  if (text.length > SLOT_MAX) throw failed('slotBig');
  await storage.setItem(slotKey(n), text);
}

/** Empties slot n (1-3) */
export async function deleteSlot(storage, n) {
  if (!SLOT_NUMBERS.includes(n)) throw new Error(`No slot ${n}`);
  await storage.removeItem(slotKey(n));
}

// -- Bringing a slot into a chat ------------------------------------

export function hasRecords(chat, state) {
  const imported = readImports(chat).imports.some(imp => inForce(imp) && imp.kind !== DEBUG_KIND);
  return imported || !!(state && (state.party.length || state.box.length || Object.keys(state.bag ?? {}).length || state.dex?.seen?.length || state.badges?.length));
}

export function applySlotSettings(chat, kept, settings, { now = Date.now(), gameWorld = false } = {}) {
  const rows = { ...Object.fromEntries(ROWS_LEFT_AT_DEFAULT.map(key => [key, CHAT_RULES_DEFAULT[key]])), ...kept.rows };
  const done = Object.values(writeChatRules(chat, { battleRule: kept.battleRule, rows }, settings, { now }));
  if (gameWorld && GAME_WORLDS.includes(kept.gameWorld)) done.push(setGameWorld(chat, kept.gameWorld, { now }));
  if (typeof kept.battlesOff === 'boolean') done.push(setBattlesOff(chat, kept.battlesOff, { now }));
  return done.some(Boolean);
}

export function slotView(entry, { sim, names }) {
  if (!entry.slot) return { n: entry.n, empty: !entry.why, broken: !!entry.why };
  const { slot } = entry;
  const party = slot.state.party.map(mon => {
    if (mon.egg) return { egg: true };
    const species = sim.Dex.species.get(mon.set.species);
    const name = mon.set.name && mon.set.name !== species.name && mon.set.name !== species.baseSpecies ? mon.set.name : names.species(species.id);
    return { name, level: mon.set.level, species: species.name, sprite: spriteIdOf(species) || species.id, shiny: !!mon.set.shiny };
  });
  return { n: entry.n, savedAt: slot.savedAt, char: slot.char, chat: slot.chat, party, box: slot.state.box.length, settings: !!slot.settings };
}

/** A slot's time in its pieces (local): [yyyy, mm, dd, hh, mm] */
const timeParts = savedAt => {
  const d = new Date(savedAt), two = x => String(x).padStart(2, '0');
  return [String(d.getFullYear()), two(d.getMonth() + 1), two(d.getDate()), two(d.getHours()), two(d.getMinutes())];
};

/** The file name of a slot's file: poketale-slot<n>-<yyyymmdd-hhmm>.json */
export function slotFileName(n, savedAt) {
  const [y, mo, d, h, mi] = timeParts(savedAt);
  return `poketale-slot${n}-${y}${mo}${d}-${h}${mi}.json`;
}

/** A slot's time as the card shows it: yyyy.mm.dd hh:mm */
export function slotTime(savedAt) {
  const [y, mo, d, h, mi] = timeParts(savedAt);
  return `${y}.${mo}.${d} ${h}:${mi}`;
}
