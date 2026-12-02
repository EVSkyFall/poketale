import { createNamer, STATUS_EN, nicknamed, sceneLines, trainerName, secondName, partnerName, battleKind } from './ai-names.mjs';
import { collidingPositions } from './blocks.mjs';
import { genHas, ruleGen } from '../engine/generation.mjs';
import { waitingTrainer } from '../engine/core.mjs';

// Why the battle could not take a command (director/plan.js reasons) - after "But it failed!"
const WHY = {
  noMove: (c, n) => `${n.moves(c.move ?? '') || c.raw || 'that move'} is not one of its moves`,
  noPp: (c, n) => `${n.moves(c.move)} has no PP left`,
  disabled: (c, n) => `${n.moves(c.move)} can't be used right now`,
  noSwitch: () => 'no such Pokémon can come in',
  trapped: () => "it can't be switched out",
  noItem: (c, n) => `there is no ${c.item ? itemText(c, n) : 'such item'} in the bag`,
  cantUse: (c, n) => `${itemText(c, n)} would have no effect`,
  cantRun: () => "there's no running from this battle",

  noCommand: (c, n) => `${pokemonText(c.who, n)} is not on the field`,
};

const itemText = (c, n) => c.raw ?? n.items(c.item);

const pokemonText = (who, n) => (who?.species ? n.species(who.species) : who?.name);

const GIMMICK_TEXT = { tera: ' (Terastallize)', mega: ' (Mega Evolve)', z: ' (Z-Move)', ultra: ' (Ultra Burst)', dynamax: ' (Dynamax)' };
/** One side's command as words for the AI */
function commandText(c, n) {
  if (c.kind === 'move') return `${c.move ? n.moves(c.move) : c.raw ?? 'a move'}${GIMMICK_TEXT[c.gimmick] ?? ''}`;
  if (c.kind === 'switch') return `switch to ${c.target?.slot ? `party #${c.target.slot}` : pokemonText(c.target, n)}`;
  if (c.kind === 'item') return `use ${c.item ? itemText(c, n) : 'an item'}`;
  return 'run';
}

export function failedLines(rows, { lang = 'ko', en = null } = {}) {
  const n = createNamer({ lang, en });
  return rows.flatMap(row => row.turns.map((result, i) => ({ result, command: row.block.turns[i]?.[result.part ?? 'me'] })) // part: a double battle's other position, or a part naming its Pokemon
    .filter(({ result, command }) => result.state === 'rejected' && command)
    .map(({ result, command }) => `Command: ${commandText(command, n)}. But it failed! (${(WHY[result.reason] ?? (() => 'the battle could not take it'))(command, n)})`));
}

export const failedOoc = lines => `(OOC: No battle turn was played.\n${lines.join('\n')}\nNarrate the battle up to the failed command and no further.)`;

const hpOf = mon => (mon.maxhp ? Math.max(mon.hp > 0 ? 1 : 0, Math.round(mon.hp / mon.maxhp * 100)) : 0);

const monText = (mon, n) => `${nicknamed(mon.name !== mon.species && mon.name, n.species(mon.species))} Lv${mon.level} HP ${hpOf(mon)}%${mon.status ? ` ${STATUS_EN[mon.status]}` : ''}`;

const myMoves = (mon, n) => mon.moves.map(m => `${n.moves(m.id)} (${m.pp}/${m.maxpp})`).join(', ');
const foeMoves = (mon, n) => mon.moves.map(m => n.moves(m.id)).join(', ');
const POSITION_WORDS = ['left', 'right'];

const foeSeen = result => {
  const looks = new Map((Array.isArray(result?.disguised) ? result.disguised : []).filter(d => d?.uid != null && d.look?.species).map(d => [d.uid, d.look]));
  if (!looks.size) return mon => mon;
  return mon => {
    const look = mon && looks.get(mon.uid);
    return look ? { ...mon, species: look.species, name: look.name || look.species, level: look.level ?? mon.level, moves: (look.moves ?? []).map(id => ({ id })) } : mon;
  };
};

export function battleStatusLines(result, n, battle = null) {
  const [mine, theirs] = ['p1', 'p2'].map(id => result?.sides?.find(side => side.id === id));
  if (!mine || !theirs) return [];
  const seen = foeSeen(result);
  if (battleKind(result) === 'single') {
    const out = [];
    const me = mine.team.find(m => m.active), foe = seen(theirs.team.find(m => m.active));
    if (me) out.push(`[{{user}}'s Pokémon: ${monText(me, n)} | ${myMoves(me, n)}]`);
    if (foe) out.push(`[Opponent's Pokémon: ${monText(foe, n)} | ${foeMoves(foe, n)}]`);
    return out;
  }
  const trainers = battle?.foePartner ? [` (${trainerName(battle)})`, ` (${secondName(battle)})`] : ['', ''];

  const half = groups => {
    const at = [];
    for (const { team, line } of groups) for (const mon of team ?? []) if (mon.active) at[mon.position] = { mon, line };
    const named = collidingPositions(POSITION_WORDS.map((_, i) => at[i]?.mon ?? null));
    return at.flatMap((one, i) => (one ? [one.line(named.includes(i) ? ` ${POSITION_WORDS[i]}` : '', one.mon)] : []));
  };
  return [
    ...half([
      { team: mine.team, line: (pos, mon) => `[{{user}}'s Pokémon${pos}: ${monText(mon, n)} | ${myMoves(mon, n)}]` },
      { team: result.partner, line: (pos, mon) => `[${partnerName(battle)}'s Pokémon${pos}: ${monText(mon, n)}]` },
    ]),
    ...half([
      { team: theirs.team.map(seen), line: (pos, mon) => `[Opponent's Pokémon${pos}${trainers[0]}: ${monText(mon, n)} | ${foeMoves(mon, n)}]` },
      { team: result.foePartner?.map(seen), line: (pos, mon) => `[Opponent's Pokémon${pos}${trainers[1]}: ${monText(mon, n)} | ${foeMoves(mon, n)}]` },
    ]),
  ];
}

export const answeredLine = played => (played
  ? 'The command in this message has already been handled above, so no <pkb-act> block is needed. Narrate the battle up to its result and no further.'
  : 'The command in this message is played out separately, so no <pkb-act> block is needed. Narrate the battle up to the command being given and no further.');

export const STORY_ITEM_RULE = 'Story items in the bag can be used in battle with "item <its emoji and name as in the bag> on <target>": food on any of {{user}}\'s Pokémon, cheer on the Pokémon it is for, taunt or distract on the character it is for. Each can be used once per battle.';

export const STORY_FOOD_RULE = 'Story items in the bag can be used in battle with "item <its emoji and name as in the bag> on <Pokémon>": food on any of {{user}}\'s Pokémon.';

const storyItemRule = tools => (tools ? STORY_ITEM_RULE : STORY_FOOD_RULE);

const ITEM_RULE_LINE = `\n  ${STORY_ITEM_RULE}`;
const auxItemLine = tools => `${storyItemRule(tools)}\n`;

const SINGLE_ACTIONS = 'a move by its official English name from the [{{user}}\'s Pokémon] line, "switch <Pokémon>", "item <item>" or "run"';

export const genLineRows = gen => `- Battles in this story follow Generation ${gen} rules, so Battle Blocks use only the Pokémon, moves and items that had appeared by Generation ${gen}.`;

const GIMMICK_PARTS = Object.freeze({ tera: ['Terastallize', 'tera'], mega: ['Mega Evolve', 'mega'], z: ['use a Z-Move', 'z'], ultra: ['Ultra Burst', 'ultra'],
  dynamax: ['Dynamax', 'dynamax'] });

const EXAMPLE_FIRST = Object.freeze(['tera', 'z']);

const GIMMICK_ORDER = Object.freeze(['tera', 'mega', 'z', 'ultra', 'dynamax']);

export const MAINLINE_GIMMICKS = GIMMICK_ORDER;

const orList = words => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} or ${words.at(-1)}`);

export function gimmickLine(gimmicks) {
  const list = GIMMICK_ORDER.filter(g => gimmicks.includes(g));
  if (!list.length) return null;
  const example = EXAMPLE_FIRST.find(g => list.includes(g)) ?? list[0];
  return `To ${orList(list.map(g => GIMMICK_PARTS[g][0]))}, write ${orList(list.map(g => GIMMICK_PARTS[g][1]))} after the move (e.g. player Thunderbolt ${example}).`;
}

/** The same for the opponent's move (director/plan.js resolveFoe) */
export function opponentGimmickLine(gimmicks) {
  const list = GIMMICK_ORDER.filter(g => gimmicks.includes(g));
  if (!list.length) return null;
  const example = EXAMPLE_FIRST.find(g => list.includes(g)) ?? list[0];
  return `To have the opponent ${orList(list.map(g => GIMMICK_PARTS[g][0]))}, write ${orList(list.map(g => GIMMICK_PARTS[g][1]))} after its move (e.g. opponent Flamethrower ${example}).`;
}

export const CONFIRMED_GIMMICK_LINES = Object.freeze({
  'tera,mega,z,ultra,dynamax': 'To Terastallize, Mega Evolve, use a Z-Move, Ultra Burst or Dynamax, write tera, mega, z, ultra or dynamax after the move (e.g. player Thunderbolt tera).',
  mega: 'To Mega Evolve, write mega after the move (e.g. player Thunderbolt mega).',
  'mega,z,ultra': 'To Mega Evolve, use a Z-Move or Ultra Burst, write mega, z or ultra after the move (e.g. player Thunderbolt z).',
  dynamax: 'To Dynamax, write dynamax after the move (e.g. player Thunderbolt dynamax).',
  tera: 'To Terastallize, write tera after the move (e.g. player Thunderbolt tera).',
});

export const CONFIRMED_GIMMICK_LINES_011 = Object.freeze({
  'z,ultra': 'To use a Z-Move or Ultra Burst, write z or ultra after the move (e.g. player Thunderbolt z).',
  'tera,mega,z,ultra': 'To Terastallize, Mega Evolve, use a Z-Move or Ultra Burst, write tera, mega, z or ultra after the move (e.g. player Thunderbolt tera).',
  'tera,dynamax': 'To Terastallize or Dynamax, write tera or dynamax after the move (e.g. player Thunderbolt tera).',
});
for (const [key, line] of Object.entries({ ...CONFIRMED_GIMMICK_LINES, ...CONFIRMED_GIMMICK_LINES_011 })) if (gimmickLine(key.split(',')) !== line) throw new Error(`gimmickLine: the confirmed line for ${key} changed`);

const ENGINE_LACKS = Object.freeze({ champions: Object.freeze(['tera']) });

export const battleGimmicks = spec => {
  const rows = spec?.myGimmicks;
  if (Array.isArray(rows)) return GIMMICK_ORDER.filter(g => rows.includes(g));
  const rule = ruleGen(spec);
  return GIMMICK_ORDER.filter(g => genHas(rule, g) && !ENGINE_LACKS[rule]?.includes(g));
};

/** The gimmicks the battle opens to the opponent (engine/extensions.mjs storyGimmicks), else as battleGimmicks */
const itemId = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const ULTRA_HOLDERS = new Set(['necrozmadawnwings', 'necrozmaduskmane']); // story/gimmicks.mjs ULTRA_BURST

/** A second opposing Trainer who waits for the next battle (engine/core.mjs battleShape: a single battle against the first) */
function waitingFoe(spec) {
  if (!spec?.foePartner || !spec.p1) return null;
  try { return waitingTrainer(spec); } catch (error) {
    console.warn('[poke-battle] could not tell whether the second Trainer waits', error);
    return null;
  }
}

export const opponentGimmicks = spec => {
  if (spec?.raid) return ['dynamax']; // a raid boss is Dynamaxed throughout: "dynamax" is its Max Move (director/plan.js resolveFoe)
  if (spec?.wild ?? spec?.bag?.wild) return []; // no Trainer, and its AI uses no gimmick (director/index.js isWild)
  const foes = [spec?.p2, waitingFoe(spec) ? null : spec?.foePartner].flatMap(side => side?.team ?? []);
  // marked Trainers' gimmicks: each Pokémon uses only its own (engine/showdown-compat.mjs restrictTrainerGimmicks)
  if (spec?.writtenGimmick012) return GIMMICK_ORDER.filter(g => foes.some(member => member.trainerGimmicks?.includes(g)));
  // a held Mega Stone or Z-Crystal opens its gimmick to its holder (engine/showdown-compat.mjs openHeld)
  const held = foes.flatMap(member => [member.heldGimmick,
    member.heldGimmick === 'z' && itemId(member.set?.item) === 'ultranecroziumz' && ULTRA_HOLDERS.has(itemId(member.set?.species)) && 'ultra']);
  // opened by the battle, Tera included under Champions rules (engine/extensions.mjs allowTerastallize)
  const open = spec?.gimmicksOpen;
  const opened = Array.isArray(open) ? GIMMICK_ORDER.filter(g => open.includes(g)) : battleGimmicks(spec);
  return GIMMICK_ORDER.filter(g => opened.includes(g) || held.includes(g));
};
const MAINLINE_LINE = `  ${gimmickLine(MAINLINE_GIMMICKS)}`;

export const ACT_RULES = `- While a battle is in progress, what {{user}} orders in battle is a command, not an outcome. When {{user}} gives a command, end the response with:
<pkb-act>
turn: player <action> | opponent <action>
</pkb-act>
  One line per turn: two moves in a row are two lines. "player" is required. Leave out "opponent" to let the opponent decide.
  Actions: ${SINGLE_ACTIONS}. The opponent uses only the moves on the [Opponent's Pokémon] line.
${MAINLINE_LINE}${ITEM_RULE_LINE}
  In the story, show the command being given (e.g. Pikachu is told to use Thunderbolt), not its result. The result comes in a later message.`;

const DOUBLE_ACTIONS = 'a move by its official English name from that Pokémon\'s line, "switch <Pokémon>", "item <item> on <Pokémon>" or "run"';
const DOUBLE_TURN = 'turn: player <Pokémon> <action> > <target> | player <Pokémon> <action> > <target>';
const DOUBLE_TARGET = 'After a move aimed at one Pokémon, write its side and name after ">" (e.g. > opponent Pidgey), or "ally".';
/** The rule in a double battle (two out per side), instead of the single one */
export const DOUBLE_ACT_RULES = `- While a battle is in progress, what {{user}} orders in battle is a command, not an outcome. When {{user}} gives a command, end the response with:
<pkb-act>
${DOUBLE_TURN}
</pkb-act>
  One line per turn: one action for each of {{user}}'s Pokémon on the field, named as on its line. Add the opponent's the same way, or leave them out to let the opponent decide.
  ${DOUBLE_TARGET}
  Actions: ${DOUBLE_ACTIONS}. The opponent uses only the moves on its lines.
${MAINLINE_LINE}${ITEM_RULE_LINE}
  In the story, show the command being given (e.g. Pikachu is told to use Thunderbolt), not its result. The result comes in a later message.`;
/** Added at the end of the double rule in a tag battle */
export const PARTNER_RULE = "  A partner's Pokémon act on their own.";

export const actRules = (status, { tools = true, gimmicks = MAINLINE_GIMMICKS, opponent = gimmicks } = {}) => {
  const rules = { single: ACT_RULES, double: DOUBLE_ACT_RULES, tag: `${DOUBLE_ACT_RULES}\n${PARTNER_RULE}` }[battleKind(status)];
  const lines = [gimmickLine(gimmicks), opponentGimmickLine(opponent)].filter(Boolean).map(line => `\n  ${line}`).join('');
  const own = rules.replace(`\n${MAINLINE_LINE}`, () => lines);
  return own.replace(STORY_ITEM_RULE, storyItemRule(tools));
};

export function auxRequest({ status, recent, input, double = false, tools = true, gimmicks = MAINLINE_GIMMICKS }) {
  const line = gimmickLine(gimmicks);
  return [
    { role: 'system', content: "You turn {{user}}'s words in a Pokémon battle story into battle commands. Write no story text." },
    { role: 'user', content: `## Battle Now\n${status.join('\n')}\n\n## Recent Story\n${sceneLines(recent) || '(none)'}\n\n## {{user}}'s New Message\n${input}\n\n`
      + "If {{user}} gives their Pokémon a command, answer with only this block, one line per turn:\n"
      + `<pkb-act>\n${double ? DOUBLE_TURN : 'turn: player <action>'}\n</pkb-act>\n${double ? `${DOUBLE_TARGET}\n` : ''}`
      + `An action is ${double ? DOUBLE_ACTIONS : SINGLE_ACTIONS}.\n${line ? `${line}\n` : ''}${auxItemLine(tools)}`
      + 'If {{user}} gives no command, or it is unclear which move they mean, answer with only: none' },
  ];
}
