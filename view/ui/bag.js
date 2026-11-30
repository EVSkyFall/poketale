// from pokerogue src/ui/handlers/ball-ui-handler.ts @ 7d7da4a8 (AGPL-3.0-only)
// Modified for PokeTale on 2026-12-01. See view/LICENSE-NOTE.md.
// from pokerogue src/ui/handlers/command-ui-handler.ts @ 7d7da4a8 (AGPL-3.0-only)

import { addWindow } from './window.js';
import BAG_ICONS from '../../data/bag-icons.json' with { type: 'json' };
import { playSelect, playError } from './keys.js'; // menu sounds
import { openMenu } from './menu.js'; // menu frame (keys, closing, tapping empty space)
import { styledText, unwrappedTextWidth } from './text.js';
import { uiRect } from './tap-back.js';
import { fixed } from '../game-speed.js'; // ball wiggle ignores game speed (ball-ui-handler.ts fixedInt)
import { LoadError } from '../retry.js'; // image load failure
import { foodTexture } from '../amie-art.js';
import { itemPictureOf, loadItemPicture, itemPictureKey } from '../item-picture.js'; // the one item picture for every item but balls (PokeRogue's, else PokeAPI's)
import { hasBallArt } from '../ball-art.js'; // balls drawn onto the pb sheet

// command-ui-handler.json ballCancel (view/words.js)
const CANCEL_TEXT = 'command-ui-handler.ballCancel';
const ROWS = 6; // rows in the source ball menu (6 balls). Scrolls when exceeded
const TAB_LEFT = 18;

export const BALL_FRAMES = { pokeball: 'pb', greatball: 'gb', ultraball: 'ub', masterball: 'mb', luxuryball: 'lb' };

export const sheetBall = id => Object.hasOwn(BALL_FRAMES, id) || hasBallArt(id);
export const ballFrame = id => (sheetBall(id) ? BALL_FRAMES[id] ?? id : 'pb');

const windowText = (scene, x, y, str, extra, style = 'WINDOW') => styledText(scene, x, y, str, style, extra);
const GREY = ['#a0a0a0', '#505050'];

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
function emojiIcon(scene, x, y, emoji) {
  const art = foodTexture(scene, emoji);
  if (art) return scene.add.image(x, y, art);
  const text = scene.add.text(x, y, emoji, { fontSize: 96, fontFamily: EMOJI_FONT, padding: { top: 8, bottom: 8 } }).setOrigin(0.5);
  return text.setScale(Math.min(16 / text.width, 16 / text.height));
}

export function openBag(menu) {
  if (menu.bag.blocked) { menu.notice = menu.bag.blocked; return menu.draw(); }
  const prompt = menu.promptText?.text ?? '';
  menu.mode = 'bag'; menu.notice = '';
  menu.detailsMask?.destroy(); menu.detailsMask = null;
  menu.container.removeAll(true); menu.drawnMode = null;
  const bagMenu = menu.scene.bagMenu ??= new BagMenu(menu.scene);
  bagMenu.choose({ bag: menu.bag, party: menu.party ?? [], partner: menu.partner, prompt }).then(choice => {
    if (!menu.finish) return;
    if (choice) return menu.finish(choice);
    menu.mode = 'command'; menu.cursor = 1; menu.draw();
  }, error => {
    if (!menu.finish) return;
    if (!(error instanceof LoadError)) return menu.fail(error);
    menu.cursor = 1; menu.showBlocked(menu.scene.words('own.openFailed'), 'command');
  });
}

export const loadItemIcons = scene => scene.assets.image('bag_items', 'images/items.png', BAG_ICONS.items);

const DOT = 'bag-item-dot';
export function itemDot(scene) {
  if (!scene.textures.exists(DOT)) {
    const canvas = scene.textures.createCanvas(DOT, 32, 32);
    const ctx = canvas.getContext();
    ctx.fillStyle = '#a5741c'; ctx.beginPath(); ctx.arc(16, 16, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e9b24c'; ctx.beginPath(); ctx.arc(16, 16, 6.8, 0, Math.PI * 2); ctx.fill();
    canvas.refresh();
  }
  return DOT;
}

export class BagMenu {
  constructor(scene) { this.scene = scene; }

  async choose({ bag, party = [], partner = null, prompt = '' }) {
    if (this.finish) throw new Error('Bag menu already open');
    if (!Array.isArray(bag?.pockets) || !bag.pockets.length) throw new Error('Expected bag pockets');
    const scene = this.scene;
    await loadItemIcons(scene); // usually already loaded (during the intro animation)
    scene.life.check();
    if (this.finish) throw new Error('Bag menu already open');
    this.bag = bag; this.party = party; this.partner = partner; this.prompt = prompt;
    this.measuredWidths = new Map(); // text -> width while the window is open (measureWidths)
    Object.assign(this, this.startAt(bag)); this.sub = false;
    const menu = openMenu(scene, { input: action => this.input(action), close: () => this.clear(),
      paused: () => this.sub, // the target selection party screen takes its own keys
      tapWindows: () => (this.sub ? null : this.windows()) }); // inside the bag window is not back
    Object.assign(this, { finish: menu.finish, fail: menu.fail, abort: menu.abort });
    this.listenScroll(); // touch / mouse scrolling
    try { this.draw(); scene.options.parent.focus({ preventScroll: true }); }
    catch (error) { menu.fail(error); }
    return menu.promise;
  }
  get items() { return this.bag.pockets[this.pocket].items; }

  startAt(bag) {
    const last = this.lastUsed;
    if (!last || bag.pockets[last.pocket]?.id !== last.pocketId) return { pocket: Math.max(0, bag.pockets.findIndex(p => p.items.length)), cursor: 0, scroll: 0 };
    const items = bag.pockets[last.pocket].items, found = items.findIndex(item => item.id === last.item);
    const cursor = found >= 0 ? found : Math.max(0, Math.min(last.cursor, items.length - 1));

    const scroll = Math.max(0, Math.min(last.scroll, cursor, items.length + 1 - ROWS), cursor - ROWS + 1);
    return { pocket: last.pocket, cursor, scroll };
  }

  remember(item) {
    this.lastUsed = { pocket: this.pocket, pocketId: this.bag.pockets[this.pocket].id, item: item.id, cursor: this.cursor, scroll: this.scroll };
  }
  /** Tapping empty space: inside the bag window is not back */
  windows() { return this.rect ? [this.rect] : []; }
  /** List = items + cancel (the last row of the source ball menu) */
  get length() { return this.items.length + 1; }

  measureWidths() {
    const s = this.scene, widths = this.measuredWidths ??= new Map();
    const text = this.promptText;
    let synced = false;
    const measure = str => {
      let width = widths.get(str);
      if (width === undefined) {
        if (!synced) { text.style.syncFont(text.canvas, text.context); synced = true; }

        const value = Array.isArray(str) ? str.join('\n') : String(str || str === 0 ? str : '');
        width = unwrappedTextWidth(text, value, 0);
        widths.set(str, width);
      }
      return width;
    };
    const all = this.bag.pockets.flatMap(p => p.items);
    const namesWidth = Math.max(0, ...all.map(i => measure(i.name)));
    const countsWidth = Math.max(0, ...all.map(i => measure(`×${i.count}`)));

    const tabs = this.bag.pockets.map(p => measure(p.name));
    const tabsWidth = tabs.reduce((a, b) => a + b, 0) + 8 * (tabs.length - 1);
    const content = Math.max(64, namesWidth + 4 + countsWidth, measure(s.words(CANCEL_TEXT)), TAB_LEFT + tabsWidth + TAB_LEFT - 50);
    return { namesWidth, countsWidth, tabs, content };
  }
  draw() {
    const s = this.scene;
    this.container?.destroy();
    this.rows = [];
    const c = this.container = s.add.container(0, 0); s.ui.add(c);

    this.promptText = windowText(s, 12, -39, this.prompt, { wordWrap: { width: 1110 }, maxLines: 2 }, 'WINDOW_WHITE');
    c.add(this.promptText);
    // window size from the widths of every pocket's texts (measureWidths)
    const { namesWidth, countsWidth, tabs, content } = this.measureWidths();
    const width = 50 + content, height = 128, x = 320 - 51 - content, top = -49 - height;
    this.box = s.add.container(x, 0); c.add(this.box);
    this.box.add(addWindow(s, 0, top, width, height));
    this.rect = uiRect(x, top, width, height);
    const rowY = r => top + 9 + 16 * r;

    let tabX = TAB_LEFT;
    this.bag.pockets.forEach((pocket, i) => {
      const t = windowText(s, tabX, rowY(0), pocket.name);
      if (i !== this.pocket) t.setColor(GREY[0]).setShadow(3, 3, GREY[1]);
      const hit = s.add.rectangle(tabX - 2, rowY(0), tabs[i] + 4, 16, 0, 0).setOrigin(0).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => { if (this.sub) return; if (i !== this.pocket) playSelect(s); this.setPocket(i); }); // not while the target party screen is up
      this.box.add([t, hit]);
      tabX += tabs[i] + 8;
    });
    this.listLayout = { width, top, namesWidth, countsWidth, start: this.box.list.length };
    this.top = top; this.listTop = top + 25; this.listBottom = top + 25 + 16 * ROWS; this.boxX = [x, x + width];
    this.drawRows();
  }

  drawRows() {
    const s = this.scene, { width, top, namesWidth, countsWidth, start } = this.listLayout;
    const rowY = r => top + 9 + 16 * r;
    const previous = this.rows, first = previous[0]?.index ?? this.scroll;
    const end = Math.min(this.scroll + ROWS, this.length);
    const kept = new Set();
    for (let index = this.scroll; index < end; index++) {
      const row = previous[index - first];
      if (row) {
        kept.add(row.name);
        if (row.count) kept.add(row.count);
        if (row.bundledIcon) kept.add(row.icon);
      }
    }

    for (let i = this.box.list.length - 1; i >= start; i--) {
      if (!kept.has(this.box.list[i])) this.box.removeAt(i, true);
    }
    this.promptText.setText(this.prompt); // scrolling also dismisses a blocked-item reason

    // 6 list rows
    this.rows = [];
    let child = start;
    for (let index = this.scroll; index < end; index++) {
      const r = index - this.scroll, old = previous[index - first];
      const y = rowY(r + 1);
      const item = this.items[index];
      const hit = s.add.rectangle(4, y, width - 8, 16, 0, 0).setOrigin(0).setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => { if (!this.drag?.moved) this.setCursor(index); });

      hit.on('pointerdown', () => this.setCursor(index));
      hit.on('pointerup', () => { if (!this.drag?.moved && this.cursor === index) this.input('ok'); });
      if (!item) {
        // source cancelText (18, 9 + list height)
        const name = old ? old.name.setY(y) : windowText(s, 18, y, s.words(CANCEL_TEXT));
        if (old) this.box.addAt(hit, child + 1);
        else this.box.addAt([name, hit], child);
        child += 2;
        this.rows.push({ index, name });
        continue;
      }

      const iconY = top + 15 + 16 * (r + 1);

      const ball = !item.emoji && sheetBall(item.id);
      const own = item.emoji || ball ? null : itemPictureOf(item.id);
      const url = own?.url ?? null;
      const picture = url && s.textures.exists(itemPictureKey(url)) ? itemPictureKey(url) : null;

      const bundledIcon = !item.emoji && (!url || !!picture);
      const reusedIcon = old?.bundledIcon ? old.icon : null;

      const icon = reusedIcon ? reusedIcon.setY(iconY)
        : item.emoji ? emojiIcon(s, 24, iconY, item.emoji)
          : ball ? s.add.image(24, iconY, 'pb', ballFrame(item.id))
          : own?.frame ? s.add.image(24, iconY, 'bag_items', own.frame).setScale(0.5)
            : s.add.image(24, iconY, picture ?? itemDot(s)).setScale(0.5);
      const name = old ? old.name.setY(y) : windowText(s, 36, y, item.name);
      const count = old ? old.count.setY(y) : windowText(s, 36 + namesWidth + 4 + countsWidth, y, `×${item.count}`).setOrigin(1, 0);
      if (old) {
        if (!reusedIcon) this.box.addAt(icon, child);
        this.box.addAt(hit, child + 3);
      } else {
        if (item.blocked) for (const t of [name, count]) t.setColor(GREY[0]).setShadow(3, 3, GREY[1]);
        this.box.addAt([icon, name, count, hit], child);
      }
      child += 4;
      const row = { index, icon, bundledIcon, name, count };
      this.rows.push(row);
      if (url && !picture && !reusedIcon) loadItemPicture(s, url).then(key => { if (key && icon.scene) { icon.setTexture(key); row.bundledIcon = true; } });
    }

    const arrow = (y, label, rows) => {
      const hit = s.add.rectangle(width - 18, y, 16, 16, 0, 0).setOrigin(0).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => this.scrollBy(rows));
      this.box.add([windowText(s, width - 14, y, label), hit]);
    };
    if (this.scroll > 0) arrow(rowY(1), '↑', -(ROWS - 1));
    if (this.scroll + ROWS < this.length) arrow(rowY(ROWS), '↓', ROWS - 1);
    this.cursorObj = s.add.image(0, 0, 'cursor'); this.box.add(this.cursorObj);
    this.setCursor(this.cursor, true);
  }

  scrollBy(rows) {
    if (this.sub) return false;
    const max = Math.max(0, this.length - ROWS), scroll = Math.min(max, Math.max(0, this.scroll + rows));
    if (scroll === this.scroll) return false;
    this.scroll = scroll;
    this.cursor = Math.min(scroll + ROWS - 1, Math.max(scroll, this.cursor));
    this.drawRows(); playSelect(this.scene);
    return true;
  }

  listenScroll() {
    const input = this.scene.input;
    if (!input?.on) return;
    const inList = p => { const x = p.worldX / 6, y = p.worldY / 6 - 180;
      return x >= this.boxX?.[0] && x <= this.boxX?.[1] && y >= this.listTop && y <= this.listBottom; };
    this.onWheel = (pointer, over, dx, dy) => { if (!this.sub && dy && inList(pointer)) this.scrollBy(Math.sign(dy)); };
    this.onDown = pointer => { this.drag = inList(pointer) ? { y: pointer.worldY, scroll: this.scroll, moved: false } : null; };
    this.onMove = pointer => {
      const drag = this.drag;
      if (!drag || !pointer.isDown || this.sub) return;
      const rows = Math.trunc((drag.y - pointer.worldY) / 6 / 16); // dragging up brings lower items up
      if (rows) drag.moved = true;
      if (drag.moved) this.scrollBy(drag.scroll + rows - this.scroll);
    };

    this.onUp = () => { this.drag = null; };
    input.on('wheel', this.onWheel); input.on('pointerdown', this.onDown); input.on('pointermove', this.onMove);
    input.on('pointerup', this.onUp); input.on('pointerupoutside', this.onUp);
  }
  setPocket(i) {
    if (i === this.pocket || i < 0 || i >= this.bag.pockets.length) return;
    this.pocket = i; this.cursor = 0; this.scroll = 0; this.promptText.setText(this.prompt);
    this.draw();
  }
  setCursor(index, force = false) {
    if (index === this.cursor && !force) return;
    this.cursor = index;
    // scroll if the cursor is outside the visible rows
    const scroll = Math.min(Math.max(this.scroll, index - ROWS + 1), index);
    if (scroll !== this.scroll) { this.scroll = scroll; return this.drawRows(); }
    // source setCursor: (12, 15 + (6 + cursor*96)/6) centred origin
    this.cursorObj.setPosition(12, this.top + 16 + 16 * (index - this.scroll + 1));
    this.wiggle(this.rows.find(row => row.index === index)?.icon);
  }

  wiggle(icon) {
    this.wiggleTween?.stop(); this.wiggleTween?.destroy?.(); this.wiggleTween = null;

    if (this.wiggled?.icon.scene) this.wiggled.icon.setX(this.wiggled.x).setAngle(0);
    this.wiggled = null;
    if (!icon || !this.scene.tweens?.chain) return;
    this.wiggled = { icon, x: icon.x };
    this.wiggleTween = this.scene.tweens.chain({ targets: icon, loop: -1, loopDelay: fixed(1000), tweens: [
      { x: icon.x + 4, angle: 27.5, duration: fixed(150), ease: 'Cubic.easeOut', yoyo: true },
      { x: icon.x - 4, angle: -27.5, duration: fixed(150), delay: fixed(250), ease: 'Cubic.easeOut', yoyo: true },
    ] });
  }

  input(action) {
    if (this.sub) return;
    if (this.promptText.text !== this.prompt) this.promptText.setText(this.prompt); // the reason text is cleared on the next input
    const { cursor, pocket } = this;
    const moved = () => { if (this.cursor !== cursor || this.pocket !== pocket) playSelect(this.scene); };
    switch (action) {
    case 'back': playSelect(this.scene); return this.finish(null);
    case 'up': this.setCursor(this.cursor ? this.cursor - 1 : this.length - 1); return moved();
    case 'down': this.setCursor(this.cursor < this.length - 1 ? this.cursor + 1 : 0); return moved();
    case 'left': this.setPocket((this.pocket + this.bag.pockets.length - 1) % this.bag.pockets.length); return moved();
    case 'right': this.setPocket((this.pocket + 1) % this.bag.pockets.length); return moved();
    case 'ok': {
      const item = this.items[this.cursor];
      if (item?.blocked) { playError(this.scene); return this.promptText.setText(item.blocked); }
      playSelect(this.scene);
      if (!item) return this.finish(null);
      if (item.target !== 'party') { this.remember(item); return this.finish({ kind: 'item', item: item.id }); }
      return this.chooseTarget(item);
    }
    }
  }

  chooseTarget(item) {
    const party = this.party.map((slot, i) => ({ ...slot, blocked: item.slots?.[i]?.blocked, moves: item.slots?.[i]?.moves }));
    this.sub = true;

    const onOpen = () => { this.container?.setVisible(false); this.wiggle(null); };
    this.scene.party.choose({ party, partner: this.partner, forced: false, use: { item: item.id }, onOpen }).then(target => {
      if (!this.finish) return;
      if (target) { this.remember(item); return this.finish({ kind: 'item', item: item.id, slot: target.slot, ...(target.move !== undefined ? { move: target.move } : {}) }); }
      this.sub = false; this.container.setVisible(true); this.setCursor(this.cursor, true);
    }, error => { if (this.finish) this.fail(error); });
  }
  clear() {
    this.finish = this.fail = null;
    this.measuredWidths?.clear();
    const input = this.scene.input; // scrolling
    if (input?.off) { input.off('wheel', this.onWheel); input.off('pointerdown', this.onDown); input.off('pointermove', this.onMove); input.off('pointerup', this.onUp); input.off('pointerupoutside', this.onUp); }
    this.drag = null;
    this.wiggle(null);
    this.container?.destroy(); this.container = null; this.listLayout = null; this.rows = []; this.sub = false;
  }
  destroy() { if (this.finish) this.abort(); }
}
