import { doublesFormat } from './rules.mjs';
import { allowDynamax } from './showdown-compat.mjs';
import { winnerSide } from './winner.mjs';
import { genHas, ruleGen, formatGenOf } from './generation.mjs';

const deepFreeze = value => {
	if (value && typeof value === 'object') { for (const inner of Object.values(value)) deepFreeze(inner); Object.freeze(value); }
	return value;
};

export const RAID = deepFreeze({

	levels: { source: 'original', value: { 1: [15, 20], 2: [25, 30], 3: [35, 40], 4: [45, 50], 5: [55, 60] } },

	hpMultiplier: { source: 'original', value: { 1: 1.4, 2: 1.6, 3: 1.9, 4: 2.5, 5: 3.0 } },

	perfectIvs: { source: 'original', value: { 1: 1, 2: 1, 3: 2, 4: 3, 5: 4 } },

	barrierAt: { source: 'original', value: { 1: [], 2: [], 3: [{ hp: 0.7, turn: 3 }], 4: [{ hp: 0.7, turn: 3 }], 5: [{ hp: 0.7, turn: 3 }, { hp: 0.4, turn: 6 }] } },

	barrierBars: { source: 'draft', value: { low: 300, high: 680, clamp: { 3: [2, 4], 4: [3, 6], 5: [3, 8] } } },

	barrierDamage: { source: 'draft', value: 0.1 },
	barrierStrongDamage: { source: 'draft', value: 0.2 },

	breakDamage: { source: 'original', value: 1 / 6 },

	barsPerHit: { source: 'original', value: { move: 1, max: 2, ohko: 2 } },

	breakBoosts: { source: 'original', value: { def: -2, spd: -2 } },
	// we lose at the end of this turn
	turnLimit: { source: 'original', value: 10 },

	faintLimit: { source: 'original', value: 4 },

	auraFrom: { source: 'original', value: 3 },

	bossActions: { source: 'draft', value: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 2 } },

	barrierActions: { source: 'original', value: 1 },

	bossMaxMove: { source: 'draft', value: { 1: [1, 3], 2: [1, 3], 3: [1, 3], 4: [1, 3], 5: [1, 3] } },

	bossMaxPerTurn: { source: 'original', value: 1 },

	stormAt: { source: 'original', value: [2, 1] },

	stormFaint: { source: 'original', value: 3 },

	failMoves: { source: 'original', value: ['bugbite', 'curse', 'destinybond', 'explosion', 'incinerate', 'knockoff', 'perishsong', 'pluck', 'selfdestruct',
		'superfang', 'trick', 'switcheroo'] },
	// moves we block: slots belong to their trainers (partners)
	blockedMoves: { source: 'ours', value: ['allyswitch'] },
	// our side's slots (4 - the 4-slot screen) and the most the engine takes
	slots: { source: 'ours', value: 4 },
	maxSlots: { source: 'ours', value: 4 },

	partnerSlots: { source: 'ours', value: [[4], [2, 2], [2, 1, 1], [1, 1, 1, 1]] },
});

export const STARS = Object.freeze([1, 2, 3, 4, 5]);

export function raidNumbers(stars) {
	if (!STARS.includes(stars)) throw new Error(`raid.stars: 1~5 정수여야 합니다 (${JSON.stringify(stars)})`);
	return {
		hpMultiplier: RAID.hpMultiplier.value[stars],
		barrierAt: RAID.barrierAt.value[stars].map(mark => ({ ...mark })),
		barrierDamage: RAID.barrierDamage.value,
		barrierStrongDamage: RAID.barrierStrongDamage.value,
		aura: stars >= RAID.auraFrom.value,
		actions: RAID.bossActions.value[stars],
		barrierActions: RAID.barrierActions.value,
		maxPerTurn: RAID.bossMaxPerTurn.value,
		breakDamage: RAID.breakDamage.value,
		maxMoveChance: [...RAID.bossMaxMove.value[stars]],
		stormAt: [...RAID.stormAt.value],
		stormFaint: RAID.stormFaint.value,
		turnLimit: RAID.turnLimit.value,
		faintLimit: RAID.faintLimit.value,
	};
}

const barrierClamp = stars => [...(RAID.barrierBars.value.clamp[stars] ?? [0, 0])];

export function barrierBars(species, stars) {
	const { low, high } = RAID.barrierBars.value, [min, max] = barrierClamp(stars);
	const total = Object.values(species.baseStats).reduce((sum, n) => sum + n, 0);
	const share = Math.max(0, Math.min(1, (total - low) / (high - low)));
	return min + Math.round((max - min) * share);
}

export const ownerSlots = partners => [...RAID.partnerSlots.value[Math.max(0, Math.min(partners, RAID.partnerSlots.value.length - 1))]];

const RAID_GEN_FROM = 8;
export function raidRule(spec) {
	const rule = ruleGen(spec);
	const open = Array.isArray(spec?.myGimmicks) && rule !== 'champions' ? spec.myGimmicks.includes('dynamax') && formatGenOf(spec.formatid) >= RAID_GEN_FROM
		: genHas(rule, 'dynamax');
	return open ? { ok: true } : { ok: false, reason: 'no-dynamax', rule };
}

/** Checks spec.raid (and what a raid cannot have yet) */
export function checkRaid(spec) {
	const { stars, slots } = spec.raid;
	raidNumbers(stars);
	const rule = raidRule(spec);
	if (!rule.ok) throw Object.assign(new Error(`레이드는 다이맥스가 있는 배틀 규칙(전체·8세대)에서만 열립니다 (${rule.rule})`), { why: 'raid-rule', rule: rule.rule });
	if (slots !== undefined && !(Number.isInteger(slots) && slots >= 1 && slots <= RAID.maxSlots.value)) {
		throw new Error(`raid.slots: 1~${RAID.maxSlots.value} 정수여야 합니다 (${JSON.stringify(slots)})`);
	}
	if (spec.p2?.team?.length !== 1) throw new Error(`레이드 보스(p2)는 한 마리여야 합니다 (${spec.p2?.team?.length})`);
	if (spec.foePartner) throw new Error('레이드에는 상대 둘(foePartner)을 넣을 수 없습니다');
	const partners = raidPartners(spec);
	if (partners.length > RAID.partnerSlots.value.length - 1) throw new Error(`레이드 동료는 ${RAID.partnerSlots.value.length - 1}명까지입니다 (${partners.length})`);
}

export function raidPartners(spec) {
	const list = Array.isArray(spec?.partner) ? spec.partner : spec?.partner ? [spec.partner] : [];
	return list.filter(partner => partner?.team?.length);
}

/** The boss stays Dynamaxed: a large finite count (Infinity is lost in JSON) */
const BOSS_DYNAMAX_TURNS = 9999;

const isBoss = (battle, pokemon) => !!battle.storyRaid && pokemon?.side?.n === 1;
const markHp = (boss, mark) => Math.ceil(boss.maxhp * mark);
const blocked = id => RAID.failMoves.value.includes(id) || RAID.blockedMoves.value.includes(id);

const base = (self, scripts, name) => scripts?.[name] ?? Object.getPrototypeOf(self)[name];

function bossStart(battle, boss) {
	const hp = boss.hp;
	boss.addVolatile('dynamax', boss, battle.dex.conditions.get('dynamax')); // a Condition as the source: a Format cannot be saved
	if (boss.volatiles.dynamax) boss.volatiles.dynamax.turns = BOSS_DYNAMAX_TURNS;
	boss.maxhp = Math.floor(boss.baseMaxhp * battle.storyRaid.hpMultiplier);
	boss.hp = Math.max(1, Math.floor(hp * boss.maxhp / boss.baseMaxhp));
	battle.add('-heal', boss, boss.getHealth, '[silent]');
	boss.side.dynamaxUsed = true;
	boss.ateBerry = true;
	updateBarrier(battle, boss);
}

const breakSource = (battle, raid) => {
	const ours = battle.sides[0].active.filter(p => p && !p.fainted && p.hp);
	return ours.find(p => p.position === raid.breaker) ?? ours[0] ?? null;
};

const nextMark = raid => raid.barrierAt[raid.nextBarrier];

function breakBarrier(battle, boss) {
	const raid = battle.storyRaid;
	battle.add('-story-raid', 'break', boss);
	const extra = Math.min(Math.floor(boss.maxhp * raid.breakDamage), boss.hp - 1);
	if (extra > 0) battle.directDamage(extra, boss);
	const mark = nextMark(raid);
	if (mark && boss.hp <= markHp(boss, mark.hp)) raid.deferred = true;
	const source = breakSource(battle, raid) ?? boss, effect = battle.dex.conditions.get('dynamax');
	for (const [stat, stage] of Object.entries(RAID.breakBoosts.value)) battle.boost({ [stat]: stage }, boss, source, effect);
	raid.breaker = null;
}

function raiseBarrier(battle, boss) {
	const raid = battle.storyRaid;
	const last = raid.nextBarrier === raid.barrierAt.length - 1;
	raid.nextBarrier++;
	raid.deferred = false;
	raid.barrier = raid.shown = barrierBars(boss.species, raid.stars);
	battle.add('-story-raid', 'barrier', boss, raid.barrier);
	if (last) raid.actions += raid.barrierActions;
	if (raid.aura) raid.auraPending = true;
}

function updateBarrier(battle, boss) {
	const raid = battle.storyRaid;
	if (raid.heavy) {
		raid.heavy = false;
		battle.add('-story-raid', 'heavy', boss);
	}
	if (raid.broken) {
		raid.broken = false;
		raid.breaks = (raid.breaks ?? 0) + 1;
		breakBarrier(battle, boss);
	}
	if (raid.barrier && raid.shown !== raid.barrier) {
		raid.shown = raid.barrier;
		battle.add('-story-raid', 'bars', boss, raid.barrier);
	}
	const mark = nextMark(raid);
	if (!raid.barrier && !raid.deferred && mark && boss.hp <= markHp(boss, mark.hp)) raiseBarrier(battle, boss);
}

function takeBars(raid, bars, source) {
	if (bars > 1) raid.heavy = true;
	raid.barrier = Math.max(0, raid.barrier - bars);
	if (!raid.barrier) { raid.broken = true; raid.breaker = source?.position ?? null; }
}

function extraMove(battle, slot) {
	const move = battle.dex.moves.get(slot?.id);
	return !!slot && !slot.disabled && move.exists && move.id !== 'skydrop' && !move.flags.recharge && !move.stallingMove && !blocked(move.id);
}

function writtenExtra(battle, boss, part, maxOk) {
	const found = /^move ([1-9])(?: (-?[1-9]))?( dynamax)?$/.exec(String(part ?? '').trim());
	const slot = found && boss.moveSlots[Number(found[1]) - 1];
	if (!extraMove(battle, slot)) return null;
	const move = battle.dex.moves.get(slot.id);
	const max = found[3] && maxOk && move.category !== 'Status' ? battle.actions.getMaxMove(move, boss) : null;
	const loc = Number(found[2] ?? 0), target = max ? max.target : move.target;
	const targetLoc = loc && battle.actions.targetTypeChoices(target) && battle.validTargetLoc(loc, boss, target) ? loc : 0;
	return { moveid: slot.id, targetLoc, ...(max ? { maxMove: max.id } : {}) };
}

function turnStart(battle, boss) {
	const raid = battle.storyRaid;
	const written = raid.written ?? [];
	raid.written = [];
	const mark = nextMark(raid);
	if (!raid.barrier && mark && battle.turn >= mark.turn) raiseBarrier(battle, boss);
	if (raid.auraPending) aura(battle, boss);
	if (raid.actions <= 1 || boss.getLockedMove()) return;
	const moves = boss.moveSlots.filter(slot => extraMove(battle, slot));
	if (!moves.length) return;
	const main = battle.queue.list.find(action => action.choice === 'move' && action.pokemon === boss);
	let maxLeft = raid.maxPerTurn - (main?.maxMove ? 1 : 0);
	for (let i = 0; i < raid.actions - 1; i++) {
		const action = writtenExtra(battle, boss, written[i], maxLeft > 0) ?? { moveid: battle.sample(moves).id, targetLoc: 0 };
		if (action.maxMove) maxLeft--;

		battle.queue.insertChoice({ choice: 'move', pokemon: boss, ...action, storyRaidExtra: true, subOrder: i + 1 });
	}
}

function aura(battle, boss) {
	const raid = battle.storyRaid;
	raid.auraPending = false;
	battle.add('-story-raid', 'aura', boss);
	raid.auraTurn = battle.turn;
	for (const pokemon of battle.sides[0].active) {
		if (!pokemon || pokemon.fainted || !Object.values(pokemon.boosts).some(Boolean)) continue;
		pokemon.clearBoosts();

		battle.add('-clearboost', pokemon, '[silent]');
	}
	if (Object.values(boss.boosts).some(stage => stage < 0)) {
		for (const stat in boss.boosts) if (boss.boosts[stat] < 0) boss.boosts[stat] = 0;
		battle.add('-clearnegativeboost', boss);
	}
	if (boss.status) boss.cureStatus();
}

/** An effect from our side on the boss while its barrier stands */
const underBarrier = (battle, target, source) => isBoss(battle, target) && !!battle.storyRaid.barrier && !!source && source.side !== target.side;

/** The raid format's rules (this = the battle) */
const RAID_RULES = {
	onBegin() {
		const raid = this.storyRaid;
		if (!raid) throw new Error('레이드 형식은 spec.raid 로만 만듭니다');
		const [us, boss] = this.sides;
		us.active = Array(raid.slots).fill(null);
		us.slotConditions = us.active.map(() => ({}));
		boss.active = [null];
		boss.slotConditions = [{}];
	},
	onSwitchIn(pokemon) {
		if (isBoss(this, pokemon) && !pokemon.volatiles.dynamax) bossStart(this, pokemon);
	},
	onUpdate(pokemon) {
		if (isBoss(this, pokemon)) updateBarrier(this, pokemon);
	},
	onBeforeTurn(pokemon) {
		if (isBoss(this, pokemon)) turnStart(this, pokemon);
	},
	onTryMove(source, target, move) {
		if (!blocked(move.id)) return;
		this.add('-fail', source);
		this.attrLastMove('[still]');
		return null;
	},

	onChargeMove(pokemon, target, move) {
		if (!isBoss(this, pokemon)) return;
		this.attrLastMove('[still]');
		this.addMove('-anim', pokemon, move.name, target);
		return false;
	},
	/** A faint of ours that does not end the raid: the storm grows */
	onFaint(target) {
		const raid = this.storyRaid, [us] = this.sides;
		if (raid && target.side === us && us.pokemonLeft && us.totalFainted < raid.faintLimit) this.add('-story-raid', 'storm', 'faints', us.totalFainted);
	},
	onTryHit(target, source, move) {
		const raid = this.storyRaid;
		if (!isBoss(this, target) || !raid.barrier || source.side === target.side) return;
		if (move.ohko) takeBars(raid, RAID.barsPerHit.value.ohko, source);
		else if (move.category !== 'Status') return;
		this.add('-story-raid', 'block', target);
		return null;
	},

	onModifySecondaries(secondaries, target, source, move) {
		if (isBoss(this, target) && source && source.side !== target.side && (this.storyRaid.barrier || move?.storyRaidBar)) {
			return secondaries.filter(effect => !!effect.self);
		}
	},
	/** No status condition or confusion from our side while the barrier stands */
	onSetStatus(status, target, source) {
		if (underBarrier(this, target, source)) return false;
	},
	onTryAddVolatile(status, target, source) {
		if (status.id === 'confusion' && underBarrier(this, target, source)) return null;
	},
	/** Our side never takes the boss's item (Knock Off and Incinerate still hit) */
	onTakeItem(item, pokemon, source) {
		const by = source && source !== pokemon ? source : this.activePokemon; // Knock Off takes it with no source: the Pokemon using the move
		if (isBoss(this, pokemon) && by && by.side !== pokemon.side) return false;
	},
	onDamagePriority: -101, // after the boss's own items and abilities
	onDamage(damage, target, source, effect) {
		const raid = this.storyRaid;
		if (!isBoss(this, target) || typeof damage !== 'number' || damage <= 0) return;
		const ours = effect?.effectType === 'Move' && source && source.side !== target.side;

		if (ours && raid.deferred && !raid.barrier) {
			raiseBarrier(this, target);
			effect.storyRaidBar = true;
		}
		if (raid.barrier && ours) {
			if (!effect.storyRaidBar) {
				effect.storyRaidBar = true;

				if (effect.isMax) effect.selfDropped = true;
				takeBars(raid, effect.isMax ? RAID.barsPerHit.value.max : RAID.barsPerHit.value.move, source);
			}
			const strong = !!effect.isMax || !!target.getMoveHitData?.(effect)?.crit;
			damage = Math.max(1, Math.floor(damage * (strong ? raid.barrierStrongDamage : raid.barrierDamage)));
		}
		const mark = nextMark(raid);
		if (mark && !raid.deferred && target.hp - damage < markHp(target, mark.hp)) {

			if (raid.residual) {
				if (raid.nextBarrier === raid.barrierAt.length - 1) raid.actions += raid.barrierActions;
				raid.nextBarrier++;
			} else damage = Math.max(0, target.hp - markHp(target, mark.hp));
		}
		return damage;
	},
	onResidualOrder: 100, // last: residual damage may still win the raid on the last turn
	onResidual(pokemon) {
		if (!isBoss(this, pokemon) || this.ended) return;
		if (pokemon.volatiles.dynamax) pokemon.volatiles.dynamax.turns = BOSS_DYNAMAX_TURNS; // never ends
		const left = this.storyRaid.turnLimit - this.turn;
		if (left > 0 && this.storyRaid.stormAt.includes(left)) this.add('-story-raid', 'storm', 'turns', left);
		if (left > 0) return;
		this.storyRaid.end = 'turns';
		this.add('-story-raid', 'end', 'turns');
		this.win(this.sides[1]);
	},
};

const RAID_BATTLE = {

	validTargetLoc(targetLoc, source, targetType) {
		if (!this.storyRaid) return base(this, this.dex.data.Scripts, 'validTargetLoc').call(this, targetLoc, source, targetType);
		if (targetLoc === 0) return true;
		const isFoe = targetLoc > 0;
		if (Math.abs(targetLoc) > (isFoe ? source.side.foe : source.side).active.length) return false;
		const isSelf = source.getLocOf(source) === targetLoc;
		switch (targetType) {
		case 'randomNormal': case 'scripted': case 'normal': case 'any': return !isSelf;
		case 'adjacentAlly': return !isFoe && !isSelf;
		case 'adjacentAllyOrSelf': return !isFoe;
		case 'adjacentFoe': return isFoe;
		}
		return false;
	},

	checkWin(faintData) {
		const raid = this.storyRaid;
		if (!raid) return base(this, this.dex.data.Scripts, 'checkWin').call(this, faintData);
		const [us, boss] = this.sides;
		const lost = us.totalFainted >= raid.faintLimit || !us.pokemonLeft;
		if (lost && (boss.pokemonLeft || raid.actor === boss.n)) {
			raid.end = 'faints';
			this.add('-story-raid', 'end', 'faints');
			this.win(boss);
			return true;
		}
		if (!boss.pokemonLeft) {
			this.win(us);
			return true;
		}
	},

	runAction(action) {
		const raid = this.storyRaid;
		if (raid) {
			const moving = action.choice === 'move' ? action.pokemon : null;
			raid.actor = moving ? action.pokemon.side.n : null;
			const boss = moving && moving.side.n === 1 && moving.isActive && !moving.fainted ? moving : null;

			if (boss && raid.auraPending) aura(this, boss);
			if (boss && action.storyRaidExtra) this.add('-story-raid', 'extra', boss);
			raid.residual = action.choice === 'residual'; // end-of-turn damage (RAID_RULES.onDamage)
		}
		try {
			return base(this, this.dex.data.Scripts, 'runAction').call(this, action);
		} finally {
			if (raid) delete raid.residual;
		}
	},
};

/** Whether the boss's chosen move ('2', 2 or a move name) is a status move */
function statusChoice(side, moveText) {
	const boss = side.active[0], text = String(moveText ?? '').trim();
	if (!boss) return false;
	const slot = /^[1-9]$/.test(text) ? boss.moveSlots[Number(text) - 1] : boss.moveSlots.find(s => s.id === side.battle.toID(text));
	return !!slot && side.battle.dex.moves.get(slot.id).category === 'Status';
}

const ownerAt = (side, index) => side.battle.storyRaid.owners?.[index] ?? null;
const ownerOf = pokemon => pokemon?.m?.partner ?? null;
const benchOf = (side, owner) => side.pokemon.filter((p, i) => i >= side.active.length && !p.fainted && ownerOf(p) === owner && !side.choice.switchIns.has(i));
const hasOwners = side => side.n === 0 && !!side.battle.storyRaid?.owners;

const RAID_SIDE = {

	clearChoice() {
		base(this, this.battle.dex.data.Scripts.side, 'clearChoice').call(this);
		if (!hasOwners(this) || this.battle.requestState !== 'switch') return;
		const out = new Map();
		this.active.forEach((pokemon, i) => { if (pokemon?.switchFlag) out.set(ownerAt(this, i), (out.get(ownerAt(this, i)) ?? 0) + 1); });
		let switches = 0;
		for (const [owner, n] of out) switches += Math.min(n, benchOf(this, owner).length);
		this.choice.forcedSwitchesLeft = switches;
		this.choice.forcedPassesLeft = [...out.values()].reduce((sum, n) => sum + n, 0) - switches;
	},

	chooseSwitch(slotText) {
		if (hasOwners(this) && (this.requestState === 'switch' || this.requestState === 'move')) {
			const index = this.getChoiceIndex();
			if (index < this.active.length) {
				const owner = ownerAt(this, index);
				if (!slotText) {
					const next = benchOf(this, owner)[0];
					if (!next) return this.requestState === 'switch' ? this.choosePass() : this.emitChoiceError(`Can't switch: no Pokémon of this slot's trainer`);
					slotText = String(this.pokemon.indexOf(next) + 1);
				} else {
					const chosen = this.pokemon[parseInt(slotText) - 1];
					if (chosen && ownerOf(chosen) !== owner) return this.emitChoiceError(`Can't switch: ${chosen.name} belongs to another trainer`);
				}
			}
		}
		return base(this, this.battle.dex.data.Scripts.side, 'chooseSwitch').call(this, slotText);
	},

	choose(input) {
		const raid = this.battle.storyRaid;
		if (!raid || this.n !== 1 || typeof input !== 'string') return base(this, this.battle.dex.data.Scripts.side, 'choose').call(this, input);
		const [first, ...extras] = input.split(',').map(part => part.trim());
		const ok = base(this, this.battle.dex.data.Scripts.side, 'choose').call(this, first);
		if (ok) raid.written = extras;
		return ok;
	},

	chooseMove(moveText, targetLoc, event) {
		const found = typeof moveText === 'string' && !targetLoc && /\s([-+]?[4-9])$/.exec(moveText);
		if (found) { targetLoc = parseInt(found[1]); moveText = moveText.slice(0, found.index).trim(); }
		const raid = this.battle.storyRaid;
		if (raid && this.n === 1 && event === 'dynamax' && statusChoice(this, moveText)) event = '';
		const plain = !!raid && this.n === 1 && event !== 'dynamax';
		if (plain) raid.plain = true;
		try {
			return base(this, this.battle.dex.data.Scripts.side, 'chooseMove').call(this, moveText, targetLoc, event);
		} finally {
			if (plain) delete raid.plain;
		}
	},
};

const RAID_POKEMON = {
	/** The boss ignores PP (its moves never run out) */
	deductPP(move, amount, target) {
		if (isBoss(this.battle, this)) {
			const data = this.getMoveData(move);
			if (data) data.used = true;
			return 1;
		}
		return base(this, this.battle.dex.data.Scripts.pokemon, 'deductPP').call(this, move, amount, target);
	},

	ignoringAbility() {
		const raid = this.battle.storyRaid;
		if (raid?.auraTurn && raid.auraTurn === this.battle.turn && this.side.n === 0 && this.isActive && !this.getAbility().flags.cantsuppress
			&& this.item !== 'abilityshield') return true;
		return base(this, this.battle.dex.data.Scripts.pokemon, 'ignoringAbility').call(this);
	},
};

const RAID_ACTIONS = {

	getMaxMove(move, pokemon) {
		if (isBoss(this.battle, pokemon) && this.battle.storyRaid.plain) return undefined;
		return base(this, this.dex.data.Scripts.actions, 'getMaxMove').call(this, move, pokemon);
	},
};

export function raidFormat(sim, format) {
	const [id, rules] = doublesFormat(format).split('@@@');
	const gen = Number(/^gen(\d)/.exec(id)?.[1]);
	if (!(gen >= 8)) throw new Error(`레이드는 8세대 이상 규칙에서만 됩니다 (${format})`);
	const raid = id.replace('doubles', 'raid');
	const formats = sim.Dex.formats;
	if (!formats.rulesetCache.has(raid)) {
		const doubles = sim.Dex.data.Rulesets[id];
		if (!doubles) throw new Error(`No doubles custom game for ${format}`);
		const data = {
			name: doubles.name.replace('Doubles', 'Raid'), mod: doubles.mod, gameType: 'doubles', debug: doubles.debug,
			ruleset: [...doubles.ruleset], banlist: [...doubles.banlist], restricted: [...doubles.restricted], unbanlist: [...doubles.unbanlist],
			searchShow: false, section: doubles.section, column: doubles.column,
			...RAID_RULES, battle: { ...doubles.battle, ...RAID_BATTLE }, side: RAID_SIDE, pokemon: RAID_POKEMON, actions: RAID_ACTIONS,
		};
		const made = new (formats.get(id).constructor)(data);
		made.effectType = 'Format';
		made.baseRuleset = data.ruleset.slice();
		if (made.id !== raid) throw new Error(`Raid format id mismatch: ${made.id}`);
		formats.rulesetCache.set(raid, made);
		sim.Dex.data.Rulesets[raid] = { ...made, ruleTable: null };
	}
	return rules === undefined ? raid : `${raid}@@@${rules}`;
}

export function installRaid(battle, raid) {
	if (raid) {
		battle.storyRaid = { stars: raid.stars, slots: raid.slots, ...raidNumbers(raid.stars),
			nextBarrier: 0, barrier: 0, shown: 0, broken: false, heavy: false, deferred: false, auraPending: false, end: null, actor: null, written: [],
			...(raid.owners ? { owners: [...raid.owners] } : {}) };
	}
	if (battle.storyRaid) allowDynamax(battle);
}

export function raidResult(battle) {
	const raid = battle.storyRaid;
	if (!raid) return {};
	const [us, them] = battle.sides;
	const won = battle.ended && winnerSide(battle) === 'p1';
	const reason = !battle.ended ? null : won ? 'boss' : raid.end ?? (battle.storyRun?.ran ? 'run' : us.pokemonLeft ? 'other' : 'faints');
	const boss = them.pokemon[0];
	return { raid: { stars: raid.stars, won, reason, turns: battle.turn, faints: us.totalFainted, faintLimit: raid.faintLimit, turnLimit: raid.turnLimit,
		denStays: battle.ended ? !won : null, catch: won && boss ? { uid: boss.m.uid, species: boss.m.start.species, level: boss.level } : null } };
}
