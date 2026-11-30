const SWITCH_LINE = /^\|(switch|drag)\|/;

export function installIllusions(battle) {
	const list = battle.storyIllusions = [];
	const actions = battle.actions;
	const { switchIn } = actions;
	actions.switchIn = function (pokemon, ...rest) {
		const from = battle.log.length;
		const result = switchIn.call(this, pokemon, ...rest);
		const disguise = pokemon?.illusion;
		if (disguise && disguise !== pokemon) {
			const at = battle.log.findIndex((line, i) => i >= from && SWITCH_LINE.test(line));
			if (at >= 0) list.push({ at, species: pokemon.species.name, name: pokemon.name });
		}
		return result;
	};
}

const disguisedNow = battle => battle.sides.flatMap(side => side?.active ?? []).filter(p => p && !p.fainted && p.illusion && p.illusion !== p).map(p => ({
	uid: p.m?.uid,
	look: { species: p.illusion.species.name, name: p.illusion.name, level: battle.ruleTable.has('illusionlevelmod') ? p.illusion.level : p.level,
		moves: p.illusion.baseMoveSlots.map(slot => slot.id) },
}));

export const illusionResult = battle => {
	if (!battle.storyIllusions?.length) return {};
	const disguised = disguisedNow(battle);
	return { illusions: battle.storyIllusions.map(entry => ({ ...entry })), ...(disguised.length ? { disguised } : {}) };
};
