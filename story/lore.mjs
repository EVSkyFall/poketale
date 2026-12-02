import { hashKey } from './blocks.mjs';
import { hpPercentOf, trainersOf, isEgg, stateFormat, oneOfsOwned } from './state.mjs';
import { createNamer, STATUS_EN, nicknamed, battleKind, ownLabel } from './ai-names.mjs';
import { outcomeText, opponentText, partnerField, BACK_TO_BACK, RAID_FIELD, RAID_PARTNERS_FIELD, raidOpponent } from './prompts.mjs';
import { COMPAT_VAR, KNOWN_REGIONS, OTHER_BOT_VAR, STRENGTH_VAR, otherBotMark, botJudged } from './compat.mjs';
import { BADGES, badgesLeft, badgeSetOf, badgeById, earnedBadges, isChampion, inLeague } from './badges.mjs';
import { customText, customInfo, ownerName } from './custom-items.mjs';
import { TOOL_EFFECTS } from './tools.mjs';
import { battleStatusLines, actRules, genLineRows } from './act-prompts.mjs';
import { GENS, DEFAULT_GEN } from '../engine/rules.mjs';
import { engineHas } from '../engine/generation.mjs';
import { gimmicksFor } from './gimmicks.mjs';
import { levelIn } from './chat-rules.mjs';

const FOE_LOOK_FORMAT = 'foe partner gender: male|female\nfoe partner look: preschooler|boy|girl|young man|young woman|middle-aged man|middle-aged woman|old man|old woman';
const LOOK_FORMAT = 'look: preschooler|boy|girl|young man|young woman|middle-aged man|middle-aged woman|old man|old woman';

const FOE_LOOK_LINE = '- foe partner gender, foe partner look: The second Trainer\'s gender and apparent age, written the same way as gender and look. For twins drawn alike, give foe partner the same name as the opponent.';

const COLOR_FORMAT = 'hair: color\noutfit: color';
const FOE_COLOR_FORMAT = 'foe partner hair: color\nfoe partner outfit: color';

const COLOR_LINE = "- hair, outfit, foe partner hair, foe partner outfit: Optional, Trainers only. Hair and clothes colors as the story describes them (e.g., hair: blonde; outfit: red jacket, blue jeans). For a Trainer in a hat, give the hat's color as hair.";

const STYLE_FORMAT = 'style: outfit';
const FOE_STYLE_FORMAT = 'foe partner style: outfit';

const STYLE_LINES = '- style, foe partner style: Optional, Trainers only. The kind of outfit: casual, formal, uniform, work, medical, sporty, outdoor, swimwear, winter, stage, punk, mystic.\n'
  + '- class: When one fits, use one of these: clown, nurse, police officer, maid, fisherman, cyclist, biker, or a grunt of Team Rocket, Team Aqua, Team Magma, Team Galactic, Team Plasma, Team Flare, Team Skull, Team Star, Aether Foundation, or Macro Cosmos.';

const REGION_LINE = "- Trainers and wild Pokémon use Pokémon native to the current region, keeping the world immersive; only a reason the story states brings in others, such as a Trainer who has come from another region. A Trainer's class, mood or look alone is not one (a biker in Kanto uses Kanto Pokémon). Pick each Trainer's team the way they would in their own world and era. Named characters from the games use their original team for the story's time. Strong Trainers stay in character too: no Pokémon picked from competitive play just to win, and a stronger team still comes from the region.";

export const BATTLE_ENTRY_011 = `@@depth 0

## Battle Block
Battles are played out separately from the story. Whenever a battle is about to begin, such as a Trainer challenging {{user}} or a wild Pokémon attacking, output exactly one Battle Block at the end of that response, even if no Pokémon has been sent out yet. The response can end at that moment.

### Format
\`\`\`
<pkb-battle>
opponent: wild|trainer
name: name
gender: male|female
${LOOK_FORMAT}
${COLOR_FORMAT}
${STYLE_FORMAT}
class: class
rank: normal|boss
place: place
format: single|double
partner: name
partner pokemon: Species Lv{n} | field value | …
foe partner: name
${FOE_LOOK_FORMAT}
${FOE_COLOR_FORMAT}
${FOE_STYLE_FORMAT}
foe partner pokemon: Species Lv{n} | field value | …
pokemon: Species Lv{n} | field value | …
</pkb-battle>
\`\`\`

### Field Descriptions
- name, gender, look, class: Trainer only. name includes the title, in the story's language (e.g., Gym Leader Brock); look is the trainer's apparent age; class is the trainer class (e.g., gym leader, rival, hiker).
- Give every Trainer a personal name, even minor ones (e.g., Bug Catcher Tim).
- rank: boss for Gym Leaders, Elite Four members, Champions, and other climactic battles; otherwise normal.
- place: One of: town, plains, grass, tall grass, metropolis, forest, sea, swamp, beach, lake, seabed, mountain, badlands, cave, desert, ice cave, meadow, power plant, volcano, graveyard, dojo, factory, ruins, wasteland, abyss, space, construction site, jungle, fairy cave, temple, slum, snowy forest, island, laboratory.
- format: double when two Pokémon on each side battle at once, such as a Double Battle or two wild Pokémon appearing together. Leave it out otherwise.
- partner: The name of a Trainer fighting on {{user}}'s side (a Tag Battle), written like name. One partner pokemon line per Pokémon, up to 6. Against Trainers, give the opposing side at least two Pokémon in total; with only one, the battle opens as a single battle without the partner.
- foe partner: The name of a second Trainer fighting beside the opponent, such as the other of a pair of twins, written like name. One foe partner pokemon line per Pokémon, up to 3.
${FOE_LOOK_LINE}
${COLOR_LINE}
${STYLE_LINES}
- pokemon: One line per Pokémon in sending-out order; 1 for a wild Pokémon (2 in a double battle), up to 6 for a Trainer (3 when there is a foe partner). Species and level are required. Optional fields: ability, moves, item, nature, gender, shiny, tera, ivs (e.g., 6V or 31/31/31/31/31/0 in HP/Atk/Def/SpA/SpD/Spe order), nickname (in the story's language), hp (e.g., 60%), status (par, brn, slp, frz, psn, tox). Anything left out is filled in automatically.
- Use official English names for species, moves, items, abilities, and natures.
${REGION_LINE}

### Battle Results
- A [Battle Result | …] line is the outcome of the battle. Continue the story from it.
- A [Battle Pending] or [Battle In Progress] line means that battle's Battle Block is already out, so no new Battle Block is needed for it.
- When the same response also has a Change Block, put it before the Battle Block. During a battle already in progress (a [Battle In Progress] line is shown), no Change Block is needed.
- If the story decides or drops a pending or in-progress battle instead of playing it out, output <pkb-end>result: win|loss|stopped</pkb-end> at the end of the response.

### Example
\`\`\`
<pkb-battle>
opponent: trainer
name: Hiker Jun
gender: male
look: middle-aged man
class: hiker
rank: normal
place: mountain
pokemon: Geodude Lv12
pokemon: Onix Lv14 | moves Tackle, Rock Tomb | item Hard Stone
</pkb-battle>
\`\`\``;

export const TERRAIN_FORMAT = 'terrain: terrain';
export const BATTLE_PLACE_LINE = "- place: Optional. Where the battle takes place, by its official English name (e.g., Route 3, Pewter Gym).";
export const TERRAIN_EXAMPLE = 'terrain: mountain\nplace: Mt. Moon';
const CONFIRMED_PLACE_LINE = /\n- place: (One of: [^\n]*)/;
if (BATTLE_ENTRY_011.split('\nplace: place\n').length !== 2 || BATTLE_ENTRY_011.split('\nplace: mountain\n').length !== 2 || !CONFIRMED_PLACE_LINE.test(BATTLE_ENTRY_011)) {
  throw new Error('BATTLE_ENTRY_011: no single place line');
}

export const RANK_LINE_011 = '- rank: boss for Gym Leaders, Elite Four members, Champions, and other climactic battles; otherwise normal.';
export const BATTLE_RANK_LINE = '- rank: boss for Gym Leaders, Elite Four members, Champions, and other climactic battles, including a legendary or other special wild Pokémon; otherwise normal.';
if (BATTLE_ENTRY_011.split(`\n${RANK_LINE_011}\n`).length !== 2) throw new Error('BATTLE_ENTRY_011: no single rank line');

export const RAID_BLOCK_FORMAT = 'raid: 1-5 | 1-5 rare';
export const RAID_BLOCK_LINE = '- raid: Only for a Max Raid Battle against a Dynamax Pokémon in a Pokémon Den: its stars, 1 to 5, then rare if the den shoots a purple beam of light instead of a red one (e.g., raid: 5 rare). '
  + 'opponent is wild, with one pokemon line for the raid boss (for a Gigantamax boss, write gigantamax before the species, e.g., gigantamax Snorlax Lv50). '
  + 'Up to 3 Trainers raiding beside {{user}} each get a partner line followed by one or two partner pokemon lines. Leave it out otherwise.';
export const RAID_FORMAT_VAR = '$pkb_raid_format';
export const RAID_VAR = '$pkb_raid';
const RAID_FORMAT_PART = `{{getvar::${RAID_FORMAT_VAR.slice(1)}}}`;
const RAID_PART = `{{getvar::${RAID_VAR.slice(1)}}}`;

export const raidTexts = on => ({ raidFormat: on ? `\n${RAID_BLOCK_FORMAT}` : '', raid: on ? `\n${RAID_BLOCK_LINE}` : '' });

export const withRaidVars = (entry, on) => { const texts = raidTexts(on); return entry.split(RAID_FORMAT_PART).join(texts.raidFormat).split(RAID_PART).join(texts.raid); };
const FORMAT_FORMAT = '\nformat: single|double\n';
const FORMAT_LINE = /(\n- format: [^\n]*)/;
if (BATTLE_ENTRY_011.split(FORMAT_FORMAT).length !== 2 || (BATTLE_ENTRY_011.match(new RegExp(FORMAT_LINE, 'g')) ?? []).length !== 1) throw new Error('BATTLE_ENTRY_011: no single format line');

export const BATTLE_ENTRY = BATTLE_ENTRY_011.replace('\nplace: place\n', `\n${TERRAIN_FORMAT}\nplace: place\n`)
  .replace(CONFIRMED_PLACE_LINE, (_, list) => `\n- terrain: ${list}\n${BATTLE_PLACE_LINE}`).replace('\nplace: mountain\n', `\n${TERRAIN_EXAMPLE}\n`)
  .replace(`\n${RANK_LINE_011}\n`, `\n${BATTLE_RANK_LINE}\n`).replace(FORMAT_FORMAT, `\nformat: single|double${RAID_FORMAT_PART}\n`)
  .replace(FORMAT_LINE, `$1${RAID_PART}`);

export const SCENE_FORMAT = 'time: morning|day|evening|night\nweather: clear|rain|snow|sandstorm|harsh sunlight|fog\ndate: Day N';
export const SCENE_LINE = "- time, date: The time of day and the story's day at that moment. date counts the story's days from Day 1 (e.g., Day 3), one more each new day.\n"
  + '- weather: Optional. The weather at that moment.';
export const SCENE_EXAMPLE = 'time: day\nweather: clear\ndate: Day 4';
export const PLACE_SCENE_FORMAT = `region: region\n${SCENE_FORMAT}`;
export const PLACE_REGION_LINE = `- region: The region {{user}} is in, when it is one of: ${KNOWN_REGIONS.map(r => r.name).join(', ')}.`;
export const PLACE_SCENE_LINE = `${PLACE_REGION_LINE}\n${SCENE_LINE}`;

export const SHOP_TOWN_FORMAT = 'town: town';
export const SHOP_TOWN_LINE = '- town: The city or town the shop is in, by its official English name (e.g., Pewter City). On a route or in a cave, the nearest city or town {{user}} has already been to.';

export const SHOP_ENTRY = `@@depth 0

## Shop Block
When {{user}} goes into a shop, output exactly one Shop Block at the end of that response. The response can end at that moment.

### Format
<pkb-shop>
shop: mart|department
name: name
${SHOP_TOWN_FORMAT}
</pkb-shop>

### Field Descriptions
- shop: mart for a Poké Mart or a small shop, department for a department store. In a big city, or a city that has a department store in the games (Celadon City, Goldenrod City, Lilycove City, Veilstone City), use department.
- name: Optional. The shop's name, in the story's language.
${SHOP_TOWN_LINE}
- {{user}} can buy through the Shop Block, and those purchases come back afterwards. Narrate only the purchases {{user}}'s message states, with a Change Block as usual.`;

export const ZONE_ENTRY_013 = `@@depth 0

## Zone Block
When {{user}} is somewhere wild Pokémon live, such as tall grass, a cave or open water, and is about to look around, output exactly one Zone Block at the end of that response. The response can end at that moment.

### Format
<pkb-zone>
place: place
terrain: terrain
</pkb-zone>

### Field Descriptions
- place: Where {{user}} is, by its official English name (e.g., Route 22, Viridian Forest).
- terrain: One of the Battle Block's place words for the ground there (e.g., tall grass, cave, lake).
- {{user}} explores through the Zone Block, and what happened comes back afterwards in <pkb-log> as lines starting with "Off-screen". Those happened off-screen: touch on them in a line at most, and carry on with the story.`;

export const ZONE_TERRAIN_LINE = "- terrain: One of the Battle Block's terrain words for the ground there (e.g., tall grass, cave, lake).";
const ZONE_TERRAIN_011 = "- terrain: One of the Battle Block's place words for the ground there (e.g., tall grass, cave, lake).";
if (ZONE_ENTRY_013.split(ZONE_TERRAIN_011).length !== 2) throw new Error('ZONE_ENTRY_013: no single terrain line');
export const ZONE_ENTRY = ZONE_ENTRY_013.replace(ZONE_TERRAIN_011, ZONE_TERRAIN_LINE);

const after = (text, part, added, name) => {
  if (text.split(part).length !== 2) throw new Error(`${name}: no single ${JSON.stringify(part.slice(0, 40))}`);
  return text.replace(part, () => `${part}${added}`);
};

export const SHOP_ENTRY_OTHER = after(after(SHOP_ENTRY, `\n${SHOP_TOWN_FORMAT}`, `\n${PLACE_SCENE_FORMAT}`, 'SHOP_ENTRY'), `\n${SHOP_TOWN_LINE}`, `\n${PLACE_SCENE_LINE}`, 'SHOP_ENTRY');
export const ZONE_ENTRY_OTHER = after(after(ZONE_ENTRY, '\nterrain: terrain', `\n${PLACE_SCENE_FORMAT}`, 'ZONE_ENTRY'), `\n${ZONE_TERRAIN_LINE}`, `\n${PLACE_SCENE_LINE}`, 'ZONE_ENTRY');

const ITEM_LINE = 'item: Emoji Item +{n} | Emoji Item -{n}';

const ITEM_FORMAT_LINE = `${ITEM_LINE}\nitem: Emoji Item +{n} | effect kind for name`;

const ITEM_EXAMPLES = Object.freeze({
  en: Object.freeze({ map: '🗺️ Old Map', food: '🍙 Rice Ball, 🍪 Cookie', distract: "item: 🩲 Cynthia's Panties +1 | effect distract for Cynthia",
    taunt: "item: 📰 Giovanni's Defeat in the News +1 | effect taunt for Giovanni" }),
  ko: Object.freeze({ map: '🗺️ 낡은 지도', food: '🍙 주먹밥, 🍪 쿠키', distract: 'item: 🩲 난천의 팬티 +1 | effect distract for 난천',
    taunt: 'item: 📰 비주기의 패배 기사 +1 | effect taunt for 비주기' }),
});
const langKey = lang => (lang === 'en' ? 'en' : 'ko');
const itemTagLines = (lang, tools) => {
  const ex = ITEM_EXAMPLES[langKey(lang)];
  const food = `- food: Anything edible, people's food included (e.g., ${ex.food}).`;
  if (!tools) return ['- effect: A story-only item can carry one effect: food. Leave it out for any other item.', food];
  return ['- effect: A story-only item can carry one effect: food, cheer, distract or taunt. Leave it out for any other item.', food,
    "- cheer: An item that means a great deal to one of {{user}}'s Pokémon, such as a trophy from a hard-won battle or a horn broken in a fierce fight. Write for and that Pokémon's name. Such items are rare; they come only at moments that weigh on the story.",
    "- distract, taunt: An item tied to one named character from the games, gained in a teasing, funny, risqué or weighty moment. Pick by how that character would react to it: distract if it would fluster them, taunt if it would anger them. Start the item's name with the character's name, and write for and the character's name "
      + `(e.g., ${ex.distract}, ${ex.taunt}). Give them sparingly.`,
    '- When an item {{user}} already has gains such meaning, remove it (-1) and add it again with the effect.'];
};

export const ADD_LINE = '- add: A new Pokémon joins {{user}}; it goes to storage when the party is full or with box. It takes optional fields (e.g., moves, item, nature, ivs, ball); anything left out is filled in automatically.';

export const MUSHROOM_LINE = "- Near Pokémon Dens in Galar's Wild Area, {{user}} sometimes finds Max Mushrooms; add them with an item line.";

const changeText = (lang, tools) => `@@depth 0

## Pokémon Changes
{{user}}'s Pokémon, storage, and bag are tracked automatically and shown below. When the story changes them, output one Change Block at the end of the response.

### Current Party
{{getvar::pkb_party}}

### Current Storage
{{getvar::pkb_storage}}

### Current Bag
{{getvar::pkb_bag}}

### Format
\`\`\`
<pkb-change>
add: Species Lv{n} | nickname name | box | ot name
egg: Species | Species box
level: #N +{levels}
heal: all | #N | #N 50% | #N status | #N revive
${ITEM_FORMAT_LINE}
release: #N
deposit: #N
withdraw: box N
nickname: #N name
hold: #N Emoji Item | #N none
evolve: #N Species
teach: #N Move | #N Move forget Move
</pkb-change>
\`\`\`

### Field Descriptions
- Output only the lines that apply, one change per line.
- #N is the number in Current Party; box N is the number in Current Storage.
- HP is a percentage of max HP; 0% means fainted. Status is Normal, Paralyzed, Burned, Asleep, Frozen, Poisoned, Badly Poisoned, or Fainted.
${ADD_LINE}
  ot is the original trainer's name, only when {{user}} receives a Pokémon someone else raised (e.g., a trade).
- egg: An Egg {{user}} receives. Write only the species that will hatch from it; everything else is filled in automatically. It goes to storage when the party is full or with box.
- level: When time passes in the story (e.g., days of travel, a time skip), raise levels as that time warrants, even if no one mentions it. Pokémon in storage stay as they are.
- heal: Restores HP fully or by a percentage, cures status only, or revives a fainted Pokémon (e.g., a Pokémon Center visit or a full night's sleep anywhere → heal: all).
- teach: Adds a move; with forget, it replaces that move. Without forget, {{user}} chooses later which move to forget.
- item, hold: Start every item name with one emoji that fits the item (e.g., 🧪 Potion, ${ITEM_EXAMPLES[lang].map}). An item that exists only in the story keeps the name you give it, written in the story's language.
${itemTagLines(lang, tools).join('\n')}
${MUSHROOM_LINE}
- Use official English names for species, moves, and official items. Write nicknames and story-only items in the story's language.
- Changes listed in <pkb-log> are already applied, including any that {{user}}'s message also describes.

### Example
After a time skip with level gains, a capture, and a gift:
\`\`\`
<pkb-change>
level: #1 +3
add: Pidgey Lv7
item: ${ITEM_EXAMPLES[lang].map} +1
</pkb-change>
\`\`\``;

export const BADGE_FORMAT = 'badge: Badge Name';
export const BADGE_LINE = '- badge: A Gym Badge {{user}} earns in the story, or an island trial or grand trial {{user}} clears, by its official English name (e.g., Boulder Badge). Current Badges shows those earned and those still to earn in this region.';
export const BADGES_VAR = '$pkb_badges';

export const RANK_LINE = 'Here, the Z-A Royale ranks count as badges: write each rank reached in the badge field (Rank F to Rank A), and the final battle after Rank A once it is won (e.g., badge: Rank F, badge: Z-A Royale Final Battle).';
const SET_LINES = { za: RANK_LINE };

export const RANK_BADGE_LINE = '- badge: A Z-A Royale rank {{user}} reaches in Kalos (Rank F to Rank A), or the final battle once it is won after Rank A, by the name Current Badges lists (e.g., badge: Rank F, badge: Z-A Royale Final Battle). Gym Badges and other League Milestones stay as they are.';

export const MONEY_FORMAT = 'money: +N | -N';
export const MONEY_LINE = '- money: Money {{user}} gets or spends in the story, at the games\' prices (e.g., money: +500 for a reward, money: -300 for a meal). At the start, write the money {{user}} sets out with. Shop purchases and battle prize money are counted on their own, so leave them out.';
const BADGES_SECTION = `\n\n### Current Badges\n{{getvar::${BADGES_VAR.slice(1)}}}`;
const TEACH_FORMAT = '\nteach: #N Move | #N Move forget Move';
const TEACH_LINE = /\n- teach: [^\n]*/;

const changeEntries = new Map();

export function changeEntry({ lang = 'ko', tools = false, dynamax = true, other = false, ranks = false } = {}) {
  const field = other ? BADGE_LINE : ranks ? RANK_BADGE_LINE : null;
  const key = `${langKey(lang)}:${!!tools}:${!!dynamax}:${!!other}:${!other && !!ranks}`;
  if (!changeEntries.has(key)) {
    const text = changeText(langKey(lang), !!tools);
    if (text.split(`\n${MUSHROOM_LINE}\n`).length !== 2) throw new Error('CHANGE_ENTRY: no single Max Mushrooms line');
    const plain = dynamax ? text : text.replace(`\n${MUSHROOM_LINE}\n`, '\n');

    const formats = other ? `\n${BADGE_FORMAT}\n${MONEY_FORMAT}` : `\n${BADGE_FORMAT}`, lines = other ? `\n${BADGE_LINE}\n${MONEY_LINE}` : `\n${field}`;
    changeEntries.set(key, field ? after(after(after(plain, '{{getvar::pkb_bag}}', BADGES_SECTION, 'CHANGE_ENTRY'), TEACH_FORMAT, formats, 'CHANGE_ENTRY'),
      TEACH_LINE.exec(plain)[0], lines, 'CHANGE_ENTRY') : plain);
  }
  return changeEntries.get(key);
}

export function badgesText(state, region, game = null, { league = false } = {}) {
  const earned = earnedBadges(state).filter(id => !isChampion(badgeById(id)) && !(league && inLeague(badgeById(id)))).map(id => badgeById(id).name[1]);
  const regionName = KNOWN_REGIONS.find(r => r.id === region)?.name ?? null;
  const set = badgeSetOf(region, game);
  const listed = regionName && BADGES.some(badge => badge.region === set) && (!league || set !== region);
  const left = listed ? [`Left in ${regionName}: ${badgesLeft(state, region, game).map(b => b.name[1]).join(', ') || 'None'}`] : [];
  const line = set !== region && !league ? SET_LINES[game] : null;
  return `[Badges | Earned: ${earned.join(', ') || 'None'}${left.map(part => ` | ${part}`).join('')}]${line ? `\n${line}` : ''}`;
}

export const CHANGE_ENTRY = changeEntry();
export const CHANGE_ENTRY_NO_DYNAMAX = changeEntry({ dynamax: false });

const section = (text, name) => {
  const start = text.indexOf(`### ${name}\n`);
  const ends = ['\n### ', '\n## '].map(h => text.indexOf(h, start + 1)).filter(i => i >= 0);
  return text.slice(start, ends.length ? Math.min(...ends) : undefined).trim();
};

const blockPart = entry => ['Format', 'Field Descriptions', 'Example'].map(name => section(withRaidVars(entry, false), name)).join('\n\n');

export const BATTLE_BLOCK_PART = blockPart(BATTLE_ENTRY);

export const LEVEL_LINE = "- Choose an opponent and levels that fit the story and {{user}}'s party. Named characters keep their usual strength.";
const FIELDS_END = '\n\n### Battle Results\n';
if (BATTLE_ENTRY.split(FIELDS_END).length !== 2) throw new Error('BATTLE_ENTRY: no single Battle Results heading after Field Descriptions');

export const BATTLE_REGION_FORMAT = 'region: region';

export const BATTLE_REGION_LINE_009 = '- region: The region where the battle takes place (e.g., Kanto, Paldea).';

export const BATTLE_REGION_LINE = `- region: The region where the battle takes place. One of: ${KNOWN_REGIONS.map(r => r.name).join(', ')}.`;
const PLACE_FORMAT = '\nplace: place\n';
const PLACE_LINE = /(\n- place: [^\n]*)/;
if (BATTLE_ENTRY.split(PLACE_FORMAT).length !== 2 || (BATTLE_ENTRY.match(new RegExp(PLACE_LINE, 'g')) ?? []).length !== 1) throw new Error('BATTLE_ENTRY: no single place line');

const REGIONED = BATTLE_ENTRY.replace(PLACE_FORMAT, `\nplace: place\n${BATTLE_REGION_FORMAT}\n`).replace(PLACE_LINE, `$1\n${BATTLE_REGION_LINE}`);
export const BATTLE_ENTRY_OTHER_010 = REGIONED.replace(FIELDS_END, `\n${LEVEL_LINE}${FIELDS_END}`);
const EXAMPLE_PLACE = '\nplace: Mt. Moon';

const withScene = (entry, name) => after(after(after(entry, `\n${BATTLE_REGION_FORMAT}`, `\n${SCENE_FORMAT}`, name),
  `\n${BATTLE_REGION_LINE}`, `\n${SCENE_LINE}`, name), EXAMPLE_PLACE, `\n${SCENE_EXAMPLE}`, name);

export const BATTLE_ENTRY_OTHER = withScene(BATTLE_ENTRY_OTHER_010, 'BATTLE_ENTRY_OTHER');

const BATTLE_ENTRY_SCENE = withScene(REGIONED, 'BATTLE_ENTRY_SCENE');

export const genLine = gen => `- Battles in this story follow Generation ${gen} rules, so Battle Blocks use only the Pokémon, moves, items and battle gimmicks that generation has.`;

export { genLineRows };
const rowsLines = gen => genLineRows(gen);

export const GEN_LINE_NORMALLY = gen => `- Battles in this story follow Generation ${gen} rules, so Battle Blocks normally use only the Pokémon, moves, items and battle gimmicks that generation has. When the story or roleplay calls for a Pokémon or item from another generation, use it.`;
export const GEN_LINE_ROWS_NORMALLY = gen => `- Battles in this story follow Generation ${gen} rules, so Battle Blocks normally use only the Pokémon, moves and items that had appeared by Generation ${gen}. When the story or roleplay calls for a Pokémon or item from another generation, use it.`;

export const HELD_LINE = " This includes Mega Evolution and Z-Moves: when the story has a Trainer use one, write the Mega Stone or Z-Crystal as that Pokémon's item. Ordinary Trainers do not have them.";

export const genLineHeld = (gen, rows = false) => (rows ? `${GEN_LINE_ROWS_NORMALLY(gen)}${engineHas(gen, 'mega') ? HELD_LINE : ''}` : GEN_LINE_NORMALLY(gen));

export const WRITTEN_FIELDS = "- tera, dynamax: Only on a Pokémon that uses the gimmick in this battle, one per Trainer for each gimmick. tera and its Tera Type (e.g., tera Fire) means it Terastallizes; dynamax, with no value, means it Dynamaxes (e.g., pokemon: Snorlax Lv50 | dynamax); gigantamax before its species means it Gigantamaxes. Leave them off every other Pokémon.";

export const WRITTEN_LINE = " This includes Mega Evolution, Z-Moves, Terastallization and Dynamax: when the story has a Trainer use one, mark that Pokémon (its Mega Stone or Z-Crystal as its item, tera and its type, dynamax, or gigantamax before its species). Ordinary Trainers do not have them.";

export const WRITTEN_EARLY_LINE = " This includes Terastallization and Dynamax: when the story has a Trainer use one, mark that Pokémon (tera and its type, dynamax, or gigantamax before its species). Ordinary Trainers do not have them.";
const withWrittenFields = entry => entry.replace(/^(- pokemon: .*gender, shiny), tera(, ivs .*)$/m, (_, before, after) =>
  `${before}${after}\n${WRITTEN_FIELDS}`);

const genLineOf = (gen, rows, normally = false) => (normally ? genLineHeld(gen, rows) : rows ? rowsLines(gen) : genLine(gen));
export function genLineWritten(gen) {
  const line = engineHas(gen, 'mega') ? WRITTEN_LINE : WRITTEN_EARLY_LINE;
  return gen ? `${GEN_LINE_ROWS_NORMALLY(gen)}${line}` : `-${line}`;
}

function withGenLine(entry, gen, rows = false, normally = false, written = false) {
  if (written && rows) return withWrittenFields(entry).replace(FIELDS_END, `\n${genLineWritten(gen)}${FIELDS_END}`);
  return gen ? entry.replace(FIELDS_END, `\n${genLineOf(gen, rows, normally)}${FIELDS_END}`) : entry;
}

export const ORIGINAL_LINE = "- Opponents' levels follow the original games, not {{user}}'s party, even when {{user}} is far ahead: a Trainer has the levels Trainers have at that place in the games, and Gym Leaders, Elite Four members and Champions bring their original levels and teams. A Trainer's ace is a few levels above the rest of the team.";

const LEVEL_BASE = Object.freeze({ party: "{{user}}'s party", original: 'their levels in the games' });
export const DIFFICULTY_LINES = Object.freeze({
  easy: base => `- Difficulty easy: Trainers keep the usual number of Pokémon, at levels a little below ${base}, so {{user}} can win.`,
  hard: base => `- Difficulty hard: Trainers have levels a little above ${base}, a full team, and held items.`,
  max: base => `- Difficulty max: Trainers bring full teams at levels a little above ${base}, their Pokémon still from the region and in character, but built the way competitive players would: held items, and moves, abilities and natures that work together. That extra edge should make the fight hard, not hopeless.`,
});

export const LEVEL_RANGE_LINE = '- A level range given for a place is its level in the original games; the level and difficulty lines here adjust from it.';

export function strengthLines({ other = false, level = 'base', difficulty = 'normal', masked = false } = {}) {
  if (!other && !masked) return [];
  const goes = levelIn(level, other);
  const levelLine = goes === 'original' ? ORIGINAL_LINE : goes === 'match' || other ? LEVEL_LINE : null;
  const line = DIFFICULTY_LINES[difficulty]?.(goes === 'original' ? LEVEL_BASE.original : LEVEL_BASE.party);
  return [levelLine, line].filter(Boolean);
}

export const strengthMasked = ({ other = false, ...rest } = {}) => !other && strengthLines({ other, ...rest }).length > 0;
const STRENGTH_DEFAULT = { true: [LEVEL_LINE], false: [] };
const sameLines = (a, b) => a.length === b.length && a.every((line, i) => line === b[i]);

const withStrength = (entry, other, lines) => {
  if (sameLines(lines, STRENGTH_DEFAULT[!!other])) return entry;
  const plain = other ? entry.replace(`\n${LEVEL_LINE}${FIELDS_END}`, FIELDS_END) : entry;
  return lines.length ? plain.replace(FIELDS_END, `\n${lines.join('\n')}${FIELDS_END}`) : plain;
};

const strengthOf = (other, rule) => {
  const lines = strengthLines({ other: !!other, level: rule?.level, difficulty: rule?.difficulty, masked: rule?.masked === true });
  return !other && lines.length ? [LEVEL_RANGE_LINE, ...lines] : lines;
};

export const battleBlockPart = (gen, rows = false, other = false, normally = false, written = false) => (other ? blockPart(withGenLine(BATTLE_ENTRY_SCENE, gen, rows, normally, written))
  : gen || written ? blockPart(withGenLine(BATTLE_ENTRY, gen, rows, normally, written)) : BATTLE_BLOCK_PART);

export const DEN_VAR = '$pkb_den';
export const denLine = ({ stars, rare }) => `- Today a Max Raid den is glowing nearby (${stars}★, a ${rare ? 'purple' : 'red'} beam of light). Show it only in a response that ends with a Zone Block, as {{user}} heads out into the wild; that Zone Block's card opens the raid, so the den needs no Battle Block of its own. A battle or event already under way comes first.`;

export const denText = den => (den ? denLine(den) : '');
const DEN_PART = `\n{{getvar::${DEN_VAR.slice(1)}}}`;

export const ZONE_LORE = `${ZONE_ENTRY}${DEN_PART}`;
export const ZONE_LORE_OTHER = `${ZONE_ENTRY_OTHER}${DEN_PART}`;

export const keyItemsLine = keyItems => `- Battle gimmicks in this story need their key items in the bag: ${keyItems}. Add one with an item line at the start of a journey where it belongs (e.g., a Dynamax Band for a journey in Galar, a Key Stone for a Pokémon that can Mega Evolve), or later when someone in the story hands it over at a natural moment, as in the games.`;

export const KEY_ITEMS = Object.freeze([['mega', 'keystone', 'Key Stone'], ['z', 'zring', 'Z-Ring'], ['dynamax', 'dynamaxband', 'Dynamax Band'],
  ['tera', 'teraorb', 'Tera Orb']].map(Object.freeze));

export function keyItemsText(state, gimmicks, { champions = false } = {}) {
  if (!Array.isArray(gimmicks)) return null;
  const owned = new Set(oneOfsOwned({ bag: {}, ...state }));
  const left = KEY_ITEMS.filter(([g, id]) => gimmicks.includes(g) && !(champions && g === 'mega') && !owned.has(id)).map(([, , words]) => words);
  if (!left.length) return null;
  return keyItemsLine(left.length > 1 ? `${left.slice(0, -1).join(', ')} and ${left.at(-1)}` : left[0]);
}

export const GAME_ENTRY = `@@depth 0

## Pokémon Game
In this story, Pokémon do not live in the real world. They exist only in a Pokémon game (an app on a smartphone or a game console) that people in this world play.
- {{user}}'s party, storage and bag are {{user}}'s team and items in the game.
- Battles happen in the game. When {{user}} battles a friend through the game, output a Battle Block: the opponent is the friend's team in the game, and name is the friend's name.
- The shop, the wild zone, fishing and Max Raid Battles all happen in the game.
- Money in the blocks and in [Battle Result] lines is the game's money.
- Items are all items in the game: only items obtained in the game go into the bag. Things bought or found in real life (e.g., a snack from a convenience store) do not.
- region and place are the ones in the game; when the story does not say, keep the latest ones.
- time and date follow the real world's clock.
- Narrate Pokémon, battles and items as the game screen shows them.`;

const PREFIX = '포켓몬 배틀 · ';
const TRAINER_PREFIX = `${PREFIX}지난 배틀 · `;
const comment = (name, content) => `${PREFIX}${name} (판 ${hashKey(content).slice(0, 6)})`;

const LORE_INSERT_ORDER = 935;
/** The entries with their insert orders, in the listed order */
const withOrder = entries => entries.map((e, i) => ({ ...e, insertorder: LORE_INSERT_ORDER - i }));

const entriesOf = (battle, change = CHANGE_ENTRY, other = false, game = false) => [
  { name: '배틀 블록', content: battle, battle: true },
  { name: '상점', content: other ? SHOP_ENTRY_OTHER : SHOP_ENTRY },
  { name: '포켓몬 변경', content: change },
  { name: '야생 구역', content: other ? ZONE_LORE_OTHER : ZONE_LORE, battle: true },
  ...(other && game ? [{ name: '게임 속', content: GAME_ENTRY }] : []),
].map(e => ({ ...e, comment: comment(e.name, e.content) }));

const MAINLINE_LORE = Object.freeze({ gen: null, dynamax: true });

export const loreRuleOf = (value, gen, myGimmicks = null, normally = false) => ({ ...(myGimmicks
  ? { gen: Number.isInteger(gen) ? gen : null, rows: true,
    dynamax: gimmicksFor(myGimmicks, { rule: value === 'champions' ? 'champions' : gen ?? DEFAULT_GEN, region: 'galar', dynamax: true }).includes('dynamax') }
  : { gen: Number.isInteger(gen) ? gen : null, dynamax: value === 'mainline' || gen === 8 }), ...(normally ? { normally: true } : {}) });

export const LORE_ENTRIES = entriesOf(BATTLE_ENTRY);

export const LORE_ENTRIES_OTHER = entriesOf(BATTLE_ENTRY_OTHER, changeEntry({ other: true }), true);
const ruleEntries = new Map();

export function loreEntries(other, rule = MAINLINE_LORE) {
  const gen = rule?.gen ?? null, dynamax = rule?.dynamax !== false, rows = rule?.rows === true, lang = langKey(rule?.lang), tools = rule?.tools === true;
  const game = !!other && rule?.game === true;
  const ranks = !other && rule?.ranks === true;
  const normally = rule?.normally === true;
  const written = rows && rule?.written === true;
  const strength = strengthOf(other, rule), plain = sameLines(strength, STRENGTH_DEFAULT[!!other]);
  if (gen === null && dynamax && lang === 'ko' && !tools && plain && !game && !ranks && !written) return other ? LORE_ENTRIES_OTHER : LORE_ENTRIES;
  const key = `${!!other}:${gen}:${dynamax}:${rows}:${lang}:${tools}:${strength.join('\n')}:${game}:${ranks}:${normally ? 'normally' : ''}:${written}`;
  if (!ruleEntries.has(key)) {
    ruleEntries.set(key, entriesOf(withGenLine(withStrength(other ? BATTLE_ENTRY_OTHER : BATTLE_ENTRY, other, strength), gen, rows, normally, written),
      changeEntry({ lang, tools, dynamax, other: !!other, ranks }), !!other, game));
  }
  return ruleEntries.get(key);
}

const kindOf = (chat, other) => other ?? (otherBotMark(chat) || kindIn(chat)) ?? false;

const fixedFor = (chat, other, battles, rule) => withOrder(loreEntries(kindOf(chat, other), rule)).filter(e => battles || !e.battle);

const isOurs = entry => typeof entry?.comment === 'string' && entry.comment.startsWith(PREFIX);
const isTrainer = entry => isOurs(entry) && entry.comment.startsWith(TRAINER_PREFIX);
const isFixed = entry => isOurs(entry) && !isTrainer(entry);

export const trainerEntries = chat => (chat?.localLore ?? []).filter(isTrainer);

const newUuid = () => globalThis.crypto.randomUUID();

export function setLore(chat, on, { newId = newUuid, other = botJudged(chat), battles = true, rule = MAINLINE_LORE } = {}) {
  if (loreInLine(chat, on, other, battles, rule)) return false;
  const kind = on && kindOf(chat, other);
  const before = chat.localLore ?? [];
  chat.localLore = on ? [...before.filter(entry => !isFixed(entry)), ...fixedFor(chat, kind, battles, rule).map(e => ({ key: '', secondkey: '', insertorder: e.insertorder, comment: e.comment, mode: 'normal',
    alwaysActive: true, selective: false, useRegex: false, id: newId(), content: e.content }))] : before.filter(entry => !isOurs(entry));
  // Compatibility-mode marker: entries wrapped in the bot card (story/compat.mjs) are dropped in this chat
  chat.scriptstate ??= {};
  if (on) chat.scriptstate[COMPAT_KEY] = '1';
  else { delete chat.scriptstate[COMPAT_KEY]; writeVars(chat, null); }

  if (kind) chat.scriptstate[OTHER_KEY] = '1'; else delete chat.scriptstate[OTHER_KEY];

  if (on && maskedFor(kind, rule)) chat.scriptstate[STRENGTH_KEY] = '1'; else delete chat.scriptstate[STRENGTH_KEY];
  return true;
}
const COMPAT_KEY = `$${COMPAT_VAR}`;
const OTHER_KEY = `$${OTHER_BOT_VAR}`;
const STRENGTH_KEY = `$${STRENGTH_VAR}`;
const maskedFor = (kind, rule) => strengthMasked({ other: !!kind, level: rule?.level, difficulty: rule?.difficulty, masked: rule?.masked === true });
const compatOn = chat => chat?.scriptstate?.[COMPAT_KEY] === '1';
export const hasLore = chat => (chat?.localLore ?? []).some(isOurs);

export const loreInLine = (chat, on, other = botJudged(chat), battles = true, rule = MAINLINE_LORE) => (on ? loreUpToDate(chat, other, battles, rule)
  : !hasLore(chat) && ![COMPAT_KEY, OTHER_KEY, STRENGTH_KEY, BADGES_VAR, DEN_VAR, RAID_FORMAT_VAR, RAID_VAR, ...Object.values(VARS)].some(name => name in (chat?.scriptstate ?? {})));

export function loreUpToDate(chat, other = botJudged(chat), battles = true, rule = MAINLINE_LORE) {
  const kind = kindOf(chat, other);
  return compatOn(chat) && otherBotMark(chat) === kind && (chat.scriptstate?.[STRENGTH_KEY] === '1') === maskedFor(kind, rule)
    && entriesAre(chat, fixedFor(chat, kind, battles, rule));
}
function entriesAre(chat, entries) {
  const ours = (chat?.localLore ?? []).filter(isFixed);
  return ours.length === entries.length && entries.every((e, i) => ours[i]?.comment === e.comment && ours[i]?.content === e.content && ours[i]?.insertorder === e.insertorder);
}

const LORE_RULES = [null, ...GENS].flatMap(gen => [true, false].flatMap(dynamax => [false, true].flatMap(rows => ['ko', 'en'].flatMap(lang => [false, true]
  .flatMap(tools => [false, true].map(game => ({ gen, dynamax, rows, lang, tools, game })))))));
function kindIn(chat) {
  for (const other of [true, false]) if (LORE_RULES.some(rule => entriesAre(chat, withOrder(loreEntries(other, rule))))) return other;
  return null;
}

// -- Rematch lorebook -----------------------------------------

export function pastBattleLine(trainer, { lang = 'ko', en = null } = {}) {
  const namer = createNamer({ lang, en });
  const team = trainer.team.map(mon => `${namer.species(mon.species)} Lv${mon.level}`).join(', ');
  return `[Last Battle | Opponent: ${trainer.name} | Outcome: ${outcomeText(trainer.outcome)} | Team: ${team}]`;
}

// The lorebook key field is split by commas - commas inside a name become spaces
const loreKey = name => name.replaceAll(',', ' ').replace(/\s+/g, ' ').trim();

export function trainerLore(state, { lang = 'ko', en = null } = {}) {
  return Object.values(trainersOf(state)).map(trainer => {
    const content = pastBattleLine(trainer, { lang, en });
    return { key: [...new Set([trainer.personal, trainer.name].map(loreKey))].join(','), secondkey: '', insertorder: LORE_INSERT_ORDER - LORE_ENTRIES.length,
      comment: comment(`지난 배틀 · ${trainer.name}`, content), mode: 'normal', alwaysActive: false, selective: false, useRegex: false, content };
  });
}

export function writeTrainerLore(chat, entries, { newId = newUuid } = {}) {
  const before = chat.localLore ?? [];
  const now = before.filter(isTrainer);
  const want = entries ?? [];
  const same = now.length === want.length && want.every((e, i) => ['key', 'comment', 'content', 'insertorder'].every(k => now[i][k] === e[k]));
  if (same) return false;
  chat.localLore = [...before.filter(entry => !isTrainer(entry)), ...want.map(e => ({ ...e, id: newId() }))];
  return true;
}

// -- Chat variables (line shapes verbatim) ---------------------

export const VARS = { party: '$pkb_party', storage: '$pkb_storage', bag: '$pkb_bag' };

export function breedingLabels(state) {
  const slots = (state?.breeding ?? []).map(uid => (state.party ?? []).findIndex(m => m.uid === uid) + 1);
  return slots.length === 2 && slots.every(n => n > 0) ? slots.sort((a, b) => a - b).map(ownLabel) : null;
}

export const LEAD_ITEMS = ['cleansetag', 'pureincense'];
export const leadItemLine = (id, namer) => `${namer.items(id)} held by the lead Pokémon: wild Pokémon appear less often.`;

const KIND_LABEL = { double: ['Double Battle'], tag: ['Tag Battle'] };

export const BAG_MONEY = n => `Money: ¥${Number(n).toLocaleString('en-US')}`;

export function varTexts(state, { sim, battle = null, lang = 'ko', en = null, effectItems = true, badges = null, keyItems = null, den = undefined, raids = undefined,
  abilities = true, money = null } = {}) {
  const namer = createNamer({ lang, en });
  const item = id => customText(state, id) ?? namer.items(id);
  const party = [];
  if (battle) {
    const { spec } = battle;
    const opponent = `Opponent: ${opponentText(spec, namer)}`;
    if (battle.pending) party.push(`[Battle Pending | ${opponent}]`);
    else {
      const kind = battleKind(battle.now);
      const turn = Number.isInteger(battle.turn) && battle.turn > 0 ? [`Turn: ${battle.turn}`] : [];

      const fields = battle.raid ? [raidOpponent(spec, namer), RAID_FIELD(battle.raid), ...RAID_PARTNERS_FIELD(spec)]
        : [...(KIND_LABEL[kind] ?? []), opponent, ...partnerField(spec, kind)];
      party.push(`[${['Battle In Progress', ...fields, ...turn].join(' | ')}]`);

      if (battle.stage > 1) party.push(BACK_TO_BACK.defeatedLine(spec, battle.stage));

      if (battle.commands && battle.now) party.push(...battleStatusLines(battle.now, namer, spec), actRules(battle.now, { tools: battle.tools !== false, gimmicks: battle.gimmicks, opponent: battle.opponentGimmicks }));
    }
  }
  (state?.party ?? []).forEach((mon, i) => {
    // an egg takes its slot (#n) and says nothing of what hatches from it
    if (isEgg(mon)) { party.push(`[${ownLabel(i + 1)} | Egg]`); return; }
    const hp = sim ? hpPercentOf(sim, mon, stateFormat(state), state) : mon.hp === 0 ? 0 : 100;
    const status = hp === 0 ? 'Fainted' : STATUS_EN[mon.status || ''] ?? 'Normal';
    const fields = [ownLabel(i + 1), `Species: ${namer.species(mon.set.species)}`];
    if (mon.set.name) fields.push(`Nickname: ${mon.set.name}`);
    fields.push(`Level: ${mon.set.level}`, `HP: ${hp}%`, `Status: ${status}`);
    if (abilities && mon.set.ability) fields.push(`Ability: ${namer.abilities(mon.set.ability)}`);
    fields.push(`Item: ${mon.set.item ? item(mon.set.item) : 'None'}`);

    fields.push(`Ball: ${namer.items(mon.ball || 'pokeball')}`);
    fields.push(`Moves: ${(mon.set.moves ?? []).map(m => namer.moves(m)).join(', ') || 'None'}`);

    if (mon.evolveLocked === true) fields.push(EVOLVE_LOCK_FIELD);
    party.push(`[${fields.join(' | ')}]`);
  });
  if (!(state?.party ?? []).length) party.push('[Own Pokémon | None]');

  const lead = state?.party?.[0];
  if (lead && !isEgg(lead) && LEAD_ITEMS.includes(lead.set?.item)) party.push(leadItemLine(lead.set.item, namer));

  const pair = breedingLabels(state);
  if (pair) party.push(`[Breeding | ${pair.join(' & ')} are being raised together]`);
  const storage = (state?.box ?? []).map((mon, i) => `${i + 1}: ${isEgg(mon) ? 'Egg' : nicknamed(mon.set.name, namer.species(mon.set.species))}`);
  const items = Object.entries(state?.bag ?? {}).filter(([, n]) => n > 0).map(([id, n]) => `${item(id)} ×${n}${bagTags(state, id, effectItems)}`);
  return {
    party: party.join('\n'),
    storage: `[Storage | ${storage.length ? storage.join(' | ') : 'Empty'}]`,
    bag: [`[Bag | ${[...(Number.isFinite(money) ? [BAG_MONEY(money)] : []), ...(items.length ? items : ['Empty'])].join(' | ')}]`, keyItems ? keyItemsText(state, keyItems.gimmicks, keyItems) : null].filter(Boolean).join('\n'),
    ...(badges ? { badges: badgesText(state, badges.region ?? null, badges.game ?? null, { league: !!badges.league }) } : {}),
    ...(den !== undefined ? { den: denText(den) } : {}),
    ...(raids !== undefined ? raidTexts(!!raids) : {}),
  };
}

export const EVOLVE_LOCK_FIELD = 'Evolution: Stopped';

const bagTags = (state, id, tools = true) => {
  const info = customInfo(state, id);
  if (!tools && TOOL_EFFECTS.includes(info?.effect)) return '';
  const owner = info?.owner ? ownerName(state, id) : '';
  const parts = [info?.effect, owner && `for ${owner}`].filter(Boolean);
  return parts.length ? ` (${parts.join(' ')})` : '';
};

export function writeVars(chat, texts) {
  chat.scriptstate ??= {};
  let changed = false;

  for (const [k, name] of [...Object.entries(VARS), ['badges', BADGES_VAR], ['den', DEN_VAR], ['raidFormat', RAID_FORMAT_VAR], ['raid', RAID_VAR]]) {
    const value = texts ? texts[k] : undefined;
    if (value === undefined) { if (name in chat.scriptstate) { delete chat.scriptstate[name]; changed = true; } continue; }
    if (chat.scriptstate[name] !== value) { chat.scriptstate[name] = value; changed = true; }
  }
  return changed;
}
