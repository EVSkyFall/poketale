export { PARTY_MAX, MAX_LEVEL, MAX_MOVES, MAX_IV } from '../engine/mon.mjs';

export { DEBUG_STAT_MAX } from '../engine/mon.mjs';

export { EV_STAT_MAX, EV_TOTAL_MAX } from '../engine/rules.mjs';

export const PAIR_TEAM_MAX = 3;

export const OT_NAME_MAX = 24;

export const BOX_SIZE = 30;
/** Max box name length (fits the panel box header) */
export const BOX_NAME_MAX = 16;

export const NICKNAME_MAX = 20;

export const sameNickname = (name, { nickname = '', shown }) => name === nickname || (!nickname && name === shown);

export const PLAYER_NAME = 'Player';

export const FORGE_KINDS = ['trainer', 'double'];
