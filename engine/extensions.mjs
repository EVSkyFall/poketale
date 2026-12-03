import { attachLineTags } from './line-tags.mjs';
import { applyFormatRules } from './rules.mjs';
import { installWinner, winnerResult } from './winner.mjs';
import { installInitialState, recordStartForms } from './initial-state.mjs';
import { attachExperience, experienceResult } from './exp.mjs';
import { installBag, bagResult } from './bag.mjs';
import { installRun, runResult } from './run.mjs';
import { installSeats } from './seats.mjs';
import { installField } from './field.mjs';
import { installFriendship } from './friendship.mjs';
import { installCounts } from './counts.mjs';
import { installUsedMoves } from './used-moves.mjs';
import { guardTrainerGimmicks, allowRayquazaMega, blockRayquazaMega, blockZMoves, blockUltraBurst, blockMegaEvo, blockTerastallize, allowTerastallize, allowDynamax, blockDynamax, oldGenMoveForms, crownMoves, keepFormTypes, keepFormOnSwitch, startedGimmicks, sayQuietFailures } from './showdown-compat.mjs';
import { installEraGimmicks, keepStoryGenders } from './era-gimmicks.mjs';
import { runLaterMoves } from './later-moves.mjs';
import { installRaid, raidResult } from './raid.mjs';
import { installIllusions, illusionResult } from './illusions.mjs';
import { formItems, teraForm, toID } from './mon.mjs';
import { ruleGen, generationOf, battleHas } from './generation.mjs';

export const EXTENSIONS = [

	{ name: 'line-tags', at: 'create', install: (sim, battle) => attachLineTags(battle), keys: ['storyLogMeta'], copy: 'strip' },

	{ name: 'rules', at: 'create', install: applyFormatRules, keys: [], copy: 'reapply' },

	{ name: 'gen-gimmicks', at: 'create', install: (sim, battle, { spec }) => {
		if (spec) {
			const gen = ruleGen(spec);
			if (gen != null) battle.storyRuleGen = gen;

			if (Array.isArray(spec.gimmicksOpen)) battle.storyGimmicks = [...spec.gimmicksOpen];
		}
		if (battle.storyRuleGen == null && !Array.isArray(battle.storyGimmicks)) return;
		if (!battleHas(battle, 'mega')) blockMegaEvo(battle);
		if (!battleHas(battle, 'z')) blockZMoves(battle);
		if (!battleHas(battle, 'ultra')) blockUltraBurst(battle);
		if (!battleHas(battle, 'tera')) blockTerastallize(battle);

		else if (Array.isArray(battle.storyGimmicks)) allowTerastallize(battle);
		if (Array.isArray(battle.storyGimmicks) && !battle.storyGimmicks.includes('dynamax')) blockDynamax(battle);

		const held = spec ? [spec.p1, spec.p2, spec.foePartner, spec.partner].flatMap(side => side?.team ?? []) : battle.sides.flatMap(side => side?.pokemon.map(p => p.m) ?? []);
		if (Array.isArray(battle.storyGimmicks) && (['z', 'dynamax'].some(g => battle.storyGimmicks.includes(g)) || held.some(m => m.heldGimmick === 'z'))) oldGenMoveForms(battle);
	}, keys: ['storyRuleGen', 'storyGimmicks'], copy: 'reapply' },

	{ name: 'rayquaza-mega', at: 'create', install: (sim, battle) => {
		if (!battleHas(battle, 'mega')) return;
		if (battle.gen === 9 || (battle.gen === 8 && Array.isArray(battle.storyGimmicks))) allowRayquazaMega(battle);
		else if (battle.gen < 6 && Array.isArray(battle.storyGimmicks)) blockRayquazaMega(battle);
	}, keys: [], copy: 'reapply' },

	{ name: 'dynamax', at: 'create', install: (sim, battle) => {
		if ((battle.gen >= 8 || Array.isArray(battle.storyGimmicks)) && battleHas(battle, 'dynamax')) allowDynamax(battle);
	}, keys: [], copy: 'reapply' },
	{ name: 'trainer-gimmicks', at: 'create', install: (sim, battle, { spec }) => {
		if (spec?.writtenGimmick012) battle.storyWrittenGimmicks = true;
		if (battle.storyWrittenGimmicks) guardTrainerGimmicks(battle);
	}, keys: ['storyWrittenGimmicks'], copy: 'reapply' },

	{ name: 'raid', at: 'create', install: (sim, battle, { raid }) => installRaid(battle, raid), keys: ['storyRaid'], copy: 'reapply',
		fields: ['raid'], result: raidResult },

	{ name: 'quiet-failures', at: 'create', install: (sim, battle) => sayQuietFailures(battle), keys: [], copy: 'reapply' },

	{ name: 'later-moves', at: 'create', install: (sim, battle) => runLaterMoves(battle), keys: [], copy: 'reapply' },

	{ name: 'era-gimmicks', at: 'create', install: (sim, battle, { spec }) => installEraGimmicks(battle, spec), keys: ['storyEraGimmicks'], copy: 'reapply' },

	{ name: 'illusions', at: 'create', install: (sim, battle) => installIllusions(battle), keys: ['storyIllusions'], copy: 'strip',
		fields: ['illusions', 'disguised'], result: illusionResult },

	{ name: 'used-moves', at: 'create', install: (sim, battle) => installUsedMoves(battle), keys: [], copy: 'keep' },
	{ name: 'winner', at: 'create', install: (sim, battle) => installWinner(battle), keys: ['storyWinner'], copy: 'keep',
		fields: ['outcome', 'winner'], result: winnerResult },

	{ name: 'initial-state', at: 'create', install: (sim, battle, { seats, sets }) => installInitialState(sim, battle, seats, sets), keys: [], copy: 'keep' },

	{ name: 'written-forms', at: 'create', install: (sim, battle, { spec }) => {
		if (!spec?.writtenForms) return;
		battle.storyWrittenForms = true;
		atBattleStart(battle, () => { startedGimmicks(battle, teraForm); crownMoves(battle); });
	}, keys: [], copy: 'keep' },

	{ name: 'field', at: 'create', install: (sim, battle, { spec }) => installField(sim, battle, spec), keys: [], copy: 'keep' },

	{ name: 'seats', at: 'create', install: (sim, battle, { seats }) => {
		if (seats ? seats.p2.team.some(member => member.trainer) : battle.sides.some(side => side?.pokemon.some(p => p.m.trainer))) installSeats(battle);
	}, keys: [], copy: 'reapply' },

	{ name: 'gen4-forms', at: 'create', install: (sim, battle, { spec }) => {
		if (battle.gen === 4 && (!spec || spec.writtenForms)) keepFormOnSwitch(battle, pokemon => pokemon.side.n === 0 && lacksFormItem(sim, pokemon, 4));
	}, keys: [], copy: 'reapply' },
	{ name: 'forms-without-item', at: 'players', install: (sim, battle, { spec }) => {
		if (spec?.writtenForms) markFormsWithoutItem(sim, battle, generationOf(ruleGen(spec)));
		keepFormTypes(battle);
	}, keys: [], copy: 'reapply' },

	{ name: 'start-form', at: 'players', install: (sim, battle, { sets, whole }) => recordStartForms(battle, sets, whole), keys: [], copy: 'keep' },

	{ name: 'era-genders', at: 'players', install: (sim, battle) => keepStoryGenders(battle), keys: [], copy: 'keep' },

	{ name: 'waiting', at: 'players', install: (sim, battle, { sets }) => { if (sets.waiting) battle.storyWaiting = sets.waiting; }, keys: ['storyWaiting'], copy: 'strip' },

	{ name: 'friendship', at: 'players', install: (sim, battle, { spec, options }) => { if (options.exp) installFriendship(sim, battle, spec, options); },
		keys: ['events'], copy: 'strip' },

	{ name: 'counts', at: 'players', install: (sim, battle, { spec, options }) => { if (options.exp) installCounts(sim, battle, spec); }, keys: ['events'], copy: 'strip' },

	{ name: 'exp', at: 'players', install: (sim, battle, { spec, options }) => { if (options.exp) attachExperience(sim, battle, spec, options); },
		keys: ['events'], copy: 'strip', fields: ['evolutions', 'learnQueue'], result: experienceResult },

	{ name: 'bag', at: 'caller', install: installBag, keys: ['storyBag', 'storyEnemyItem', 'events'], copy: 'strip',
		fields: ['itemsUsed', 'captured'], result: bagResult },
	// running and forfeit
	{ name: 'run', at: 'caller', install: installRun, keys: ['storyRun', 'events'], copy: 'strip',
		fields: ['ran', 'outcome', 'winner', 'forfeited'], result: runResult },
];

function atBattleStart(battle, fn) {
	const baseFormat = battle.format;
	battle.format = Object.create(baseFormat, { onBattleStart: { value() { fn(); baseFormat.onBattleStart?.call(this); } } });
}

function markFormsWithoutItem(sim, battle, gen) {
	for (const pokemon of battle.sides[0]?.pokemon ?? []) if (lacksFormItem(sim, pokemon, gen)) pokemon.m.formWithoutItem = true;
}

function lacksFormItem(sim, pokemon, gen) {
	const items = formItems(sim.Dex, pokemon.species, gen);
	return items.length > 0 && !items.some(name => toID(name) === pokemon.item);
}

export function installExtensions(sim, battle, at, context) {
	for (const ext of EXTENSIONS) if (ext.at === at) ext.install(sim, battle, context);
}

/** Fields removed while serializing an AI copy */
export const COPY_STRIP_KEYS = [...new Set(EXTENSIONS.filter(ext => ext.copy === 'strip').flatMap(ext => ext.keys))];

/** Extensions re-attached to a restored AI copy */
export function installOnCopy(sim, copy) {
	for (const ext of EXTENSIONS) if (ext.copy === 'reapply') ext.install(sim, copy, {});
}

/** Extension results merged into extractResult (in table order) */
export function extensionResults(battle) {
	const result = {};
	for (const ext of EXTENSIONS) if (ext.result) Object.assign(result, ext.result(battle));
	return result;
}
