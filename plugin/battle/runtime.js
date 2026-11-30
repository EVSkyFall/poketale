import * as sim from '../../engine/browser-engine.mjs';
import { loadLevelUp, EXP_TABLE } from './level-tables.js';
import { createBattleView } from '../../view/index.js';
import { createBattleSession, isWild } from './flow.js';
import { mark, clearBattleMarks } from './marks.js';
import { END_CSS, END_GUARD_MS, mountEndScreen, mountRaidCatch, flyAway, shake, PLANE } from './end-screen.js';
import { UI_VARS, CARD_FRAME, BAND_CSS, rowButtonsCss, stripX } from './ui-css.js'; // our UI look (same colours and buttons as the settings and panel windows)
import { PHONE_CSS, isPhone, layoutOf, mountPhoneLayout, choiceCursor } from './phone.js';
import { pushBack } from './contextmenu.js'; // right click = the window's B
import { mountScreenButtons } from './screen-buttons.js'; // strip back button and summary page arrows (PC)
import { ENTRY_CSS, mountEntry, backToChat, entryNamed, entryFoes, fadeScreen, entrySoundFiles } from './entry.js';
import { entryPictures, entrySound, entryLevel } from './entry-art.js';
import { PLAYER_NAME } from '../../story/state.mjs';
import { mountLoading } from './loading.js'; // preparing Poke Ball (the same ball wherever something is loading)
import { outcomeOf, isLoss } from '../../story/outcome.mjs';
import { noteLooks, noteRule } from '../../story/card.mjs'; // look of a note line by its kind (same as the card's line)
import { WHAT, failureLines, failureText } from '../../story/failure.mjs'; // every failure line: what, then the reason
import { say } from '../../story/screen-text.mjs'; // the window's words in the battle's language
import { SHEET_FONT } from '../../story/style.mjs';
import { loadFont } from '../../view/fonts.js';
import { battleNamesIn } from './names.js';
import { DEFAULT_LANG } from '../../director/lang.js';
import { DEFAULT_SPEED, nextSpeed } from '../../view/game-speed.js'; // game speed steps

// Our UI icons (icons only, no text)
const ICON = {
  send: PLANE,
  fold: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M2.5 5h11L8 12z"/></svg>',

  speed: speed => `<span class="mul">x${speed}</span>`,

};

const SEND_NOTE_MS = 4000; // how long the red line over the view (showNote) stays up during a battle

const humanError = (error, lang) => failureLines(WHAT.open, error, lang);

export function mountBattle({ parent = document.body, fetchBytes, onClose = () => {}, spec, development = false, createView = createBattleView,
  bgm                                                                              , story,
  iron = false, onCollapse, onRetry, viewOptions: extraViewOptions = {}, onSpeed, phone = isPhone(), me = { black: true, image: null }, lang = DEFAULT_LANG }) {
  const names = battleNamesIn(lang, sim.Dex); // caught Pokemon's name on the end screen (same language as the battle)
  loadFont(SHEET_FONT).catch(error => console.warn('[poke-battle] 배틀 창 글꼴을 올리지 못함, 대체 글꼴로', error)); // font of the note lines
  const root = document.createElement('section');
  root.className = 'poke-battle';
  root.innerHTML = `<style>
    .poke-battle { --band:36px; ${UI_VARS}
      position:fixed; inset:0; z-index:100; display:flex; justify-content:center; align-items:center; overflow:hidden; /* strip + 16:9 centred vertically in the stage (chat column) */
      background:#0f1822; color:#f8f8f8; font:16px/1.5 system-ui,sans-serif; }
    .poke-battle * { box-sizing:border-box; }
    /* Only the battle screen below the strip is 16:9. Wide window = smaller by the strip, empty at the sides; tall window = strip, battle, empty space below */
    .poke-battle .frame { flex:none; display:flex; flex-direction:column; width:min(100vw, calc((100vh - var(--band)) * 16 / 9)); }
    ${BAND_CSS}
    .poke-battle .screen { position:relative; width:100%; aspect-ratio:16 / 9; overflow:hidden; background:#203040; }
    .poke-battle .stage { position:absolute; inset:0; }
    .poke-battle .band .send, .poke-battle .side .send { position:relative; }${END_CSS}${PHONE_CSS}${ENTRY_CSS}
    /* Speed button: wider by its multiplier label (after the phone layout's button width) */
    .poke-battle .band button.speed, .poke-battle .side button.speed { width:auto; min-width:28px; padding:0 5px; gap:1px; }
    .poke-battle.pkb-portrait .band button.speed, .poke-battle.pkb-landscape .side button.speed { min-width:var(--tap); }
    .poke-battle .band .speed svg, .poke-battle .side .speed svg { width:14px; height:14px; }
    .poke-battle .speed .mul { font-size:12px; font-weight:800; line-height:1; }
    .poke-battle.pkb-portrait .speed .mul, .poke-battle.pkb-landscape .speed .mul { font-size:calc(var(--tap) * .28); }
    .poke-battle pre { white-space:pre-wrap; overflow-wrap:anywhere; font-size:12px; }
    .poke-battle details { margin:20px 0; }
    /* Small window in the card style (error, leave confirmation) */
    .poke-battle .oops, .poke-battle .confirm { position:absolute; inset:0; z-index:4; display:flex; align-items:center; justify-content:center; padding:16px; }
    .poke-battle .oops { z-index:3; background:#15202d; }
    .poke-battle .confirm { background:#0008; }
    .poke-battle .oops[hidden], .poke-battle .confirm[hidden] { display:none; }
    .poke-battle .card { width:min(360px, 100%); max-height:100%; overflow:auto; ${CARD_FRAME}
      color:var(--ink); font-weight:700; font-size:14px; line-height:1.5; }
    .poke-battle .card .hd { padding:5px 12px; background:var(--red); color:#fff; font-size:14px; border-bottom:2.5px solid var(--red-dark); text-shadow:0 1px 0 #0005; }
    .poke-battle .card .hd.navy { background:var(--navy); border-bottom-color:var(--navy-dark); }
    .poke-battle .card .bd { padding:12px 14px 14px; }
    .poke-battle .card p { margin:0 0 4px; white-space:pre-line; }
    .poke-battle .card .sub { font-size:12.5px; color:#5b768b; }
    ${rowButtonsCss('.poke-battle .card .row')}
    .poke-battle .card .row button:active { transform:translateY(2px); box-shadow:0 1px 0 var(--navy-dark); }
    .poke-battle .card details { margin:12px 0 0; font-size:12px; color:#5b768b; }
    .poke-battle .card summary { cursor:pointer; }
    .poke-battle .card pre { max-height:160px; overflow:auto; margin:6px 0; padding:6px; border:1.5px solid #c1d2df; border-radius:6px; background:#fff; color:#2c4a62; font-weight:400; }
    .poke-battle .card .copy { font:inherit; font-size:12px; padding:2px 8px; border:1.5px solid var(--navy); border-radius:6px; background:#fff; color:var(--navy); cursor:pointer; }
    /* Line over the view during the battle (showNote). Look by its kind (NOTE_LOOK) */
    .poke-battle .sendnote { position:absolute; left:50%; top:8px; transform:translateX(-50%); z-index:3; max-width:calc(100% - 24px); margin:0;
      font-size:13px; text-align:center; }
    ${noteLooks(kind => `.poke-battle .sendnote.${kind}`).join(' ')}
    .poke-battle .sendnote[hidden] { display:none; }
    /* Story arrival: a small red dot on the fold button (storyDot) */
    .poke-battle .fold { position:relative; }
    .poke-battle .fold.dot::after { content:''; position:absolute; top:-4px; right:-4px; width:9px; height:9px; border-radius:50%; background:var(--red); box-shadow:0 0 0 1.5px #fff; }
    /* The failure line on the strip when the autosave failed (saved again next turn - gone once it works). Top left of the battle screen in the phone landscape layout, which has no strip */
    ${noteRule('.poke-battle .savenote', 'error')}
    .poke-battle .savenote { flex:none; max-width:60%; font-size:12px; }
    .poke-battle .savenote[hidden] { display:none; }
    .poke-battle .screen > .savenote { position:absolute; left:8px; top:8px; z-index:3; }
    /* Shows which end-screen button the pad's arrow keys picked (same as the leave confirmation) */
    .poke-battle.pkb-portrait .end .btns button:focus, .poke-battle.pkb-landscape .end .btns button:focus { outline:3px solid #ffd35c; outline-offset:2px; }
  </style><div class="frame">
    <div class="band">
      ${stripX(say(lang, 'window.leave'))}
      <span class="savenote" role="status" hidden></span>
      <span class="grow"></span>
      <button class="speed" type="button" title="${say(lang, 'window.speed')}" hidden></button>
      <button class="send icon-host" type="button" aria-label="${say(lang, 'window.send')}" title="${say(lang, 'window.send')}" hidden>${ICON.send}</button>
      <button class="fold" type="button" aria-label="${say(lang, 'window.fold')}" title="${say(lang, 'window.fold')}" hidden>${ICON.fold}</button>
    </div>
    <div class="screen">
      <div class="stage"></div>
      <p class="sendnote" role="alert" hidden></p>
      <div class="oops" role="alert" hidden><div class="card"><div class="hd"></div><div class="bd">
        <p class="human"></p>
        <div class="row"><button class="retry" type="button">${say(lang, 'window.retry')}</button></div>
        <details><summary>${say(lang, 'window.details')}</summary><pre class="dev"></pre><button class="copy" type="button">${say(lang, 'window.copy')}</button></details>
      </div></div></div>
      <div class="confirm" role="dialog" aria-modal="true" aria-labelledby="poke-battle-confirm" hidden><div class="card"><div class="hd" id="poke-battle-confirm">${say(lang, 'window.quitAsk')}</div><div class="bd">
        <p class="what"></p>
        <div class="row"><button class="keep sec" type="button">${say(lang, 'window.keep')}</button><button class="quit" type="button">${say(lang, 'window.quit')}</button></div>
      </div></div></div>
    </div>
  </div>`;
  parent.append(root);
  const $ = selector => root.querySelector(selector);
  const screenBox = $('.screen'), stage = $('.stage'), oops = $('.oops'), confirmBox = $('.confirm'), sendNote = $('.sendnote');
  const leaveButton = $('.band .leave'), sendButton = $('.band .send'), foldButton = $('.band .fold'), speedButton = $('.band .speed');
  const saveNote = $('.band .savenote');
  const layout = layoutOf({ phone });

  const screenButtons = mountScreenButtons($('.band'), { before: speedButton, press: key => padPress(key), lang });
  let session, closed = false, started = false, paused = false;

  const startSpec = story ? story.spec : spec;
  const entry = story?.from || !startSpec ? null : (() => {
    const kind = isWild(startSpec) ? 'wild' : 'trainer', named = entryNamed(startSpec), boss = !!startSpec.boss;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const foes = named ? entryFoes(startSpec).slice(0, 1) : entryFoes(startSpec), second = foes[1] ?? null;
    const pictures = entryPictures(startSpec, { fetchBytes, wild: kind === 'wild', named: !!named, image: me.image, pictureWays: extraViewOptions.pictureWays,
      second: second?.sprite ?? null }); // start downloading before the board covers the screen
    const myName = startSpec.p1?.name && startSpec.p1.name !== PLAYER_NAME ? startSpec.p1.name : say(lang, 'window.me');

    const level = entryLevel(extraViewOptions);

    const players = level() > 0 ? new Map(entrySoundFiles(kind).map(path => [path, entrySound(path, { fetchBytes, pictureWays: extraViewOptions.pictureWays, level })])) : null;

    return mountEntry(root, { kind, boss, named, reduced, pictures, quit: { label: say(lang, 'window.leave'), press: () => leaveButton.click() }, sound: players && (path => players.get(path)?.()), foeBlack: !!startSpec.p2?.trainerSilhouette, foe2Black: !!second?.black, meBlack: me.black,
      names: { me: myName, foe: kind === 'wild' ? '' : foes.map(f => f.name).filter(Boolean) } });
  })();

  const preparing = mountLoading(screenBox, { before: oops, hidden: !!entry, lang });

  const takeDown = mountPhoneLayout(root, layout, { press: key => padPress(key), lang,
    left: [leaveButton], right: [foldButton, sendButton, speedButton], screen: screenBox, onScreen: [saveNote] });

  const popBack = pushBack(root, () => padPress('b'));

  function padPress(key) {
    if (closed) return;
    if (!confirmBox.hidden) return confirmCursor.press(key);
    if (mode === 'result' && endPress?.(key)) return; // while the end screen is up, the pad drives it
    if (mode === 'running' || mode === 'result') session?.pressKey?.(key);
  }
  let endChoice = null, endPress = null, stopEnd = () => {}, saveFailed = false;

  let mode = 'preparing';
  const setMode = next => {
    mode = next;
    root.dataset.mode = mode;
    sendButton.hidden = !(mode === 'running' && story?.onSend);
    speedButton.hidden = mode !== 'running';
    foldButton.hidden = !((mode === 'running' && onCollapse) || mode === 'result');
    screenButtons.show(mode === 'running' && layout === 'desktop');
  };
  setMode('preparing');

  async function loaded() {
    mark('pb:warm');
    await session.warmUp();
    mark('pb:loaded');
  }
  function showError(error) {
    if (closed) return;
    console.error(error);
    hideConfirm();
    preparing.hide(); entry?.remove(); root.querySelector('.end')?.remove(); // removing the entry animation also makes the window opaque (entry.remove)
    [oops.querySelector('.hd').textContent, oops.querySelector('.human').textContent] = humanError(error, lang);
    oops.querySelector('.dev').textContent = String(error?.stack ?? error);
    oops.querySelector('.row').hidden = !onRetry;
    oops.hidden = false;
    setMode('error');
    (onRetry ? oops.querySelector('.retry') : leaveButton).focus();
  }
  oops.querySelector('.retry').onclick = () => onRetry?.();
  oops.querySelector('.copy').onclick = async () => {
    const text = oops.querySelector('.dev').textContent;
    try { await navigator.clipboard.writeText(text); oops.querySelector('.copy').textContent = say(lang, 'window.copied'); }
    catch { // if the sandbox blocks the clipboard, just select the text
      const range = document.createRange(); range.selectNodeContents(oops.querySelector('.dev'));
      getSelection().removeAllRanges(); getSelection().addRange(range);
    }
  };
  async function close() {
    if (closed) return;
    closed = true;
    preparing.hide();
    session?.close();
    stopEnd();

    const overPlates = !!entry?.element.isConnected;
    if (((mode === 'running' || mode === 'result') || overPlates) && !paused) await backToChat(root, { dark: () => entry?.remove() }).catch(() => {});
    entry?.remove();
    try { await onClose(); root.remove(); takeDown(); popBack(); }
    catch (error) {
      // If hiding itself fails, keep the error and a close button to retry.
      closed = false; root.classList.remove('pkb-clear'); root.querySelector('.pkb-veil')?.remove(); showError(error);
    }
  }

  const hideConfirm = () => {
    if (confirmBox.hidden) return;
    confirmBox.hidden = true;
    stage.focus?.({ preventScroll: true }); // battle keys go back to the view (view/index.js gives stage a tabindex)
  };
  const confirmCursor = choiceCursor([confirmBox.querySelector('.keep'), confirmBox.querySelector('.quit')], hideConfirm);
  leaveButton.onclick = () => {
    if (mode === 'result' && endChoice && !saveFailed) return endChoice('confirm'); // end screen: confirm the result, then to chat (if saving failed, just leave)
    if (mode !== 'running' || forfeitFailed) return close();
    confirmBox.querySelector('.what').textContent = say(lang, iron ? 'window.quitIron' : 'window.quitVoid');
    confirmBox.hidden = false;
    confirmCursor.select(0); // Continue is the default (a stray Enter/Space does not close)
  };
  confirmBox.querySelector('.keep').onclick = hideConfirm;

  let forfeitFailed = false;
  confirmBox.querySelector('.quit').onclick = async () => {
    confirmBox.hidden = true;
    if (iron && story?.onForfeit) {
      const progress = (() => { try { return session?.progress?.(); } catch { return undefined; } })();
      try { await story.onForfeit(progress); } catch (error) {
        console.error('[poke-battle] 강제 패배를 적지 못함', error);
        forfeitFailed = true;
        confirmBox.querySelector('.what').textContent = failureText(WHAT.result, error, lang);
        confirmBox.hidden = false;
        confirmCursor.select(1);
        return;
      }
    }
    close();
  };
  confirmBox.addEventListener('keydown', e => {
    e.stopPropagation();
    const key = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'a', ' ': 'a', z: 'a', Z: 'a', Escape: 'b', Backspace: 'b', x: 'b', X: 'b' }[e.key];
    if (key) { e.preventDefault(); confirmCursor.press(key); }
  });
  confirmBox.addEventListener('pointerdown', e => { if (e.target === confirmBox) hideConfirm(); });

  const autosave = snapshot => Promise.resolve(story.onTurn(snapshot)).then(() => { saveNote.hidden = true; }, error => {
    console.warn('[poke-battle] 자동 저장 실패', error);
    saveNote.textContent = failureText(WHAT.autosave, error, lang);
    saveNote.hidden = false;
  });
  let sending = false, noteTimer = null;

  const showNote = (text, kind = 'error', { stay = false } = {}) => {
    clearTimeout(noteTimer);
    sendNote.className = `sendnote ${kind}`;
    sendNote.textContent = text ?? '';
    sendNote.hidden = !text;
    if (text && !stay) noteTimer = setTimeout(() => { sendNote.hidden = true; }, SEND_NOTE_MS);
  };
  sendButton.onclick = async () => {
    if (sending || mode !== 'running') return;
    sending = true;
    showNote(null);
    try {

      const sent = await story?.onSend?.({ onWait: note => showNote(note?.text ?? null, note?.kind, { stay: true }) });
      if (sent?.note) showNote(sent.note.text, sent.note.kind);
      await (sent?.sent ? flyAway(sendButton) : shake(sendButton));
    } catch (error) {
      console.error('[poke-battle] 이야기로 보내기 실패', error);
      showNote(failureText(WHAT.send, error, lang));
    } finally { sending = false; stage.focus?.({ preventScroll: true }); }
  };
  // Speed: each press moves to the next speed, for this battle and (onSpeed) the next ones
  let speed = extraViewOptions.speed ?? DEFAULT_SPEED;
  const drawSpeed = () => {
    speedButton.innerHTML = ICON.speed(speed);
    speedButton.setAttribute('aria-label', say(lang, 'window.speedNow', { speed }));
  };
  drawSpeed();
  speedButton.onclick = () => {
    speed = nextSpeed(speed);
    drawSpeed();
    session?.setSpeed(speed);
    Promise.resolve(onSpeed?.(speed)).catch(error => {
      console.error('[poke-battle] 배속 저장 실패', error);
      showNote(failureText(WHAT.settings, error, lang));
    });
    stage.focus?.({ preventScroll: true });
  };

  foldButton.onclick = () => {
    if (mode === 'result') return saveFailed ? close() : endChoice?.('confirm');
    if (mode === 'running') { hideConfirm(); onCollapse?.(); }
  };

  async function raidCatchFirst(result) {
    const catcher = story?.raidCatch;
    if (!catcher || !result?.raid?.won || result.captured || closed) return result;
    let balls = [];
    try { balls = await catcher.balls(); } catch (error) { console.warn('[poke-battle] 레이드 볼 목록', error); }
    if (closed) return result;
    root.dataset.mode = 'end';
    const ball = await new Promise(resolve => {
      const picker = mountRaidCatch(screenBox, { lang, balls, onPick: id => { picker.remove(); resolve(id); } });
    });
    return ball ? catcher.pick(result, ball) : result;
  }

  function showEnd(result) {
    let busy = false, ui = null, shownAt = 0;
    const openEnd = () => {
      if (ui || closed) return;
      ui = mountEndScreen(screenBox, { outcome: outcomeOf(result), lang, caught: result.captured ? names.species(result.captured.species) : '', retry: !!story?.onRetry && !iron && isLoss(result), send: !!story?.onSend,
        onChoice: kind => endChoice(kind) });
      shownAt = Date.now();
      root.dataset.mode = 'end';

      document.addEventListener('keydown', onEndKey, true);
      stopEnd = () => document.removeEventListener('keydown', onEndKey, true);
    };

    const onEndKey = event => {
      if (!['Enter', ' ', 'Escape', 'z', 'x', 'Z', 'X', 'Backspace'].includes(event.key)) return;
      if (event.target?.closest?.('button')) return; // Enter/Space on a button belong to that button
      event.preventDefault(); event.stopPropagation();
      endChoice('confirm');
    };

    endPress = key => {
      if (!ui) return false;
      const buttons = [...ui.element.querySelectorAll('.btns button:not([hidden])')];
      const picked = buttons.indexOf(document.activeElement);
      if (['up', 'down', 'left', 'right'].includes(key)) {
        const step = key === 'up' || key === 'left' ? -1 : 1;
        if (buttons.length) buttons[(picked + step + buttons.length) % buttons.length].focus();
      } else if (key === 'a' && picked >= 0) buttons[picked].click();
      else endChoice('confirm');
      return true;
    };
    endChoice = async kind => {
      if (busy || closed) return;
      if (ui && Date.now() - shownAt < END_GUARD_MS) return; // ignore presses right after it appears
      busy = true; ui?.busy(true);
      let committed = null; // set once the result write has answered
      try {
        if (kind === 'retry') { await story.onRetry(result); return; }

        ({ committed } = story ? await story.onResult(result) : { committed: false });
        saveFailed = false;
        if (committed && kind === 'send') { await story.onSend(); await ui?.fly(); }
        await close();
      } catch (error) {
        console.error('[poke-battle] 끝 화면', error);
        if (!ui) { openEnd(); shownAt = 0; }
        if (committed === null) { saveFailed = true; ui.note(failureText(WHAT.result, error, lang)); }
        else ui.note(failureText(WHAT.send, error, lang));
      } finally { busy = false; ui?.busy(false); }
    };

    session.waitDismiss().then(async pressed => {
      if (!pressed) return;
      result = await raidCatchFirst(result); // a won raid: the ball first, then the end screen with the catch
      openEnd();
    }, () => {});
    stage.focus?.({ preventScroll: true });
  }
  return {
    close, showError, covered: entry?.covered ?? Promise.resolve(),

    pause() { paused = true; try { session?.pause?.(); } catch (error) { console.warn('[poke-battle] 멈춤 실패', error); } },
    resume() {
      paused = false;
      try { session?.resume?.(); } catch (error) { console.warn('[poke-battle] 다시 시작 실패', error); }
      stage.focus?.({ preventScroll: true });
    },

    storyDot(on) { foldButton.classList.toggle('dot', on); },

    progress() { return session?.progress?.() ?? null; },
    /** Snapshot at the start of the last turn (checkpoint) | null */
    snapshot() { return session?.snapshot?.() ?? null; },

    position() { return session?.position?.() ?? null; },

    screen() { return session?.screen?.() ?? { lines: [], marks: {} }; },
    get mode() { return mode; },
    async start() {
      if (started || closed) return;
      started = true;
      clearBattleMarks(); // measurement marks of earlier battles (plugin/battle/marks.js)
      try {
        entry?.shown();

        const options = loadLevelUp().then(levelUp => { mark('pb:levelup'); return { levelUp, exp: EXP_TABLE }; });

        const runOne = (spec, { from, commands, reveal }) => {
          session = createBattleSession({ sim, spec, options, createView, lang,
            viewOptions: { ...extraViewOptions, parent: stage, fetchBytes, bgm, speed },
            from, commands, onTurn: story?.onTurn && autosave,
            onPrepared: async () => {
              await loaded();
              preparing.hide();
              await reveal();
              session.watchButtons(screenButtons.set); // the view says when back / the page arrows have something to do
              setMode('running');
            }, development });
          if (paused) session.pause(); // collapsed between two battles
          return session.run().finally(() => { hideConfirm(); });
        };

        let result = await runOne(startSpec, { from: story?.from ?? undefined, commands: story?.commands, reveal: async () => { if (entry) await entry.open().revealed; } });

        for (let next; result && !closed && (next = await story?.nextStage?.({ result, spec: session.snapshot()?.spec ?? startSpec }));) {
          if (!await session.waitDismiss() || closed) return;
          const fade = fadeScreen(screenBox, preparing);
          await fade.out();
          if (closed) return;
          session.close();
          story.onStage?.(next);
          result = await runOne(next, { reveal: () => fade.in() });
        }
        if (!result || closed) return;
        setMode('result'); // the band shows only X and down-arrow
        showEnd(result);
        return result;
      } catch (error) {
        if (error?.unresumable) throw error;
        showError(error);
      }
    },
  };
}
