import BAG_ICONS from '../data/bag-icons.json' with { type: 'json' };
import { pokeapiItemUrl } from './sprites/sources.js';

/** PokeRogue's bag pictures (data/bag-icons.json items) by item id */
export const BAG_FRAMES = new Map(BAG_ICONS.items.textures[0].frames.map(f => [f.filename, f]));

export function itemPictureOf(id) {
  if (BAG_FRAMES.has(id)) return { frame: id };
  const url = pokeapiItemUrl(id);
  return url ? { url } : null;
}

/** The texture key of a PokeAPI item picture (loadItemPicture) */
export const itemPictureKey = url => `item-pic:${url}`;

export function loadItemPicture(scene, url) {
  const key = itemPictureKey(url);
  if (scene.textures.exists(key)) return Promise.resolve(key);
  const loading = scene.itemPictures ??= new Map();
  if (!loading.has(url)) {
    loading.set(url, scene.assets.loadImage(url).then(img => {
      scene.life.check();
      if (!scene.textures.exists(key)) scene.textures.addImage(key, img);
      return key;
    }).catch(() => null));
  }
  return loading.get(url);
}
