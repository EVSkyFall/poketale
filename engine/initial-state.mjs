import { applyPpUps, ppUpCount } from './pp.mjs';
import { injectStatus, openHeld, restrictTrainerGimmicks, restoreSpread } from './showdown-compat.mjs';
import { STATS } from './mon.mjs';

export function installInitialState(sim, battle, seats, sets) {
	const baseFormat = battle.format;
	battle.format = Object.create(baseFormat, {
		onBattleStart: {
			value() {
				for (const side of battle.sides) applyInitialState(sim, side, seats[side.id].team, sets[side.id]);
				baseFormat.onBattleStart?.call(this);
			},
		},
	});
}

export function recordStartForms(battle, sets, whole = {}) {
	for (const side of battle.sides) {
		for (const pokemon of side.pokemon) {
			const at = side.team.indexOf(pokemon.set);
			const set = sets[side.id][at], before = whole[side.id]?.[at];
			pokemon.m.start = { species: battle.dex.species.get(set.species).name, ability: set.ability,

				...(set.gigantamax === true ? { gigantamax: true } : {}), ...(Number.isInteger(set.dynamaxLevel) ? { dynamaxLevel: set.dynamaxLevel } : {}),

				...(before ? { whole: { item: before.item, nature: before.nature, gender: before.gender, ivs: { ...before.ivs } } } : {}) };
		}
	}
}

export const startsFainted = member => (member.hp !== undefined ? Math.trunc(member.hp) <= 0 : member.hpPercent !== undefined && member.hpPercent <= 0);

function applyInitialState(sim, side, team, sets) {

	side.pokemon.forEach((pokemon, i) => {
		const member = team[i];
		pokemon.m.uid = member.uid;

		if (side.battle.dex.currentMod === 'champions') pokemon.m.evs = Object.fromEntries(STATS.map(s => [s, member.set?.evs?.[s] ?? 0]));

		restoreSpread(side.battle, pokemon, sets[i]);
		if (member.partner) pokemon.m.partner = member.partner;
		if (member.trainer) pokemon.m.trainer = member.trainer; // a second opposing trainer's Pokemon on p2 (battleShape)
		if (member.split) pokemon.m.split = true; // a lone opposing trainer's Pokemon at its second seat (battleShape)
		if (member.teamSlot !== undefined) pokemon.m.teamSlot = member.teamSlot; // its place in that trainer's own team (battleShape)
		if (member.natureOrig) pokemon.m.natureOrig = member.natureOrig;
		if (member.ot) pokemon.m.ot = member.ot;
		if (member.heldCustom) pokemon.m.heldCustom = member.heldCustom;
		if (member.noTera) pokemon.m.noTera = true;
		if (member.dynamaxAce) pokemon.m.dynamaxAce = true;
		if (member.trainerGimmicks) restrictTrainerGimmicks(pokemon, member.trainerGimmicks);
		if (member.heldGimmick) { pokemon.m.heldGimmick = member.heldGimmick; openHeld(pokemon); }
		if (member.evolveLocked === true) pokemon.m.evolveLocked = true;

		applyPpUps(side.battle, pokemon, member.ppUps);

		const crowned = pokemon.m.crowned;
		if (crowned) {
			const ironHead = sim.Dex.moves.get('ironhead');
			const ups = ppUpCount(ironHead, Object.entries(member.ppUps || {}).find(([id]) => sim.Dex.toID(id) === 'ironhead')?.[1]);
			const maxpp = side.battle.calculatePP(ironHead, ups);
			const given = Object.entries(member.pp || {}).find(([id]) => sim.Dex.toID(id) === 'ironhead')?.[1];
			Object.assign(crowned, { ppUps: ups, maxpp, pp: given === undefined ? maxpp : Math.max(0, Math.min(maxpp, given)) });
		}
		// remaining PP is kept as-is for fainted Pokemon too
		for (const [moveid, pp] of Object.entries(member.pp || {})) {
			if (crowned && sim.Dex.toID(moveid) === 'ironhead') continue;
			const slot = pokemon.moveSlots.find(s => s.id === sim.Dex.toID(moveid));
			if (!slot) {

				if (side.battle.gen < 9 && (member.set?.moves ?? []).some(m => sim.Dex.toID(m) === sim.Dex.toID(moveid))) continue;
				throw new Error(`${member.uid}: 기술 "${moveid}" 이 없습니다`);
			}
			slot.pp = Math.max(0, Math.min(slot.maxpp, pp));
		}

		let hp = pokemon.maxhp;
		if (member.hp !== undefined) hp = member.hp;
		else if (member.hpPercent !== undefined) hp = Math.round(pokemon.maxhp * member.hpPercent / 100);
		hp = Math.max(0, Math.min(pokemon.maxhp, Math.trunc(hp)));
		if (member.hpPercent > 0 && hp === 0) hp = 1;
		pokemon.hp = hp;

		if (startsFainted(member)) {
			pokemon.fainted = true;
			pokemon.status = 'fnt';
			side.pokemonLeft--;
			return;
		}

		const status = member.status || '';
		if (status) {

			const battle = side.battle, champions = battle.dex.currentMod === 'champions';
			injectStatus(battle, pokemon, status, {
				sleepTurns: member.sleepTurns ?? (champions ? battle.sample([2, 3, 3]) : battle.random(2, 5)),
				freezeTurns: champions ? 3 : undefined,
			});
		}
	});

	let alive = side.pokemon.filter(p => !p.fainted);
	if (!alive.length) throw new Error(`${side.id}: 싸울 수 있는 포켓몬이 없습니다`);
	const own = alive.find(p => !p.m.trainer), second = alive.find(p => p.m.trainer);
	if (own && second && side.active.length > 1) alive = [own, second, ...alive.filter(p => p !== own && p !== second)];
	side.pokemon = [...alive, ...side.pokemon.filter(p => p.fainted)];
	side.pokemon.forEach((p, i) => { p.position = i; });
}
