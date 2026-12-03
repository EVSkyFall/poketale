import { escapeRe } from './norm.mjs';

export const KO_PARTICLES = ['에서는', '에서', '에선', '에는', '으로', '까지', '부터', '의', '에', '로', '는', '은', '이', '가', '을', '를', '와', '과', '도', '쪽'];

export const WORDY = /[\p{L}\p{N}]/u;
const NOT_BEFORE = '(?<![\\p{L}\\p{N}])';
const NOT_AFTER = '(?![\\p{L}\\p{N}])';

export const SHORT_END = new RegExp(`^(?:${KO_PARTICLES.join('|')})?${NOT_AFTER}`, 'u');

export const wholeName = (flat, { endings = [], after = NOT_AFTER, flags = '' } = {}) =>
  new RegExp(`${NOT_BEFORE}(${[...flat].map(escapeRe).join('[^\\p{L}\\p{N}]*')})${endings.length ? `(?:${endings.map(escapeRe).join('|')})?` : ''}${after}`, `u${flags}`);
