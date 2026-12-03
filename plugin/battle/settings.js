import { mountLoading } from './loading.js'; // preparing Poke Ball (same as the battle window)
import { UI_VARS, CARD_FRAME, crossIcon, ringCss, ringOnKeys } from './ui-css.js'; // our UI look (same colours as the battle window)
import { isRecord, isUnreadable, unreadableLine } from '../../story/stored.mjs';
import { THEMES as THEME_IDS, DEFAULT_THEME } from '../../view/ui/theme.js'; // battle view colour ids are owned by the view
import { DIFFICULTIES as DIFFICULTY_IDS } from '../../ai/index.js'; // opponent AI difficulty ids are owned by the AI
import { GAME_SPEEDS, DEFAULT_SPEED } from '../../view/game-speed.js'; // speed steps are owned by the view
import { QUALITIES as QUALITY_IDS } from '../../view/quality.js'; // quality ids too
import { SPRITE_STYLES as SPRITE_STYLE_IDS, DEFAULT_SPRITE_STYLE } from '../../view/sprites/styles.js'; // Pokemon picture styles too
import { RULE_IDS, DEFAULT_RULE, GENS } from '../../engine/rules.mjs'; // rule ids and their engine formats are owned by the rules
import { BATTLE_RULES, GEN_OPTIONS } from '../../story/battle-rule.mjs';
import { PRESETS, PRESET_IDS, presetOf, chatStartOf, LEVEL_IDS, levelIn, GIMMICK_MODE_IDS } from '../../story/chat-rules.mjs';
import { EXP_RATES, RATES, DEFAULT_EXP_RATE, EXP_RATE_DIGITS, EXP_RATE_MIN, EXP_RATE_MAX, isExpRate, isExpRateSetting } from '../../engine/exp.mjs'; // experience rates are owned by the experience formula
import { TRADE_EVOLUTIONS as TRADE_EVOLUTION_IDS, DEFAULT_TRADE_EVOLUTION_SETTING } from '../../engine/evolution.mjs'; // trade evolution modes are owned by the evolution rules
import { FOE_GIMMICK_VALUES, DEFAULT_FOE_GIMMICKS } from '../../story/gimmicks.mjs';
import { numberPadCss, openNumberPad } from './number-pad.js';
import { pushBack } from './contextmenu.js'; // right click = Escape
import { controlsCss, switchControl, stepperControl, segmentControl, stepBarControl, genSegmentControl, genSegmentCss } from './controls.js'; // switches, steppers, segments, bars (the import screen uses the same)
import { PICTURE_ROUTES, DEFAULT_PICTURE_ROUTE } from './picture-route.js';
import { shrinkPicture } from './my-picture.js';
import { loadFont } from '../../view/fonts.js';
import { FONT, noteRule } from '../../story/card.mjs'; // same font and note line look as the card and panel
import { WHAT, failureText } from '../../story/failure.mjs'; // failure lines: what, then the reason
import { sayer, perLang } from '../../story/screen-text.mjs';
import { SHEET_FONT } from '../../story/style.mjs';
import { TAB_COLOR, ICON as PANEL_ICON, SIZE as PANEL_SIZE, panelLift } from '../../story/panel-html.mjs'; // the panel height's range is owned by the panel
import { SCREEN_PLACES, DEFAULT_SCREEN_PLACE, PANEL_OPENS, DEFAULT_PANEL_OPEN, panelOpenOf } from '../../story/panel.mjs';
import { GAME_WORLDS, DEFAULT_GAME_WORLD } from '../../story/game-world.mjs';
import { CRY_PACK_SOURCE } from './voice-pack-store.js'; // the page the cry pack row's "Copy link" copies
import { copyText } from './copy-text.js';
import { IMPORT_AI_RECENT, IMPORT_AI_RECENT_MIN, IMPORT_AI_RECENT_MAX, importAiRecent } from '../../story/import-ai.mjs'; // how many messages the helper model reads is owned by the import

export const SETTINGS_KEY = 'pkb_settings';

const VOLUME_MAX = 100, VOLUME_STEP = 10;
export const VOLUME_KEYS = Object.freeze({ bgm: 'volumeBgm', sfx: 'volumeSfx', cry: 'volumeCry', ui: 'volumeUi' });

export const LANGS = [['ko', '한국어'], ['en', 'English']];

export const LANG_OPEN = false;

const OLD_LANG = 'ko';

export const langOf = tag => (/^ko\b/i.test(String(tag ?? '')) ? 'ko' : 'en');

export const hostLang = () => langOf(globalThis.navigator?.language);
export const DEFAULT_SETTINGS = Object.freeze({ iron: false, sound: false, sendFormat: 'key', theme: DEFAULT_THEME, orientation: 'portrait', lang: null, autoSend: false, commands: false, aux: false, auxRecent: 8, oocTrial: false, difficulty: 'normal',
  rule: DEFAULT_RULE, battleRule: null, eraGimmicks: GEN_OPTIONS.eraGimmicks.none, expShare: GEN_OPTIONS.expShare.none, learnMoves: GEN_OPTIONS.learnMoves.none,
  gameShop: GEN_OPTIONS.gameShop.none, expRate: DEFAULT_EXP_RATE, friendshipRate: DEFAULT_EXP_RATE, hatchRate: DEFAULT_EXP_RATE, tradeEvolution: DEFAULT_TRADE_EVOLUTION_SETTING, speed: DEFAULT_SPEED, typeHints: false, effectItems: false, foeGimmicks: DEFAULT_FOE_GIMMICKS, moveAnims: true, spriteStyle: DEFAULT_SPRITE_STYLE, quality: 'high', panelPicture: DEFAULT_PICTURE_ROUTE, outsideScreens: DEFAULT_SCREEN_PLACE, panelShift: PANEL_SIZE.shift.default, panelOpen: DEFAULT_PANEL_OPEN, panelStay: false, panelDrag: false, aboveOthers: true, importRecent: IMPORT_AI_RECENT,
  volume: 0, volumeBgm: VOLUME_MAX, volumeSfx: VOLUME_MAX, volumeCry: VOLUME_MAX, volumeUi: VOLUME_MAX,
  silhouette: true, looks: Object.freeze({}), oldLook: null, debug: false,
  bots: Object.freeze([]), botsOff: Object.freeze([]),

  chatStart: Object.freeze(chatStartOf({})) });

export const DEFAULT_LOOK = Object.freeze({ gender: 'm', myBack: 'silhouette', myPicture: 'silhouette' });

const labelled = (ids, prefix) => perLang(t => Object.freeze(ids.map(id => Object.freeze([id, t(`${prefix}.${id}`)]))));

const SEND_FORMAT_IDS = ['result', 'summary', 'key', 'log'];
const LOOK_IDS = ['silhouette', 'color'];
const PICTURE_LOOK_IDS = [...LOOK_IDS, 'image'];
const GENDER_IDS = ['m', 'f'];
export const SEND_FORMATS = labelled(SEND_FORMAT_IDS, 'settings.sendFormat');
export const THEMES = labelled(THEME_IDS, 'settings.theme');
export const DIFFICULTIES = labelled(DIFFICULTY_IDS, 'settings.difficulty');

export const LEVELS = labelled(LEVEL_IDS, 'settings.level');

export const levelShown = values => {
  const levels = values?.levels ?? LEVEL_IDS;
  return levels.includes(values?.level) ? values.level : levelIn(values?.level, !levels.includes('base'));
};

const BATTLE_RULE_CHOICES = perLang(t => Object.freeze([Object.freeze(['champions', t('settings.rule.champions')]), Object.freeze(['auto', t('settings.battleRule.auto')])]));
export const EXP_SHARES = labelled(GEN_OPTIONS.expShare.ids, 'settings.expShare');
const LEARN_MOVES = labelled(GEN_OPTIONS.learnMoves.ids, 'settings.learnMoves');
export const TRADE_EVOLUTIONS = labelled(TRADE_EVOLUTION_IDS, 'settings.tradeEvolution');

export const GIMMICK_CHOICES = labelled(GIMMICK_MODE_IDS, 'settings.gimmicks');

export const PRESET_CHOICES = labelled(PRESET_IDS, 'settings.preset');
const rateChoices = rates => perLang(t => Object.freeze(rates.map(rate => Object.freeze([rate, t('settings.expRate', { rate })]))));

export const EXP_RATE_CHOICES = rateChoices(EXP_RATES);
/** Friendship and hatch rate rows: x0.5 x1 x1.5 x2 x3 */
export const RATE_CHOICES = rateChoices(RATES);

export const EXP_RATE_TYPED = perLang(t => Object.freeze({
  unset: t('settings.expRateTyped'), label: rate => t('settings.expRate', { rate }),
  range: t('settings.expRateRange', { min: EXP_RATE_MIN, max: EXP_RATE_MAX }), digits: EXP_RATE_DIGITS, valid: isExpRate,
}));
export const SPEEDS = perLang(t => Object.freeze(GAME_SPEEDS.map(speed => Object.freeze([speed, t('settings.speed', { speed })]))));
export const QUALITIES = labelled(QUALITY_IDS, 'settings.quality');
export const SPRITE_STYLES = labelled(SPRITE_STYLE_IDS, 'settings.spriteStyle');
export const PANEL_PICTURES = labelled(PICTURE_ROUTES, 'settings.panelPicture');
export const OUTSIDE_SCREENS = labelled(SCREEN_PLACES, 'settings.outsideScreens');

export const PANEL_OPEN_CHOICES = labelled(PANEL_OPENS, 'settings.panelOpen');

const GAME_WORLD_CHOICES = labelled(GAME_WORLDS, 'settings.gameWorld');

const toStep = (value, step) => Math.sign(value) * Math.round(Math.abs(value) / step) * step || 0;

const volumeOf = (value, fallback) => (typeof value === 'number' && Number.isFinite(value) ? toStep(Math.min(VOLUME_MAX, Math.max(0, value)), VOLUME_STEP) : fallback);

export function soundLevels(settings) {
  const s = settings ?? {}, master = volumeOf(s.volume, 0) / VOLUME_MAX;
  return Object.fromEntries(Object.entries(VOLUME_KEYS).map(([kind, key]) => [kind, master * volumeOf(s[key], VOLUME_MAX) / VOLUME_MAX]));
}

export function volumeFeed(read) {
  const listeners = new Set();
  const levels = () => soundLevels(read());
  let last = JSON.stringify(levels());
  return {
    levels,
    listen(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    changed() {
      const now = levels(), key = JSON.stringify(now);
      if (key === last) return;
      last = key;
      for (const fn of [...listeners]) { try { fn(now); } catch (error) { console.warn('[poke-battle] 음량 알림', error); } }
    },
  };
}

export const VOLUME_BAR = Object.freeze({ min: 0, max: VOLUME_MAX, step: VOLUME_STEP });

const volumeOn = settings => settings?.volume > 0;

export const LOOKS = labelled(LOOK_IDS, 'settings.look');
export const PICTURE_LOOKS = labelled(PICTURE_LOOK_IDS, 'settings.look');
/** My gender = m/f of the protagonist sprites (back and front) */
export const GENDERS = labelled(GENDER_IDS, 'settings.gender');

export const pictureLocked = look => look.myPicture !== 'image';

export const SEND_FORMAT_NOTES = perLang((t, lang) => Object.freeze(SEND_FORMATS(lang).map(([id, name]) => Object.freeze([name, t(`settings.sendFormatNote.${id}`)]))));

const LANG_HELP = '화면과 AI 글의 언어\nLanguage of screens and AI text';

const AUX_RECENT_COUNTS = [4, 8, 12, 24];
export const AUX_RECENTS = perLang(t => Object.freeze(AUX_RECENT_COUNTS.map(count => Object.freeze([count, t('settings.auxRecent', { count })]))));

const IMPORT_RECENT_COUNTS = [8, 16, 24, 32];
export const IMPORT_RECENTS = perLang(t => Object.freeze(IMPORT_RECENT_COUNTS.map(count => Object.freeze([count, t('settings.importRecent', { count })]))));

export const SETTING_GROUPS = perLang(t => Object.freeze({ aux: t('settings.group.aux'), chat: t('settings.group.chat'), ease: t('settings.group.ease') }));
const GROUP_LINES = new Set(['chat']);
export const IMPORT_RECENT_TYPED = perLang(t => Object.freeze({
  unset: t('settings.expRateTyped'), label: count => t('settings.importRecent', { count }),
  range: t('settings.importRecentRange', { min: IMPORT_AI_RECENT_MIN, max: IMPORT_AI_RECENT_MAX }), digits: Object.freeze({ ints: 3, decimals: 0 }),
  valid: count => Number.isInteger(count) && count >= IMPORT_AI_RECENT_MIN && count <= IMPORT_AI_RECENT_MAX,
}));

export const commandsOn = settings => settings?.commands === true;

export const auxOn = settings => commandsOn(settings) && settings.aux === true;
/** Choices of an on/off setting (values are plain true/false) */
export const ON_OFF = perLang(t => Object.freeze([Object.freeze([true, t('settings.on')]), Object.freeze([false, t('settings.off')])]));

export const SETTING_TABS = perLang((t, lang) => {
  const onOff = ON_OFF(lang);
  const row = (key, options, extra = {}) => ({ key, label: t(`settings.row.${key}`), ...(options ? { options, control: options === onOff ? 'switch' : 'segment' } : {}),
    ...('help' in extra ? {} : { help: t(`settings.help.${key}`) }), ...extra });
  const ordered = { control: 'stepper' };
  const underCommands = { needs: commandsOn };
  const helper = { group: 'aux' };
  const thisChat = { group: 'chat' };
  const level = { control: 'bar', bar: VOLUME_BAR };
  const underMaster = { needs: volumeOn };

  const ownRow = { chat: true };
  const detail = { chat: true, under: 'details', help: '' };
  const ease = { chat: true, group: 'ease' };
  const valueHelp = key => values => t(`settings.help.${key}.${values[key]}`);

  const gimmickHelp = key => values => t(`settings.help.${key}.${values[key]}`);
  return Object.freeze([
    { id: 'battle', rows: [row('preset', PRESET_CHOICES(lang), { ...ownRow, control: 'preset', help: '' }),
      row('battleRule', BATTLE_RULE_CHOICES(lang), { ...ownRow, control: 'gen', help: '',
        helpOf: values => (Number.isInteger(values.battleRule) ? t('settings.help.battleRule.gen', { gen: values.battleRule }) : t(`settings.help.battleRule.${values.battleRule}`)) }),

      row('difficulty', DIFFICULTIES(lang), { ...ownRow, ...ordered,
        helpOf: values => [t('settings.help.difficulty'), ...(values.strength === true && values.difficulty !== 'normal' ? [t(`settings.help.difficulty.${values.difficulty}`)] : [])].join('\n') }),
      row('level', LEVELS(lang), { ...ownRow, help: '', choicesOf: values => values.levels ?? LEVEL_IDS, get: levelShown, helpOf: values => t(`settings.help.level.${levelShown(values)}`) }),
      row('details', null, { ...ownRow, control: 'fold' }),
      row('myGimmicks', GIMMICK_CHOICES(lang), { ...detail, helpOf: gimmickHelp('myGimmicks') }),
      row('myHeldGimmicks', onOff, { ...detail, helpOf: values => t(`settings.help.myHeldGimmicks.${values.myHeldGimmicks ? 'on' : 'off'}`) }),
      row('foeGimmicks', GIMMICK_CHOICES(lang), { ...detail, helpOf: gimmickHelp('foeGimmicks') }),

      row('eraGimmicks', onOff, { ...detail, get: values => values.eraGimmicks === 'disable', set: on => ({ eraGimmicks: on ? 'disable' : 'enable' }),
        helpOf: values => t(`settings.help.eraGimmicks.${values.eraGimmicks === 'disable' ? 'on' : 'off'}`) }),
      row('expShare', EXP_SHARES(lang), { ...detail, helpOf: valueHelp('expShare') }),
      row('learnMoves', LEARN_MOVES(lang), { ...detail, helpOf: valueHelp('learnMoves') }),
      row('gameShop', onOff, { ...detail, helpOf: values => t(`settings.help.gameShop.${values.gameShop ? 'on' : 'off'}`) }),
      row('tradeEvolution', TRADE_EVOLUTIONS(lang), { ...detail, helpOf: valueHelp('tradeEvolution') }),
      row('expRate', EXP_RATE_CHOICES(lang), { ...ease, ...ordered, typed: EXP_RATE_TYPED(lang) }),
      row('friendshipRate', RATE_CHOICES(lang), { ...ease, ...ordered, typed: EXP_RATE_TYPED(lang) }), row('hatchRate', RATE_CHOICES(lang), { ...ease, ...ordered, typed: EXP_RATE_TYPED(lang) }),
      row('iron', onOff, ease),
      row('effectItems', onOff, ease),
      row('speed', SPEEDS(lang), ordered), row('typeHints', onOff)] },
    { id: 'screen', rows: [
      ...(LANG_OPEN ? [row('lang', LANGS, { help: LANG_HELP })] : []),
      row('moveAnims', onOff),
      row('spriteStyle', SPRITE_STYLES(lang)),
      row('silhouette', LOOKS(lang), { get: s => (s.silhouette ? 'silhouette' : 'color'), set: id => ({ silhouette: id === 'silhouette' }) }),
      row('persona'),
      row('gender', GENDERS(lang), { look: true }), row('myBack', LOOKS(lang), { look: true }), row('myPicture', PICTURE_LOOKS(lang), { look: true }),
      row('theme', THEMES(lang)), row('quality', QUALITIES(lang)), row('panelPicture', PANEL_PICTURES(lang)), row('outsideScreens', OUTSIDE_SCREENS(lang)),
      row('panelDrag', onOff), row('panelOpen', PANEL_OPEN_CHOICES(lang)), row('panelStay', onOff), row('aboveOthers', onOff),
    ] },
    { id: 'sound', rows: [row('volume', null, level), ...Object.values(VOLUME_KEYS).map(key => row(key, null, { ...level, ...underMaster, ...(key === VOLUME_KEYS.cry || key === VOLUME_KEYS.ui ? { help: '' } : {}) })), row('voicePack')] },
    { id: 'story', rows: [row('sendFormat', SEND_FORMATS(lang), { help: SEND_FORMAT_NOTES(lang) }), row('autoSend', onOff, { permission: 'sendChat' }),
      row('commands', onOff), row('oocTrial', onOff), row('debug', onOff),
      row('aux', onOff, { ...underCommands, ...helper }), row('auxRecent', AUX_RECENTS(lang), { ...underCommands, ...ordered, ...helper })] },
    { id: 'bot', rows: [row('bot', onOff, { help: undefined }), row('bots'), row('battlesOff', onOff, thisChat), row('gameWorld', GAME_WORLD_CHOICES(lang), thisChat), row('import', null, thisChat),
      row('importRecent', IMPORT_RECENTS(lang), { ...ordered, ...thisChat, typed: IMPORT_RECENT_TYPED(lang), help: '' }), row('slots', null, thisChat)] },
  ].map(tab => Object.freeze({ ...tab, label: t(`settings.tab.${tab.id}`) })));
});

export const rowValue = (row, values, inUse = {}) => (row.get ? row.get(values) : values[row.key]) ?? inUse[row.key];
/** Value chosen in a row -> settings patch */
export const rowPatch = (row, id) => (row.set ? row.set(id) : { [row.key]: id });

export const POKE_BALL_ICON = '<svg viewBox="-9 -9 18 18" width="100%" height="100%" aria-hidden="true">'
  + '<circle r="9" fill="#fff" fill-opacity=".73"/><circle r="7.5" fill="#18242e"/>'
  + '<path d="M-5.94-.84A6 6 0 0 1 5.94-.84Z" fill="#e3343f"/><path d="M-5.94.84A6 6 0 0 0 5.94.84Z" fill="#fff"/>'
  + '<circle r="2.64" fill="#18242e"/><circle r="1.56" fill="#fff"/></svg>';

const pick = (v, ids, dflt) => (ids.includes(v) ? v : dflt);

const normalizeLook = l => ({
  gender: pick(l.gender, GENDER_IDS, null),
  myBack: pick(l.myBack, LOOK_IDS, DEFAULT_LOOK.myBack),
  myPicture: pick(l.myPicture, PICTURE_LOOK_IDS, DEFAULT_LOOK.myPicture),
});

const lookMap = value => Object.fromEntries(Object.entries(isRecord(value) ? value : {})
  .filter(([name, look]) => name && isRecord(look)).map(([name, look]) => [name, normalizeLook(look)]));

export function normalizeSettings(raw) {
  let value = raw;
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch { value = null; } }
  const s = value && typeof value === 'object' ? value : {};
  return {
    iron: s.iron === true,
    sound: volumeOf(s.volume, s.sound === true ? VOLUME_MAX : 0) > 0, // not read by this version - for an older one (VOLUME_KEYS)
    sendFormat: pick(s.sendFormat, SEND_FORMAT_IDS, DEFAULT_SETTINGS.sendFormat),
    theme: pick(s.theme, THEME_IDS, DEFAULT_SETTINGS.theme),
    orientation: 'portrait',
    lang: pick(s.lang, LANGS.map(([id]) => id), null), // null = not chosen
    autoSend: s.autoSend === true, // default off
    commands: s.commands === true, // default off
    aux: s.aux === true, // default off
    auxRecent: pick(s.auxRecent, AUX_RECENT_COUNTS, DEFAULT_SETTINGS.auxRecent),
    oocTrial: s.oocTrial === true, // default off
    difficulty: pick(s.difficulty, DIFFICULTY_IDS, DEFAULT_SETTINGS.difficulty),
    rule: pick(s.rule, RULE_IDS, DEFAULT_SETTINGS.rule), // no row since 0.1.0: where a chat that has not picked a battle rule starts
    battleRule: pick(s.battleRule, BATTLE_RULES, null),
    eraGimmicks: pick(s.eraGimmicks, GEN_OPTIONS.eraGimmicks.ids, DEFAULT_SETTINGS.eraGimmicks),
    expShare: pick(s.expShare, GEN_OPTIONS.expShare.ids, DEFAULT_SETTINGS.expShare), // 0.0.9's 'item' reads as always
    learnMoves: pick(s.learnMoves, GEN_OPTIONS.learnMoves.ids, DEFAULT_SETTINGS.learnMoves),
    gameShop: s.gameShop === true, // default off
    expRate: isExpRateSetting(s.expRate) ? s.expRate : DEFAULT_SETTINGS.expRate,
    friendshipRate: isExpRate(s.friendshipRate) ? s.friendshipRate : DEFAULT_SETTINGS.friendshipRate,
    hatchRate: isExpRate(s.hatchRate) ? s.hatchRate : DEFAULT_SETTINGS.hatchRate,
    tradeEvolution: pick(s.tradeEvolution, TRADE_EVOLUTION_IDS, DEFAULT_SETTINGS.tradeEvolution),
    speed: pick(s.speed, GAME_SPEEDS, DEFAULT_SETTINGS.speed),
    typeHints: s.typeHints === true, // default off
    effectItems: s.effectItems === true,
    foeGimmicks: pick(s.foeGimmicks, FOE_GIMMICK_VALUES, DEFAULT_SETTINGS.foeGimmicks),
    moveAnims: s.moveAnims !== false, // default on
    spriteStyle: pick(s.spriteStyle, SPRITE_STYLE_IDS, DEFAULT_SETTINGS.spriteStyle), // settings saved before it existed (or with another value) read as 3d
    quality: pick(s.quality, QUALITY_IDS, DEFAULT_SETTINGS.quality),
    panelPicture: pick(s.panelPicture, PICTURE_ROUTES, DEFAULT_SETTINGS.panelPicture),
    outsideScreens: pick(s.outsideScreens, SCREEN_PLACES, DEFAULT_SETTINGS.outsideScreens),
    panelShift: panelLift(s.panelShift),
    panelOpen: panelOpenOf(s) ?? DEFAULT_PANEL_OPEN, // default hover
    panelStay: s.panelStay === true, // default off
    panelDrag: s.panelDrag === true, // default off
    aboveOthers: s.aboveOthers !== false, // default on (settings saved before it existed read as on)
    importRecent: importAiRecent(s.importRecent),
    volume: volumeOf(s.volume, s.sound === true ? VOLUME_MAX : 0), // saved before it existed: the old sound on -> VOLUME_MAX, off or none -> 0
    ...Object.fromEntries(Object.values(VOLUME_KEYS).map(key => [key, volumeOf(s[key], VOLUME_MAX)])),
    silhouette: s.silhouette !== false, // default on
    debug: s.debug === true, // default off
    looks: lookMap(s.looks),
    oldLook: isRecord(s.oldLook) ? normalizeLook(s.oldLook) : null,
    bots: nameList(s.bots),
    botsOff: nameList(s.botsOff),
    chatStart: chatStartOf(s),
  };
}

const storedLook = (settings, name) => (name && Object.hasOwn(settings.looks, name) ? settings.looks[name] : null);

export const lookOf = (settings, name) => {
  const look = storedLook(settings, name);
  return look ? { ...look, gender: look.gender ?? DEFAULT_LOOK.gender } : DEFAULT_LOOK;
};

export const chosenGender = (settings, name) => storedLook(settings, name)?.gender ?? null;

export const shownLook = (settings, name) => ({ ...lookOf(settings, name), gender: chosenGender(settings, name) });

export const setLook = (settings, name, patch) => normalizeSettings({ ...settings, looks: { ...settings.looks, [name]: { ...storedLook(settings, name), ...patch } } });

export const adoptOldLook = (settings, name) => (settings.oldLook
  ? normalizeSettings({ ...settings, looks: { [name]: settings.oldLook, ...settings.looks }, oldLook: null }) : settings);

export const AUTO_BOT_WORDS = ['포켓몬', 'poké', 'pokemon'];

const BOT_NAME_MAX = 200;

export const botKey = name => String(name ?? '').normalize('NFC').trim().toLowerCase();
/** Whether a bot is enabled automatically from its name alone */
export const autoBot = name => { const key = botKey(name); return AUTO_BOT_WORDS.some(word => key.includes(word)); };

function nameList(value) {
  const seen = new Set(), out = [];
  for (const raw of Array.isArray(value) ? value : []) {
    if (typeof raw !== 'string') continue;
    const name = raw.trim(), key = botKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key); out.push(name);
  }
  return out;
}
const hasName = (list, name) => list.some(other => botKey(other) === botKey(name));
/** Whether the features are enabled for the bot with this name */
export function botEnabled(settings, name) {
  if (!botKey(name)) return false;
  const s = normalizeSettings(settings);
  if (hasName(s.botsOff, name)) return false;
  return autoBot(name) || hasName(s.bots, name);
}

export function setBotEnabled(settings, name, on) {
  const s = normalizeSettings(settings);
  const trimmed = String(name ?? '').trim();
  if (!botKey(trimmed)) return s;
  const bots = s.bots.filter(other => botKey(other) !== botKey(trimmed));
  const botsOff = s.botsOff.filter(other => botKey(other) !== botKey(trimmed));
  if (on && !autoBot(trimmed)) bots.push(trimmed);
  if (!on && autoBot(trimmed)) botsOff.push(trimmed);
  return normalizeSettings({ ...s, bots, botsOff });
}

export function botsSwitched(before, next) {
  const b = normalizeSettings(before), n = normalizeSettings(next);
  return nameList([...b.bots, ...b.botsOff, ...n.bots, ...n.botsOff])
    .filter(name => botEnabled(b, name) !== botEnabled(n, name))
    .map(name => ({ name, on: botEnabled(n, name) }));
}

export const SETTINGS_VERSION = 1;

export const settingsUnreadable = lang => failureText(WHAT.settings, 'unreadable', lang);

export function readSettings(raw) {
  const fallback = status => ({ settings: normalizeSettings({ lang: OLD_LANG }), status });
  if (raw === undefined || raw === null || raw === '') return { settings: normalizeSettings(null), status: 'none' };
  let value = raw;
  if (typeof raw === 'string') { try { value = JSON.parse(raw); } catch { return fallback('corrupt'); } }
  if (!isRecord(value)) return fallback('corrupt');
  if ((value.v ?? SETTINGS_VERSION) !== SETTINGS_VERSION) return fallback('unsupported');

  const old = Object.keys(DEFAULT_LOOK).some(key => key in value);

  const lang = 'lang' in value ? value.lang : OLD_LANG;
  return { settings: normalizeSettings({ ...value, lang, ...(old ? { oldLook: value } : {}) }), status: 'ok' };
}
export async function loadSettings(storage) {
  let raw;
  try { raw = await storage?.getItem?.(SETTINGS_KEY); } catch { return { settings: normalizeSettings({ lang: OLD_LANG }), status: 'corrupt' }; }
  return readSettings(raw);
}
export async function saveSettings(storage, settings) {
  await storage?.setItem?.(SETTINGS_KEY, JSON.stringify({ v: SETTINGS_VERSION, ...normalizeSettings(settings) }));
}

const SETTINGS_Z = 300;

const TAB_COLORS = { battle: TAB_COLOR.party, screen: TAB_COLOR.box, sound: '#7a5bb0', story: TAB_COLOR.bag, bot: '#3f8f5a' };
const TAB_ICONS = {
  battle: PANEL_ICON.party,
  screen: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="3" width="13" height="9" rx="1.5" fill="#fff" stroke="#18242e" stroke-width="1.5"/>'
    + `<path d="M5 14h6" stroke="#fff" stroke-width="1.5"/><circle cx="6" cy="7.5" r="1.4" fill="${TAB_COLORS.screen}"/><path d="M3.5 11l3-3 2 2 2.5-3 2 4z" fill="${TAB_COLORS.screen}"/></svg>`,
  sound: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h2.6L8.5 2.8v10.4L4.6 10H2z" fill="#fff" stroke="#18242e" stroke-width="1.4" stroke-linejoin="round"/>'
    + '<path d="M10.6 5.6a3.2 3.2 0 0 1 0 4.8M12.4 3.8a5.8 5.8 0 0 1 0 8.4" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/></svg>',
  story: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 2.5h8l3 3v8h-11z" fill="#fff" stroke="#18242e" stroke-width="1.5"/>'
    + `<path d="M5 7h6M5 9.5h6M5 12h4" stroke="${TAB_COLORS.story}" stroke-width="1.4"/></svg>`,
  bot: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="4.5" width="11" height="9" rx="2" fill="#fff" stroke="#18242e" stroke-width="1.5"/>'
    + `<path d="M8 1.8v2.7" stroke="#fff" stroke-width="1.5"/><circle cx="6" cy="9" r="1.2" fill="${TAB_COLORS.bot}"/><circle cx="10" cy="9" r="1.2" fill="${TAB_COLORS.bot}"/></svg>`,
};
/** right-arrow before the selected row */
const CURSOR = '<svg class="cur" viewBox="0 0 8 10" aria-hidden="true"><path d="M1 0h2l5 5-5 5H1z" fill="currentColor"/></svg>';

const pad2 = n => String(n).padStart(2, '0');
/** How many Pokemon a past import's line names (the rest are counted) */
export const IMPORT_NAMES_SHOWN = 3;

export function importSummary({ time, count, names = [] }, lang) {
  const t = sayer(lang), d = new Date(time);
  const when = `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const shown = names.slice(0, IMPORT_NAMES_SHOWN), more = count - shown.length;
  const what = !count ? t('import.bag') : more > 0 ? t('settings.histMore', { names: shown.join(', '), n: more }) : shown.join(', ');
  return `${when} · ${what}`;
}

export function mountSettings({ parent = document.body, settings, bot = null, persona = null, notice = '', picture = null, imports = null, battlesOff = null, gameWorld = null, chatRules = null,
  voicePacks = [], inUse = {}, lang, onChange = () => {}, onPicture = async () => {}, onPermission = async () => false, onImport = async () => {}, onCancelImport = async () => imports, onSlots = async () => {},
  onBattlesOff = async () => battlesOff, onGameWorld = async () => gameWorld, onChatRules = async () => chatRules, onVoicePackAdd = async () => ({ packs: voicePacks, results: [] }), onVoicePackRemove = async () => ({ packs: voicePacks, removed: true }),
  copy = copyText, onClose = () => {} }) {
  const t = sayer(lang);
  let current = normalizeSettings(settings);
  loadFont(SHEET_FONT).catch(error => console.warn('[poke-battle] 설정 창 글꼴을 올리지 못함 — 대체 글꼴로', error));
  const root = document.createElement('section');
  root.className = 'pkb-settings';
  root.innerHTML = `<style>
    .pkb-settings { ${UI_VARS}
      position:fixed; inset:0; z-index:${SETTINGS_Z}; overflow:auto; display:flex; justify-content:center; align-items:flex-start; padding:24px 16px;
      background:#0f1822; font:14px/1.45 ${FONT}; font-weight:400; color:#14304a; }
    .pkb-settings * { box-sizing:border-box; }
    .pkb-settings button { font:inherit; }
    .pkb-settings button:focus-visible { outline:2px solid #ffcf4a; outline-offset:2px; }
    ${ringCss('.pkb-settings')}
    .pkb-settings .card { position:relative; width:min(420px, 100%); height:640px; max-height:100%; display:flex; flex-direction:column; overflow:hidden; ${CARD_FRAME} }
    .pkb-settings .hd { flex:none; display:flex; align-items:center; gap:8px; min-height:36px; padding:6px 8px 6px 12px; background:var(--navy); color:#fff; border-bottom:2.5px solid var(--navy-dark); }
    .pkb-settings .hd .pb { flex:none; width:18px; height:18px; margin:0 -1.5px; } /* 15px ball + 1.5px white rim (takes only the ball's room) */
    .pkb-settings .hd .pb svg { display:block; }
    .pkb-settings .hd b { flex:1; font-weight:400; font-size:15px; letter-spacing:.02em; }
    .pkb-settings .hd button { width:26px; height:26px; padding:0; display:flex; align-items:center; justify-content:center; border:2px solid #fff; border-radius:7px;
      background:transparent; color:#fff; cursor:pointer; }
    .pkb-settings .hd button svg { width:12px; height:12px; }
    ${noteRule('.pkb-settings .notice', 'error')}
    .pkb-settings .notice { flex:none; margin:8px 10px 0; font-size:13px; }
    /* Tabs: coloured tabs, the current one joins the panel below */
    .pkb-settings .tabs { flex:none; display:flex; gap:4px; padding:8px 10px 0; background:linear-gradient(#cfdfeb,#e3eef6); border-bottom:2.5px solid var(--navy); }
    .pkb-settings .tab { flex:1; min-width:0; display:flex; align-items:center; justify-content:center; gap:6px; height:34px; padding:0 4px; border:2.5px solid var(--navy); border-bottom:none;
      border-radius:9px 9px 0 0; color:#fff; font-size:13px; white-space:nowrap; cursor:pointer; opacity:.62; transform:translateY(3px); transition:transform .12s, opacity .12s; }
    .pkb-settings .tab svg { flex:none; display:block; width:16px; height:16px; }
    .pkb-settings .tab[aria-selected="true"] { opacity:1; transform:translateY(2.5px); height:36px; box-shadow:inset 0 -3px 0 rgba(0,0,0,.12); }
    /* Rows: cursor · name · choices (the picture and bot name fields start at the name on the line below) */
    .pkb-settings .list { flex:1; min-height:0; overflow:auto; padding:8px 10px 10px; }
    .pkb-settings .page[hidden] { display:none; }
    .pkb-settings .row { display:grid; grid-template-columns:18px 1fr auto; align-items:center; gap:4px 6px; min-height:46px; padding:6px 6px 6px 2px; border-bottom:1.5px dashed #b9cddc; }
    .pkb-settings .row:last-child { border-bottom:none; }
    .pkb-settings .cur { width:14px; height:14px; visibility:hidden; color:var(--red); }
    .pkb-settings .row.on .cur { visibility:visible; }
    .pkb-settings .lab { min-width:0; overflow-wrap:anywhere; }
    .pkb-settings .row.off .lab { opacity:.55; }
    /* Choices: a switch, a stepper or a segment per row (controls.js - SETTING_TABS row.control) at the row's right */
    ${controlsCss('.pkb-settings')}
    ${genSegmentCss('.pkb-settings')}
    .pkb-settings .row > .sw, .pkb-settings .row > .step, .pkb-settings .row > .seg, .pkb-settings .row > .stb, .pkb-settings .row > .psl { justify-self:end; }
    /* Rows under another (row.needs): indented right below it, joined to it by a line on the left, no dashes inside the group; greyed while it is off */
    .pkb-settings .row.joined { border-bottom-color:transparent; }
    .pkb-settings .row.sub { position:relative; min-height:42px; padding-left:22px; }
    .pkb-settings .row.sub::before { content:""; position:absolute; left:10px; top:0; bottom:8px; width:2.5px; border-radius:2px; background:#9fbbd0; }
    .pkb-settings .row.sub.joined::before { bottom:-1.5px; } /* through the (clear) dashes into the next row's line */
    .pkb-settings .row.sub.off::before { background:#d3dfe8; }
    .pkb-settings .row.sub[hidden] { display:none; }
    /* The preset bar (0.1.1): its name on top, three equal cells over the whole tab, pinned to the tab's top while the rows under it scroll (the list's
       8px / 10px padding taken in so the band spans it); 커스텀 lights by itself and cannot be picked (no hover, softer words while it is not lit) */
    .pkb-settings .row.preset { position:sticky; top:-8px; z-index:2; grid-template-columns:18px 1fr; gap:8px 6px; margin:-8px -10px 0; padding:14px 12px 12px;
      background:#f3f8fc; border-bottom:2px solid #9fbbd0; }
    .pkb-settings .row > .seg.bar { grid-column:1 / -1; justify-self:stretch; display:flex; padding:3px; gap:3px; border-radius:10px; }
    .pkb-settings .seg.bar button { flex:1 1 0; min-width:0; min-height:38px; padding:0 4px; font-size:15px; letter-spacing:.02em; }
    .pkb-settings .seg.bar .custom { cursor:default; }
    .pkb-settings .seg.bar .custom[aria-checked="false"] { color:#8ea3b4; }
    .pkb-settings .seg.bar .custom[aria-checked="false"]:hover { background:transparent; }
    /* 세부 규칙's fold button: its word and a small triangle */
    .pkb-settings .btn.fold { display:flex; align-items:center; gap:6px; justify-self:end; }
    .pkb-settings .btn.fold i { width:0; height:0; border:4px solid transparent; border-top:5px solid currentColor; border-bottom:0; margin-top:1px; }
    .pkb-settings .btn.fold[aria-expanded="true"] i { transform:rotate(180deg); margin-top:-1px; }
    /* Buttons (picture field, adding a bot name) */
    .pkb-settings .btn { flex:none; padding:5px 9px 4px; border:2px solid var(--navy); border-radius:7px; background:#fff; color:#23435f; font-size:12px;
      box-shadow:0 2px 0 var(--navy-dark); cursor:pointer; }
    .pkb-settings .btn:not(:disabled):active { transform:translateY(2px); box-shadow:none; }
    .pkb-settings .btn:disabled { cursor:default; box-shadow:none; }
    /* My picture field: open only for "picture" */
    .pkb-settings .pic { grid-column:2 / 4; display:flex; flex-wrap:wrap; align-items:center; gap:10px; margin:4px 0 2px; padding:8px; border:1.5px solid #789db7; border-radius:9px;
      background:#f4f9fc; box-shadow:0 2px 0 #466c87; }
    .pkb-settings .pic.locked { display:none; }
    .pkb-settings .pic .preview { flex:none; width:44px; height:52px; display:flex; align-items:center; justify-content:center; overflow:hidden;
      border:1.5px solid #8fb0c8; border-radius:7px; background:#dbe8f2; }
    .pkb-settings .pic .preview img { display:block; max-width:100%; max-height:100%; }
    .pkb-settings .pic .btns { display:flex; flex-wrap:wrap; gap:6px; }
    .pkb-settings .pic:not(.locked) .btn:disabled { opacity:.45; }
    ${noteRule('.pkb-settings .pic .fail', 'error')}
    .pkb-settings .pic .fail { flex-basis:100%; margin:0 0 3px; font-size:12px; }
    .pkb-settings .pic .fail[hidden] { display:none; }
    /* Bot name field */
    .pkb-settings .add { grid-column:2 / 4; display:flex; gap:6px; margin-top:4px; }
    .pkb-settings .add input { flex:1; min-width:0; font:inherit; font-size:13px; padding:6px 8px; border:2px solid var(--navy); border-radius:7px; background:#fff; color:#23435f; }
    .pkb-settings .add input:focus-visible { outline:2px solid #ffcf4a; outline-offset:1px; }
    .pkb-settings .names { grid-column:2 / 4; display:flex; flex-wrap:wrap; gap:6px; margin-top:2px; }
    .pkb-settings .names[hidden] { display:none; }
    .pkb-settings .chip { display:inline-flex; align-items:center; gap:2px; max-width:100%; padding:1px 2px 1px 8px; border-radius:999px; background:#e4edf4;
      box-shadow:inset 0 0 0 1.5px #a8bccc; color:var(--navy); font-size:12px; }
    .pkb-settings .chip > span { overflow-wrap:anywhere; }
    .pkb-settings .chip.off { background:#eef0f2; box-shadow:inset 0 0 0 1.5px #c3cad0; color:#87929b; }
    .pkb-settings .chip .tag { margin-right:4px; font-size:11px; }
    .pkb-settings .chip button { flex:none; width:20px; height:20px; padding:0; display:flex; align-items:center; justify-content:center; border:0; border-radius:50%;
      background:transparent; color:inherit; cursor:pointer; }
    .pkb-settings .chip button svg { width:8px; height:8px; }
    /* Import row: its button; under it a small faint "past imports" that opens the list (not a row). Only the newest one has a cancel x (asked once more) */
    .pkb-settings .hist { grid-column:2 / 4; margin-top:-2px; font-size:11.5px; line-height:1.4; color:#8299ac; }
    .pkb-settings .hist[hidden], .pkb-settings .hist-list[hidden] { display:none; }
    .pkb-settings .hist button { font-size:inherit; color:inherit; background:transparent; border:0; cursor:pointer; }
    .pkb-settings .hist-open { padding:2px 0; }
    .pkb-settings .hist-open:hover { color:#5c768c; }
    .pkb-settings .hist-list { margin:1px 0 2px; padding-left:8px; border-left:1.5px solid #c3d4e1; color:#5f7a90; font-size:12px; }
    .pkb-settings .hist-row { display:flex; align-items:center; gap:4px; min-height:21px; }
    .pkb-settings .hist-x { flex:none; width:18px; height:18px; padding:0; display:flex; align-items:center; justify-content:center; border-radius:50%; }
    .pkb-settings .hist-x:hover { background:#e1eaf1; }
    .pkb-settings .hist-x svg { width:7px; height:7px; }
    /* Asking before cancelling a past import: a box in the middle of the window, the rest dimmed (the import screen's look - import-screen.js askClose) */
    .pkb-settings .ask { position:absolute; inset:0; z-index:5; display:flex; justify-content:center; align-items:center; padding:16px; background:rgba(15,24,34,.6); }
    .pkb-settings .ask .box { width:min(320px, 100%); padding:14px 14px 12px; border:2.5px solid var(--navy); border-radius:12px; background:#fff; box-shadow:0 3px 0 var(--navy-dark); }
    .pkb-settings .ask p { margin:0 0 12px; font-size:14px; white-space:pre-line; }
    .pkb-settings .ask p small { font-size:12px; color:#5b768b; }
    .pkb-settings .ask .btns { display:flex; justify-content:flex-end; gap:8px; }
    .pkb-settings .ask .btns button { min-width:64px; padding:7px 12px 6px; font-size:13px; }
    .pkb-settings .ask .yes { border-color:var(--red-dark); background:var(--red-fill); color:#fff; box-shadow:0 2px 0 var(--red-dark); }
    /* Group heading (row.group): a small title over its rows, or a line with its words in the middle (GROUP_LINES); not a row */
    .pkb-settings .group { margin:14px 0 0; padding:0 0 3px 2px; border-bottom:1.5px solid #9fbbd0; color:#4f6f8a; font-size:12px; letter-spacing:.04em; }
    .pkb-settings .group.line { display:flex; align-items:center; gap:10px; margin:10px 0 2px; padding:0; border:0; color:#6d879b; }
    .pkb-settings .group.line::before, .pkb-settings .group.line::after { content:""; flex:1; height:1.5px; background:#9fbbd0; }
    ${noteRule('.pkb-settings .import-fail', 'error')}
    .pkb-settings .import-fail { grid-column:2 / 4; margin:4px 0 2px; font-size:12px; }
    .pkb-settings .import-fail[hidden] { display:none; }
    /* Voice packs (row.key voicePack): the row's load button; under it one line per pack (the one used first on top) with its remove button, then failure lines */
    .pkb-settings .packs { grid-column:2 / 4; margin:0; padding:0 0 0 8px; list-style:none; border-left:1.5px solid #c3d4e1; }
    .pkb-settings .packs[hidden], .pkb-settings .voice-fails[hidden] { display:none; }
    .pkb-settings .pack { display:flex; align-items:center; gap:8px; min-height:30px; font-size:12.5px; color:#23435f; }
    .pkb-settings .pack > span { flex:1; min-width:0; overflow-wrap:anywhere; }
    .pkb-settings .pack small { font-size:inherit; color:#5f7a90; white-space:nowrap; }
    .pkb-settings .pack.busy > span { color:#6d879b; }
    .pkb-settings .pack .btn { padding:3px 8px 2px; font-size:11.5px; }
    .pkb-settings .row .btn:disabled { opacity:.45; }
    .pkb-settings .voice-fails { grid-column:2 / 4; display:flex; flex-direction:column; gap:4px; }
    ${noteRule('.pkb-settings .voice-fails p', 'error')}
    .pkb-settings .voice-fails p { margin:2px 0; font-size:12px; word-break:keep-all; overflow-wrap:anywhere; }
    /* The row's two buttons (copy the download page's link, load); the copy's result under the list: a line, or the address to copy by hand */
    .pkb-settings .voice-btns { display:flex; gap:6px; justify-self:end; }
    .pkb-settings .copied[hidden], .pkb-settings .by-hand[hidden] { display:none; }
    ${noteRule('.pkb-settings .copied', 'info')}
    ${noteRule('.pkb-settings .by-hand', 'info')}
    .pkb-settings .copied, .pkb-settings .by-hand { grid-column:2 / 4; margin:4px 0 2px; font-size:12px; word-break:keep-all; }
    .pkb-settings .by-hand input { display:block; width:100%; margin-top:4px; padding:4px 6px; font:inherit; font-size:12px; border:1.5px solid #8fb0c8; border-radius:6px; background:#fff; color:#23435f; }
    /* Message window: the chosen row's description + a blinking red triangle at the bottom right */
    .pkb-settings .msg { flex:none; position:relative; min-height:76px; margin:0 10px 10px; padding:9px 12px; border:3px solid #4f6f8a; border-radius:10px; background:#fff;
      box-shadow:inset 0 0 0 2px #dbe8f2, 0 3px 0 #466c87; font-size:13px; line-height:1.55; white-space:pre-line; word-break:keep-all; overflow-wrap:anywhere; }
    .pkb-settings .msg::after { content:""; position:absolute; right:10px; bottom:8px; border:5px solid transparent; border-top:6px solid var(--red); border-bottom:0;
      animation:pkb-settings-blink 1s steps(2) infinite; }
    .pkb-settings .terms { display:grid; grid-template-columns:auto 1fr; gap:5px 8px; margin:0; white-space:normal; }
    .pkb-settings .terms dt { color:var(--red); -webkit-text-stroke:.35px var(--red); }
    .pkb-settings .terms dd { margin:0; min-width:0; }
    ${numberPadCss('.pkb-settings')}
    @keyframes pkb-settings-blink { 50% { opacity:0; } }
    @media (prefers-reduced-motion:reduce) { .pkb-settings .msg::after { animation:none; } .pkb-settings .tab { transition:none; } }
    /* Phones: the window fills the screen, only the list scrolls, the message window at the bottom */
    @media (max-width:640px) {
      .pkb-settings { padding:0; }
      .pkb-settings .card { width:100%; height:100%; border:0; border-radius:0; box-shadow:none; }
    }
  </style><div class="card" role="dialog" aria-labelledby="pkb-settings-title">
    <div class="hd"><span class="pb">${POKE_BALL_ICON}</span><b id="pkb-settings-title">${t('settings.title')}</b>
      <button class="x" type="button" aria-label="${t('settings.close')}" title="${t('settings.close')}">${crossIcon(2.8)}</button></div>
    <div class="tabs" role="tablist"></div>
    <div class="list"></div>
    <div class="msg" aria-live="polite"></div>
  </div>`;
  parent.append(root);
  ringOnKeys(root); // the ring on the X it opens with only once the keyboard is used
  const card = root.querySelector('.card'), tabBar = root.querySelector('.tabs'), list = root.querySelector('.list'), msg = root.querySelector('.msg');
  if (notice) {
    const line = document.createElement('p'); line.className = 'notice'; line.setAttribute('role', 'alert'); line.textContent = notice;
    tabBar.before(line);
  }

  // Selected row and message box
  const helps = new Map();
  let picked = null;
  const drawHelp = () => {
    const help = picked ? helps.get(picked)() : '';
    if (typeof help === 'string') { msg.textContent = help; return; }
    const terms = document.createElement('dl'); terms.className = 'terms';
    for (const [term, text] of help) {
      const dt = document.createElement('dt'); dt.textContent = `${term}:`;
      const dd = document.createElement('dd'); dd.textContent = text;
      terms.append(dt, dd);
    }
    msg.replaceChildren(terms);
  };
  const pick = row => {
    picked?.classList.remove('on'); row.classList.add('on');
    picked = row;
    drawHelp();
  };

  const line = (page, label, help, control) => {
    const r = document.createElement('div'); r.className = 'row'; r.innerHTML = CURSOR;
    const name = document.createElement('span'); name.className = 'lab'; name.textContent = label;
    r.append(name, control ?? document.createElement('span'));
    helps.set(r, help);
    for (const type of ['pointerenter', 'click', 'focusin']) r.addEventListener(type, () => pick(r));
    page.append(r);
    return r;
  };

  const choices = (kind, list, value, label, change, { disabled = false, typed = null, bar = null } = {}) => {
    const ask = typed && ((current, done) => openNumberPad({
      parent: card, title: label, range: typed.range, format: typed.label, text: current === null ? '' : String(current), digits: typed.digits,
      accepts: text => text !== '' && typed.valid(Number(text)), words: { ok: t('settings.padOk'), cancel: t('settings.padCancel'), delete: t('settings.padDelete') },
      onConfirm: text => done(Number(text)), onCancel: () => done(null),
    }));
    const c = kind === 'switch' ? switchControl({ value, label, change, words: { on: t('settings.on'), off: t('settings.off') } })
      : kind === 'stepper' ? stepperControl({ list, value, label, change, words: { prev: t('settings.prev'), next: t('settings.next') }, typed: typed && { unset: typed.unset, label: typed.label, ask } })
        : kind === 'bar' ? stepBarControl({ ...bar, value, label, change, words: { prev: t('settings.prev'), next: t('settings.next') } })
          : segmentControl({ list, value, label, change });
    c.disable(disabled);
    return c;
  };
  const button = (label, press) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = label; b.onclick = press; return b;
  };
  const commit = next => { current = next; Promise.resolve(onChange(current)).catch(console.error); drawUnder(); };

  const values = () => current;

  const under = [];
  function drawUnder() {
    for (const { r, group, row } of under) {
      const usable = row.needs(values());
      r.classList.toggle('off', !usable);
      if (row.grey !== undefined) group.set(usable ? rowValue(row, current) : row.grey);
      group.disable(!usable);
    }
  }

  const pic = document.createElement('div'); pic.className = 'pic';
  const preview = document.createElement('span'); preview.className = 'preview';
  const fileInput = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
  const failLine = document.createElement('p'); failLine.className = 'fail'; failLine.setAttribute('role', 'alert'); failLine.hidden = true;
  let image = picture, busy = false;

  const setPicture = async next => {
    busy = true; failLine.hidden = true; drawPicture();
    try { await onPicture(next); image = next; } catch (error) {
      console.warn('[poke-battle] 내 그림을 저장하지 못함', error);
      failLine.textContent = failureText(next ? WHAT.picture : WHAT.pictureRemove, error, lang); failLine.hidden = false;
    } finally { busy = false; drawPicture(); }
  };
  const uploadButton = button(t('settings.upload'), () => fileInput.click());
  const changeButton = button(t('settings.change'), () => fileInput.click());
  const removeButton = button(t('settings.remove'), () => setPicture(null));
  fileInput.onchange = async () => {
    const [file] = fileInput.files; fileInput.value = '';
    if (!file) return;
    let next;
    try { next = await shrinkPicture(file); } catch (error) {
      console.warn('[poke-battle] 고른 파일을 그림으로 읽지 못함', error);
      failLine.textContent = failureText(WHAT.picture, 'notPicture', lang); failLine.hidden = false;
      return;
    }
    await setPicture(next);
  };
  const picButtons = document.createElement('div'); picButtons.className = 'btns';
  picButtons.append(uploadButton, changeButton, removeButton);
  pic.append(preview, picButtons, fileInput, failLine);
  function drawPicture() {
    const locked = pictureLocked(lookOf(current, persona));
    pic.classList.toggle('locked', locked);
    pic.setAttribute('aria-disabled', String(locked));
    uploadButton.disabled = locked || busy || !!image;
    changeButton.disabled = removeButton.disabled = locked || busy || !image;
    if (image && preview.firstChild?.src !== image) preview.replaceChildren(Object.assign(document.createElement('img'), { src: image, alt: t('settings.myPictureAlt') }));
    else if (!image) preview.replaceChildren();
  }

  const enabledNow = () => !!bot?.name && botEnabled(current, bot.name);
  const botSub = !bot ? ''
    : `${bot.name || t('settings.noNameBot')}${autoBot(bot.name) ? ` · ${t('settings.autoBot')}` : ''}${bot.compat ? `\n${bot.compat}\n${t('settings.compatHint')}` : ''}`;
  let botChoices = null;
  const botHelp = text => () => text;
  const names = document.createElement('div'); names.className = 'names';
  const form = document.createElement('div'); form.className = 'add';
  const input = document.createElement('input');
  Object.assign(input, { type: 'text', placeholder: t('settings.botName'), maxLength: BOT_NAME_MAX });
  input.setAttribute('aria-label', t('settings.botNameToAdd'));
  /** Name list changed -> report it */
  const changeBots = next => {
    current = normalizeSettings(next);
    Promise.resolve(onChange(current)).catch(console.error);
    drawBots();
    drawImports();
    drawSlots();
    drawBattles();
    drawGame();
  };
  const chip = (name, off) => {
    const c = document.createElement('span'); c.className = `chip${off ? ' off' : ''}`;
    if (off) { const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = t('settings.offTag'); c.append(tag); }
    const label = document.createElement('span'); label.textContent = name;
    const remove = document.createElement('button'); remove.type = 'button';
    remove.innerHTML = crossIcon(3);
    const what = t(off ? 'settings.botOn' : 'settings.botRemove', { name });
    remove.setAttribute('aria-label', what); remove.title = what;
    remove.onclick = () => changeBots(off ? { ...current, botsOff: current.botsOff.filter(n => n !== name) } : { ...current, bots: current.bots.filter(n => n !== name) });
    c.append(label, remove);
    return c;
  };
  function drawBots() {
    names.replaceChildren(...current.bots.map(n => chip(n, false)), ...current.botsOff.map(n => chip(n, true)));
    names.hidden = !names.childElementCount;
    botChoices?.set(enabledNow());
  }
  const addName = () => {
    const name = input.value.trim();
    if (!name) return;
    input.value = '';
    changeBots({ ...current, bots: [...current.bots, name], botsOff: current.botsOff.filter(n => botKey(n) !== botKey(name)) });
  };
  form.append(input, button(t('settings.add'), addName));
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addName(); } });

  let pastImports = imports, importBusy = false, asking = null, histOpen = false; // asking = the open "cancel?" box (askCancel)
  const importButton = button(t('settings.importOpen'), async () => {
    importBusy = true; importFail.hidden = true; drawImports();
    try { await onImport(); } catch (error) {
      console.warn('[poke-battle] 가져오기 화면을 열지 못함', error);
      importFail.textContent = failureText(WHAT.importOpen, error, lang); importFail.hidden = false;
    } finally { importBusy = false; drawImports(); }
  });
  const hist = document.createElement('div'); hist.className = 'hist';
  const histOpenButton = document.createElement('button'); histOpenButton.type = 'button'; histOpenButton.className = 'hist-open'; histOpenButton.textContent = t('settings.histOpen');
  histOpenButton.onclick = () => { histOpen = !histOpen; drawImports(); };
  const histList = document.createElement('div'); histList.className = 'hist-list';
  hist.append(histOpenButton, histList);
  const importFail = document.createElement('p'); importFail.className = 'import-fail'; importFail.setAttribute('role', 'alert'); importFail.hidden = true;
  const cancelPast = async id => {
    importBusy = true; closeAsk(); importFail.hidden = true; drawImports();
    try { pastImports = await onCancelImport(id); } catch (error) {
      console.warn('[poke-battle] 가져오기를 취소하지 못함', error);
      importFail.textContent = failureText(WHAT.importCancel, error, lang); importFail.hidden = false;
    } finally { importBusy = false; drawImports(); drawHelp(); }
  };

  function askCancel(imp) {
    closeAsk();
    const yes = button(t('import.yes'), () => cancelPast(imp.id)); yes.classList.add('yes');
    const no = button(t('import.no'), closeAsk); no.classList.add('no');
    const question = document.createElement('p'); question.append(`${t('settings.histAsk')}\n`);
    const what = document.createElement('small'); what.textContent = importSummary(imp, lang); question.append(what);
    const buttons = document.createElement('div'); buttons.className = 'btns'; buttons.append(yes, no);
    const box = document.createElement('div'); box.className = 'box'; box.append(question, buttons);
    asking = document.createElement('div'); asking.className = 'ask'; asking.setAttribute('role', 'alertdialog'); asking.setAttribute('aria-label', t('settings.histAsk'));
    asking.append(box);
    asking.addEventListener('pointerdown', e => { if (e.target === asking) closeAsk(); });
    card.append(asking);
    no.focus?.();
  }
  function closeAsk() { asking?.remove(); asking = null; }

  function drawHistory(list) {
    histList.replaceChildren(...[...list].reverse().map((imp, n) => {
      const r = document.createElement('div'); r.className = 'hist-row';
      const what = document.createElement('span'); what.className = 'hist-what'; what.textContent = importSummary(imp, lang);
      r.append(what);
      if (n === 0) {
        const x = document.createElement('button'); x.type = 'button'; x.className = 'hist-x'; x.innerHTML = crossIcon(3); x.disabled = importBusy;
        x.setAttribute('aria-label', t('settings.histCancel')); x.title = t('settings.histCancel');
        x.onclick = () => askCancel(imp);
        r.append(x);
      }
      return r;
    }));
  }
  function drawImports() {
    importButton.disabled = importBusy || !enabledNow();
    importRow?.classList.toggle('off', !enabledNow());
    const list = pastImports?.list ?? [];
    hist.hidden = !list.length;
    histOpenButton.setAttribute('aria-expanded', String(histOpen));
    histList.hidden = !histOpen;
    drawHistory(histOpen ? list : []);
  }

  let slotsBusy = false, slotsRow = null;
  const slotsFail = document.createElement('p'); slotsFail.className = 'import-fail'; slotsFail.setAttribute('role', 'alert'); slotsFail.hidden = true;
  const openSlots = mode => async () => {
    slotsBusy = true; slotsFail.hidden = true; drawSlots();
    try { await onSlots(mode); } catch (error) {
      console.warn('[poke-battle] 저장 슬롯 창을 열지 못함', error);
      slotsFail.textContent = failureText(WHAT.screen, error, lang); slotsFail.hidden = false;
    } finally { slotsBusy = false; drawSlots(); }
  };
  const slotSave = button(t('settings.slotSave'), openSlots('save')), slotLoad = button(t('settings.slotLoad'), openSlots('load'));
  slotSave.classList.add('slot-save'); slotLoad.classList.add('slot-load');
  const slotButtons = document.createElement('span'); slotButtons.className = 'voice-btns'; slotButtons.append(slotSave, slotLoad);
  function drawSlots() {
    slotSave.disabled = slotLoad.disabled = slotsBusy || !enabledNow();
    slotsRow?.classList.toggle('off', !enabledNow());
  }

  const importHelp = row => () => (bot && enabledNow() && isUnreadable(pastImports?.status) ? `${row.help}\n${unreadableLine(lang)}` : row.help);
  let importRow = null;

  function chatSwitch({ record, shown, onSwitch, warn }) {
    let now = record, busy = false, control = null, row = null;
    const fail = document.createElement('p'); fail.className = 'import-fail'; fail.setAttribute('role', 'alert'); fail.hidden = true;
    const usable = () => !!now && enabledNow() && !isUnreadable(now.status);
    function draw() {
      if (!control) return;
      control.set(shown(now));
      control.disable(busy || !usable());
      row.classList.toggle('off', !usable());
    }
    const pick = async value => {
      busy = true; fail.hidden = true; draw();
      try { now = await onSwitch(value); } catch (error) {
        console.warn(warn, error);
        fail.textContent = failureText(WHAT.botSetting, error, lang); fail.hidden = false;
      } finally { busy = false; draw(); }
    };
    const help = r => () => (bot && isUnreadable(now?.status) ? `${r.help}\n${unreadableLine(lang)}` : r.help);
    const mount = (page, r) => {
      control = choices(r.control, r.options, shown(now), r.label, pick);
      row = line(page, r.label, help(r), control.el);
      row.append(fail);
    };
    return { draw, mount };
  }
  const battlesSwitch = chatSwitch({ record: battlesOff, shown: record => record?.off !== true, onSwitch: on => onBattlesOff(!on), warn: '[poke-battle] 배틀 사용을 바꾸지 못함' });

  const gameSwitch = chatSwitch({ record: gameWorld, shown: record => record?.value ?? DEFAULT_GAME_WORLD, onSwitch: onGameWorld,
    warn: '[poke-battle] 포켓몬이 있는 곳을 바꾸지 못함' });
  const drawBattles = battlesSwitch.draw, drawGame = gameSwitch.draw;

  let chatNow = chatRules, chatBusy = false, detailsOpen = false;
  const chatFail = document.createElement('p'); chatFail.className = 'import-fail'; chatFail.setAttribute('role', 'alert'); chatFail.hidden = true;
  const chatUsable = () => !!chatNow?.values && !isUnreadable(chatNow.status);

  const chatKind = () => ({ levels: chatNow?.levels ?? LEVEL_IDS, strength: chatNow?.strength ?? true });
  const chatValues = () => ({ ...(chatUsable() ? { battleRule: chatNow.battleRule, ...chatNow.values } : { ...current.chatStart }), ...chatKind() });
  const chatDraws = [], detailRows = [];
  let detailsRow = null;
  const pickChat = async (patch, r) => {
    chatBusy = true; chatFail.hidden = true; r.append(chatFail); drawChat();
    try {
      chatNow = await onChatRules(patch) ?? chatNow;
      commit(normalizeSettings({ ...current, chatStart: { ...current.chatStart, ...patch } }));
    } catch (error) {
      console.warn('[poke-battle] 이 채팅의 규칙을 바꾸지 못함', error);
      chatFail.textContent = failureText(WHAT.botSetting, error, lang); chatFail.hidden = false;
    } finally { chatBusy = false; drawChat(); drawHelp(); }
  };
  function drawChat() {
    for (const draw of chatDraws) draw();

    for (const r of [detailsRow, ...detailRows.slice(0, -1)]) r?.classList.toggle('joined', detailsOpen);
  }
  const chatHelp = row => () => {
    const help = row.helpOf ? row.helpOf(chatValues()) : row.help;
    return bot && isUnreadable(chatNow?.status) ? [help, unreadableLine(lang)].filter(Boolean).join('\n') : help;
  };

  function chatControl(row, rowOf) {
    const label = row.label;
    if (row.control === 'preset') {
      const seg = segmentControl({ list: row.options, value: presetOf(chatValues()), label, change: id => {
        if (id === 'custom') drawChat();
        else pickChat({ ...PRESETS[id] }, rowOf());
      } });
      seg.el.classList.add('bar');
      const custom = [...seg.el.children].find(b => b.dataset.id === 'custom');
      custom.classList.add('custom'); custom.setAttribute('aria-disabled', 'true');
      return { el: seg.el, set: () => seg.set(presetOf(chatValues())), disable: seg.disable };
    }
    if (row.control === 'gen') {

      const gen = genSegmentControl({ list: row.options, gens: GENS, value: chatValues().battleRule, start: GENS.at(-1), label, change: value => pickChat({ battleRule: value }, rowOf()),
        words: { up: t('settings.battleRule.up'), down: t('settings.battleRule.down'), gen: n => t('settings.battleRule.gen', { gen: n }) } });
      return { el: gen.el, set: () => gen.set(chatValues().battleRule), disable: gen.disable };
    }
    if (row.control === 'fold') {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'btn fold';
      const word = document.createElement('span'); b.append(word, document.createElement('i'));
      b.onclick = () => { detailsOpen = !detailsOpen; drawChat(); };
      return { el: b, set: () => { word.textContent = t(detailsOpen ? 'settings.details.close' : 'settings.details.open'); b.setAttribute('aria-expanded', String(detailsOpen)); },
        disable: off => { b.disabled = off; } };
    }

    const shown = row.choicesOf ? new Set(row.choicesOf(chatValues())) : null;
    const list = shown ? row.options.filter(([id]) => shown.has(id)) : row.options;
    const c = choices(row.control, list, rowValue(row, chatValues()), label, id => pickChat(rowPatch(row, id), rowOf()), { typed: row.typed });
    return { el: c.el, set: () => c.set(rowValue(row, chatValues())), disable: c.disable, ...(list.length ? {} : { hidden: true }) };
  }

  let packs = voicePacks ?? [], voiceBusy = false;
  const voiceInput = Object.assign(document.createElement('input'), { type: 'file', accept: '.zip,application/zip,application/x-zip-compressed', multiple: true, hidden: true });
  const voiceLoad = button(t('settings.voicePackLoad'), () => voiceInput.click()); voiceLoad.classList.add('load');
  const voiceList = document.createElement('ul'); voiceList.className = 'packs';

  const voiceCopy = button(t('settings.cryPackCopy'), () => copyLink());
  const voiceButtons = document.createElement('span'); voiceButtons.className = 'voice-btns'; voiceButtons.append(voiceCopy, voiceLoad);
  const copied = document.createElement('p'); copied.className = 'copied'; copied.setAttribute('role', 'status'); copied.hidden = true; copied.textContent = t('settings.cryPackCopied');
  const byHand = document.createElement('div'); byHand.className = 'by-hand'; byHand.hidden = true;
  const byHandField = Object.assign(document.createElement('input'), { type: 'text', readOnly: true, value: CRY_PACK_SOURCE });
  byHandField.setAttribute('aria-label', t('settings.cryPackCopy'));
  byHandField.addEventListener('focus', () => byHandField.select());
  byHand.append(t('settings.cryPackCopyHand'), byHandField);
  let copiedTimer = null;
  async function copyLink() {
    clearTimeout(copiedTimer); copied.hidden = true;
    let done = false;
    try { done = await copy(CRY_PACK_SOURCE); } catch { done = false; }
    byHand.hidden = done;
    if (done) { copied.hidden = false; copiedTimer = setTimeout(() => { copied.hidden = true; }, 2000); } else byHandField.select?.();
  }
  const voiceFails = document.createElement('div'); voiceFails.className = 'voice-fails'; voiceFails.setAttribute('role', 'alert'); voiceFails.hidden = true;
  const FAIL_LINES = { notPack: 'settings.voicePackNotPack', full: 'settings.voicePackFull', unsaved: 'settings.voicePackUnsaved' };
  const showVoiceFails = lines => {
    voiceFails.replaceChildren(...lines.map(text => Object.assign(document.createElement('p'), { textContent: text })));
    voiceFails.hidden = !lines.length;
  };

  const changeVoice = async run => {
    if (voiceBusy) return;
    voiceBusy = true; showVoiceFails([]); drawVoice();
    try { showVoiceFails(await run()); } catch (error) {
      console.warn('[poke-battle] 목소리 팩을 바꾸지 못함', error);
      showVoiceFails([failureText(WHAT.action, error, lang)]); // not expected: the store answers every failure itself
    } finally {
      const active = document.activeElement, lost = !active || !root.contains?.(active) || !!voiceList.contains?.(active);
      voiceBusy = false; drawVoice();
      if (lost && !root.querySelector('.page[hidden] .row.voice')) voiceLoad.focus();
    }
  };
  voiceInput.onchange = () => {
    const files = [...voiceInput.files]; voiceInput.value = '';
    if (!files.length) return;
    changeVoice(async () => {
      const { packs: next, results } = await onVoicePackAdd(files);
      packs = next ?? packs;
      return results.filter(result => result.why).map(({ name, why }) => t(FAIL_LINES[why] ?? FAIL_LINES.unsaved, { name }));
    });
  };
  const removeVoice = pack => changeVoice(async () => {
    const { packs: next, removed } = await onVoicePackRemove(pack.id);
    packs = next ?? packs.filter(other => other.id !== pack.id);
    return removed === false ? [t('settings.voicePackNotRemoved', { name: pack.name })] : [];
  });
  function drawVoice() {
    voiceList.replaceChildren(...packs.map(pack => {
      const item = document.createElement('li'); item.className = 'pack';

      const what = document.createElement('span'), meta = document.createElement('small');
      meta.textContent = [t('settings.voicePackCount', { count: pack.count }), ...(pack.saved === false ? [t('settings.voicePackTemp')] : [])].map(part => ` · ${part}`).join('');
      what.append(pack.name, meta);
      const remove = button(t('settings.remove'), () => removeVoice(pack));
      remove.setAttribute('aria-label', t('settings.voicePackRemove', { name: pack.name })); remove.disabled = voiceBusy;
      item.append(what, remove);
      return item;
    }));
    if (voiceBusy) {
      const item = document.createElement('li'); item.className = 'pack busy';
      const what = document.createElement('span'); what.textContent = t('settings.voicePackBusy'); item.append(what);
      voiceList.prepend(item);
    }
    voiceList.hidden = !voiceList.childElementCount;
    voiceLoad.disabled = voiceBusy;
  }

  // Tabs and pages
  const pages = new Map();
  for (const tab of SETTING_TABS(lang)) {
    const tabButton = document.createElement('button'); tabButton.type = 'button'; tabButton.className = 'tab'; tabButton.setAttribute('role', 'tab'); tabButton.dataset.tab = tab.id;
    tabButton.style.background = TAB_COLORS[tab.id];
    tabButton.innerHTML = TAB_ICONS[tab.id]; tabButton.append(tab.label);
    tabButton.onclick = () => showTab(tab.id);
    tabBar.append(tabButton);
    const page = document.createElement('div'); page.className = 'page'; page.setAttribute('role', 'tabpanel'); page.setAttribute('aria-label', tab.label);
    list.append(page); pages.set(tab.id, page);
    let groupNow = null;
    for (const row of tab.rows) {
      if (row.group && row.group !== groupNow) {
        const heading = document.createElement('div'); heading.className = GROUP_LINES.has(row.group) ? 'group line' : 'group';
        heading.textContent = SETTING_GROUPS(lang)[row.group];
        page.append(heading);
      }
      groupNow = row.group ?? null;
      if (row.chat) {
        let r = null;
        const control = chatControl(row, () => r);
        r = line(page, row.label, chatHelp(row), control.el);
        if (control.hidden) r.hidden = true;
        if (row.control === 'preset') r.classList.add('preset');
        if (row.control === 'fold') detailsRow = r;
        if (row.under) { r.classList.add('sub'); detailRows.push(r); }
        chatDraws.push(() => {
          control.set();
          control.disable((row.control !== 'fold' && chatBusy) || !chatUsable());
          r.classList.toggle('off', !chatUsable());
          if (row.under) r.hidden = !detailsOpen;
        });
      } else if (row.key === 'bot') {
        botChoices = choices(row.control, row.options, enabledNow(), row.label, on => changeBots(setBotEnabled(current, bot.name, on)), { disabled: !bot?.name });
        line(page, row.label, botHelp(botSub), botChoices.el).classList.toggle('off', !bot?.name);
      } else if (row.key === 'bots') {
        line(page, row.label, botHelp(row.help)).append(form, names);
      } else if (row.key === 'battlesOff') {
        battlesSwitch.mount(page, row);
      } else if (row.key === 'gameWorld') {
        gameSwitch.mount(page, row);
      } else if (row.key === 'voicePack') {
        const r = line(page, row.label, () => row.help, voiceButtons);
        r.classList.add('voice');
        r.append(voiceInput, copied, byHand, voiceList, voiceFails);
      } else if (row.key === 'import') {
        importRow = line(page, row.label, importHelp(row), importButton);
        importRow.append(hist, importFail);
      } else if (row.key === 'slots') {
        slotsRow = line(page, row.label, () => row.help, slotButtons);
        slotsRow.append(slotsFail);
      } else if (row.key === 'persona') {
        line(page, t('settings.personaOf', { label: row.label, name: persona ?? t('settings.unknown') }), () => row.help).classList.toggle('off', !persona);
      } else if (row.look) {
        const r = line(page, row.label, () => row.help, choices(row.control, row.options, rowValue(row, shownLook(current, persona)), row.label, id => {
          commit(setLook(current, persona, rowPatch(row, id)));
          if (row.key === 'myPicture') drawPicture();
        }, { disabled: !persona }).el);
        r.classList.toggle('off', !persona);
        if (row.key === 'myPicture') r.append(pic);
      } else {
        const group = choices(row.control, row.options, rowValue(row, current, inUse), row.label, async id => {
          if (row.permission && id === true && rowValue(row, current) !== true && !(await onPermission(row.permission))) {
            group.set(rowValue(row, current));
            return;
          }
          commit(normalizeSettings({ ...current, ...rowPatch(row, id) }));
        }, { typed: row.typed, bar: row.bar });
        const above = page.children[page.children.length - 1];
        const r = line(page, row.label, () => row.help, group.el);
        if (row.needs && !row.group) {
          above?.classList.add('joined');
          r.classList.add('sub');
        }
        if (row.needs) under.push({ r, group, row });
      }
    }
  }
  function showTab(id) {
    for (const tabButton of tabBar.children) tabButton.setAttribute('aria-selected', String(tabButton.dataset.tab === id));
    for (const [key, page] of pages) page.hidden = key !== id;
    list.scrollTop = 0;
    pick(pages.get(id).querySelector('.row'));
  }
  drawPicture();
  drawVoice();
  drawBots();
  drawImports();
  drawSlots();
  drawBattles();
  drawGame();
  drawChat();
  drawUnder();
  showTab(SETTING_TABS(lang)[0].id);

  let closed = false;
  const close = async () => { if (closed) return; closed = true; popBack(); try { await onClose(); } finally { root.remove(); } };

  const back = () => { if (asking) closeAsk(); else close(); };
  const popBack = pushBack(root, back);
  root.querySelector('.hd .x').onclick = close;
  root.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); back(); } });
  root.addEventListener('pointerdown', e => { if (e.target === root) close(); }); // pressing outside the card closes
  root.querySelector('.hd .x').focus();
  return { close, get settings() { return current; }, setImports(next) { pastImports = next; closeAsk(); drawImports(); drawHelp(); } };
}

export function mountPreparing({ parent = document.body, lang }) {
  const preparing = mountLoading(parent, { page: true, lang });
  preparing.element.style.zIndex = SETTINGS_Z; // settings window layer (visible even when opened over another screen)
  return preparing;
}
