// from pokerogue src/battle-scene.ts @ 7d7da4a8 (AGPL-3.0-only)
// Modified for PokeTale on 2026-12-01. See view/LICENSE-NOTE.md.
// from pokerogue src/field/arena.ts @ 7d7da4a8 (AGPL-3.0-only)
// from pokerogue src/field/arena-base.ts @ 7d7da4a8 (AGPL-3.0-only)
// from pokerogue src/phases/summon-phase.ts @ 7d7da4a8 (AGPL-3.0-only)
// from pokerogue src/phases/switch-summon-phase.ts @ 7d7da4a8 (AGPL-3.0-only)
// from pokerogue src/phases/faint-phase.ts @ 7d7da4a8 (AGPL-3.0-only)
// from pokerogue src/phases/damage-anim-phase.ts @ 7d7da4a8 (AGPL-3.0-only)
import Phaser from 'phaser';
import { Assets } from './assets.js';
import { BattleAudio } from './audio.js';
import { PokemonSprite } from './sprites/pokemon.js';
import { BattleInfo } from './ui/battle-info.js';
import { BattleMessage } from './ui/message.js';
import { loadFont } from './ui/text.js';
import { installTapBack } from './ui/tap-back.js'; // tapping an empty spot = back
import { tween, delay } from './lifetime.js';
import { AnimationPlayer } from './anims/player.js';
import { animPackUrls } from './anims/pack-files.js';
import { statStage } from './anims/stat-stage.js';
import { ActionMenu } from './ui/action-menu.js';
import { PartyMenu } from './ui/party.js';
import { BattleEffects } from './effects.js';
import { TeraView } from './tera.js';
import { DynamaxView } from './dynamax.js'; // Dynamax grow / glow / shrink
import { BattleLevel } from './level.js';
import { createArena, biomeKey, chooseBiomeProps, DEFAULT_BIOME } from './arena.js'; // biomes
import { BattleEncounter } from './encounter.js'; // trainer entrance, player's ball throw
import { openParticles, ballTint, loadBallThrow } from './ball-throw.js'; // ball-open particles
import { ballFrame, loadItemIcons } from './ui/bag.js';
import { chargeFile, hasAnimation, userMoveFiles } from './anims/data.js';
import { loadStatStage } from './anims/stat-stage.js';
import { LoadError } from './retry.js';
import { installGameSpeed } from './game-speed.js'; // game speed
import { fitCamera } from './quality.js'; // render quality
import { viewWords } from './words.js'; // the frame's words in the view's language
import BAG_ICONS from '../data/bag-icons.json' with { type: 'json' }; // pb_particles atlas
import { fieldPositions, checkPosition, isPlayerSide, infoLayout, QUAD } from './positions.js'; // single / double / 4-slot raid field positions
import { RaidStatus } from './raid-status.js';

const COMMON_ANIMS = ['burn', 'confusion', 'frozen', 'health-up', 'paralysis', 'poison', 'sleep', 'use-item'];

const later = error => { if (!(error instanceof LoadError)) throw error; };

export class BattleScene extends Phaser.Scene {

  constructor(options, life, ready, fail = error => { throw error; }) {
    super('BattleView'); this.options = options; this.life = life; this.ready = ready; this.fail = fail;
    this.words = viewWords(options.lang); // the frame's words (view/words.js)
    this.pokemon = {}; this.info = {}; this.biomeObjects = []; this.double = false; this.tag = false;
    this.summonCount = { player: 0, enemy: 0 };
    this.assets = new Assets(this, life, options); // start fetching UI and biome images while Phaser boots
  }
  create() {
    if (this.life.signal.aborted) return;
    try { this.build(); } catch (error) { return this.fail(error); }
    this.ready(this);
  }
  build() {

    Phaser.Display.Canvas.CanvasPool.enableSmoothing();

    this.gameSpeed = installGameSpeed(this, this.options.speed);

    fitCamera(this.cameras.main, this.options.quality);
    this.field = this.add.container(0, 0).setScale(6);
    this.fieldUI = this.add.container(0, 1080).setScale(6).setDepth(1);
    this.ui = this.add.container(0, 1080).setScale(6).setDepth(2);
    this.assets.localUrl = animPackUrls(this.life.signal); // pictures and sounds of our own move anims (view/anims/pack-files.js)
    this.audio = new BattleAudio(this.assets, this.options.parent, this.options);
    this.audio.speed = () => this.gameSpeed.speed;
    this.animations = new AnimationPlayer(this, { enabled: this.options.moveAnims !== false }); // move animations (setting, on by default)
    this.party = new PartyMenu(this);
    this.actions = new ActionMenu(this);
    this.effects = new BattleEffects(this); // ability popup, stat panel, form change, substitute (view/effects.js)
    this.tera = new TeraView(this); // tera glow, info-box tera icon, mega/tera button images (view/tera.js)
    this.dynamax = new DynamaxView(this); // Dynamax grow, glow, Gigantamax picture, shrink back (view/dynamax.js)
    this.levels = new BattleLevel(this); // exp, level-up, move learning, evolution (view/level.js)
    this.encounter = new BattleEncounter(this); // battle start sequence (view/encounter.js)
    this.stopTapBack = installTapBack(this); // view/ui/tap-back.js
  }
  async prepare({ mons, moves = [], biome, biomeProps, enemyTrainer, enemyBlack, playerTrainer, playerBlack, enemyTrainer2, enemyBlack2, double = false, tag = false, raid = null }) {
    this.raid = raid ?? null;
    this.double = double && raid?.slots > 2 ? QUAD : !!double; // more than two of ours: the 4-slot raid layout (positions.js QUAD)

    this.tag = this.double && !!tag;

    const arena = biomeKey(biome) ?? DEFAULT_BIOME;
    if (biome != null && !biomeKey(biome)) this.assets.diagnostics.push({ unknownBiome: String(biome) });
    const props = chooseBiomeProps(arena, biomeProps);
    await Promise.all([this.assets.preload(mons, arena, this.double, props), loadFont(this.assets.base), this.audio.preload(mons), this.effects.preload(), this.tera.preload(), this.dynamax.preload(), this.levels.preload(),
      this.encounter.preload({ enemyTrainer, enemyBlack, playerTrainer, playerBlack, enemyTrainer2, enemyBlack2 }),
      this.assets.image('pb_particles', 'images/effects/pb_particles.png', BAG_ICONS.pb_particles), // ball-open particles (loading-scene.ts also loads them up front)
      this.raid ? this.assets.image('pb_tray_ball', 'images/ui/pb_tray_ball.png') : null]) // a raid's faint balls (view/raid-status.js)
      .finally(this.assets.clearPrefetch);
    this.life.check();
    this.audio.preloadMusic();
    this.mons = mons; this.moves = moves; // used by warmUp and end
    this.biomeObjects.forEach(object => object.destroy());
    this.biomeObjects = createArena(this, arena, props); // [background, player base, enemy base (+props)] - arena-base.ts
    if (!this.messages) this.messages = new BattleMessage(this, this.options.parent, this.life);
  }

  async warmUp() {
    this.requireReady();
    // With move animations off, anim files are not decoded (they never play - view/anims/player.js playFile)
    const files = !this.animations.enabled ? []
      : [...this.moves.flatMap(id => [...userMoveFiles(id), chargeFile(id)]), ...COMMON_ANIMS.map(name => `common-${name}.json`)].filter(hasAnimation);
    await Promise.all([this.animations.prepare(files),
      ...[loadBallThrow(this), loadStatStage(this), loadItemIcons(this)].map(work => work.catch(later))]);
    this.life.check();
  }

  warmUpAfter() {
    Promise.all([this.levels.evolution.load(),
      ...this.mons.filter(mon => mon.side !== 'enemy').map(mon => this.assets.mon(mon, false))]).catch(() => {});
  }

  get positions() { return fieldPositions(this.double); }

  dropInfo(side) { this.info[side]?.destroy(); delete this.info[side]; }
  makeInfo(side) {
    const info = new BattleInfo(this, isPlayerSide(side), infoLayout(this.double, side));
    this.dynamax?.applyInfo(info, side);
    return info;
  }
  async summon(side, mon, { fromBall = true, ball, partner = false } = {}) {
    this.requireReady();
    checkPosition(this.double, side);
    const player = isPlayerSide(side);
    const asset = await this.assets.mon(mon, player);
    this.life.check();

    this.pokemon[side]?.destroy(); this.dropInfo(side);
    const pokemon = this.pokemon[side] = new PokemonSprite(this, side, mon, asset);
    this.summonCount[side] = (this.summonCount[side] ?? 0) + 1;
    const info = this.info[side] = this.makeInfo(side);
    info.init(mon);
    if (partner) info.setPartner(true);
    this.audio.startBattleMusic();

    if (fromBall && player && !partner) await this.encounter?.throwFromPlayer();

    const key = pokemon.ballFrame = ballFrame(ball); // recall flashes the same colour
    if (fromBall) {
      const ball = this.add.sprite(player ? 36 : 248, player ? 80 : 44, 'pb', key).setOrigin(0.5, 0.625);
      this.field.add(ball);
      const [, fy] = pokemon.getFieldPositionOffset(); // summon-phase.ts:143 fpOffset
      await Promise.all([
        tween(this, { targets: ball, duration: 650, x: pokemon.placement.x }),
        (async () => {
          await tween(this, { targets: ball, duration: 150, ease: 'Cubic.easeOut', y: (player ? 70 : 34) + fy });
          await tween(this, { targets: ball, duration: 500, ease: 'Cubic.easeIn', angle: 1440, y: pokemon.placement.y });
        })(),
      ]);
      ball.destroy();

      openParticles(this, pokemon.placement.x, pokemon.placement.y - 16, key);
    }
    pokemon.container.setVisible(true).setScale(pokemon.getSpriteScale() * (fromBall ? 0.5 : 0.75));
    pokemon.playAnim(); pokemon.tint(ballTint(key));

    await Promise.all([info.show(), (async () => {
      await Promise.all([
        tween(this, { targets: pokemon.container, duration: 250, ease: 'Sine.easeIn', scale: pokemon.getSpriteScale() }),
        pokemon.untint(250, 'Sine.easeIn'),
        fromBall ? this.audio.play('se/pb_rel.wav') : Promise.resolve(),
      ]);

      await Promise.all([this.audio.cry(mon, mon.maxhp > 0 && mon.hp / mon.maxhp <= 0.25, 'appear'), delay(this, 1000)]);
    })()]);
  }

  raidStatus(state, { instant = false } = {}) {
    this.requireReady();
    return (this.raidBox ??= new RaidStatus(this, { corner: this.double === QUAD ? 'left' : 'right' })).show(state, { instant });
  }

  async restore({ stages = {}, substitute = {}, hidden = {}, trainer = false, dynamax = {}, raid = null, ...mons } = {}) {
    this.requireReady();
    for (const side of Object.keys(mons)) checkPosition(this.double, side);
    for (const side of Object.keys(dynamax ?? {})) if (mons[side]) mons[side] = this.dynamax.restoreMon(mons[side], dynamax[side]);
    const sides = this.positions.map(side => [side, mons[side]]).filter(([, mon]) => mon);
    const [assets] = await Promise.all([Promise.all(sides.map(([side, mon]) => this.assets.mon(mon, isPlayerSide(side)))),
      trainer ? this.encounter.restoreTrainer() : null]);
    this.life.check();
    sides.forEach(([side, mon], i) => {
      this.pokemon[side]?.destroy(); this.dropInfo(side); // (as summon)
      const pokemon = this.pokemon[side] = new PokemonSprite(this, side, mon, assets[i]);
      this.summonCount[side] = (this.summonCount[side] ?? 0) + 1; // move-cursor memory: counts as newly sent out
      pokemon.container.setVisible(true).setScale(pokemon.getSpriteScale());
      pokemon.playAnim();
      const info = this.info[side] = this.makeInfo(side);
      info.init(mon); info.container.setVisible(true);
      if (stages[side]) this.effects.setStatStages(side, stages[side]);
      if (substitute[side]) this.effects.placeSubstitute(side);
      if (hidden[side]) this.effects.setHidden(side, true);
    });
    this.dynamax?.settleCamera(); // zoomed out only while a Pokemon on the field is Dynamaxed (view/dynamax.js)
    if (raid) await this.raidStatus(raid, { instant: true }); // after the boss box: the barrier gauge hangs under it
    this.audio.startBattleMusic();
  }

  async swap(a, b) {
    this.requireReady();
    checkPosition(this.double, a); checkPosition(this.double, b);
    if (a === b || isPlayerSide(a) !== isPlayerSide(b)) throw new Error(`Cannot swap ${a} and ${b}`);
    const moving = [[a, b], [b, a]].filter(([from]) => this.pokemon[from]);
    const slides = moving.map(([from, to]) => {
      const p = this.pokemon[from], [dx, dy] = p.moveTo(to), doll = this.effects.subs[from]?.sprite;
      return tween(this, { targets: [p.container, doll].filter(Boolean), x: `+=${dx}`, y: `+=${dy}`, duration: 500 });
    });
    for (const map of [this.pokemon, this.info, this.summonCount]) [map[a], map[b]] = [map[b], map[a]];
    this.effects.swap(a, b);

    const boxes = [];
    for (const side of [a, b]) {
      if (!this.pokemon[side]) { delete this.pokemon[side]; delete this.info[side]; continue; }
      const info = this.info[side];
      if (info) boxes.push(info.slideAround(() => info.place(infoLayout(this.double, side)), 1000));
      this.pokemon[side].keepDrawOrder();
    }
    await Promise.all([...slides, ...boxes]);
    await this.dynamax?.settleCamera();
  }
  async recall(side, { ball } = {}) {
    const p = this.requireMon(side);
    await Promise.all([
      this.info[side].hide(), this.audio.play('se/pb_rel.wav'), p.tintIn(ballTint(ball ? ballFrame(ball) : p.ballFrame ?? 'pb'), 250),
      tween(this, { targets: p.container, duration: 250, ease: 'Sine.easeIn', scale: p.getSpriteScale() * 0.5 }),
    ]);
    p.container.setVisible(false);
    await delay(this, 750);
  }
  async hpChange(side, hp, maxhp, { cause = 'other', effectiveness = 'normal' } = {}) {
    const p = this.requireMon(side);
    if (!Number.isFinite(hp) || !Number.isFinite(maxhp) || maxhp <= 0 || hp < 0 || hp > maxhp) throw new Error('Invalid HP values');
    if (cause === 'move' && hp < p.mon.hp) {
      const sound = this.audio.play(`se/${effectiveness === 'super' ? 'hit_strong' : effectiveness === 'resisted' ? 'hit_weak' : 'hit'}.wav`);
      // DamageAnimPhase: six visibility toggles 100ms apart, then HP tween.
      for (let i = 0; i < 6; i++) { p.sprite.setVisible(i % 2 === 1); await delay(this, 100); }
      p.sprite.setVisible(true);
      await Promise.all([sound, this.info[side].hpChange(hp, maxhp)]);
    } else await this.info[side].hpChange(hp, maxhp);
    p.mon.hp = hp; p.mon.maxhp = maxhp;
  }
  async setStatus(side, status) {
    if (!['', 'brn', 'par', 'slp', 'frz', 'psn', 'tox'].includes(status)) throw new Error(`Invalid status: ${status}`);
    this.requireMon(side).mon.status = status;
    this.info[side].setStatus(status);
  }
  async faint(side) {
    const p = this.requireMon(side);

    const anims = [p.sprite?.anims].filter(Boolean);
    anims.forEach(a => { a.timeScale = 0.85; });
    try { await this.audio.faintCry(p.mon); }
    finally { anims.forEach(a => { a.timeScale = 1; }); }

    const y0 = p.container.y, box = p.placement?.box;
    const foot = box?.bottom ?? y0, sink = box ? Math.ceil(box.bottom - box.top) + 1 : 150;
    const mask = footMask(this, foot);
    if (mask) p.container.setMask(mask.mask);
    try {
      await Promise.all([
        this.info[side].hide(), this.audio.play('se/faint.wav'),
        tween(this, { targets: p.container, duration: 500, y: y0 + sink, ease: 'Sine.easeIn' }),
      ]);
    } finally {
      if (mask) { p.container.clearMask?.(); mask.destroy(); }
    }
    p.container.setVisible(false); p.container.y = y0;
  }
  async message(text, options) { this.requireReady(); await this.messages.message(text, options); }
  playMove(id, side, targetSide, options) { this.requireReady(); return this.animations.playMove(id, side, targetSide, options); }
  zCutIn(side, id, options) { this.requireReady(); return this.animations.zCutIn(side, id, options); }
  playCommon(name, side, targetSide = side) { this.requireReady(); return this.animations.playCommon(name, side, targetSide); }
  statStage(side, stat, delta) { this.requireReady(); return statStage(this, side, stat, delta); }
  chooseAction(options) { this.requireReady(); return this.actions.choose(options); }
  chooseSwitch(options) { this.requireReady(); return this.party.choose(options); }
  async end({ outcome, caught = false, text: said }) {

    const label = said ?? (['win', 'lose', 'tie'].includes(outcome) ? this.words(`own.${outcome}`) : undefined);
    if (said !== undefined && !['win', 'lose', 'tie', 'run'].includes(outcome)) throw new Error(`Invalid outcome: ${outcome}`);
    if (!label && outcome !== 'run') throw new Error(`Invalid outcome: ${outcome}`);
    this.warmUpAfter();
    this.audio.finishBattle({ outcome, caught });

    if (!caught && label) await this.message(label, { hold: 0 });

    this.ending = { text: String(this.messages.text.text ?? '') };
    this.messages.showPrompt();
  }

  waitEnd() {
    if (!this.ending) throw new Error('Call end before waitEnd');
    return this.messages.waitForInput();
  }

  showEnd() {
    if (!this.ending) throw new Error('Call end before showEnd');
    this.messages.bg.setVisible(true); this.messages.container.setVisible(true);
    this.messages.text.setText(this.ending.text);
    this.messages.showPrompt();
  }
  requireReady() { if (!this.messages) throw new Error('Call preload before rendering'); }
  requireMon(side) {
    checkPosition(this.double, side);
    const p = this.pokemon[side];
    if (!p) throw new Error(`No Pokemon on ${side}`);
    return p;
  }

  suspend() { this.audio?.suspend(); this.levels?.evolution.suspend(); this.effects?.releaseStats(); } // collapsing also counts as releasing a press
  resume() { this.audio?.resume(); this.levels?.evolution.resume(); }
  cleanup() { this.raidBox?.destroy(); this.raidBox = null; this.stopTapBack?.(); this.levels?.destroy(); this.effects?.destroy(); this.party?.destroy(); this.actions?.destroy(); this.messages?.destroy(); this.audio?.destroy(); }
}

export function footMask(scene, y) {
  const shape = scene.make?.graphics?.({ x: 0, y: 0, add: false });
  if (!shape) return null;

  const field = scene.field, top = (field?.y ?? 0) + y * (field?.scaleY ?? 6);
  shape.fillStyle(0xffffff).fillRect(-1920, -1080, 1920 * 3, 1080 + top);
  const mask = shape.createGeometryMask();
  return { mask, shape, destroy() { mask.destroy(); shape.destroy(); } };
}
