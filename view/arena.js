// from pokerogue src/field/arena-base.ts @ 7d7da4a8 (AGPL-3.0-only)
// Modified for PokeTale on 2026-12-01. See view/LICENSE-NOTE.md.
// from pokerogue src/field/arena.ts (getBiomeKey, getBiomeHasProps) @ 7d7da4a8 (AGPL-3.0-only)
// from pokerogue src/battle-scene.ts (launchBattle arenaBg, loadBiomeAssets, base positions in reset) @ 7d7da4a8 (AGPL-3.0-only)
// from pokerogue src/enums/biome-id.ts @ 7d7da4a8 (AGPL-3.0-only)

export const BIOMES = ['town', 'plains', 'grass', 'tall_grass', 'metropolis', 'forest', 'sea', 'swamp', 'beach', 'lake', 'seabed',
  'mountain', 'badlands', 'cave', 'desert', 'ice_cave', 'meadow', 'power_plant', 'volcano', 'graveyard', 'dojo', 'factory', 'ruins',
  'wasteland', 'abyss', 'space', 'construction_site', 'jungle', 'fairy_cave', 'temple', 'slum', 'snowy_forest', 'island', 'laboratory', 'end'];
/** getBiomeHasProps: biomes with prop images (_b_1-3) */
const HAS_PROPS = new Set(['plains', 'metropolis', 'beach', 'lake', 'seabed', 'mountain', 'badlands', 'cave', 'desert', 'ice_cave', 'meadow',
  'power_plant', 'volcano', 'graveyard', 'factory', 'ruins', 'wasteland', 'abyss', 'construction_site', 'jungle', 'fairy_cave', 'temple',
  'snowy_forest', 'island', 'laboratory', 'end']);
export const DEFAULT_BIOME = 'plains';

export function biomeKey(name) {
  if (typeof name !== 'string') return null;
  const key = name.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return BIOMES.includes(key) ? key : null;
}
export const biomeHasProps = biome => HAS_PROPS.has(biome);

export function chooseBiomeProps(biome, props) {
  return !biomeHasProps(biome) ? 0 : Number.isInteger(props) ? props & 7 : Math.floor(Math.random() * 8);
}

export function biomeImages(biome, props) {
  const animatedBase = biome === 'end';
  const images = [[`${biome}_bg`, false], [`${biome}_a`, animatedBase], [`${biome}_b`, animatedBase]];
  if (biomeHasProps(biome)) for (let p = 1; p <= 3; p++) {
    if (props & (1 << (p - 1))) images.push([`${biome}_b_${p}`, p === 3 && ['power_plant', 'end'].includes(biome)]);
  }
  return images;
}

/** Only animated layers need a Sprite and its per-frame update. */
function arenaLayer(scene, key) {
  const frames = scene.textures.get(key).getFrameNames().filter(n => /^\d{4}\.png$/.test(n)).sort();
  if (frames.length < 2) return scene.add.image(0, 0, key).setOrigin(0);
  const sprite = scene.add.sprite(0, 0, key).setOrigin(0);
  // For atlases, loop at 12fps like ArenaBase.setBiome (from 0001.png).
  if (!scene.anims.exists(key)) scene.anims.create({ key, frames: frames.map(frame => ({ key, frame })), frameRate: 12, repeat: -1 });
  return sprite.play(key);
}

export const BASE_HOME = Object.freeze({ player: [0, 0], enemy: [20, 0] });

export function createArena(scene, biome, props) {
  // launchBattle: arenaBg is outside field, scale 6 (depth -1 below)
  const bg = scene.add.image(0, 0, `${biome}_bg`).setOrigin(0).setScale(6).setDepth(-1);
  const base = (player) => {
    const container = scene.add.container(...BASE_HOME[player ? 'player' : 'enemy']);
    const key = `${biome}_${player ? 'a' : 'b'}`;
    container.add(arenaLayer(scene, key));
    if (!player && biomeHasProps(biome)) {
      for (let p = 0; p < 3; p++) {
        if (!(props & (1 << p))) continue;
        container.add(arenaLayer(scene, `${biome}_b_${p + 1}`));
      }
      container.propValue = props;
    }
    return container;
  };
  const playerBase = base(true), enemyBase = base(false);
  scene.field.addAt([playerBase, enemyBase], 0);
  return [bg, playerBase, enemyBase];
}
