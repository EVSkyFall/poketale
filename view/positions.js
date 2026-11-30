import { quadFeet } from './dynamax-layout.js';
// from pokerogue src/field/pokemon.ts (getFieldPositionOffset) @ 7d7da4a8 (AGPL-3.0-only)
// from pokerogue src/ui/battle-info/battle-info.ts (setOffset) @ 7d7da4a8 (AGPL-3.0-only)
// from pokerogue src/ui/battle-info/player-battle-info.ts (setMini) @ 7d7da4a8 (AGPL-3.0-only)

export const POSITIONS = Object.freeze(['player', 'player2', 'enemy', 'enemy2']);
const SINGLE = Object.freeze(['player', 'enemy']);

export const QUAD = 'quad';
export const QUAD_POSITIONS = Object.freeze(['player', 'player2', 'player3', 'player4', 'enemy']);
/** Every position a view may be given */
export const ALL_POSITIONS = Object.freeze([...POSITIONS, 'player3', 'player4']);

export const DRAW_ORDER = Object.freeze(['enemy', 'enemy2', 'player', 'player2', 'player3', 'player4']);

export const teamOf = position => (String(position).startsWith('player') ? 'player' : 'enemy');
export const isPlayerSide = position => teamOf(position) === 'player';
/** The other position on the same side */
export const allyOf = position => ({ player: 'player2', player2: 'player', enemy: 'enemy2', enemy2: 'enemy' })[position];

/** Positions used by a battle */
export const fieldPositions = double => (double === QUAD ? QUAD_POSITIONS : double ? POSITIONS : SINGLE);

export const QUAD_FEET = quadFeet();
const SLOT_FEET = Object.freeze({ player: [106, 148], enemy: [236, 84] }); // view/sprites/placement.js SPRITE_SLOTS
export function checkPosition(double, position) {
  if (!fieldPositions(double).includes(position)) throw new Error(`Invalid side: ${position}`);
  return position;
}

const LEFT = Object.freeze([-32, -8]), RIGHT = Object.freeze([32, 0]), CENTER = Object.freeze([0, 0]);

export function fieldOffset(double, position) {
  if (double === QUAD) { const [x, y] = QUAD_FEET[position] ?? QUAD_FEET.enemy, [sx, sy] = SLOT_FEET[teamOf(position)]; return [x - sx, y - sy]; }
  if (!double) return CENTER;
  return position === 'player2' || position === 'enemy2' ? RIGHT : LEFT;
}

export function infoLayout(double, position) {

  if (double === QUAD) return isPlayerSide(position) ? { mini: true, dx: 0, dy: 0 } : { mini: false, dx: 42, dy: -22.5 };
  if (!double) return { mini: false, dx: 0, dy: 0 };
  const player = isPlayerSide(position), right = position === 'player2' || position === 'enemy2';
  return { mini: player, dx: right ? (player ? 10 : -10) : 0, dy: (player ? -12 : 0) + (right ? 27 : 0) };
}

export function firstOnSide(scene, team) {
  for (const position of POSITIONS) if (teamOf(position) === team && scene.pokemon[position]) return scene.pokemon[position];
  return null;
}
