import { battleMoney, walletGen, walletGame, walletField } from './wallet.mjs';
import { otherBotChat, ownMoneyShown } from './compat.mjs';
import { rulesAt } from './setting-changes.mjs';
import { foldCtxAt } from './battle-rule.mjs';
import { latestScene } from './scene.mjs';
import { worldAt, discWorld } from './compat-world.mjs';
import { originStandard } from './machine-standards.mjs';
import { hatchedParty } from './state.mjs';
import { badgeCount } from './badges.mjs';

export function walletRule(chat, i, settings, region = null) {
  const at = foldCtxAt(chat, settings)(i);
  const gen = walletGen(at.battleRule, at.formGen);
  const where = region ?? latestScene(chat, i)?.region ?? null;
  return { gen, game: walletGame(gen, originStandard(where, discWorld(worldAt(chat)(i), gen, at.battleRule))) };
}

export function battleWallet(chat, blockAt, { battle, outcome, stages = null, results = [], state, settings = null }) {
  if (!otherBotChat(chat) || !ownMoneyShown(state) || rulesAt(chat)(blockAt)?.wallet011 !== true) return null;
  const { gen, game } = walletRule(chat, blockAt, settings, battle?.region ?? null);
  const money = battleMoney({ battle, outcome, stages, results, money: state.money, gen, game,
    levels: hatchedParty(state).map(mon => mon.set.level), badges: badgeCount(state) });
  return { ...money, field: walletField(money) };
}
