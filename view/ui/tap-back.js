import { onInfoBox } from '../sprites/placement.js';

const inside = (x, y, r) => !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

export const uiRect = (x, y, width, height) => ({ left: x, top: 180 + y, right: x + width, bottom: 180 + y + height });

export const FIGHT_WINDOWS = Object.freeze([uiRect(0, -48, 320, 48)]);

export function backTarget(scene) {
  return scene.openMenus?.at(-1)?.tapBack() ?? null;
}

export const PAGE_PREV = 1, PAGE_NEXT = 2, PAGE_VISIBLE = 4;
const BUTTON_BACK = 8;

function buttonBits(scene) {
  const top = scene.openMenus?.at(-1);
  const back = top ? top.canBack() : !!scene.levels?.evolution?.cancelable || (!!scene.amieScreen?.isOpen && scene.amieScreen.canBack());
  return (scene.summaryScreen?.pageButtons() ?? 0) | (back ? BUTTON_BACK : 0);
}
const buttonsOf = bits => ({ back: !!(bits & BUTTON_BACK), pages: bits & PAGE_VISIBLE ? { prev: !!(bits & PAGE_PREV), next: !!(bits & PAGE_NEXT) } : null });

export const screenButtons = scene => buttonsOf(buttonBits(scene));

/** fn(screenButtons) now and after each game step where they changed */
export function watchScreenButtons(scene, fn, isDestroyed) {
  let previous = -1;
  const check = () => {
    if (isDestroyed()) return;
    const bits = buttonBits(scene);
    if (bits === previous) return;
    previous = bits;
    fn(buttonsOf(bits));
  };
  check();
  scene.events.on('postupdate', check);
  return () => scene.events?.off('postupdate', check);
}

export function installTapBack(scene) {
  const down = (pointer, over) => {
    if (over?.length) return;
    const x = pointer.worldX / 6, y = pointer.worldY / 6;
    if (onInfoBox(scene, x, y)) return;
    const target = backTarget(scene);
    if (!target || target.windows.some(r => inside(x, y, r))) return;
    target.back();
  };
  scene.input?.on?.('pointerdown', down);
  return () => scene.input?.off?.('pointerdown', down);
}
