import { readStored, isRecord, isUnreadable } from './stored.mjs';
import { failed } from './failure.mjs';
import { anchorAtEnd } from './anchor.mjs';
import { otherBotChat } from './compat.mjs';

export const GAME_WORLD_VAR = '$pkb_game_world';
export const GAME_WORLDS = Object.freeze(['world', 'game']);
export const DEFAULT_GAME_WORLD = 'world';

const changeShape = change => isRecord(change) && typeof change.time === 'number' && isRecord(change.at) && GAME_WORLDS.includes(change.value);

export function readGameWorld(chat) {
  const { status, value } = readStored(chat?.scriptstate?.[GAME_WORLD_VAR], { shape: v => Array.isArray(v.changes) && v.changes.every(changeShape) });
  return { status, changes: status === 'ok' ? value.changes : [] };
}

export const gameWorldOf = chat => readGameWorld(chat).changes.at(-1)?.value ?? DEFAULT_GAME_WORLD;

export const inGame = chat => otherBotChat(chat) && gameWorldOf(chat) === 'game';

export function setGameWorld(chat, value, { now = Date.now() } = {}) {
  if (!GAME_WORLDS.includes(value)) throw new Error(`No game world ${value}`);
  const { status, changes } = readGameWorld(chat);
  if (isUnreadable(status)) throw failed('unreadable');
  if ((changes.at(-1)?.value ?? DEFAULT_GAME_WORLD) === value) return false;
  chat.scriptstate ??= {};
  chat.scriptstate[GAME_WORLD_VAR] = JSON.stringify({ v: 1, changes: [...changes, { time: now, at: anchorAtEnd(chat?.message ?? []), value }] });
  return true;
}
