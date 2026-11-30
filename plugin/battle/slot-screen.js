import { UI_VARS, CARD_FRAME, crossIcon, ringCss, ringOnKeys, rowButtonsCss } from './ui-css.js';
import { loadFont } from '../../view/fonts.js';
import { FONT, noteRule } from '../../story/card.mjs';
import { SHEET_FONT } from '../../story/style.mjs';
import { WHAT, failed, failureText } from '../../story/failure.mjs';
import { sayer } from '../../story/screen-text.mjs';
import { panelSpriteUrl } from '../../story/panel-html.mjs';
import { slotTime, SLOT_CHANGED } from '../../story/slots.mjs';
import { EGG_SPRITE } from '../../engine/breeding.mjs';
import { pushBack } from './contextmenu.js';

const SLOT_Z = 310;

const CSS = `
  .pkb-slots { ${UI_VARS}
    position:fixed; inset:0; z-index:${SLOT_Z}; display:flex; justify-content:center; align-items:flex-start; padding:24px 16px; overflow:auto;
    background:rgba(15,24,34,.82); font:14px/1.45 ${FONT}; font-weight:400; color:#14304a; }
  .pkb-slots * { box-sizing:border-box; }
  .pkb-slots button, .pkb-slots input { font:inherit; }
  .pkb-slots button:focus-visible, .pkb-slots input:focus-visible { outline:2px solid #ffcf4a; outline-offset:1px; }
  ${ringCss('.pkb-slots')}
  .pkb-slots .card { position:relative; width:min(520px, 100%); max-height:100%; display:flex; flex-direction:column; overflow:hidden; ${CARD_FRAME} }
  .pkb-slots .hd { flex:none; display:flex; align-items:center; gap:8px; min-height:36px; padding:6px 8px 6px 12px; background:var(--navy); color:#fff; border-bottom:2.5px solid var(--navy-dark); }
  .pkb-slots .hd b { flex:1; min-width:0; font-weight:400; font-size:15px; letter-spacing:.02em; }
  .pkb-slots .hd button { flex:none; width:26px; height:26px; padding:0; display:flex; align-items:center; justify-content:center; border:2px solid #fff; border-radius:7px;
    background:transparent; color:#fff; cursor:pointer; }
  .pkb-slots .hd button svg { width:12px; height:12px; }
  .pkb-slots .body { flex:1; min-height:0; overflow:auto; padding:10px 12px 12px; display:flex; flex-direction:column; gap:9px; }
  .pkb-slots .opt { display:flex; align-items:center; gap:8px; padding:2px 2px 0; font-size:13px; color:#23435f; cursor:pointer; user-select:none; }
  .pkb-slots .opt input { width:17px; height:17px; margin:0; accent-color:var(--navy); cursor:pointer; }
  .pkb-slots .opt.off { opacity:.45; cursor:default; }
  .pkb-slots .slot { position:relative; border:2px solid #789db7; border-radius:10px; background:#fff; box-shadow:0 2px 0 #466c87; padding:8px 10px 9px; }
  .pkb-slots .slot.empty { background:#f4f8fb; }
  .pkb-slots .top { display:flex; align-items:baseline; gap:8px; }
  .pkb-slots .top b { font-weight:400; font-size:14px; color:var(--navy-dark); }
  .pkb-slots .slot.used .top { padding-right:30px; }
  .pkb-slots .top .time { margin-left:auto; font-size:12px; color:#5b768b; font-variant-numeric:tabular-nums; }
  .pkb-slots .who { margin-top:2px; font-size:12.5px; color:#3b5a73; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .pkb-slots .none { margin:4px 0 2px; font-size:13px; color:#7d8c98; }
  .pkb-slots .mons { display:flex; flex-wrap:wrap; gap:4px; margin-top:6px; }
  .pkb-slots .mon { width:44px; display:flex; flex-direction:column; align-items:center; }
  .pkb-slots .pic { width:40px; height:40px; display:flex; align-items:center; justify-content:center; border-radius:8px; background:#dbe8f2; overflow:hidden; }
  .pkb-slots .pic img { width:52px; height:52px; image-rendering:pixelated; }
  .pkb-slots .mon small { font-size:10.5px; color:#3b5a73; line-height:1.3; }
  .pkb-slots .names { margin-top:3px; font-size:12px; color:#3b5a73; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .pkb-slots .acts { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
  .pkb-slots .btn { flex:none; padding:5px 10px 4px; border:2px solid var(--navy); border-radius:7px; background:#fff; color:#23435f; font-size:12.5px; box-shadow:0 2px 0 var(--navy-dark); cursor:pointer; }
  .pkb-slots .btn.main { border-color:var(--red-dark); background:var(--red-fill); color:#fff; box-shadow:0 2px 0 var(--red-dark); text-shadow:0 1px 0 #0004; }
  .pkb-slots .btn.main { margin-right:auto; min-width:76px; }
  .pkb-slots .btn:not(:disabled):active { transform:translateY(2px); box-shadow:none; }
  .pkb-slots .btn:disabled { opacity:.45; cursor:default; box-shadow:none; }
  /* the slot's X: delete it (one question) */
  .pkb-slots .del { position:absolute; top:6px; right:6px; width:24px; height:24px; padding:0; display:flex; align-items:center; justify-content:center;
    border:2px solid #9fb6c8; border-radius:7px; background:#fff; color:#5b768b; cursor:pointer; }
  .pkb-slots .del svg { width:10px; height:10px; }
  .pkb-slots .del:hover:not(:disabled) { border-color:var(--red); color:var(--red); }
  .pkb-slots .del:disabled { opacity:.45; cursor:default; }
  .pkb-slots .said { margin:0; min-height:1.45em; font-size:13px; color:#23435f; white-space:pre-line; }
  ${noteRule('.pkb-slots .said.err', 'error')}
  .pkb-slots .said.err { padding:5px 10px; font-size:12.5px; }
  /* the yes / no box over the window */
  .pkb-slots .ask { position:absolute; inset:0; z-index:2; display:flex; align-items:center; justify-content:center; padding:16px; background:rgba(15,24,34,.45); }
  .pkb-slots .ask .box { width:min(340px, 100%); padding:12px 14px 12px; ${CARD_FRAME} background:#fff; }
  .pkb-slots .ask p { margin:0; font-size:14px; white-space:pre-line; word-break:keep-all; overflow-wrap:anywhere; }
  ${rowButtonsCss('.pkb-slots .ask .row')}
  .pkb-slots input[type=file] { display:none; }
`;

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
  return node;
};
const fillWith = (node, ...children) => node.replaceChildren(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));

let seq = 0;

export function mountSlotScreen({ parent = document.body, mode, lang, views: first, records = false, settings: settingsOk = true, onCheck = null,
  onSave = async () => first, onLoad = async () => first, onExport = async () => null, onFile = async () => first, onDelete = async () => first, onClose = () => {} }) {
  loadFont(SHEET_FONT).catch(error => console.warn('[poke-battle] 저장 화면 글꼴을 올리지 못함 — 대체 글꼴로', error));
  const t = sayer(lang);
  const id = `pkb-slot-${++seq}`;
  let views = first, busy = false, said = '', bad = false, ask = null, withSettings = settingsOk;

  const root = el('section', { className: 'pkb-slots' });
  root.innerHTML = `<style>${CSS}</style><div class="card" role="dialog" aria-labelledby="${id}-title">
    <div class="hd"><b id="${id}-title">${t(`slot.title.${mode}`)}</b>
      <button class="x" type="button" aria-label="${t('slot.close')}" title="${t('slot.close')}">${crossIcon(2.8)}</button></div>
    <div class="body"></div></div>`;
  parent.append(root);
  ringOnKeys(root);
  const card = root.querySelector('.card'), body = root.querySelector('.body');
  const fileInput = el('input', { type: 'file', accept: '.json,application/json' });
  root.append(fileInput);
  let fileFor = null;

  async function confirm(lines) {
    for (const line of lines) if (!await question(line)) return false;
    return true;
  }
  function question(line) {
    return new Promise(resolve => {
      const no = el('button', { type: 'button', className: 'sec ask-no', textContent: t('slot.no') });
      const yes = el('button', { type: 'button', className: 'ask-yes', textContent: t('slot.yes') });
      const done = answer => { ask?.remove(); ask = null; resolve(answer); };
      no.onclick = () => done(false);
      yes.onclick = () => done(true);
      ask = el('div', { className: 'ask' }, el('div', { className: 'box' }, el('p', { textContent: line }), el('div', { className: 'row' }, no, yes)));
      ask.setAttribute('role', 'alertdialog'); ask.setAttribute('aria-label', line);
      ask.no = () => done(false);
      card.append(ask);
      no.focus?.();
    });
  }

  async function run(what, work, success) {
    if (busy) return;
    busy = true; said = ''; bad = false; draw();
    try {
      const next = await work();
      if (next === null) { busy = false; draw(); return; } // asked and answered no
      if (Array.isArray(next)) views = next;
      said = success ? t(success) : '';
    } catch (error) {
      console.warn('[poke-battle] 저장 슬롯', error);
      said = failureText(what, error, lang); bad = true;
    }
    busy = false;
    if (!closed) draw();
  }

  const used = view => !view.empty;

  async function checked(n, linesOf, act) {
    for (;;) {
      const now = onCheck ? await onCheck() : { records, views, seen: null };
      if (Array.isArray(now.views)) { views = now.views; draw(); }
      const view = views.find(v => v.n === n) ?? { n, empty: true };
      const lines = linesOf(view, now.records);
      if (lines.length && !await confirm(lines)) return null;
      const next = await act(view, now.seen);
      if (next !== SLOT_CHANGED) return next;
    }
  }
  const save = ({ n }) => run(WHAT.slotSave, () => checked(n, view => [t('slot.ask.save', { n }), ...used(view) ? [t('slot.ask.over')] : []],
    (view, seen) => onSave(n, withSettings, seen)), 'slot.saved');
  const loadLines = (view, has) => {
    if (!view.savedAt) throw failed('slotEmpty'); // emptied (or broken) since the window drew it
    return [t('slot.ask.load'), ...has ? [t('slot.ask.lose')] : []];
  };
  const load = ({ n }) => run(WHAT.slotLoad, () => checked(n, loadLines,
    async (view, seen) => {
      const next = await onLoad(n, withSettings && !!view.settings, seen);
      if (next !== SLOT_CHANGED) records = true;
      return next;
    }), 'slot.loaded');
  const exportOf = view => run(WHAT.slotExport, async () => {
    const file = await onExport(view.n);
    if (!file) return null;
    download(file.name, file.text);
    return null;
  }, null);
  const remove = ({ n }) => run(WHAT.slotDelete, () => checked(n, () => [t('slot.ask.delete', { n })], (view, seen) => onDelete(n, seen)), 'slot.deleted');
  const pickFile = view => { if (busy) return; fileFor = view; fileInput.value = ''; fileInput.click(); };
  fileInput.onchange = () => {
    const file = fileInput.files?.[0], view = fileFor;
    fileFor = null;
    if (!file || !view) return;
    run(WHAT.slotFile, async () => {
      const text = await file.text();
      return checked(view.n, now => (used(now) ? [t('slot.ask.file', { n: view.n }), t('slot.ask.over')] : []), (now, seen) => onFile(view.n, text, seen));
    }, 'slot.filed');
  };

  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = el('a', { href: url, download: name });
    a.style.display = 'none';
    root.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  function slotCard(view) {
    const top = el('div', { className: 'top' }, el('b', { textContent: t('slot.name', { n: view.n }) }),
      view.savedAt ? el('span', { className: 'time', textContent: slotTime(view.savedAt) }) : null);
    const main = el('button', { type: 'button', className: `btn main do-${mode}`, textContent: t(`slot.do.${mode}`),
      disabled: busy || (mode === 'load' && !view.savedAt) });
    main.onclick = () => (mode === 'save' ? save(view) : load(view));
    const out = el('button', { type: 'button', className: 'btn do-export', textContent: t('slot.export'), disabled: busy || !view.savedAt });
    out.onclick = () => exportOf(view);
    const inFile = el('button', { type: 'button', className: 'btn do-file', textContent: t('slot.import'), disabled: busy });
    inFile.onclick = () => pickFile(view);
    const acts = el('div', { className: 'acts' }, main, out, inFile);
    const del = el('button', { type: 'button', className: 'del', innerHTML: crossIcon(3), disabled: busy, title: t('slot.delete') });
    del.setAttribute('aria-label', t('slot.delete'));
    del.onclick = () => remove(view);
    if (!view.savedAt) {
      return el('div', { className: `slot empty${view.broken ? ' used' : ''}` }, view.broken ? del : null, top, el('p', { className: 'none', textContent: t(view.broken ? 'slot.broken' : 'slot.empty') }), acts);
    }
    const who = [view.char, view.chat].filter(Boolean).join(' · ');
    const mons = view.party.map(mon => el('div', { className: 'mon', title: mon.egg ? t('panel.egg') : mon.name },
      el('span', { className: 'pic' }, el('img', { src: mon.egg ? panelSpriteUrl(EGG_SPRITE) : panelSpriteUrl(mon.sprite, mon.shiny), alt: mon.egg ? t('panel.egg') : mon.name, loading: 'lazy' })),
      el('small', { textContent: mon.egg ? t('panel.egg') : `Lv${mon.level}` })));
    const names = view.party.map(mon => (mon.egg ? t('panel.egg') : mon.name));
    return el('div', { className: 'slot used' }, del, top, who ? el('div', { className: 'who', textContent: who }) : null,
      mons.length ? el('div', { className: 'mons' }, mons) : el('p', { className: 'none', textContent: t('slot.noParty') }),
      names.length || view.box ? el('div', { className: 'names', textContent: [names.join(' · '), view.box ? t('slot.box', { n: view.box }) : ''].filter(Boolean).join('  ·  ') }) : null,
      acts);
  }

  function draw() {
    const box = el('input', { type: 'checkbox', checked: withSettings, disabled: busy || !settingsOk });
    box.onchange = () => { withSettings = box.checked; };
    const opt = el('label', { className: `opt${settingsOk ? '' : ' off'}` }, box, el('span', { textContent: t(`slot.settings.${mode}`) }));
    fillWith(body, opt, views.map(slotCard), el('p', { className: `said${bad ? ' err' : ''}`, textContent: said, role: 'status' }));
  }

  let closed = false;
  async function close() { if (closed) return; closed = true; popBack(); ask?.no(); root.remove(); await onClose(); }
  const back = () => { if (ask) ask.no(); else if (!busy) close(); };
  root.querySelector('.hd .x').onclick = () => { if (!busy) close(); };
  const popBack = pushBack(root, back);
  root.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    e.preventDefault(); e.stopPropagation();
    back();
  });
  draw();
  root.querySelector('.hd .x').focus();
  return { close, root, get views() { return views; } };
}
