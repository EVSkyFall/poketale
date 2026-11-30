import { createImageRoute, audioType } from '../../view/image-route.js';
import { viewPictureWays } from '../battle/picture-route.js';
import { soundLevels } from '../battle/settings.js';

const VOLUME = 0.6; // the battle view's sound effects and UI sounds (view/audio.js SFX_VOLUME)

export const SOUNDS = Object.freeze({
  select: Object.freeze({ file: 'audio/ui/select.wav', kind: 'ui' }),
  error: Object.freeze({ file: 'audio/ui/error.wav', kind: 'ui' }),
  open: Object.freeze({ file: 'audio/ui/menu_open.wav', kind: 'ui' }),
  buy: Object.freeze({ file: 'audio/se/buy.wav', kind: 'ui' }),
  rest: Object.freeze({ file: 'audio/battle_anims/PRSFX- Health Up.wav', kind: 'sfx' }),

  rustle: Object.freeze({ file: 'audio/battle_anims/PRSFX- Leafage 1.wav', kind: 'sfx' }),
  rubble: Object.freeze({ file: 'audio/battle_anims/PRSFX- Stomp.wav', kind: 'sfx' }), // a step on rock
  splash: Object.freeze({ file: 'audio/battle_anims/PRSFX- Dive3.wav', kind: 'sfx', ms: 600 }), // water pouring: its first 0.6 s
  exclaim: Object.freeze({ file: 'audio/battle_anims/GEN8- Exclaim.wav', kind: 'sfx' }),
  found: Object.freeze({ file: 'audio/se/item_fanfare.wav', kind: 'sfx' }),
});

export const LATE_MS = 1500;
/** The same sound again within this is dropped (fast presses do not pile up) */
export const GAP_MS = 90;

function loadSound(url, ways, makeAudio) {
  const left = ways.order(url);
  const audio = makeAudio();
  audio.crossOrigin = 'anonymous'; audio.preload = 'auto'; audio.volume = 0;
  return new Promise(resolve => {
    const next = () => {
      const way = left.shift();
      if (way === 'direct') { audio.src = url; return; }
      if (way === 'host') { ways.objectUrl(url, () => audioType(url)).then(src => { audio.src = src; }, next); return; }
      audio.onerror = audio.oncanplaythrough = null;
      resolve(null);
    };
    audio.oncanplaythrough = () => { audio.oncanplaythrough = null; resolve(audio); };
    audio.onerror = next;
    next();
  });
}

export function createSounds({ assetBase, settings, fetchBytes, volume = null, now = () => Date.now(), makeAudio = () => new Audio(), wait = (fn, ms) => setTimeout(fn, ms) }) {
  const routes = new Map();
  const last = new Map(); // name -> when it was last asked
  const playing = new Set(); // [audio, kind] while it plays
  const level = kind => soundLevels(settings())[kind] ?? 0;

  function fileFor(name) {
    const route = settings().panelPicture;
    if (!routes.has(route)) routes.set(route, { ways: createImageRoute({ ways: viewPictureWays(route), fetchBytes }), files: new Map() });
    const { ways, files } = routes.get(route);
    if (!files.has(name)) files.set(name, loadSound(assetBase + SOUNDS[name].file, ways, makeAudio));
    return files.get(name);
  }

  volume?.listen?.(() => {
    for (const entry of [...playing]) {
      const [audio, kind] = entry, on = level(kind);
      audio.volume = VOLUME * on;
      if (!on) { audio.pause(); playing.delete(entry); }
    }
  });

  return function play(name) {
    const sound = SOUNDS[name];
    if (!sound || !level(sound.kind)) return;
    const asked = now();
    if (asked - (last.get(name) ?? -Infinity) < GAP_MS) return;
    last.set(name, asked);
    fileFor(name).then(audio => {
      if (!audio || now() - asked > LATE_MS) return;
      const on = level(sound.kind);
      if (!on) return;
      const entry = [audio, sound.kind];
      for (const old of playing) if (old[0] === audio) playing.delete(old);
      playing.add(entry);
      audio.onended = () => playing.delete(entry);
      audio.currentTime = 0; audio.volume = VOLUME * on;
      audio.play().catch(() => playing.delete(entry));

      if (sound.ms) wait(() => { if (playing.delete(entry)) audio.pause(); }, sound.ms);
    });
  };
}
