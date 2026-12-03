import { findBlocks, parseBattle, battlesIn, hashKey, messageId, stripForPrompt } from './blocks.mjs';
import { battleBlockPart, varTexts, trainerLore, strengthLines, LEVEL_LINE, ORIGINAL_LINE } from './lore.mjs';
import { dropOocs } from './chat.mjs';
import { rulesAt } from './setting-changes.mjs';
import { battlesOff } from './battles-off.mjs';
import { PLAYER_NAME } from './rules.mjs';
import { sceneLines } from './ai-names.mjs';
import { withoutPictures } from './asset-maid.mjs';
import { personalName } from './named.mjs';
import { norm } from './norm.mjs';
import { otherBotChat } from './compat.mjs';

export const FORGE_MODE = 'otherAx';

export const withUserName = (messages, name) =>
  messages.map(m => ({ ...m, content: String(m.content ?? '').replace(/\{\{user\}\}/gi, () => name || PLAYER_NAME) }));

export const SCENE_SIZE = 3;

// Text for the model
export const FORGE_INTRO = `You write Battle Blocks for a Pokémon story. Write no story text.
Choose an opponent and levels that fit the scene and {{user}}'s party. Named characters keep their usual strength.`;

const [FORGE_HEAD, FORGE_LEVEL] = FORGE_INTRO.split('\n');

export function forgeIntro(strength = null, other = false) {
  const lines = strengthLines({ ...strength, other }).filter(line => line !== LEVEL_LINE);
  if (!lines.length) return FORGE_INTRO;
  const level = lines[0] === ORIGINAL_LINE ? lines.shift() : `- ${FORGE_LEVEL}`;
  return [FORGE_HEAD, ...[level, ...lines].map(line => line.slice(2))].join('\n');
}

export const FORGE_ASK = {
  trainer: `Write exactly one Battle Block for a Trainer battle that could start in the latest scene, and nothing else. Use a Trainer from the scene; if none is present, bring in a Trainer who fits the place.`,

  double: `Write exactly one Battle Block for a Double Battle (format: double) that could start in the latest scene, and nothing else. The opponent can be one Trainer, or two Trainers with the second as foe partner. Use Trainers from the scene; if none is present, bring in Trainers who fit the place. A companion of {{user}} in the scene can join as partner.`,
};

const FORGE_TAKEN = Object.freeze({
  trainer: names => `Already in a battle in this message: ${names}. For this one, use a different Trainer from the scene, or bring in one who would plausibly be nearby.`,
  double: names => `Already in a battle in this message: ${names}. For this one, use different Trainers from the scene, or bring in ones who would plausibly be nearby.`,
});
export const forgeTaken = (names, kind = 'trainer') => (FORGE_TAKEN[kind] ?? FORGE_TAKEN.trainer)(names);

const AVOIDS_TAKEN = new Set(['trainer', 'double']);

function battleTrainers(spec) {
  if (spec?.wild !== false) return [];
  const { oldTitles = false, oldJapanese = false } = spec;
  return [[spec.name, spec.trainerClass], [spec.foePartner?.name, null]].filter(([name]) => name)
    .map(([name, trainerClass]) => [name, norm(personalName({ name, trainerClass, oldTitles, oldJapanese }))]);
}

function takenIn(message, at, reading) {
  const seen = new Map();
  for (const block of battlesIn(message, at, reading)) {
    for (const [name, key] of battleTrainers(parseBattle(block.body, reading).spec)) if (key && !seen.has(key)) seen.set(key, name);
  }
  return [...seen.values()];
}

/** Whether a message can ever have the forge button: an AI message */
export const mayForge = message => message?.role === 'char';

export const forgeAt = (chat, { quiet = true } = {}) => (quiet && !battlesOff(chat) ? (chat?.message ?? []).findLastIndex(mayForge) : -1);

export const forgeKey = id => hashKey(`forge\n${id}`);

export const sceneText = text => stripForPrompt(dropOocs(withoutPictures(text)));

export function sceneOf(chat, at) {
  return chat.message.slice(Math.max(0, at - SCENE_SIZE + 1), at + 1)
    .map(m => ({ role: m?.role, text: sceneText(m?.data) })).filter(s => s.text);
}

export function pastIn(entries, texts) {
  const all = texts.join('\n').toLowerCase();
  return entries.filter(e => e.key.split(',').map(k => k.trim().toLowerCase()).some(k => k && all.includes(k))).map(e => e.content);
}

function forgeMessages({ scene, party, past = [], other = false }, kind, gen, taken, rows = false, strength = null, normally = false, written = false) {
  const system = [forgeIntro(strength, other), '## Battle Block', battleBlockPart(gen, rows, other, normally, written), "## {{user}}'s Party", party,
    ...(past.length ? ['## Last Battles', past.join('\n')] : [])].join('\n\n');
  const avoid = taken.length ? `\n\n${forgeTaken(taken.join(', '), kind)}` : '';
  return [{ role: 'system', content: system }, { role: 'user', content: `## Recent Scene (oldest first)\n\n${sceneLines(scene)}\n\n${FORGE_ASK[kind]}${avoid}` }];
}

function forgeBasis(chat, at, { state, sim, naming = {}, abilities = true }) {
  const scene = sceneOf(chat, at);

  return { scene, party: varTexts(state, { sim, ...naming, abilities }).party, past: pastIn(trainerLore(state, naming), scene.map(s => s.text)), reading: rulesAt(chat)(at),
    ...(otherBotChat(chat) ? { other: true } : {}) };
}

export function forgeRequest({ chat, key, quiet, state, sim, naming, abilities = true, kind, gen = null, rows = false, strength = null, normally = false, written = false }) {
  if (!quiet) return { why: 'replying' };
  const at = forgeAt(chat);
  const message = chat?.message?.[at];
  if (!message || forgeKey(messageId(message, at)) !== key) return { why: 'sceneMoved' };
  const basis = forgeBasis(chat, at, { state, sim, naming, abilities });
  if (!Object.hasOwn(FORGE_ASK, kind ?? '')) return { id: messageId(message, at), basis };
  const taken = AVOIDS_TAKEN.has(kind) ? takenIn(message, at, basis.reading) : [];
  return { id: messageId(message, at), basis, messages: forgeMessages(basis, kind, gen, taken, rows, strength, normally, written && basis.reading.writtenGimmick012) };
}

export function pickBlock(answer, reading) {
  if (answer?.type === 'multiline') return { why: 'aiMany' };
  if (answer?.type !== 'success' || typeof answer.result !== 'string') return { why: 'aiFail' };
  const block = findBlocks(answer.result).find(b => b.kind === 'battle');
  if (!block) return { why: 'noBlock' };
  const { spec } = parseBattle(block.body, reading);
  if (!spec) return { why: 'badBlock' };
  return { block: `<pkb-battle>\n${block.body.trim()}\n</pkb-battle>` };
}

export async function runForge(llm, messages, reading) {
  let answer;
  try { answer = await llm({ messages, mode: FORGE_MODE, allowPlugins: true }); } catch (error) { return { why: 'aiCall', error }; }
  return pickBlock(answer, reading);
}

export const appendBlock = (message, block) => {
  message.data = `${String(message.data ?? '').replace(/\s+$/, '')}\n\n${block}`;
};

export function appendBattle(chat, { id, basis }, block, now) {
  const at = forgeAt(chat);
  const message = chat?.message?.[at];
  if (!message || messageId(message, at) !== id) return false;
  if (JSON.stringify(forgeBasis(chat, at, now)) !== JSON.stringify(basis)) return false;
  appendBlock(message, block);
  return true;
}
