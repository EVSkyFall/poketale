import { esc, safeKey, placeName, RAID_LOOKS } from './card.mjs';
import { say } from './screen-text.mjs';
import { regionName, itemPicture } from './shop-card.mjs';
import { PR_BASE, panelSpriteUrl } from './panel-html.mjs';
import { itemIcon, namesFor } from './panel.mjs';
import { withParticle } from './diary.mjs';
import { BIOMES } from '../view/arena.js';
import { spriteIdOf } from '../engine/mon.mjs';
import { ZONE_MS, ZONE_ART_CSS, ZONE_EDGES, sceneOf, fieldArt, coverArt, dropSpotCss, fieldTime } from './zone-art.mjs';

export { ZONE_MS, sceneOf };

const RADAR = `${PR_BASE}images/mystery-encounters/encounter_radar.png`;
const EXCLAIM = `${PR_BASE}images/mystery-encounters/encounter_exclaim.png`;

export const arenaOf = terrain => (BIOMES.includes(terrain) ? terrain : 'plains');
const arenaUrl = (arena, part) => `${PR_BASE}images/arenas/${arena}_${part}.png`;

const ROCKY = new Set(['cave', 'ice_cave', 'mountain', 'badlands', 'volcano', 'ruins', 'fairy_cave', 'desert', 'wasteland', 'construction_site', 'seabed', 'abyss']);
export const lookOf = ({ water, terrain }) => (water ? 'water' : ROCKY.has(terrain) ? 'rock' : 'grass');

const rowStatus = (r, now) => (r.phase === 'discarded' ? 'cancelled' : now?.status ?? (r.phase === 'open' ? 'progress' : r.phase === 'story' ? 'done' : r.phase ?? 'ready'));

export function zoneCardView(zone, { lang, sim, mem = {}, buttonsOff = false, battleNow = () => null, iron = false, open = null }) {
  if (!zone) return null;
  const names = namesFor(lang, sim);
  const speciesName = id => names.species(sim.Dex.species.get(id).name);
  const spriteId = id => spriteIdOf(sim.Dex.species.get(id));
  const tableName = zone.place?.[lang === 'en' ? 'en' : 'ko']?.[0] ?? null;
  const place = tableName ?? (zone.zone.place || placeName(zone.terrain, lang));
  const sub = [regionName(zone.region, lang), placeName(zone.terrain, lang)].filter(Boolean).join(' · ');
  const rows = zone.rows.map(r => (r.seen ? { seen: true, species: r.species, name: speciesName(r.species), freq: r.freq, spriteId: spriteId(r.species), searching: !!r.searching } : { seen: false }));
  const past = zone.past;

  const fighting = !!zone.fighting || zone.history.some(r => r.battle && r.phase !== 'discarded' && battleNow(r.battle)?.status === 'progress');
  const history = zone.history.map(r => {
    const status = r.battle ? rowStatus(r, battleNow(r.battle)) : null;
    const outcome = status === 'done' ? r.result?.outcome ?? (r.phase === 'story' ? 'end' : null) : null;

    const live = !past && !buttonsOff && !zone.waiting;
    return { n: r.n, got: r.got, status, outcome, told: r.told,
      mon: r.species ? { species: r.species, name: speciesName(r.species), spriteId: spriteId(r.species), level: r.level } : null,
      item: r.item ? { id: r.item, name: names.item(r.item), icon: itemIcon(r.item, sim) } : null,
      canTell: live && status !== 'cancelled', canRedo: live && !iron && status === 'done' && !!r.redo, cancels: r.redo?.cancels.length ?? 0, wait: fighting,
      act: buttonsOff || status === 'cancelled' ? null : status === 'ready' ? 'open' : status === 'progress' ? 'resume' : null };
  });

  const lastRow = history.findLast(r => r.status !== 'cancelled') ?? null;
  const last = mem.picked && !past ? { got: 'item', item: mem.picked } : (lastRow ? zone.results.find(r => r.n === lastRow.n) : zone.results.at(-1)) ?? null;
  const asked = Number.isInteger(mem.ask) && !fighting ? history.find(r => r.n === mem.ask && r.canRedo) : null;

  const own = zone.battle ? history.find(r => r.n === zone.battle.n) : null;

  const elsewhere = !!open && !zone.history.some(r => r.battle === open);
  const go = buttonsOff ? null
    : own?.act && !mem.found ? { action: 'zonebattle', n: own.n, label: say(lang, own.act === 'open' ? 'card.open' : 'card.resume'), grey: elsewhere }
      : zone.ended ? null : { action: 'zonego', label: say(lang, 'zone.go'), grey: (zone.locked && !mem.found) || elsewhere };
  const scene = sceneOf(zone.terrain);
  return { key: zone.key, phase: past ? 'past' : 'open', place, sub, look: lookOf(zone), scene, time: fieldTime(scene, zone.time), arena: arenaOf(zone.terrain), water: zone.water, rows,
    tries: zone.tries, ended: zone.ended, locked: zone.locked, why: zone.why,
    search: zone.search ? { species: zone.search, spriteId: spriteId(zone.search) } : null,
    last: last ? lastTry(last, { lang, names, sim, speciesName, spriteId, row: lastRow?.n === last.n ? lastRow : null }) : null,
    history, histOpen: !!mem.history && history.length > 0, slide: !!mem.slide, ask: asked ? { n: asked.n, cancels: asked.cancels } : null,
    go, own: own?.act && past ? { n: own.n, act: own.act, off: elsewhere } : null, oneBattle: elsewhere && !buttonsOff && (!past || !!own?.act) ? say(lang, 'zone.oneBattle') : null,
    drop: zone.drop && !past && !buttonsOff ? { id: zone.drop, name: names.item(zone.drop), icon: itemIcon(zone.drop, sim), spot: zone.dropSpot,
      off: !!zone.locked || !!zone.waiting || elsewhere } : null,
    repel: !past && zone.repel ? { id: zone.repel, name: names.item(zone.repel), icon: itemIcon(zone.repel, sim) } : null,
    den: denView(zone, { lang, names, battleNow, open, buttonsOff, busy: !!mem.busy, elsewhere }),
    wish: zone.wish && !past && !buttonsOff && !zone.den ? { label: say(lang, 'zone.den.wish', { item: names.item('wishingpiece') }), off: !!mem.busy || !!zone.waiting } : null,
    rustle: !!mem.rustle, found: !!mem.found, busy: !!mem.busy, note: mem.note ?? null, buttonsOff };
}

function denView(zone, { lang, battleNow, open, buttonsOff, busy, elsewhere }) {
  const d = zone.den;
  if (!d || zone.past || buttonsOff) return null;
  const now = d.battle ? battleNow(d.battle) : null;
  const unfinished = !!d.battle && (d.phase === 'ready' || d.phase === 'open');
  const act = unfinished ? (d.phase === 'open' || now?.status === 'progress' ? 'resume' : 'open') : null;
  const mine = !!open && open === d.battle;
  return { stars: d.stars, rare: !!d.rare, line: say(lang, d.rare ? 'zone.den.rare' : 'zone.den'), action: act ? 'zonedenbtl' : 'zoneden', act,
    label: say(lang, act ? (act === 'open' ? 'card.open' : 'card.resume') : 'zone.den.go'), off: busy || (act ? elsewhere && !mine : !!zone.locked || !!open || !!zone.waiting) };
}

function outcomeLine(lang, name, outcome) {
  const title = say(lang, 'card.title.wild', { species: name });
  switch (outcome) {
  case 'win': return say(lang, 'diary.beatWild', { title: withParticle(lang, title, '을/를') });
  case 'capture': return say(lang, 'diary.caught', { mon: withParticle(lang, name, '을/를'), box: '' });
  case 'run': return say(lang, 'diary.ran', { title });
  case 'lose': return say(lang, 'diary.lost', { title });
  case 'forfeit': return say(lang, 'diary.forfeit', { title });
  default: return null;
  }
}

function lastTry(z, { lang, names, sim, speciesName, spriteId, row = null }) {
  const item = z.item ? names.item(z.item) : null;
  switch (z.got) {
  case 'item': return { got: 'item', item: { id: z.item, icon: itemIcon(z.item, sim) }, line: say(lang, 'zone.item', { item: withParticle(lang, item, '을/를') }) };
  case 'battle': return { got: 'battle', mon: { species: z.species, name: speciesName(z.species), spriteId: spriteId(z.species) }, status: row?.status ?? null, outcome: row?.outcome ?? null,
    line: row?.status === 'done' ? outcomeLine(lang, speciesName(z.species), row.outcome) : null };
  default: return { got: 'none', line: say(lang, 'zone.none') };
  }
}

const ICON_SEARCH = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="6.6" cy="6.6" r="4.3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.8 9.8 14 14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
function btn(key, action, inner, { cls = '', label = '', item = '', off = false, style = '' } = {}) {
  return `<button type="button" class="x-risu-pkb-btn${cls ? ` ${cls}` : ''} x-risu-pkbk-${safeKey(key)} x-risu-pkba-${action}${item ? ` x-risu-pkbs-${safeKey(item)}` : ''} x-risu-pkbi-{{chat_index}}"`
    + `${style ? ` style="${style}"` : ''}${label ? ` aria-label="${esc(label)}" title="${esc(label)}"` : ''}${off ? ' disabled' : ''}>${inner}</button>`;
}

const img = (src, cls) => `<img class="${cls}"${src == null ? '' : ` src="${esc(src)}"`} alt="" loading="lazy">`;
const directPicture = slot => slot.url ?? panelSpriteUrl(slot.spriteId, slot.shiny);

const pips = ({ left, max }) => `<span class="x-risu-pkb-znpips">${Array.from({ length: max }, (_, i) => `<i class="x-risu-pkb-znpip${i < left ? '' : ' x-risu-pkb-znused'}"></i>`).join('')}</span>`;

function listRows(view, lang, picture) {
  const live = !view.ended && !view.buttonsOff;
  return view.rows.map(r => {
    if (!r.seen) return '<div class="x-risu-pkb-znrow x-risu-pkb-znunseen"><span class="x-risu-pkb-znq"></span><span class="x-risu-pkb-znn">---</span></div>';
    const find = live ? btn(view.key, 'zonesearch', `${ICON_SEARCH}<span>${esc(say(lang, 'zone.search'))}</span>`, { cls: 'x-risu-pkb-znsb', item: r.species, off: view.busy }) : '';
    return `<div class="x-risu-pkb-znrow${r.searching ? ' x-risu-pkb-znon' : ''}"><span class="x-risu-pkb-znic">${img(picture({ spriteId: r.spriteId }), 'x-risu-pkb-znicp')}</span>`
      + `<span class="x-risu-pkb-znn">${esc(r.name)}</span><span class="x-risu-pkb-znf x-risu-pkb-znf-${r.freq}">${esc(say(lang, `zone.freq.${r.freq}`))}</span>${find}</div>`;
  }).join('');
}

function denRow(view) {
  const d = view.den, w = view.wish;
  if (d) {
    const stars = `<span class="x-risu-pkb-zndens" aria-label="${d.stars}★">${'★'.repeat(d.stars)}<span class="x-risu-pkb-zndeno">${'★'.repeat(5 - d.stars)}</span></span>`;
    return `<div class="x-risu-pkb-znden${d.rare ? ' x-risu-pkb-zndenr' : ''}"><i class="x-risu-pkb-zndenb"></i><span class="x-risu-pkb-zndent">${esc(d.line)}</span>${stars}`
      + `${btn(view.key, d.action, esc(d.label), { cls: `x-risu-pkb-zndengo${d.off ? ' x-risu-pkb-znoff' : ''}`, off: d.off })}</div>`;
  }

  if (w) return `<div class="x-risu-pkb-znden x-risu-pkb-zndenw">${btn(view.key, 'zonewish', esc(w.label), { cls: 'x-risu-pkb-zndengo x-risu-pkb-zndenwgo', off: w.off })}</div>`;
  return '';
}

function field(view, lang, picture) {
  const { scene } = view;
  const moment = view.rustle ? 'rustle' : view.found ? 'found' : null;
  const art = fieldArt(scene, { moment, time: view.time });
  const find = view.search && !view.ended ? `<div class="x-risu-pkb-znfind">${ICON_SEARCH}<span>${img(picture({ spriteId: view.search.spriteId }), 'x-risu-pkb-znfindp')}</span></div>` : '';

  const d = view.drop, spot = d ? dropSpotCss(d.spot) : '';
  const drop = !d ? '' : btn(view.key, 'zonepick', itemPicture(d.icon, picture), { cls: 'x-risu-pkb-zndrop', item: d.id, label: `${say(lang, 'zone.drop')} · ${d.name}`,
    off: d.off || view.busy, style: spot })
    + coverArt(scene, spot) + `<i class="x-risu-pkb-zndropb${d.off || view.busy ? ' x-risu-pkb-zndropoff' : ''}" style="${spot}"><i class="x-risu-pkb-zndropx">!</i></i>`;

  const repel = view.repel ? `<div class="x-risu-pkb-znrepel" title="${esc(view.repel.name)}">${itemPicture(view.repel.icon, picture)}<span>${esc(say(lang, 'zone.repel'))}</span></div>` : '';

  const g = view.go;
  const go = !g ? '' : g.action === 'zonebattle'
    ? btn(view.key, 'zonebattle', esc(g.label), { cls: `x-risu-pkb-zngo x-risu-pkb-znbtl${g.grey ? ' x-risu-pkb-znoff' : ''}`, item: `n${g.n}`, off: view.busy || g.grey })
    : btn(view.key, 'zonego', esc(g.label), { cls: `x-risu-pkb-zngo${g.grey ? ' x-risu-pkb-znoff' : ''}`, off: g.grey || view.busy || !!view.why });
  return `<div class="x-risu-pkb-znfield ${art.cls}${moment ? ` x-risu-pkb-zn${moment}` : ''}${view.ended ? ' x-risu-pkb-znend' : ''}">${art.html}${drop}${find}${repel}${go}</div>`;
}

const fieldWindow = (view, lang, picture) => `<div class="x-risu-pkb-znwin x-risu-pkb-znwin-${ZONE_EDGES[view.scene] ? view.scene : 'grass'}">${field(view, lang, picture)}</div>`;

export const renderZoneField = (view, lang, { picture = directPicture } = {}) => fieldWindow(view, lang, picture);

function resultLine(view, lang, picture, battleLine) {
  if (view.ended) return `<div class="x-risu-pkb-znres x-risu-pkb-znres-end">${esc(say(lang, 'zone.end'))}</div>`;

  if (view.oneBattle && !view.rustle && !view.found) return `<div class="x-risu-pkb-znres x-risu-pkb-znres-quiet"><span class="x-risu-pkb-zndot"></span><span>${esc(view.oneBattle)}</span></div>`;
  const { last } = view;
  if (!last || view.rustle || view.found) return '<div class="x-risu-pkb-znres"></div>';
  const line = last.got === 'battle' ? last.line ?? battleLine(last.mon) : last.line;
  const icon = last.got === 'battle' && last.line ? `<span class="x-risu-pkb-znmini">${img(picture({ spriteId: last.mon.spriteId }), 'x-risu-pkb-znminip')}</span>`
    : last.got === 'battle' ? '<span class="x-risu-pkb-znex"></span>'
    : last.got === 'item' ? itemPicture(last.item.icon, picture) : '<span class="x-risu-pkb-zndot"></span>';
  const quiet = last.got !== 'battle' && last.got !== 'item';
  return `<div class="x-risu-pkb-znres${quiet ? ' x-risu-pkb-znres-quiet' : ''}">${icon}<span>${esc(line)}</span></div>`;
}

const note = n => (n ? `<div class="x-risu-pkb-note x-risu-pkb-note-${n.kind}">${esc(n.text).replaceAll('\n', '<br>')}</div>` : '');

const plainBattleLine = lang => mon => (lang === 'en' ? `A wild ${mon.name} appeared!` : `야생 ${withParticle(lang, mon.name, '이/가')} 튀어나왔다!`);

const ICON_PLANE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M2.5 20.5 22 12 2.5 3.5l.02 6.6L16 12 2.52 13.9z"/></svg>';
const ICON_REDO = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M12.6 6.2A5 5 0 1 0 13 9.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M13.6 2.6v4.1H9.5z" fill="currentColor"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 2.8v10.4L13 8z" fill="currentColor"/></svg>';
const ICON_LIST = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3.5h2M6 3.5h8M2 8h2M6 8h8M2 12.5h2M6 12.5h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const ICON_CLOSE = '<svg viewBox="0 0 10 10" aria-hidden="true"><path stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M1.5 1.5l7 7M8.5 1.5l-7 7"/></svg>';

function rowChip(r, lang) {
  if (!r.status) return '';
  const [cls, text] = r.status === 'cancelled' ? ['gray', say(lang, 'zone.hist.cancelled')]
    : r.status === 'done' ? [{ capture: 'cap', win: 'win', lose: 'lose' }[r.outcome] ?? 'gray', say(lang, `card.outcome.${r.outcome ?? 'end'}`)]
      : [r.status === 'progress' ? 'live' : 'wait', say(lang, `card.status.${r.status === 'progress' ? 'progress' : r.status === 'locked' ? 'locked' : 'ready'}`)];
  return `<span class="x-risu-pkb-znhc x-risu-pkb-znhc-${cls}">${esc(text)}</span>`;
}

function historyRow(view, r, lang, picture) {
  const icon = r.mon ? img(picture({ spriteId: r.mon.spriteId }), 'x-risu-pkb-znhip') : r.item ? itemPicture(r.item.icon, picture) : '<span class="x-risu-pkb-zndot"></span>';
  const name = r.mon ? `<span class="x-risu-pkb-znhnm">${esc(r.mon.name)}</span><span class="x-risu-pkb-znhlv">Lv${esc(r.mon.level)}</span>`
    : r.item ? `<span class="x-risu-pkb-znhnm">${esc(r.item.name)}</span>`
      : `<span class="x-risu-pkb-znhnm x-risu-pkb-znhq">${esc(say(lang, 'zone.none'))}</span>`;
  const item = `n${r.n}`;
  const act = r.act ? btn(view.key, 'zonebattle', ICON_PLAY, { cls: 'x-risu-pkb-znhb x-risu-pkb-znhgo', item, label: say(lang, r.act === 'open' ? 'card.open' : 'card.resume'), off: view.busy }) : '';

  const wait = r.wait ? { label: say(lang, 'zone.hist.wait'), off: true } : null;
  const tell = r.canTell ? btn(view.key, 'zonetell', ICON_PLANE, { cls: `x-risu-pkb-znhb${r.told ? ' x-risu-pkb-znhon' : ''}${wait ? ' x-risu-pkb-znhwait' : ''}`, item,
    label: wait?.label ?? say(lang, r.told ? 'zone.hist.untell' : 'card.send'), off: view.busy || !!wait })
    : r.told && r.status !== 'cancelled' ? `<span class="x-risu-pkb-znhsent">✓ ${esc(say(lang, 'card.sent'))}</span>` : '';
  const redo = r.canRedo ? btn(view.key, 'zoneredo', ICON_REDO, { cls: `x-risu-pkb-znhb${wait ? ' x-risu-pkb-znhwait' : ''}`, item, label: wait?.label ?? say(lang, 'card.retry'),
    off: view.busy || !!wait }) : '';
  return `<div class="x-risu-pkb-znh${r.status === 'cancelled' ? ' x-risu-pkb-znhx' : ''}${r.told ? ' x-risu-pkb-znhtold' : ''}"><span class="x-risu-pkb-znhi">${icon}</span>`
    + `<span class="x-risu-pkb-znhn">${name}</span>${rowChip(r, lang)}<span class="x-risu-pkb-znhbs">${act}${tell}${redo}</span></div>`;
}

function historyPanel(view, lang, picture, { close = true } = {}) {
  const shut = close && !view.buttonsOff ? btn(view.key, 'zonehist', ICON_CLOSE, { cls: 'x-risu-pkb-znhx1', label: say(lang, 'zone.hist.close') }) : '';
  const rows = [...view.history].reverse().map(r => historyRow(view, r, lang, picture)).join('');
  return `<div class="x-risu-pkb-znhist"><div class="x-risu-pkb-znhh">${ICON_LIST}<span class="x-risu-pkb-znhht">${esc(say(lang, 'zone.hist'))}</span>`
    + `<span class="x-risu-pkb-znhhn">${view.history.length}</span>${shut}</div><div class="x-risu-pkb-znhl">${rows}</div></div>`;
}

const historyToggle = (view, lang) => (!view.history.length || view.buttonsOff ? ''
  : btn(view.key, 'zonehist', `${ICON_LIST}<span>${esc(say(lang, 'zone.hist'))}</span><b>${view.history.length}</b>`,
    { cls: `x-risu-pkb-znht${view.histOpen ? ' x-risu-pkb-znhton' : ''}`, label: say(lang, 'zone.hist') }));

const redoAsk = (view, lang) => (!view.ask ? '' : `<div class="x-risu-pkb-pop"><div class="x-risu-pkb-dlg"><div class="x-risu-pkb-ask">${esc(say(lang, 'zone.redo.ask', { n: view.ask.cancels }))}</div>`
  + `<div class="x-risu-pkb-duo">${btn(view.key, 'zoneredono', esc(say(lang, 'card.cancel')), { cls: 'x-risu-pkb-sec' })}${btn(view.key, 'zoneredook', esc(say(lang, 'card.retry')), { item: `n${view.ask.n}` })}</div></div></div>`);

export function renderZoneInside(view, lang, { picture = directPicture, battleLine = plainBattleLine(lang) } = {}) {
  const past = view.phase === 'past';
  const look = past ? 'locked' : `zn${view.look}`;
  const head = `<div class="x-risu-pkb-hd"><span class="x-risu-pkb-znhdi"></span><span class="x-risu-pkb-hdt">${esc(say(lang, past ? 'zone.band.past' : 'zone.band'))}</span>${historyToggle(view, lang)}</div>`;
  const top = `<div class="x-risu-pkb-bd"><span class="x-risu-pkb-zntile">${img(picture({ url: arenaUrl(view.arena, 'bg') }), 'x-risu-pkb-zntilep')}<i></i></span>`
    + `<div class="x-risu-pkb-info"><div class="x-risu-pkb-title"><span class="x-risu-pkb-name">${esc(view.place)}</span></div>${view.sub ? `<div class="x-risu-pkb-sub">${esc(view.sub)}</div>` : ''}</div>`
    + `${past ? '' : pips(view.tries)}</div>`;
  if (past) {

    const own = view.own ? `<div class="x-risu-pkb-znown">${btn(view.key, 'zonebattle', esc(say(lang, view.own.act === 'open' ? 'card.open' : 'card.resume')), { item: `n${view.own.n}`, off: view.busy || view.own.off })}</div>` : '';
    const why = view.own && view.oneBattle ? `<div class="x-risu-pkb-znres x-risu-pkb-znres-quiet"><span class="x-risu-pkb-zndot"></span><span>${esc(view.oneBattle)}</span></div>` : '';
    const hist = view.histOpen ? `<div class="x-risu-pkb-znhstack" style="--zn-rows:${Math.min(view.history.length, 5)}">${historyPanel(view, lang, picture, { close: false })}</div>` : '';
    return `<div class="x-risu-pkb-box x-risu-pkb-l-${look}">${head}${top}${own}${why}${note(view.note)}${hist}</div>`;
  }

  const main = `<div class="x-risu-pkb-znmain">${top}<div class="x-risu-pkb-znlist">${listRows(view, lang, picture)}</div>${denRow(view)}`
    + `${resultLine(view, lang, picture, battleLine)}${note(view.note)}${fieldWindow(view, lang, picture)}</div>`;
  const hist = view.histOpen ? `<div class="x-risu-pkb-znhcell">${historyPanel(view, lang, picture)}</div>` : '';
  return `<div class="x-risu-pkb-box x-risu-pkb-l-${look}${view.histOpen ? ' x-risu-pkb-znopen' : ''}${view.slide ? ' x-risu-pkb-znslide' : ''}">${head}`
    + `<div class="x-risu-pkb-zncols">${main}${hist}</div>${redoAsk(view, lang)}</div>`;
}

export const renderZoneCard = (view, lang, options = {}) => `\n\n<div class="x-risu-pkb-card x-risu-pkb-zone x-risu-pkbzn-${safeKey(view.key)}">${renderZoneInside(view, lang, options)}</div>\n\n`;

const LOOKS = { grass: ['#3f8a5a', '#245a37'], rock: ['#8a6a3f', '#5c4426'], water: ['#2f86b8', '#1d5a80'] };
export const ZONE_CSS = [
  ...Object.entries(LOOKS).map(([look, [band, edge]]) => `.x-risu-pkb-l-zn${look}{--pkb-band:${band};--pkb-edge:${edge};}`),
  `.x-risu-pkb-znhdi{flex:none;width:17px;height:16px;background:url("${RADAR}") 0 0/100% 100%;image-rendering:pixelated;}`,
  `.x-risu-pkb-l-locked .x-risu-pkb-znhdi,.x-risu-pkb-l-locked .x-risu-pkb-zntile{filter:grayscale(1);opacity:.7;}`,
  `.x-risu-pkb-zntile{position:relative;flex:none;width:46px;height:46px;border:1.5px solid #8fb0c8;border-radius:10px;overflow:hidden;background:#dbe8f2;}`,
  `.x-risu-pkb-zntile img{position:absolute;left:50%;top:0;width:auto;height:100%;max-width:none;margin:0;transform:translateX(-50%);image-rendering:pixelated;}`,
  `.x-risu-pkb-zntile img:not([src]),.x-risu-pkb-znic img:not([src]),.x-risu-pkb-znfind img:not([src]){visibility:hidden;}`,
  `.x-risu-pkb-zntile i{position:absolute;left:7px;top:7px;width:32px;height:30px;background:url("${RADAR}") 0 0/100% 100%;image-rendering:pixelated;filter:drop-shadow(0 1.5px 0 rgba(0,0,0,.35));}`,
  // tries left: small dots, no number
  `.x-risu-pkb-znpips{display:flex;flex:none;gap:4px;margin-left:auto;align-self:flex-start;margin-top:4px;}`,
  `.x-risu-pkb-znpip{display:block;width:11px;height:11px;border-radius:50%;background:var(--pkb-band);box-shadow:inset 0 0 0 1.5px var(--pkb-edge),0 1.5px 0 var(--pkb-edge);}`,
  `.x-risu-pkb-znpip.x-risu-pkb-znused{background:#e6edf2;box-shadow:inset 0 0 0 1.5px #b9c6d0;}`,
  // the list (DexNav-like)
  `.x-risu-pkb-znlist{display:flex;flex-direction:column;gap:4px;padding:0 12px 10px;}`,
  `.x-risu-pkb-znrow{display:flex;align-items:center;gap:6px;min-height:34px;padding:1px 4px 1px 2px;border:2px solid #c9d9e5;border-radius:10px;background:#fff;}`,
  `.x-risu-pkb-znic{position:relative;flex:none;width:40px;height:30px;overflow:hidden;margin:-2px -2px -2px -1px;}`,
  `.x-risu-pkb-znic img{position:absolute;left:50%;top:50%;width:44px;height:44px;max-width:none;margin:0;transform:translate(-50%,-56%);image-rendering:pixelated;}`,
  `.x-risu-pkb-znn{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;color:#14304a;}`,
  `.x-risu-pkb-znf{flex:none;margin-left:auto;padding:0 6px;border-radius:999px;font-size:11px;line-height:18px;white-space:nowrap;}`,
  `.x-risu-pkb-znf-often{color:#2b7a48;background:#e3f3e8;box-shadow:inset 0 0 0 1.5px #a9d6b6;}`,
  `.x-risu-pkb-znf-some{color:#9a6a12;background:#fbf0d9;box-shadow:inset 0 0 0 1.5px #e0c48a;}`,
  `.x-risu-pkb-znf-rare{color:#6b3594;background:#f2e9f8;box-shadow:inset 0 0 0 1.5px #cdb2e0;}`,
  `.x-risu-pkb-btn.x-risu-pkb-znsb{flex:none;width:auto;gap:3px;padding:3px 7px 2px 6px;border-width:1.5px;border-radius:7px;font-size:11.5px;color:#23435f;background:#fff;border-color:#4383ae;box-shadow:0 2px 0 #23435f;}`,
  `.x-risu-pkb-btn.x-risu-pkb-znsb:active{transform:translateY(1.5px);box-shadow:0 .5px 0 #23435f;}`,
  `.x-risu-pkb-btn.x-risu-pkb-znsb svg{width:11px;height:11px;}`,
  `.x-risu-pkb-znon{border-color:#2f7fc1;background:#f2f8fd;}`,
  `.x-risu-pkb-znon .x-risu-pkb-btn.x-risu-pkb-znsb{color:#fff;background:#2f7fc1;border-color:#1d5689;box-shadow:0 2px 0 #1d5689;}`,
  `.x-risu-pkb-znunseen{border-style:dashed;border-color:#d3dee7;background:#f7fafc;}`,
  `.x-risu-pkb-znunseen .x-risu-pkb-znn{color:#a2b0bb;letter-spacing:.2em;}`,
  `.x-risu-pkb-znq{flex:none;display:flex;align-items:center;justify-content:center;width:40px;height:30px;margin:-2px -2px -2px -1px;}`,
  `.x-risu-pkb-znq::before{content:"";width:16px;height:16px;border-radius:50%;background:#e4ebf0;box-shadow:inset 0 0 0 1.5px #c3cfd8;}`,

  `.x-risu-pkb-znden{display:flex;align-items:center;gap:7px;margin:0 12px 9px;padding:6px 7px 6px 9px;border:2px solid ${RAID_LOOKS.normal.band};border-radius:10px;`
    + `background:${RAID_LOOKS.normal.fill};color:${RAID_LOOKS.normal.ink};font-size:13px;box-shadow:0 2px 0 ${RAID_LOOKS.normal.edge};}`,
  `.x-risu-pkb-zndenr{border-color:${RAID_LOOKS.rare.band};background:${RAID_LOOKS.rare.fill};color:${RAID_LOOKS.rare.ink};box-shadow:0 2px 0 ${RAID_LOOKS.rare.edge};}`,
  `.x-risu-pkb-zndenw{justify-content:center;border-style:dashed;background:transparent;padding:6px 7px;box-shadow:none;}`,
  `.x-risu-pkb-btn.x-risu-pkb-zndengo.x-risu-pkb-zndenwgo{flex:1 1 auto;width:100%;text-align:center;justify-content:center;}`,
  `.x-risu-pkb-zndenb{flex:none;width:7px;height:22px;border-radius:4px;background:linear-gradient(180deg,#ffd9d3,#e8483f 55%,#b8261d);box-shadow:0 0 6px #f07a70;animation:pkb-zndenb 1.6s ease-in-out infinite alternate;}`,
  `.x-risu-pkb-zndenr .x-risu-pkb-zndenb{background:linear-gradient(180deg,#eadcff,#8b4fd8 55%,#5a2aa0);box-shadow:0 0 6px #a77ae6;}`,
  `@keyframes pkb-zndenb{from{opacity:.75;}to{opacity:1;}}`,
  `.x-risu-pkb-zndent{flex:1 1 auto;min-width:0;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}`,
  `.x-risu-pkb-zndens{flex:none;color:#e0a100;letter-spacing:-1px;font-size:12px;}`,
  `.x-risu-pkb-zndeno{color:#e3d9c7;}`,
  `.x-risu-pkb-btn.x-risu-pkb-zndengo{flex:none;width:auto;padding:5px 12px 4px;font-size:12.5px;white-space:nowrap;}`,
  `@media (prefers-reduced-motion: reduce){.x-risu-pkb-zndenb{animation:none;}}`,

  `.x-risu-pkb-znfield{position:relative;aspect-ratio:320 / 140;overflow:hidden;}`,

  `.x-risu-pkb-znwin{position:relative;display:block;margin:0 12px 10px;border-width:2px;border-style:solid;border-radius:10px;overflow:hidden;}`,
  `.x-risu-pkb-znend{filter:grayscale(.75) brightness(.92);}`,
  `.x-risu-pkb-znbang{background:url("${EXCLAIM}") 0 0/32px 32px no-repeat;}`,
  `.x-risu-pkb-znfind{position:absolute;left:7px;top:6px;z-index:10;display:flex;align-items:center;gap:2px;padding:0 4px 0 6px;height:26px;border:1.5px solid #1d5689;border-radius:999px;background:rgba(255,255,255,.92);color:#1d5689;box-shadow:0 1.5px 0 #1d5689;}`,
  `.x-risu-pkb-znfind svg{width:12px;height:12px;}`,
  `.x-risu-pkb-znfind span{position:relative;display:block;width:32px;height:24px;overflow:hidden;}`,
  `.x-risu-pkb-znfind img{position:absolute;left:50%;top:50%;width:36px;height:36px;max-width:none;margin:0;transform:translate(-50%,-56%);image-rendering:pixelated;}`,

  `.x-risu-pkb-znfield .x-risu-pkb-btn.x-risu-pkb-zndrop{position:absolute;z-index:4;width:40px;height:40px;padding:0;border:0;border-radius:10px;background:none;box-shadow:none;}`,
  `.x-risu-pkb-znfield .x-risu-pkb-btn.x-risu-pkb-zndrop:active{transform:translateY(1px);box-shadow:none;}`,
  `.x-risu-pkb-zndrop:focus-visible{outline:2px solid #2f7fc1;outline-offset:1px;}`,
  `.x-risu-pkb-zndrop .x-risu-pkb-shic{position:absolute;left:4px;bottom:2px;width:32px;height:32px;filter:drop-shadow(0 1px 0 rgba(255,255,255,.85)) drop-shadow(0 -1px 0 rgba(255,255,255,.85)) drop-shadow(1px 0 0 rgba(255,255,255,.85)) drop-shadow(-1px 0 0 rgba(255,255,255,.85));}`,
  `.x-risu-pkb-zndrop .x-risu-pkb-shicpr,.x-risu-pkb-zndrop .x-risu-pkb-shicpa{transform:none;}`,
  `.x-risu-pkb-zndropb{position:absolute;z-index:9;display:block;width:40px;height:40px;pointer-events:none;}`,
  `.x-risu-pkb-zndropx{position:absolute;left:50%;top:-8px;width:16px;height:17px;margin-left:-8px;border:1.5px solid #c09a2c;border-radius:6px;background:#ffd84a;color:#6b4a00;font:800 11.5px/14px sans-serif;font-style:normal;text-align:center;box-shadow:0 1.5px 0 #c09a2c;animation:x-risu-pkbzndrop 1.4s steps(2,jump-none) infinite;}`,
  `.x-risu-pkb-zndropx::after{content:"";position:absolute;left:50%;bottom:-5px;margin-left:-3px;border:3px solid transparent;border-top:3px solid #c09a2c;border-bottom:0;}`,
  `@keyframes x-risu-pkbzndrop{0%{transform:translateY(0);}100%{transform:translateY(-2px);}}`,
  `@media (prefers-reduced-motion: reduce){ .x-risu-pkb-zndropx{animation:none;} }`,
  `.x-risu-pkb-znfield .x-risu-pkb-btn.x-risu-pkb-zndrop:disabled{opacity:1;filter:none;}`,
  `.x-risu-pkb-zndrop:disabled .x-risu-pkb-shic{filter:grayscale(.6);opacity:.7;}`,
  `.x-risu-pkb-zndropoff .x-risu-pkb-zndropx{animation:none;background:#eef1f3;border-color:#b9c3cb;color:#8d98a1;box-shadow:0 1.5px 0 #b9c3cb;}`,
  `.x-risu-pkb-zndropoff .x-risu-pkb-zndropx::after{border-top-color:#b9c3cb;}`,
  // a repel lasts: a small pill at the field's top right
  `.x-risu-pkb-znrepel{position:absolute;right:7px;top:6px;z-index:10;display:flex;align-items:center;gap:2px;height:24px;padding:0 9px 0 2px;border:1.5px solid #6a4f9c;border-radius:999px;background:rgba(255,255,255,.93);color:#4b3672;font-size:11px;line-height:1;white-space:nowrap;box-shadow:0 1.5px 0 #6a4f9c;}`,
  `.x-risu-pkb-znrepel .x-risu-pkb-shic{width:22px;height:22px;}`,
  `.x-risu-pkb-znrepel .x-risu-pkb-shicpr,.x-risu-pkb-znrepel .x-risu-pkb-shicpa{transform:scale(.6875);}`,
  // a history row's tell / redo while a zone battle is not over: greyed
  `.x-risu-pkb-btn.x-risu-pkb-znhb.x-risu-pkb-znhwait:disabled{color:#a2aeb7;background:#f1f4f6;border-color:#d4dce2;box-shadow:0 2px 0 #d4dce2;opacity:1;}`,

  `.x-risu-pkb-znfield .x-risu-pkb-btn.x-risu-pkb-zngo{position:absolute;left:50%;bottom:10px;z-index:11;width:min(170px,56%);transform:translateX(-50%);background:var(--pkb-band);border-color:var(--pkb-edge);box-shadow:0 0 0 2px #f8fbfd,0 5px 0 var(--pkb-edge);font-size:13.5px;}`,
  `.x-risu-pkb-znfield .x-risu-pkb-btn.x-risu-pkb-zngo:active{transform:translate(-50%,2px);box-shadow:0 0 0 2px #f8fbfd,0 3px 0 var(--pkb-edge);}`,
  `.x-risu-pkb-znfield .x-risu-pkb-btn.x-risu-pkb-zngo:disabled{color:#fff;background:var(--pkb-band);border-color:var(--pkb-edge);box-shadow:0 0 0 2px #f8fbfd,0 3px 0 var(--pkb-edge);transform:translate(-50%,2px);filter:brightness(.92);}`,
  `.x-risu-pkb-znfield .x-risu-pkb-btn.x-risu-pkb-zngo.x-risu-pkb-znoff:disabled{color:#8d98a1;background:#eef1f3;border-color:#b9c3cb;box-shadow:0 0 0 2px #f8fbfd,0 5px 0 #b9c3cb;transform:translateX(-50%);filter:none;}`,
  // the line above the field
  `.x-risu-pkb-znres{display:flex;align-items:center;gap:7px;min-height:24px;margin:0 12px 4px;font-size:13px;color:#14304a;}`,
  `.x-risu-pkb-znres .x-risu-pkb-shic{flex:none;}`,
  `.x-risu-pkb-znres-quiet{color:#6a8193;}`,
  `.x-risu-pkb-znres:empty{min-height:0;margin:0 0 6px;}`,
  `.x-risu-pkb-znres-end{justify-content:center;color:#6a8193;}`,
  `.x-risu-pkb-zndot{flex:none;display:inline-block;width:6px;height:6px;border-radius:50%;background:#a9b8c4;}`,
  `.x-risu-pkb-znex{flex:none;display:block;width:22px;height:22px;background:url("${EXCLAIM}") center/contain no-repeat;image-rendering:pixelated;}`,
  `.x-risu-pkb-zone .x-risu-pkb-note{margin:0 12px 8px;}`,
  `.x-risu-pkb-znmini{position:relative;flex:none;width:30px;height:24px;overflow:hidden;}`,
  `.x-risu-pkb-znmini img{position:absolute;left:50%;top:50%;width:36px;height:36px;max-width:none;margin:0;transform:translate(-50%,-56%);image-rendering:pixelated;}`,
  `.x-risu-pkb-znmini img:not([src]),.x-risu-pkb-znhi img:not([src]){visibility:hidden;}`,

  `.x-risu-pkb-znfield .x-risu-pkb-btn.x-risu-pkb-zngo.x-risu-pkb-znbtl{background:#e84d4d;border-color:#922837;box-shadow:0 0 0 2px #f8fbfd,0 5px 0 #922837;}`,
  `.x-risu-pkb-znfield .x-risu-pkb-btn.x-risu-pkb-zngo.x-risu-pkb-znbtl:active{box-shadow:0 0 0 2px #f8fbfd,0 3px 0 #922837;}`,

  `.x-risu-pkb-zone .x-risu-pkb-btn.x-risu-pkb-znht{flex:none;width:auto;gap:4px;margin-left:auto;padding:2px 8px 1px 7px;border:1.5px solid var(--pkb-edge);border-radius:999px;background:#fff;color:var(--pkb-edge);font-size:11.5px;line-height:18px;box-shadow:0 1.5px 0 var(--pkb-edge);}`,
  `.x-risu-pkb-zone .x-risu-pkb-btn.x-risu-pkb-znht:active{transform:translateY(1px);box-shadow:0 .5px 0 var(--pkb-edge);}`,
  `.x-risu-pkb-zone .x-risu-pkb-btn.x-risu-pkb-znht svg{width:11px;height:11px;}`,
  `.x-risu-pkb-zone .x-risu-pkb-btn.x-risu-pkb-znht b{font-weight:400;min-width:16px;padding:0 4px;border-radius:999px;background:var(--pkb-band);color:#fff;font-size:10.5px;line-height:15px;text-align:center;}`,
  `.x-risu-pkb-zone .x-risu-pkb-btn.x-risu-pkb-znht.x-risu-pkb-znhton{background:#14304a;border-color:#14304a;color:#fff;box-shadow:0 1.5px 0 #0b1c2b;}`,
  `.x-risu-pkb-zone .x-risu-pkb-btn.x-risu-pkb-znht.x-risu-pkb-znhton b{background:#fff;color:#14304a;}`,
  `.x-risu-pkb-l-locked .x-risu-pkb-btn.x-risu-pkb-znht{border-color:#8a97a2;color:#5f6b75;box-shadow:0 1.5px 0 #8a97a2;}`,
  `.x-risu-pkb-l-locked .x-risu-pkb-btn.x-risu-pkb-znht b{background:#8a97a2;}`,
  `.x-risu-pkb-zncols{position:relative;}`,
  `.x-risu-pkb-znhcell{position:absolute;top:0;right:0;bottom:0;z-index:9;width:min(300px,88%);border-left:2.5px solid #315a77;background:#f7fafc;box-shadow:-4px 0 0 rgba(20,48,74,.18);}`,
  `.x-risu-pkb-znslide .x-risu-pkb-znhcell{animation:x-risu-pkbznin .16s ease-out;}`,
  `@keyframes x-risu-pkbznin{from{transform:translateX(100%);}to{transform:none;}}`,
  `@media (prefers-reduced-motion:reduce){ .x-risu-pkb-znslide .x-risu-pkb-znhcell{animation:none;} }`,
  `.x-risu-pkb-znhist{position:absolute;inset:0;display:flex;flex-direction:column;min-height:0;}`,
  `.x-risu-pkb-znhh{flex:none;display:flex;align-items:center;gap:6px;height:36px;padding:0 6px 0 11px;border-bottom:1.5px solid #c9d9e5;color:#14304a;font-size:13px;}`,
  `.x-risu-pkb-znhh > svg{width:12px;height:12px;color:#4383ae;}`,
  `.x-risu-pkb-znhhn{padding:0 6px;border-radius:999px;background:#e4edf4;color:#315a77;font-size:11px;line-height:17px;}`,
  `.x-risu-pkb-zone .x-risu-pkb-btn.x-risu-pkb-znhx1{flex:none;width:26px;height:26px;margin-left:auto;padding:0;border:1.5px solid #8a97a2;border-radius:7px;background:#fff;color:#5f6b75;box-shadow:0 1.5px 0 #8a97a2;}`,
  `.x-risu-pkb-zone .x-risu-pkb-btn.x-risu-pkb-znhx1 svg{width:9px;height:9px;}`,
  `.x-risu-pkb-znhl{flex:1 1 auto;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:5px;padding:7px 7px 9px;}`,
  `.x-risu-pkb-znh{flex:none;display:flex;align-items:center;gap:5px;min-height:38px;padding:2px 4px 2px 2px;border:1.5px solid #c9d9e5;border-radius:9px;background:#fff;}`,
  `.x-risu-pkb-znhtold{border-color:#2f7fc1;background:#f2f8fd;}`,
  `.x-risu-pkb-znhx{background:#f1f4f6;border-style:dashed;}`,
  `.x-risu-pkb-znhx .x-risu-pkb-znhi,.x-risu-pkb-znhx .x-risu-pkb-znhn{opacity:.5;filter:grayscale(1);}`,
  `.x-risu-pkb-znhi{position:relative;flex:none;display:flex;align-items:center;justify-content:center;width:34px;height:30px;overflow:hidden;}`,
  `.x-risu-pkb-znhi img.x-risu-pkb-znhip{position:absolute;left:50%;top:50%;width:42px;height:42px;max-width:none;transform:translate(-50%,-56%);image-rendering:pixelated;}`,
  `.x-risu-pkb-znhi .x-risu-pkb-shic{width:26px;height:26px;}`,
  `.x-risu-pkb-znhn{flex:1 1 auto;min-width:0;display:flex;align-items:baseline;gap:3px;overflow:hidden;white-space:nowrap;font-size:12.5px;color:#14304a;}`,
  `.x-risu-pkb-znhnm{min-width:0;overflow:hidden;text-overflow:ellipsis;}`,
  `.x-risu-pkb-znhq{color:#6a8193;font-size:11.5px;}`,
  `.x-risu-pkb-znhlv{flex:none;font-size:10.5px;color:#5d7486;}`,
  `.x-risu-pkb-znhc{flex:none;padding:0 6px;border-radius:999px;font-size:10.5px;line-height:17px;white-space:nowrap;}`,
  `.x-risu-pkb-znhc-cap{color:#fff;background:#e0413f;}`,
  `.x-risu-pkb-znhc-win{color:#2b7a48;background:#e3f3e8;box-shadow:inset 0 0 0 1.5px #a9d6b6;}`,
  `.x-risu-pkb-znhc-lose{color:#a23a44;background:#fbe9eb;box-shadow:inset 0 0 0 1.5px #e6b3b9;}`,
  `.x-risu-pkb-znhc-gray{color:#6b7a86;background:#eef1f3;box-shadow:inset 0 0 0 1.5px #c8d1d8;}`,
  `.x-risu-pkb-znhc-live{color:#fff;background:#2f7fc1;}`,
  `.x-risu-pkb-znhc-wait{color:#9a6a12;background:#fbf0d9;box-shadow:inset 0 0 0 1.5px #e0c48a;}`,
  `.x-risu-pkb-znhbs{flex:none;display:flex;gap:4px;}`,
  `.x-risu-pkb-zone .x-risu-pkb-btn.x-risu-pkb-znhb{flex:none;width:28px;height:26px;padding:0;border:1.5px solid #4383ae;border-radius:7px;background:#fff;color:#23435f;box-shadow:0 2px 0 #23435f;}`,
  `.x-risu-pkb-zone .x-risu-pkb-btn.x-risu-pkb-znhb:active{transform:translateY(1.5px);box-shadow:0 .5px 0 #23435f;}`,
  `.x-risu-pkb-zone .x-risu-pkb-btn.x-risu-pkb-znhb svg{width:13px;height:13px;}`,
  `.x-risu-pkb-zone .x-risu-pkb-btn.x-risu-pkb-znhb.x-risu-pkb-znhon{background:#2f7fc1;border-color:#1d5689;color:#fff;box-shadow:0 2px 0 #1d5689;}`,
  `.x-risu-pkb-zone .x-risu-pkb-btn.x-risu-pkb-znhb.x-risu-pkb-znhgo{background:#e84d4d;border-color:#922837;color:#fff;box-shadow:0 2px 0 #922837;}`,
  `.x-risu-pkb-znhsent{flex:none;font-size:10.5px;color:#2f7fc1;white-space:nowrap;}`,
  // a past card: its battle's button, the history as a section
  `.x-risu-pkb-znown{padding:0 12px 11px;}`,
  `.x-risu-pkb-znhstack{position:relative;height:min(240px,calc(44px * var(--zn-rows,4) + 46px));border-top:1.5px solid #c9d9e5;background:#f7fafc;}`,
  `.x-risu-pkb-znhstack .x-risu-pkb-znhist{position:absolute;}`,

  `.x-risu-pkb-card.x-risu-pkb-zone{max-width:760px;}`,
  `.x-risu-pkb-zone > .x-risu-pkb-box{max-width:470px;}`,
  `.x-risu-pkb-zone > .x-risu-pkb-box.x-risu-pkb-znopen{max-width:none;}`,
  `@container (min-width:600px){ .x-risu-pkb-znopen .x-risu-pkb-zncols{display:grid;grid-template-columns:minmax(0,1fr) 270px;} .x-risu-pkb-znopen .x-risu-pkb-znhcell{position:relative;width:auto;z-index:auto;box-shadow:none;border-left:2px solid #c9d9e5;} .x-risu-pkb-znslide .x-risu-pkb-znhcell{animation:none;} }`,
  `@container (max-width:380px){ .x-risu-pkb-znlist{padding:0 9px 9px;} .x-risu-pkb-znwin{margin:0 9px 9px;} .x-risu-pkb-znres{margin:0 9px 4px;} .x-risu-pkb-zone .x-risu-pkb-note{margin:0 9px 8px;} }`,
  ZONE_ART_CSS,
].join(' ');
