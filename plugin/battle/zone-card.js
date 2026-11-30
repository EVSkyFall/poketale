import { zoneView, zoneAt } from '../../story/zone.mjs';
import { zoneCardView, renderZoneCard, renderZoneInside, ZONE_MS } from '../../story/zone-card.mjs';
import { zonesIn } from '../../story/blocks.mjs';
import { zoneActions } from '../../story/acts.mjs';
import { WHAT, failureNote } from '../../story/failure.mjs';
import { bagText } from '../../director/bag.js';

function findZone(chat, key) {
  const at = zoneAt(chat, key);
  return at < 0 ? null : { at, key };
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const reducedMotion = () => { try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; } };
const withIndex = (html, at) => html.replaceAll('{{chat_index}}', String(at));

const FOUND_SOUND = { item: 'found' };

export function createZoneCards(host) {
  const mems = new Map();
  const drawn = new Map();
  const nameOf = (pass, key) => `${pass.id}:${key}`;
  const sound = name => { try { if (name) host.sound?.(name); } catch { /* no sound */ } };

  function options(lang) {
    const pictures = host.pictures?.();

    const battleLine = mon => bagText('battle.singleWildAppeared', { pokemonName: mon.name }, lang).replace(/\s*\n\s*/g, ' ');
    return { battleLine, ...(pictures ? { picture: slot => pictures.src(slot) } : {}) };
  }

  const denOptions = pass => ({ raids: !!host.raids?.(pass), dex: host.sim?.Dex ?? null });
  const zoneKeyAt = (pass, at) => zonesIn(pass.chat.message?.[at], at, pass.readAt(at)).at(-1)?.key ?? null;
  async function viewOf(pass, at, { free = false } = {}) {
    const key = zoneKeyAt(pass, at);
    if (!key) return null;
    const name = nameOf(pass, key), mem = free ? { ...mems.get(name), busy: false } : mems.get(name) ?? {};

    const live = host.virtual?.(pass) ?? pass;
    const zone = zoneView(live.chat, { at, state: await live.state(), actions: zoneActions(live.chat, { survey: live.survey }), search: mem.search ?? null,
      survey: live.survey, replying: !!host.replying?.(pass), ctx: host.settings?.() ?? null, ...denOptions(live) });
    if (!zone) return null;

    const kept = zone.past ? { history: mem.history, note: mem.note, busy: mem.busy } : mem;
    return zoneCardView(zone, { lang: host.lang(pass.chat), sim: host.sim, mem: kept, buttonsOff: host.doc() === null, battleNow: key => host.battleNow?.(live, key) ?? null,
      iron: !!host.iron?.(), ...(host.battleKey ? { open: host.battleKey(live) } : {}) });
  }

  /** The card of message at (display handler) - '' when it has none */
  async function draw(pass, at) {
    const view = await viewOf(pass, at);
    if (!view) return '';
    const lang = host.lang(pass.chat);
    drawn.set(nameOf(pass, view.key), { id: pass.id, key: view.key, html: renderZoneInside(view, lang, options(lang)) });
    return renderZoneCard(view, lang, options(lang));
  }

  /** Draws the card again in place (its element on the main screen) */
  async function swap(pass, found) {
    const view = await viewOf(pass, found.at);
    const doc = host.doc();
    const element = view && doc && await doc.querySelector(`.x-risu-pkbzn-${view.key}`);
    if (!element) return false;
    const lang = host.lang(pass.chat), html = renderZoneInside(view, lang, options(lang));
    await element.setInnerHTML(withIndex(html, found.at));
    drawn.set(nameOf(pass, view.key), { id: pass.id, key: view.key, html });
    await host.bindButtons();
    return true;
  }

  const fresh = async (pass, key) => { const now = await host.actionPass().catch(() => null) ?? pass; return { now, found: findZone(now.chat, key) }; };

  async function explore(pass, found, mem, view) {
    const reduced = reducedMotion();

    mem.rustle = true;
    sound(view.water ? 'splash' : view.look === 'rock' ? 'rubble' : 'rustle');
    await swap(pass, found);
    const [done] = await Promise.all([host.explore(pass.target, found.key, { search: mem.search ?? null }), sleep(reduced ? ZONE_MS.reducedRustle : ZONE_MS.rustle)]);
    mem.rustle = false;
    const got = done?.result?.got;
    sound(FOUND_SOUND[got]);
    if (got !== 'battle') return;
    mem.found = true;
    const { now, found: there } = await fresh(pass, found.key);
    if (there) await swap(now, there);
    const at = reduced ? 0 : ZONE_MS.exclaimAt;
    await sleep(at);
    sound('exclaim');
    await sleep((reduced ? ZONE_MS.reducedFound : ZONE_MS.found) - at);
    mem.found = false;

    if (done.battle) await openOwn(pass, found, mem, done.battle, 'open');
  }

  async function openOwn(pass, found, mem, battle, action) {
    mem.busy = false;
    try { await host.battle(pass.target, battle, action); } catch (error) {
      mem.note = failureNote(action === 'resume' ? WHAT.resume : WHAT.open, error, host.lang(pass.chat));
      sound('error');
    }
  }

  async function pick(pass, found, mem, item) {
    try {
      const view = await viewOf(pass, found.at);
      if (!view?.drop || view.drop.off || view.drop.id !== item) { sound('error'); return swap(pass, found); }
      const got = await host.pick(pass.target, found.key);
      if (got) { mem.picked = got; sound('found'); }
    } catch (error) {
      if (!error?.why) console.warn('[poke-battle] 구역 도구 줍기', error);
      mem.note = failureNote(WHAT.zone, error, host.lang(pass.chat));
      sound('error');
    } finally { mem.busy = false; }
    const { now, found: there } = await fresh(pass, found.key);
    if (there) await swap(now, there);
  }

  /** The history row of a button's item (n<try>) in the card's view now */
  const rowOf = (view, item) => view?.history.find(r => `n${r.n}` === item) ?? null;

  async function historyPress(pass, found, mem, action, item) {
    let row = null;
    try {
      if (action === 'zonehist') {
        sound('select');
        mem.history = !mem.history;
        mem.slide = mem.history;
        delete mem.ask;
        return swap(pass, found).finally(() => { mem.slide = false; }); // the panel slides in once (a later swap draws it still)
      }
      if (action === 'zoneredono') { sound('select'); delete mem.ask; return swap(pass, found); }
      const view = await viewOf(pass, found.at);
      row = rowOf(view, item);
      if (!view || !row) { sound('error'); return swap(pass, found); }
      if (row.wait && action !== 'zonebattle') { delete mem.ask; return swap(pass, found); } // a zone battle not over: its rows wait (greyed)
      if (action === 'zoneredo' && row.cancels > 0) { sound('select'); mem.ask = row.n; return swap(pass, found); } // one line: how many later ones it cancels
      delete mem.ask;
      if (action === 'zonetell') { sound('select'); await host.tell(pass.target, found.key, row.n, !row.told); }
      else if (action === 'zonebattle') {
        if (!row.act) throw Object.assign(new Error('not now'), { why: 'sceneMoved' });
        sound('select');
        await openOwn(pass, found, mem, rowBattle(pass, found, row), row.act);
      } else if (action === 'zoneredo' || action === 'zoneredook') {
        if (!row.canRedo) throw Object.assign(new Error('not now'), { why: 'storyOn' });
        sound('select');
        await host.redo(pass.target, rowBattle(pass, found, row), (await zoneCancels(pass, found, row)) ?? []);
      }
    } catch (error) {
      if (!error?.why) console.warn('[poke-battle] 구역 이력', error);
      mem.note = failureNote(action === 'zonetell' ? WHAT.zone : action === 'zonebattle' ? (row?.act === 'resume' ? WHAT.resume : WHAT.open) : WHAT.retry, error, host.lang(pass.chat));
      sound('error');
    } finally { mem.busy = false; }
    const { now, found: there } = await fresh(pass, found.key);
    if (there) await swap(now, there);
  }

  const zoneNow = (raw, found) => { const pass = host.virtual?.(raw) ?? raw; return zoneView(pass.chat, { at: found.at, actions: zoneActions(pass.chat, { survey: pass.survey }), survey: pass.survey, replying: !!host.replying?.(raw), ctx: host.settings?.() ?? null, ...denOptions(pass) }); };

  async function denPress(pass, found, mem, action) {
    let battle = null, act = 'open';
    try {
      const view = await viewOf(pass, found.at, { free: true }); // its buttons as they are (this press made the card busy)
      const d = view?.den;
      if (action === 'zonewish' ? !view?.wish || view.wish.off : !d || d.off || d.action !== action) { sound('error'); return swap(pass, found); }
      sound('select');
      if (action === 'zonewish') { await host.wish(pass.target, found.key); sound('found'); }
      else if (action === 'zoneden') battle = await host.challenge(pass.target, found.key);
      else { battle = zoneNow(pass, found)?.den?.battle ?? null; act = d.act ?? 'open'; }
    } catch (error) {
      if (!error?.why) console.warn('[poke-battle] 포켓몬굴', error);
      mem.note = failureNote(WHAT.zone, error, host.lang(pass.chat));
      sound('error');
    } finally { mem.busy = false; }
    if (battle) await openOwn(pass, found, mem, battle, act);
    const { now, found: there } = await fresh(pass, found.key);
    if (there) await swap(now, there);
  }
  const rowBattle = (pass, found, row) => zoneNow(pass, found)?.history.find(r => r.n === row.n)?.battle ?? null;
  const zoneCancels = async (pass, found, row) => zoneNow(pass, found)?.history.find(r => r.n === row.n)?.redo?.cancels ?? null;

  async function press({ key, action, item }) {
    const pass = await host.actionPass();
    if (!pass) return;
    const found = findZone(pass.chat, key);
    if (!found) return;
    const name = nameOf(pass, key);
    const mem = mems.get(name) ?? {};
    mems.set(name, mem);
    if (mem.busy) return;

    mem.busy = true;
    delete mem.note;
    switch (action) {
    case 'zonesearch': sound('select'); mem.search = mem.search === item ? null : item; mem.busy = false; return swap(pass, found);
    case 'zonehist': case 'zonetell': case 'zoneredo': case 'zoneredook': case 'zoneredono': case 'zonebattle': return historyPress(pass, found, mem, action, item);
    case 'zonepick': return pick(pass, found, mem, item);
    case 'zoneden': case 'zonedenbtl': case 'zonewish': return denPress(pass, found, mem, action);
    case 'zonego': delete mem.picked; break;
    default: mem.busy = false; return;
    }
    try {
      const view = await viewOf(pass, found.at);
      if (!view || view.phase === 'past' || view.why || view.go?.grey) { sound('error'); return swap(pass, found); } // grey: another battle not over (one at a time)
      await explore(pass, found, mem, view);
    } catch (error) {
      if (!error?.why) console.warn('[poke-battle] 야생 탐사', error);
      mem.rustle = false; mem.found = false;
      mem.note = failureNote(WHAT.zone, error, host.lang(pass.chat));
      sound('error');
    } finally { mem.busy = false; }
    const { now, found: there } = await fresh(pass, key);
    if (there) await swap(now, there);
  }

  async function refresh(pass) {
    let swapped = false;
    for (const [name, card] of drawn) {
      const found = card.id === pass.id ? findZone(pass.chat, card.key) : null;
      if (!found) { if (card.id === pass.id) { drawn.delete(name); mems.delete(name); } continue; }
      if (mems.get(name)?.busy) continue;
      const view = await viewOf(pass, found.at);
      if (!view) continue;
      const lang = host.lang(pass.chat), html = renderZoneInside(view, lang, options(lang));
      if (html === card.html) continue;
      try {
        const doc = host.doc();
        const element = doc && await doc.querySelector(`.x-risu-pkbzn-${card.key}`);
        if (!element || mems.get(name)?.busy || drawn.get(name) !== card) continue;
        await element.setInnerHTML(withIndex(html, found.at));
        swapped = true;
        drawn.set(name, { ...card, html });
      } catch (error) { console.warn('[poke-battle] 구역 카드를 바꿔 끼우지 못함', error); }
    }
    if (swapped) await host.bindButtons();
  }

  return { draw, press, refresh };
}

export const ZONE_ACTIONS = new Set(['zonego', 'zonesearch', 'zonehist', 'zonetell', 'zoneredo', 'zoneredook', 'zoneredono', 'zonebattle', 'zonepick', 'zoneden', 'zonedenbtl', 'zonewish']);
