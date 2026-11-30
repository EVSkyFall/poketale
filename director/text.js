import { teamOf } from './read.js';
import ko from './text-ko.json' with { type: 'json' };
import en from './text-en.json' with { type: 'json' };
import { checkLang, DEFAULT_LANG, LANGS } from './lang.js';
import { ownTemplate } from './own-text.js';

const RULES = { ko: { particles: true, affix: true }, en: { particles: false, affix: true } };
const BASE = { ko, en };

const pairs = [['은', '는'], ['이', '가'], ['을', '를'], ['으로', '로'], ['과', '와'], ['이랑', '랑']];

const LETTER_FINAL = { L: 'l', R: 'l', M: true, N: true };

export function postposition(word, particle) {
  const pair = pairs.find(p => p.includes(particle));
  if (!pair) throw new Error(`Unknown particle: ${particle}`);
  const plain = word.replace(/\([^()]*\)/g, '');
  const code = plain.charCodeAt(plain.length - 1);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const final = (code - 0xac00) % 28;
    return pair[final && !(pair[0] === '으로' && final === 8) ? 0 : 1];
  }
  // The upstream processor also recognises numeric endings and kana.
  const last = plain.at(-1);
  if (/\d/.test(last || '')) {
    let final = '13678'.includes(last);
    if (last === '0') {
      const zeros = /0+$/.exec(plain.replaceAll(',', ''))?.[0].length || 0;
      final = plain.includes('.') || !([12, 20, 24, 32, 44].includes(zeros) || zeros >= 52);
    }
    return pair[final ? 0 : 1];
  }

  const letters = /(?:^|[^A-Za-z])([A-Z]{1,3})$/.exec(plain)?.[1];
  if (letters) {
    const final = LETTER_FINAL[letters.at(-1)];
    return pair[final && !(pair[0] === '으로' && final === 'l') ? 0 : 1];
  }
  if (/[っんッンﾝ]/u.test(last || '')) return pair[0];
  if (/[\u3041-\u309f\u30a0-\u30fa\u31f0-\u31ff\uff66-\uff9c]/u.test(last || '')) return pair[1];
  return particle;
}

export function interpolate(template, values = {}, lang = DEFAULT_LANG) {
  const expanded = template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (values[key] === undefined) throw new Error(`Missing text value: ${key}`);
    return String(values[key]);
  });
  if (!RULES[checkLang(lang)].particles) return expanded;
  let previous = 0;
  return expanded.replace(/\[\[(은|는|이|가|을|를|으로|로|과|와|이랑|랑)\]\]/g, (match, particle, offset) => {
    const result = postposition(expanded.slice(previous, offset), particle);
    previous = offset + match.length;
    return result;
  });
}

export function phrase(tables, key, values, lang = DEFAULT_LANG, what = 'text') {
  const table = tables[checkLang(lang)];
  const template = ownTemplate(key, lang) ?? (key !== '_source' && Object.hasOwn(table, key) ? table[key] : undefined);
  if (template === undefined) throw new Error(`Unknown ${what} key: ${key}`);
  return interpolate(template, values, lang);
}

const NO_TABLE = Object.fromEntries(LANGS.map(lang => [lang, {}]));
/** Own sentence only (director/own-text.js) */
export const ownText = (key, values, lang = DEFAULT_LANG) => phrase(NO_TABLE, key, values, lang, 'own text');

/** Base battle sentence (director/text-<lang>.json) */
export function text(key, values, lang = DEFAULT_LANG) {
  const table = BASE[checkLang(lang)];
  if (!Object.hasOwn(table, key) || key === '_source') throw new Error(`Unknown text key: ${key}`);
  return interpolate(table[key], values, lang);
}

export function nameWithAffix(lang = DEFAULT_LANG, wild = false, raid = false) {
  if (!RULES[checkLang(lang)].affix || raid) return name => name;
  return (name, position) => (teamOf(position) === 'enemy' && name !== undefined ? text(wild ? 'battle.wildPokemonWithAffix' : 'battle.foePokemonWithAffix', { pokemonName: name }, lang) : name);
}

const HP_LOG_LINE = (name, before, after) => `${name} HP ${before === null ? '' : `${before}% → `}${after}%`;

const percent = (hp, maxhp) => Math.round(hp / maxhp * 100);

export function hpLog(name, before, hp, maxhp) {
  if (!name || !(maxhp > 0) || !Number.isFinite(hp)) return null;
  const known = before?.maxhp > 0 && Number.isFinite(before.hp);
  if (known && before.hp === hp && before.maxhp === maxhp) return null;
  return HP_LOG_LINE(name, known ? percent(before.hp, before.maxhp) : null, percent(hp, maxhp));
}

export function screenLine(key, args) {
  if (key === 'message') return typeof args[0] === 'string' ? { message: args[0].replace(/\n/g, ' ') } : null;
  if (key === 'hpChange') return typeof args[3]?.log === 'string' ? { hp: args[3].log } : null;
  return null;
}

export function screenLog() {
  const lines = [], hp = [];
  return { lines, hp, add(line) {
    if (line?.message !== undefined) lines.push(line.message);
    else if (line?.hp !== undefined) hp.push({ at: lines.length, text: line.hp });
  } };
}

export const recordingView = add => new Proxy({}, { get: (_, key) => (key === 'then' ? undefined
  : async (...args) => { add(screenLine(key, args)); }) });

export const statusNames = { par: 'paralysis', brn: 'burn', psn: 'poison', tox: 'toxic', slp: 'sleep', frz: 'freeze' };
export const commonNames = { ...statusNames, tox: 'poison', frz: 'frozen' };
