import { readStored, isRecord, isUnreadable } from './stored.mjs';
import { failed } from './failure.mjs';
import { anchorAtEnd } from './anchor.mjs';
import { settingsAt, changedValuesAt, ruleValues, madeBy, changePlace, recordSettingChange } from './setting-changes.mjs';
import { withChatRules, chatStartOf, readChatRules, recordChatRules, legacyChatRules, CHAT_ROW_KEYS, EXP_SHARE_IDS, LEARN_MOVES_IDS } from './chat-rules.mjs';
import { worldAt } from './compat-world.mjs';
import { sceneAt } from './scene.mjs';
import { regionGames, MACHINE_STANDARDS } from './machine-standards.mjs';
import { DEFAULT_RULE, DEFAULT_GEN, GENS, isGen, ruleFormat } from '../engine/rules.mjs';
import { ERA_GIMMICK_MODES, DEFAULT_ERA_GIMMICKS } from '../engine/era-gimmicks.mjs';
import { hasOneSpecial } from '../engine/mon.mjs';
import { ABILITIES_FROM } from '../engine/era.mjs';

export const BATTLE_RULE_VAR = '$pkb_battle_rule';

export const BATTLE_RULES = Object.freeze(['mainline', 'champions', 'auto', ...GENS]);
const isBattleRule = value => BATTLE_RULES.includes(value);

export const genRuleOn = value => value === 'auto' || isGen(value);

export const numbersRule = value => (value === 'champions' ? 'champions' : DEFAULT_RULE);

export const GEN_OPTIONS = Object.freeze({
  eraGimmicks: Object.freeze({ ids: ERA_GIMMICK_MODES, none: DEFAULT_ERA_GIMMICKS, grey: 'enable' }), // the engine's ids (engine/era-gimmicks.mjs - G1b)
  expShare: Object.freeze({ ids: EXP_SHARE_IDS, none: 'always', grey: 'always' }),
  learnMoves: Object.freeze({ ids: LEARN_MOVES_IDS, none: 'base', grey: 'base' }),
  gameShop: Object.freeze({ ids: Object.freeze([false, true]), none: false, grey: false }),
});

export const rowsApart = (value, rules) => !!rules?.gimmickRows011 && value !== 'mainline';

export const genOption = (name, value, setting, rows = false) => (rows || genRuleOn(value) ? (GEN_OPTIONS[name].ids.includes(setting) ? setting : GEN_OPTIONS[name].none) : GEN_OPTIONS[name].grey);

export const evolveGenOf = ctx => (ruleValues(ctx).genEvolve010 && Number.isInteger(ctx?.formGen) ? ctx.formGen : null);

export const oneSpecialAt = ctx => !!ruleValues(ctx).genStats010 && hasOneSpecial(ctx?.formGen);

export const expShareHeldIn = gen => Number.isInteger(gen) && gen >= 2 && gen <= 5;

const OPTION_NAMES = Object.freeze(['learnMoves', 'gameShop']);
const optionValid = (name, value) => GEN_OPTIONS[name].ids.includes(value);
const optionsOf = settings => Object.fromEntries(OPTION_NAMES.map(name => [name, optionValid(name, settings?.[name]) ? settings[name] : GEN_OPTIONS[name].none]));

const optionValuesShape = values => isRecord(values) && Object.entries(values).every(([name, value]) => OPTION_NAMES.includes(name) && optionValid(name, value));
const changeShape = change => isRecord(change) && typeof change.time === 'number' && (change.at === null || isRecord(change.at)) && isBattleRule(change.value);
const optionChangeShape = change => isRecord(change) && typeof change.time === 'number' && isRecord(change.at) && optionValuesShape(change.before);
const optionsShape = options => isRecord(options) && Array.isArray(options.changes) && options.changes.every(optionChangeShape)
  && (options.values === undefined || optionValuesShape(options.values));

export function readBattleRule(chat) {
  const { status, value } = readStored(chat?.scriptstate?.[BATTLE_RULE_VAR], {
    shape: v => Array.isArray(v.changes) && v.changes.every(changeShape) && (v.options === undefined || optionsShape(v.options)),
  });
  if (isUnreadable(status)) return { status, changes: [], options: null };
  return { status, changes: value?.changes ?? [], options: { values: optionsOf(value?.options?.values), changes: value?.options?.changes ?? [], stored: value?.options !== undefined } };
}
const writeRecord = (chat, changes, options) => {
  const stored = Object.fromEntries(OPTION_NAMES.filter(name => options.values[name] !== GEN_OPTIONS[name].none).map(name => [name, options.values[name]]));
  const kept = options.changes.length || Object.keys(stored).length || options.stored ? { options: { ...(Object.keys(stored).length ? { values: stored } : {}), changes: options.changes } } : {};
  chat.scriptstate ??= {};
  chat.scriptstate[BATTLE_RULE_VAR] = JSON.stringify({ v: 1, changes, ...kept });
};

export function battleRuleAt(chat, settings) {
  const messages = chat?.message ?? [];
  const { changes } = readBattleRule(chat);
  const settingsOf = settingsAt(chat, settings);
  if (!changes.length) return (i, time) => settingsOf(i, time).rule;
  const places = changes.map(change => changePlace(messages, change));
  for (let k = places.length - 2; k >= 0; k--) places[k] = Math.min(places[k], places[k + 1]);

  return (i, time) => {
    const timed = typeof time === 'number' && !!settingsOf(i, time).editedImports;
    let k = places.length - 1;

    const start = changes[0].at === null && changes[0].start !== false;
    while (k >= 0 && !madeBy(places[k], k === 0 && start ? 0 : changes[k].time, i, time, timed)) k--;
    return k < 0 ? settingsOf(i, time).rule : changes[k].value;
  };
}

export const regionGen = region => {
  const [first] = regionGames(region);
  return first ? MACHINE_STANDARDS[first].gen : null;
};

const startGenOf = world => (world?.anime === 'journeys' ? 8 : isGen(world?.startRegion) ? world.startRegion : null);

function autoAt(chat, next = null) {
  const messages = chat?.message ?? [];
  const world = worldAt(chat);
  const seen = [];
  let first = null, top = null;

  const scene = sceneAt(chat);
  messages.forEach((message, i) => {
    const gen = message?.role === 'char' ? regionGen(scene.in(i)?.region) : null;
    if (gen) { first ??= gen; top = Math.max(top ?? gen, gen); }
    seen[i] = { first, top };
  });
  return (i, time, timed) => {
    const upto = seen[Math.min(i, messages.length - 1)] ?? { first: null, top: null };
    const begun = startGenOf(world(i, time, timed)) ?? upto.first;
    const start = begun ?? DEFAULT_GEN, top = Math.max(start, upto.top ?? start);
    return { gen: i >= messages.length ? Math.max(top, regionGen(next?.region) ?? top) : top, known: begun !== null };
  };
}

export function autoGenAt(chat, next = null) {
  const at = autoAt(chat, next);
  return i => at(i).gen;
}

const genOf = (value, i, auto, time, timed) => (isGen(value) ? value : value === 'auto' ? auto()(i, time, timed).gen : null);

export const abilityEraOf = ctx => (ctx?.autoGuess ? null : (ctx?.formGen ?? DEFAULT_GEN) >= ABILITIES_FROM);

export function chatRowsAt(chat) {
  const { values, changes } = readChatRules(chat);
  if (!values) return () => null;
  return changedValuesAt(chat?.message ?? [], changes, values);
}

export function foldCtxAt(chat, ctx, { next = null } = {}) {
  const settingsOf = settingsAt(chat, ctx);
  const ruleAt = battleRuleAt(chat, ctx);
  const optionAt = optionsAt(chat, ctx);
  const worldOf = worldAt(chat);

  const rowsAt = chatRowsAt(chat);
  let auto = null;
  const autoOf = () => (auto ??= autoAt(chat, next));

  return (i, time) => {
    const settled = settingsOf(i, time), timed = typeof time === 'number' && !!settled.editedImports;
    const value = ruleAt(i, time), gen = genOf(value, i, autoOf, time, timed), options = optionAt(i, time, timed), chatRows = rowsAt(i, time, timed), rows = chatRows !== null && rowsApart(value, settled);
    const learnFrom = genOption('learnMoves', value, options.learnMoves, rows), gameShopOn = genOption('gameShop', value, options.gameShop, rows);
    const at = { ...ctx, ...settled, rule: numbersRule(value), battleRule: value, world: worldOf(i, time, timed), ...(gen ? { formGen: gen } : {}), ...(chatRows ? { chatRows } : {}),
      ...(rows ? { myGimmicks: chatRows.myGimmicks } : {}) };
    if (learnFrom === GEN_OPTIONS.learnMoves.none) delete at.learnFrom; else at.learnFrom = learnFrom;
    if (gameShopOn) at.gameShopOn = true; else delete at.gameShopOn;
    if (value === 'auto' && !autoOf()(i, time, timed).known) at.autoGuess = true; else delete at.autoGuess;
    return at;
  };
}

export const chatNowCtx = (chat, ctx) => foldCtxAt(chat, ctx)((chat?.message ?? []).length);

export function ranCtx(chat, ctx, spec) {
  const { formGen: _now, ...rest } = ctx ?? {};
  const n = (chat?.message ?? []).length;
  return { ...rest, world: worldAt(chat)(n), battleRule: spec?.battleRule ?? battleRuleAt(chat, ctx)(n), ...(Number.isInteger(spec?.formGen) ? { formGen: spec.formGen } : {}) };
}

export function battleRuleNow(chat, settings) {
  const n = (chat?.message ?? []).length;
  const value = battleRuleAt(chat, settings)(n);
  const gen = genOf(value, n, () => autoAt(chat));
  return { value, gen, format: ruleFormat(value, gen) };
}

export function recordBattleRule(chat, value, settings, { now = Date.now() } = {}) {
  if (!isBattleRule(value)) throw new Error(`No battle rule ${value}`);
  const { status, changes, options } = readBattleRule(chat);
  if (isUnreadable(status)) throw failed('unreadable');
  const messages = chat?.message ?? [];
  if (battleRuleAt(chat, settings)(messages.length) === value) return false;

  writeRecord(chat, [...changes, { time: now, at: messages.length ? anchorAtEnd(messages) : null, value, ...(messages.length ? {} : { start: false }) }], options);
  return true;
}

export function chatSettings(chat, settings) {
  const { changes } = readBattleRule(chat);
  const own = withChatRules(chat, settings);
  return changes.length ? { ...own, rule: numbersRule(changes.at(-1).value) } : own;
}

const chatIsNew = chat => !(chat?.message ?? []).some(message => message?.role === 'char');

const isNewChat = (chat, changes) => !changes.length && chatIsNew(chat);

const startRule = settings => chatStartOf(settings).battleRule;

export function newChatStart(chat, settings) {
  const { status, changes } = readBattleRule(chat);
  const last = startRule(settings);
  return !isUnreadable(status) && isBattleRule(last) && isNewChat(chat, changes) && battleRuleAt(chat, settings)(Infinity) !== last;
}

export function recordNewChatStart(chat, settings, { now = Date.now() } = {}) {
  if (!newChatStart(chat, settings)) return false;
  const { options } = readBattleRule(chat);

  writeRecord(chat, [{ time: 0, at: null, value: startRule(settings) }], options);
  return true;
}

const optionsBehindOf = (values, settings) => {
  const now = optionsOf(settings);
  return Object.fromEntries(OPTION_NAMES.filter(name => values[name] !== now[name]).map(name => [name, values[name]]));
};

export function optionsBehind(chat, settings) {
  const { options } = readBattleRule(chat);

  return options !== null && (Object.keys(optionsBehindOf(options.values, withChatRules(chat, settings))).length > 0 || (!options.stored && !(chat?.message ?? []).length));
}

export function recordOptions(chat, settings, { now = Date.now() } = {}) {
  const { status, changes, options } = readBattleRule(chat);
  if (isUnreadable(status)) throw failed('unreadable');
  const own = withChatRules(chat, settings);
  const before = optionsBehindOf(options.values, own), messages = chat?.message ?? [];
  if (!Object.keys(before).length && (options.stored || messages.length)) return false;

  const change = messages.length || options.stored;
  writeRecord(chat, changes, { values: optionsOf(own), stored: true,
    changes: [...options.changes, ...(change && Object.keys(before).length ? [{ time: now, at: anchorAtEnd(messages), before }] : [])] });
  return true;
}

export function optionsAt(chat, settings) {
  const messages = chat?.message ?? [];
  const own = withChatRules(chat, settings);
  const now = optionsOf(own);
  const { options } = readBattleRule(chat);
  if (!options) return () => ({ ...now });
  const behind = messages.length || options.stored ? optionsBehindOf(options.values, own) : {};

  const changes = Object.keys(behind).length ? [...options.changes, { time: Infinity, at: anchorAtEnd(messages), before: behind }] : options.changes;
  return changedValuesAt(messages, changes, now);
}

export function chatRulesNow(chat, settings) {
  const own = readChatRules(chat), rule = readBattleRule(chat);
  const status = isUnreadable(rule.status) ? rule.status : own.status;
  if (isUnreadable(rule.status) || isUnreadable(own.status)) return { status, battleRule: null, values: null };
  const value = battleRuleNow(chat, settings).value;
  const start = chatIsNew(chat) ? chatStartOf(settings) : null;
  const legacy = legacyChatRules(settings, value);
  const values = own.values ?? (start ? Object.fromEntries(CHAT_ROW_KEYS.map(key => [key, start[key]])) : legacy.values);
  return { status, battleRule: value === 'mainline' ? legacy.battleRule : value, values };
}

export function chatRulesDue(chat, settings) {
  const own = readChatRules(chat), rule = readBattleRule(chat);
  if (isUnreadable(own.status) || isUnreadable(rule.status)) return false;
  return own.status === 'none' || battleRuleNow(chat, settings).value === 'mainline';
}

export function recordChatRulesStart(chat, settings, { now = Date.now() } = {}) {
  if (!chatRulesDue(chat, settings)) return false;
  const { values } = chatRulesNow(chat, settings);
  let wrote = recordChatRules(chat, {}, values);
  if (battleRuleNow(chat, settings).value === 'mainline') wrote = recordBattleRule(chat, legacyChatRules(settings, 'mainline').battleRule, settings, { now }) || wrote;
  return wrote;
}

export function writeChatRules(chat, { battleRule, rows = {} }, settings, { now } = {}) {
  const at = now === undefined ? {} : { now };
  const settled = () => [recordSettingChange(chat, chatSettings(chat, settings), at), recordOptions(chat, settings, at)].some(Boolean);
  const begun = recordNewChatStart(chat, settings, at);
  const started = recordChatRulesStart(chat, settings, at);
  const first = settled();
  const ruled = battleRule !== undefined && recordBattleRule(chat, battleRule, settings, at);
  const rowed = Object.keys(rows).length > 0 && recordChatRules(chat, rows, chatRulesNow(chat, settings).values, now === undefined ? {} : { time: now });
  const kept = settled();
  return { begun, started, first, ruled, rowed, kept };
}
