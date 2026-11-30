import { ownText } from './text.js';
import { positionOf } from './read.js';
import { pokemonName } from './bag.js';
import { DEFAULT_LANG } from './lang.js';

/** Lines this module's steps handle (director/steps.js dispatch table) */
export const RAID_KINDS = ['-story-raid'];

const STORM = { 2: 'own.raidStorm3', 1: 'own.raidStorm1' };

const faintStorm = (raid, n) => (n >= raid.stormFaint ? 'own.raidStorm1' : 'own.raidStorm');

export function createRaidSteps({ battle, view, names, ledger, lang = DEFAULT_LANG, affix }) {
  const raid = battle.storyRaid;
  if (!raid) return null;
  const say = (key, values = {}, options = {}) => view.message(ownText(key, values, lang), options);
  const named = ident => {
    const name = affix(ledger.get(ident).name, positionOf(ident));
    return { pokemonName: name, pokemonNameWithAffix: name };
  };
  let bars = 0, turn = 0, faints = 0;
  const status = () => ({ bars, turnsLeft: Math.max(0, raid.turnLimit - Math.max(turn, 1) + 1), turnLimit: raid.turnLimit, stars: raid.stars, faints });
  const show = () => view.raidStatus?.(status());

  return {
    /** '|turn|N': the turns left */
    turn: event => { turn = Number(event.args[0]) || turn; return show(); },
    async present({ args: a }) {
      switch (a[0]) {
      case 'barrier': bars = Number(a[2]) || 0; await show(); await say('own.raidBarrier', named(a[1]), { wait: true }); break;
      case 'bars': bars = Number(a[2]) || 0; await show(); break;
      case 'heavy': await say('own.raidHeavyHit'); break;
      case 'break': bars = 0; await show(); await say('own.raidBarrierBreak', named(a[1])); break;
      case 'block': await say('own.raidBarrierBlock', named(a[1])); break;
      case 'aura': await say('own.raidAura', named(a[1])); break;
      case 'extra': await say('own.raidExtraMove', named(a[1])); break;
      case 'storm':
        if (a[1] === 'turns') { turn = raid.turnLimit - Number(a[2]) + 1; await show(); } // end of a turn: the turns after it
        else { faints = Number(a[2]) || faints; await show(); } // one of ours fainted: a faint ball
        await say(a[1] === 'turns' ? STORM[a[2]] ?? 'own.raidStorm1' : faintStorm(raid, Number(a[2]) || faints), {}, { wait: true }); break;
      case 'end':
        if (a[1] === 'faints') { faints = Math.min(raid.faintLimit ?? 4, battle.sides[0].totalFainted ?? faints + 1); await show(); }
        break;
      }
    },

    endText(outcome) {
      if (outcome === 'win') return ownText('own.raidWin', { pokemonName: pokemonName(names, battle.sides[1].pokemon[0]) }, lang);
      if (outcome === 'lose') return ownText('own.raidBlownOut', { trainerName: battle.sides[0].name }, lang);
      return null;
    },
    restoreState: () => status(),
  };
}
