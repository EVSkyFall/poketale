import { battlesIn, zonesIn, findBlocks, messageId } from './blocks.mjs';
import { rulesAt } from './setting-changes.mjs';

export const zoneRecordOf = action => (action?.type === 'zone' ? action.ops?.[0]?.zone ?? null : null);

export const isTell = zone => zone?.got === 'tell';

export const isPick = zone => zone?.got === 'pick';

export const isDen = zone => zone?.got === 'den' || zone?.got === 'denwish';
/** A try record (not a tell, not a pick, not a den's) */
export const isTry = zone => !!zone && !isTell(zone) && !isPick(zone) && !isDen(zone);

export const blockHash = text => findBlocks(text)[0]?.key ?? null;

export function zoneLedger(chat, actions) {
  const messages = chat?.message ?? [];
  const index = new Map(messages.map((m, i) => [messageId(m, i), i]));
  const zones = new Map(), battles = new Map(), raids = new Map();
  const zoneOf = record => {
    let zone = zones.get(record.key);
    if (!zone) { zone = { key: record.key, id: record.at, index: index.get(record.at), tries: [], told: new Map(), tellAt: new Map(), battles: new Map(), picked: null, dens: [] };
      zones.set(record.key, zone); }
    return zone;
  };
  for (const action of actions ?? []) {
    const record = zoneRecordOf(action);
    if (!record || !index.has(record.at)) continue;
    const zone = zoneOf(record);
    if (isTell(record)) {
      const time = Number.isFinite(action.at) ? action.at : 0;
      if ((zone.tellAt.get(record.n) ?? -Infinity) <= time) { zone.tellAt.set(record.n, time); zone.told.set(record.n, record.on !== false); }
    } else if (isPick(record)) zone.picked ??= record.item ?? null;
    else if (isDen(record)) { if (record.got === 'den') zone.dens.push(record); }
    else zone.tries.push(record);
  }
  const readAt = rulesAt(chat);
  for (const zone of zones.values()) {
    zone.tries.sort((a, b) => a.n - b.n);
    for (const [n, on] of [...zone.told]) if (!on) zone.told.delete(n);
    delete zone.tellAt;

    const message = messages[zone.index];
    if (!zonesIn(message, zone.index, readAt(zone.index)).some(z => z.key === zone.key)) continue;
    const blocks = battlesIn(message, zone.index, readAt(zone.index));
    const used = new Set();
    for (const record of zone.tries) {
      if (record.got !== 'battle' || !record.block) continue;
      const block = blocks.find(b => b.hash === record.block && !used.has(b.key));
      if (!block) continue;
      used.add(block.key);
      zone.battles.set(record.n, block.key);
      battles.set(block.key, { zone: zone.key, n: record.n, index: zone.index, told: zone.told.has(record.n) });
    }
    for (const record of zone.dens) {
      const block = blocks.find(b => b.hash === record.block && !used.has(b.key));
      if (!block) continue;
      used.add(block.key);
      raids.set(block.key, { zone: zone.key, record, index: zone.index });
    }
  }
  return { zones, battles, raids };
}

export function zonePrompt(chat, actions, { survey, table }) {
  const ledger = zoneLedger(chat, actions);
  const hidden = tag => { const at = ledger.battles.get(table?.meta?.[tag]?.blockKey); return !!at && !at.told; };
  const outcomeOf = key => {
    const info = key ? survey?.battles?.get(key) : null;
    if (!info) return undefined;
    if (info.phase === 'discarded') return 'cancelled';
    return info.result?.outcome ?? (info.phase === 'story' ? info.ended?.outcome ?? 'win' : undefined);
  };
  const withOutcomes = events => (events ?? []).map(e => {
    if (e?.kind !== 'zone' || e.got === 'tell' || e.got === 'pick') return e;
    const zone = ledger.zones.get(e.key);
    if (!zone) return e;
    const outcome = e.got === 'battle' ? outcomeOf(zone.battles.get(e.n)) : undefined;
    return { ...e, told: zone.told.has(e.n), ...(outcome ? { outcome } : {}) };
  });

  const afterSend = (events, { latest, prev = -1 } = {}) => {
    const isTryEvent = e => e?.kind === 'zone' && e.got !== 'tell' && e.got !== 'pick';
    const notOver = e => isTryEvent(e) && e.got === 'battle' && !e.outcome && !!ledger.zones.get(e.key)?.battles.has(e.n);
    const here = new Set((events ?? []).filter(isTryEvent).map(e => `${e.key}|${e.n}`));
    const now = (events ?? []).filter(e => !(isTryEvent(e) && (e.after || notOver(e))));
    const tries = (events ?? []).filter(e => isTryEvent(e) && e.after && !notOver(e));
    const late = [];
    for (const zone of ledger.zones.values()) {
      for (const [n, key] of zone.battles) {
        if (here.has(`${zone.key}|${n}`) || zone.told.has(n)) continue;
        const info = survey?.battles?.get(key), at = info?.result?.index;
        const outcome = outcomeOf(key);

        if (!Number.isInteger(at) || !(at >= prev && prev >= 0 && at < latest) || !outcome || outcome === 'cancelled') continue;
        const record = zone.tries.find(r => r.n === n);
        late.push({ key: zone.key, n, species: record?.species, level: record?.level, outcome, ...(record?.terrain ? { terrain: record.terrain } : {}),
          ...(record?.surf ? { surf: true } : {}) });
      }
    }
    return { now, after: { tries, late } };
  };
  return { ledger, hidden, withOutcomes, afterSend };
}
