import { createRound, needleZone, MISSES } from '../story/fish-game.mjs';
import { mountFishFrame } from './fishing-frame.js';
import { BOBBER, rodTexture, bendStep, KNOB_STEPS, ROD_LENGTH } from './fishing-rod.js';
import { fieldFor, fitCanvas, restoreCanvas, frameFor } from './amie-layout.js';
import { paint } from './amie-art.js';
import { keyAction, playSelect } from './ui/keys.js';
import { amieSound, FISH_SFX, FISH_SOUNDS } from './amie-sound.js';
import { biomeKey } from './arena.js';
import { loadItemIcons } from './ui/bag.js';
import { loadItemPicture, itemPictureOf } from './item-picture.js';
import { pokeapiItemUrl } from './sprites/sources.js';
import { loadFont } from './fonts.js';

const EXCLAIM = 'encounter_exclaim';

const SPOT = Object.freeze({ bob: [0.47, 0.52] });

const BUTT = Object.freeze({ tall: [0.92, 0.68], wide: [0.96, 0.82] });

const BOARD_ROOM = 244;
const GLINTS = [[0.12, 0.4], [0.27, 0.47], [0.7, 0.43], [0.84, 0.55], [0.18, 0.63], [0.61, 0.7], [0.08, 0.8], [0.9, 0.74], [0.4, 0.88], [0.76, 0.9]];
/** Splash bits around a point (field units at k = 1) */
const SPLASH_SMALL = [[-6, -5], [-3, -8], [2, -7], [5, -4]];
const SPLASH_BIG = [[-11, -9], [-7, -14], [-3, -17], [2, -16], [6, -13], [10, -8], [-13, -3], [12, -4], [-5, -10], [4, -10]];
const MISS_SOUND = { early: 'away', late: 'away', slipped: 'away', broke: 'broke' };

export class FishingScreen {
  constructor(scene) { this.scene = scene; this.isOpen = false; }

  async open({ rod, words, first, cast, land, missed = null, tries = null, notice = null, rng = Math.random, onOpen = () => {} }) {
    const s = this.scene;
    if (this.isOpen) throw new Error('Fishing screen already open');
    if (!first?.hook) throw new TypeError('startFishing needs the first cast');
    const biome = biomeKey(first.place) ?? 'lake';
    const bgKey = `${biome}_bg`;
    await Promise.all([
      s.assets.image(bgKey, `images/arenas/${bgKey}.png`).catch(() => {}),
      s.assets.image(EXCLAIM, 'images/mystery-encounters/encounter_exclaim.png').catch(() => {}),
      this.loadCatch(first),
    ]);
    s.life.check();
    paint(s, 'fish-bobber', BOBBER.rows, BOBBER.colors);
    loadFont('PkbPixel').catch(error => console.warn('[poke-battle] 낚시 글꼴을 올리지 못함 — 대체 글꼴로', error)); // the frame's pixel font (as the petting screen)
    this.isOpen = true;
    Object.assign(this, { rod, words, cast, land, missed, tries: tries ? { ...tries } : null, rng, peek: first, battle: null, busy: false, held: false, end: null });

    const parent = s.options.parent, size = { width: parent.clientWidth, height: parent.clientHeight };
    const { w: W, h: H } = fieldFor(size.width, size.height);
    this.W = W; this.H = H;
    this.buttY = H > W ? Math.min(BUTT.tall[1], (size.height - BOARD_ROOM) / size.height) : BUTT.wide[1];
    this.restoreSize = fitCanvas(s, { w: W, h: H });
    const c = this.container = s.add.container(0, -180);
    s.ui.addAt(c, 0);

    // the water: the arena background, cover, kept at its bottom
    if (s.textures.exists(bgKey)) {
      const bg = s.add.image(W / 2, H, bgKey).setOrigin(0.5, 1);
      this.bgScale = Math.max(W / bg.width, H / bg.height);
      bg.setScale(this.bgScale);
      c.add(bg);
    } else {
      this.bgScale = Math.max(W / 320, H / 180);
      c.add(s.add.rectangle(0, 0, W, H, 0x2a6fa8).setOrigin(0));
    }
    this.k = Math.max(1, Math.round(this.bgScale)); // our dots as big as the background's
    this.g = s.add.graphics();

    this.rk = Math.min(3, Math.max(1, Math.round((6 * Math.min(W * 0.4, H * 0.4)) / ROD_LENGTH) / 6));
    this.rodImage = s.add.image(0, 0, '__DEFAULT').setScale(this.rk);
    this.bobber = s.add.image(0, 0, 'fish-bobber').setOrigin(0.5, 1).setScale(this.k).setVisible(false);
    this.front = s.add.graphics(); // the splash over the bobber
    this.exclaim = s.add.image(0, 0, s.textures.exists(EXCLAIM) ? EXCLAIM : 'fish-bobber').setOrigin(0.5, 1).setVisible(false); // PokeRogue's size (32 dots)
    c.add([this.g, this.rodImage, this.bobber, this.front, this.exclaim]);

    this.hud = mountFishFrame(parent, { f: frameFor(size.width, size.height), words, notice, select: () => playSelect(s),
      on: { down: () => this.down(), again: () => this.again(), stop: () => this.stop(), close: () => this.stop() } });
    this.rodPicture();
    if (this.tries) this.hud.tries(this.tries);
    s.life.signal.addEventListener('abort', () => this.hud.remove(), { once: true });

    this.sound = amieSound(s.audio, { table: FISH_SFX });
    this.sound.preload(FISH_SOUNDS);
    this.newRound(first);
    this.listen();
    this.draw();
    return new Promise((resolve, reject) => {
      this.resolve = resolve; this.reject = reject;
      onOpen();
    });
  }

  // -- the parts -----------------------------------------------------------

  async loadCatch(peek) {
    const s = this.scene;
    if (peek.mon) { peek.asset = await s.assets.mon(peek.mon, false).catch(() => null); return; }
    if (!peek.item) return;
    const own = itemPictureOf(peek.item.id); // the one item picture: PokeRogue's, else PokeAPI's
    if (own?.frame) {
      await loadItemIcons(s).catch(() => {});
      if (s.textures.exists('bag_items')) peek.picture = { key: 'bag_items', frame: own.frame };
      return;
    }
    const key = own?.url ? await loadItemPicture(s, own.url) : null;
    if (key) peek.picture = { key };
  }

  async rodPicture() {
    const s = this.scene, url = pokeapiItemUrl(this.rod);
    const key = url ? await loadItemPicture(s, url).catch(() => null) : null;
    if (!key || !this.isOpen) return;
    try { this.hud.rodPicture(s.textures.getBase64(key)); } catch { /* the picture stays off - the name says it */ }
  }

  newRound(peek) {
    this.peek = peek;
    this.round = createRound({ hook: peek.hook, rod: this.rod, rng: this.rng });
    this.end = null; this.landed = null; this.splashAt = -9; this.exAt = -9;
    this.caught?.destroy(); this.caught = null;
  }

  // -- input -----------------------------------------------------------------

  listen() {
    const s = this.scene, parent = s.options.parent, doc = parent.ownerDocument;
    const up = () => this.up();
    const update = () => this.frame();

    const own = e => !!e.target?.closest?.('button, a, select, input, .chip, .pips');
    const down = e => { if (e.button > 0 || own(e)) return; e.preventDefault(); this.down(); };
    const menu = e => { if (!own(e)) e.preventDefault(); }; // a long press is a hold, not the page's menu
    s.events.on('update', update);
    const key = e => {
      const action = keyAction(e);
      if (action !== 'ok' && action !== 'back') return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat) return;
      if (action === 'back') return this.stop();
      if (this.end && MISSES.includes(this.end)) return this.again(); // Space / Enter after a miss = cast again (none left: nothing)
      if (this.end === 'item') return this.again();
      this.down();
    };
    const keyUp = e => { if (keyAction(e) === 'ok') this.up(); };
    const offs = [s.life.listen(parent, 'pointerdown', down), s.life.listen(parent, 'contextmenu', menu),
      s.life.listen(parent, 'keydown', key, true), s.life.listen(doc, 'keyup', keyUp, true),
      s.life.listen(doc, 'pointerup', up, true), s.life.listen(doc, 'pointercancel', up, true), s.life.listen(doc.defaultView, 'blur', up)];
    this.unhook = () => {
      s.events.off('update', update);
      for (const off of offs) off();
    };
  }

  now() { return performance.now() / 1000; }

  down() {
    if (!this.isOpen || this.busy) return;
    if (this.end === 'caught') return this.finish();
    if (this.end) return; // a miss or an item: the buttons below
    this.held = true;
    this.play(this.round.press(this.now()));
  }

  up() {
    if (!this.held) return;
    this.held = false;
    this.play(this.round.release(this.now())); // the "!" pull is judged here, on letting go
  }

  get last() { return this.tries?.left === 0; }

  /** A write that counted a cast (land, missed) says how many are left */
  counted(done) {
    if (!this.tries || !Number.isInteger(done?.left)) return;
    this.tries.left = Math.max(0, done.left);
    this.hud.tries(this.tries);
  }

  async again() {
    if (!this.isOpen || this.busy || !this.end || this.end === 'caught' || this.last) return;
    this.busy = true;
    try {
      const peek = await this.cast();
      if (!this.isOpen) return;
      await this.loadCatch(peek);
      if (!this.isOpen) return;
      this.newRound(peek);
      this.play(this.round.press(this.now())); // cast again straight away (the button said so)
      this.round.release(this.now());
    } catch (error) { this.fail(error); } finally { this.busy = false; }
  }

  stop() {
    if (!this.isOpen || this.busy) return;
    this.close(this.battle ? { battle: this.battle } : null);
  }

  finish() { this.close({ battle: this.battle }); }

  play(events) {
    const t = this.now();
    for (const event of events) {
      switch (event) {
      case 'cast': this.sound.play('cast'); this.scene.time.delayedCall(250, () => this.isOpen && this.sound.play('plop')); break;
      case 'nibble': this.sound.play('nibble'); break;
      case 'bite': this.sound.play('exclaim'); this.exAt = t; break;
      case 'hook': this.sound.play('hook'); this.splashAt = t; break;
      case 'tug': this.sound.play('tug'); break;
      case 'landed': case 'item': this.onLand(event); break;
      default:
        if (MISSES.includes(event)) { this.sound.play(MISS_SOUND[event]); this.end = event; this.held = false; if (this.missed) this.onMiss(event); }
      }
    }
  }

  async onMiss(event) {
    this.busy = true;
    try { this.counted(await this.missed(this.peek, event === 'broke' ? 'broke' : 'away')); } catch (error) { this.fail(error); } finally { this.busy = false; }
  }

  async onLand(kind) {
    this.busy = true; this.held = false; this.splashAt = this.now(); this.landing = kind;
    this.sound.play(kind === 'item' ? 'plop' : 'landed');
    try {
      const done = await this.land(this.peek);
      if (!this.isOpen) return;
      this.counted(done);
      if (kind === 'landed') {
        this.battle = done?.battle ?? null;
        this.showCaught();
        this.end = 'caught';
      } else {
        this.sound.play('item');
        this.showCaught();
        this.end = 'item';
      }
      this.splashAt = this.now();
    } catch (error) { this.fail(error); } finally { this.busy = false; this.landing = null; }
  }

  showCaught() {
    const s = this.scene, k = this.k, [, by] = this.spot('bob');
    const peek = this.peek;
    if (peek.mon && peek.asset) {
      const a = peek.asset, box = a.bounds ?? { left: 0, right: a.width, top: 0, bottom: a.height };
      const bw = box.right - box.left, bh = box.bottom - box.top;
      const room = this.H > this.W ? Math.min(this.H * 0.24, 90) : 56;
      const scale = Math.max(1, Math.round(Math.min(room / bh, (this.W * 0.5) / bw) * 4) / 4);
      const sprite = s.add.sprite(this.W / 2, by + 3 * k, a.key, a.frame).setOrigin((box.left + box.right) / 2 / a.width, box.bottom / a.height).setScale(scale);
      if (s.anims.exists(a.key)) sprite.play(a.key);
      this.caught = sprite;
    } else if (peek.picture) {
      this.caught = s.add.image(this.W / 2, by + 2 * k, peek.picture.key, peek.picture.frame).setOrigin(0.5, 1).setScale(k * 1.5);
    }
    if (this.caught) {
      this.container.addAt(this.caught, this.container.getIndex(this.front));
      const y = this.caught.y;
      this.caught.y = y + 12 * k;
      s.tweens.add({ targets: this.caught, y, duration: 260, ease: 'Back.easeOut' });
    }
  }

  fail(error) {
    if (!this.isOpen) return;
    const reject = this.reject;
    this.cleanup();
    reject(error);
  }

  close(result) {
    if (!this.isOpen) return;
    const resolve = this.resolve;
    this.cleanup();
    resolve(result);
  }

  cleanup() {
    this.isOpen = false;
    this.unhook?.();
    this.hud.remove();
    this.caught?.destroy(); this.caught = null;
    this.container.destroy();
    restoreCanvas(this.scene, this.restoreSize);
    this.restoreSize = null;
  }

  // -- drawing ----------------------------------------------------------------

  spot(name) { const [x, y] = SPOT[name]; return [x * this.W, y * this.H]; }

  frame() {
    if (!this.isOpen) return;
    if (!this.end && !this.landing) this.play(this.round.tick(this.now()));
    if (this.isOpen) this.draw();
  }

  draw() {
    const t = this.now(), k = this.k, r = this.round, phase = this.landing ? 'landing' : this.end ?? r.phase;
    const g = this.g, front = this.front, W = this.W;
    g.clear(); front.clear();
    // glints on the water
    GLINTS.forEach(([x, y], i) => {
      const a = 0.35 + 0.4 * Math.max(0, Math.sin(t * 1.3 + i * 1.7));
      g.fillStyle(0xffffff, a).fillRect(Math.round(x * W), Math.round(y * this.H), 2 * k, k);
    });
    let [bx, by] = this.spot('bob');
    const tension = r.tension, P = r.params;
    const near = phase === 'tension' && tension ? this.nearDanger(tension, P) : 0;
    const [tx, ty] = this.drawRod(phase, t, near);
    // where the line ends: the bobber, or the fish's shadow in the tension
    let shadow = null;
    if (phase === 'tension' || (phase === 'landing' && this.landing === 'landed')) {
      const prog = tension?.prog ?? 1, S = P?.S ?? 0.3, clock = tension?.clock ?? 0;
      shadow = { x: W / 2 + Math.sin(clock * (1.2 + S * 2)) * W * (0.05 + 0.08 * S), y: by + (prog * 0.16 - 0.04) * this.H, s: 0.8 + prog * 0.5 + S * 0.3 };
      bx = shadow.x; by = shadow.y;
    }
    const sunk = phase === 'bite';
    const bobbing = ['wait', 'bite', 'early', 'late', 'slipped'].includes(phase);
    const dip = phase === 'wait' && r.plan && r.plan.nibbles.some(at => r.since(t) >= at && r.since(t) < at + 0.25);
    const y = by + (bobbing ? Math.sin(t * 2.2) * 0.6 * k : 0) + (dip ? 2 * k : 0) + (sunk ? 4 * k : 0);

    // ripples
    if (bobbing || shadow) {
      const rings = shadow ? 1 : dip || sunk ? 3 : 2;
      for (let i = 0; i < rings; i++) {
        const rx = ((t * (shadow ? 14 : 9) + i * (28 / rings)) % 28 + 5) * k * (shadow ? 1.3 : 1);
        g.lineStyle(Math.max(1, k * 0.6), 0xffffff, Math.max(0.15, 0.8 - rx / (34 * k))).strokeEllipse(bx, y, rx * 2, rx * 0.56);
      }
    }
    if (shadow) g.fillStyle(0x06162c, 0.55).fillEllipse(shadow.x, shadow.y, 26 * k * shadow.s, 8 * k * shadow.s);
    // the rod and the line
    const taut = ['hooked', 'tension', 'landing', 'caught', 'item'].includes(phase);
    const red = tension && phase === 'tension' && needleZone(tension, P) === 'hi';
    const lineColor = red ? 0xffb0a8 : 0xffffff, lineWidth = Math.max(0.5, k * (red ? 0.55 : 0.4));
    g.lineStyle(lineWidth, lineColor, 0.85);
    if (phase === 'ready') this.curve(g, [tx, ty], [tx - k, ty + 3 * k], [tx - 0.5 * k, ty + 10 * k]);
    else if (phase === 'broke') this.curve(g, [tx, ty], [tx - 3 * k, ty + k], [tx - 4 * k, ty + 6 * k]);
    else if (taut && phase !== 'caught' && phase !== 'item') this.shakyLine(g, [tx, ty], [bx, y - 2 * k], near > 0.6 ? (near - 0.6) / 0.4 * 0.9 * k : 0, t);
    else if (phase !== 'caught' && phase !== 'item') this.curve(g, [tx, ty], [(tx + bx) / 2 + 6 * k, Math.max(ty, y) + 8 * k], [bx, y - 2 * k]);

    // the bobber (gone once the fish has it)
    const bobberShown = bobbing;
    this.bobber.setVisible(bobberShown).setPosition(Math.round(bx), Math.round(y));
    if (bobberShown) this.bobber.setCrop(0, 0, 10, sunk ? 7 : dip ? 9 : 12);
    // the splash
    const since = t - this.splashAt;
    const bits = (phase === 'tension' && needleZone(tension, P) !== 'in') || since < 0.5 && phase !== 'hooked' ? SPLASH_BIG : (sunk || phase === 'hooked' || phase === 'tension' || since < 0.9) ? SPLASH_SMALL : null;
    if (bits) {
      const lift = (Math.sin(t * 9) * 0.5 + 0.5) * k;
      for (const [dx, dy] of bits) front.fillStyle(0xffffff, 0.95).fillRect(Math.round(bx + dx * k), Math.round(y + dy * k - lift), 1.6 * k, 1.6 * k);
    }

    const exShown = phase === 'bite';
    this.exclaim.setVisible(exShown);
    if (exShown) {
      const p = Math.min(1, (t - this.exAt) / 0.3), back = Math.min(1, Math.max(0, (t - this.exAt - 0.3) / 0.3));
      const up = (1 - (1 - p) ** 3) - (1 - (1 - back) ** 3);
      this.exclaim.setPosition(Math.round(bx + 3 * k), Math.round(y - 12 * k - up * 8));
    }

    // the frame
    const w = this.words;
    const state = { phase, msg: null, dots: false, more: false, act: null, hot: false, held: this.held, gauge: null, pick: false };
    if (phase === 'ready') state.act = 'cast';
    else if (phase === 'wait' || phase === 'bite') Object.assign(state, { msg: w.wait, dots: true, act: 'pull', hot: sunk });
    else if (phase === 'hooked') Object.assign(state, { msg: w.bite, act: 'reel' });
    else if (phase === 'tension') {
      Object.assign(state, { msg: w.bite, act: 'reel', gauge: { lo: tension.lo, hi: tension.lo + P.width, t: tension.t, prog: tension.prog, zone: needleZone(tension, P) } });
    } else if (phase === 'landing') state.msg = null;
    else if (phase === 'caught') Object.assign(state, { msg: this.peek.line, more: true });
    else if (phase === 'item') Object.assign(state, { msg: this.peek.line, pick: true, last: this.last });
    else if (MISSES.includes(phase)) Object.assign(state, { msg: w[phase], pick: true, last: this.last });
    if (!this.landing) this.hud.draw(state);
    else this.hud.draw({ ...state, msg: null, act: null, gauge: null });
  }

  nearDanger(tension, P) {
    const hi = tension.lo + P.width;
    if (tension.t >= hi) return 1;
    return Math.max(0, 1 - (hi - tension.t) / Math.max(0.3, P.width + 0.1));
  }

  drawRod(phase, t, near) {
    const W = this.W, H = this.H, rk = this.rk;
    const fx = this.H > this.W ? BUTT.tall[0] : BUTT.wide[0], fy = this.buttY;
    const sinceDip = this.round.plan ? this.round.plan.nibbles.some(at => this.round.since(t) >= at && this.round.since(t) < at + 0.25) : false;
    let bend = phase === 'tension' ? 0.1 + 0.9 * near ** 1.3
      : phase === 'hooked' ? 0.5 : phase === 'bite' ? 0.32 : phase === 'landing' ? 0.25 : phase === 'wait' && sinceDip ? 0.12 : 0.02;
    if (phase === 'tension' && near >= 1) bend -= 0.12 * (Math.floor(t * 24) % 2); // in the red: the rod shudders
    else if (phase === 'tension' && near > 0.75) bend -= 0.06 * (Math.floor(t * 16) % 2);
    const knob = this.held ? Math.floor(t * 14) % KNOB_STEPS : 0;
    const art = rodTexture(this.scene, this.rod, bendStep(bend), knob);
    const x = Math.round(fx * W), y = Math.round(fy * H);
    this.rodImage.setTexture(art.key).setOrigin(art.butt[0] / art.w, art.butt[1] / art.h).setPosition(x, y);
    return [x + (art.tip[0] - art.butt[0]) * rk, y + (art.tip[1] - art.butt[1]) * rk];
  }

  /** A straight line a -> b that trembles sideways by amp (0: still) */
  shakyLine(g, a, b, amp, t) {
    if (!amp) { g.lineBetween(a[0], a[1], b[0], b[1]); return; }
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, points = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10, off = Math.sin(u * Math.PI) * Math.sin(t * 55 + i * 2.1) * amp;
      points.push({ x: a[0] + dx * u + nx * off, y: a[1] + dy * u + ny * off });
    }
    g.strokePoints(points, false);
  }

  /** A quadratic curve a -> b (control) -> c */
  curve(g, a, b, c) {
    const points = [];
    for (let i = 0; i <= 12; i++) {
      const u = i / 12, v = 1 - u;
      points.push({ x: v * v * a[0] + 2 * v * u * b[0] + u * u * c[0], y: v * v * a[1] + 2 * v * u * b[1] + u * u * c[1] });
    }
    g.strokePoints(points, false);
  }
}
