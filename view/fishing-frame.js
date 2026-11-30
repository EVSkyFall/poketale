import { esc, partsCss, roundHtml, PART_ICON } from './frame-parts.js';
import { exitTop } from './amie-layout.js';
import { badgeCss, bindBadge } from './reply-notice.js';
import { pixelSvg, ballSvg } from './amie-art.js';
import { BOBBER } from './fishing-rod.js';

const NAVY = '#23435f', NAVY2 = '#315a77', DROP = '#1a3247', PALE = '#dbe8f2', PAPER = '#f8fbfd', RED = '#d8434d';

const ZONE = { slack: ['#8ea5b8', '#b9cad7', '#6f879a'], safe: ['#58cf82', '#94f5b9', '#3aa862'], danger: ['#e0525a', '#ff9a92', '#b2323d'] };

/** Pixel icons (16 x 16) for the cards: k navy outline */
const INK = { k: NAVY };
const ICON_ROWS = {
  cast: { rows: ['...........kk...', '..........kbbk..', '.........kbbkl..', '........kbbk.l..', '.......kbbk..l..', '......kbbk...l..', '.....kbbk....l..', '....kbbk.....l..',
    '...kggk.....kkk.', '..kggk.....kRRRk', '.kggk......kRRRk', 'kggk.......kkkkk', 'kgk........kWWWk', '.k.........kWWWk', '............kkk.', '................'],
  colors: { ...INK, b: '#c8964f', g: '#7a5230', l: '#7fa3bd', R: '#e0413f', W: '#f4f7fa' } },
  pull: { rows: ['.......kk.......', '......kRRk......', '.....kRRRRk.....', '....kRRRRRRk....', '...kRRRRRRRRk...', '..kRRRRRRRRRRk..', '.kkkkkRRRRkkkkk.', '.....kRRRRk.....',
    '.....kRRRRk.....', '.....kRRRRk.....', '.....kRRRRk.....', '.....kRRRRk.....', '.....kRRRRk.....', '.....kkkkkk.....', '................', '................'],
  colors: { ...INK, R: '#e0413f' } },
  reel: { rows: ['................', 'kkkkkkkkkkkkkkkk', 'GGGGGGGGGGGGGGGG', 'kkkkkkkkkkkkkkkk', '......kHHk......', '....kkkkkkkk....', '...kWWWWWWWWk...', '..kWWWWWWWWWSk..',
    '..kWWWkkkkWWSk..', '..kWWkHHHHkWSkkk', '..kWWkHHHHHHHkRk', '..kWWkHHHHkWSkkk', '..kWWWkkkkWWSk..', '...kWWWWWWSSk...', '....kkkkkkkk....', '................'],
  colors: { ...INK, G: '#c8964f', W: '#f4f7fa', S: '#b9cad7', H: NAVY, R: '#e0413f' } },
};
const ICONS = Object.fromEntries(Object.entries(ICON_ROWS).map(([name, { rows, colors }]) => [name, pixelSvg(rows, colors)]));
ICONS.again = ICONS.cast;
ICONS.stop = `<span class="pix">${PART_ICON.back}</span>`;
const BOB_ICON = pixelSvg(BOBBER.rows, BOBBER.colors);
const BALL = ballSvg(0);

/** A pixel-stepped box edge (two steps of a px each corner) as a clip-path */
function steps(a) {
  const l = v => `${v}px`, r = v => (v ? `calc(100% - ${v}px)` : '100%');
  const pts = [[l(2 * a), l(0)], [r(2 * a), l(0)], [r(2 * a), l(a)], [r(a), l(a)], [r(a), l(2 * a)], [r(0), l(2 * a)],
    [r(0), r(2 * a)], [r(a), r(2 * a)], [r(a), r(a)], [r(2 * a), r(a)], [r(2 * a), r(0)], [l(2 * a), r(0)],
    [l(2 * a), r(a)], [l(a), r(a)], [l(a), r(2 * a)], [l(0), r(2 * a)], [l(0), l(2 * a)], [l(a), l(2 * a)], [l(a), l(a)], [l(2 * a), l(a)]];
  return `clip-path:polygon(${pts.map(p => p.join(' ')).join(',')});`;
}

function stepsLeft(a) {
  const pts = [[`${2 * a}px`, '0'], ['100%', '0'], ['100%', '100%'], [`${2 * a}px`, '100%'], [`${2 * a}px`, `calc(100% - ${a}px)`], [`${a}px`, `calc(100% - ${a}px)`],
    [`${a}px`, `calc(100% - ${2 * a}px)`], ['0', `calc(100% - ${2 * a}px)`], ['0', `${2 * a}px`], [`${a}px`, `${2 * a}px`], [`${a}px`, `${a}px`], [`${2 * a}px`, `${a}px`]];
  return `clip-path:polygon(${pts.map(p => p.join(' ')).join(',')});`;
}
const zone = ([base, light, shade]) => `background:${base};box-shadow:inset 0 3px 0 ${light},inset 0 -2px 0 ${shade};`;

function css(f) {
  const R = '.pkb-fish';
  return `
  ${partsCss(R)}
  ${R}{position:absolute;inset:0;z-index:1;pointer-events:none;overflow:hidden;font-size:16px;line-height:1.4;}
  ${R} .exit{top:${exitTop(f)}px;} ${R} .exit.close{right:${f.side}px;}
  ${R} .chip{position:absolute;left:${f.side}px;top:${exitTop(f)}px;display:flex;align-items:center;gap:4px;height:44px;padding:0 12px 0 8px;border:2.5px solid #1d3448;
    border-radius:999px;background:#fff;box-shadow:0 3px 0 #1d3448;font-size:15px;white-space:nowrap;}
  ${R} .chip img{width:30px;height:30px;image-rendering:pixelated;}
  ${R} .chip img:not([src]){display:none;}
  ${R} .pips{position:absolute;left:${f.side}px;top:${exitTop(f) + 52}px;display:flex;align-items:center;gap:5px;height:28px;padding:0 10px;border:2.5px solid #1d3448;
    border-radius:999px;background:#fff;box-shadow:0 3px 0 #1d3448;}
  ${R} .pips[hidden]{display:none;}
  ${R} .pips i{display:block;width:11px;height:11px;border-radius:50%;background:#2f86b8;box-shadow:inset 0 0 0 1.5px #1d5a80;}
  ${R} .pips i.used{background:#e6edf2;box-shadow:inset 0 0 0 1.5px #b9c6d0;}

  ${R} .dock{position:absolute;left:12px;right:12px;bottom:16px;display:flex;justify-content:center;max-width:720px;margin:0 auto;}
  ${R} .board{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:10px;padding:10px 12px 12px;border:3px solid ${NAVY};border-radius:14px;
    background:#eef4f9;box-shadow:0 5px 0 ${DROP};}
  ${R} .board.only{flex:0 0 auto;padding:10px;}

  ${R} .gauge{display:flex;flex-direction:column;gap:9px;padding:0 2px 11px;border-bottom:2px dashed #9fb6c8;}
  ${R} .tbar{position:relative;height:26px;margin-top:14px;}
  ${R} .bar{position:absolute;inset:0;background:${NAVY};${steps(3)}}
  ${R} .bar .rim{position:absolute;inset:3px;background:${NAVY2};${steps(2)}}
  ${R} .bar .track{position:absolute;inset:5px;background:${PAPER};}
  ${R} .bar .zones{position:absolute;inset:6px;overflow:hidden;${zone(ZONE.slack)}}
  ${R} .bar .z{position:absolute;top:0;bottom:0;}
  ${R} .bar .safe{left:var(--lo);width:calc(var(--hi) - var(--lo));${zone(ZONE.safe)}${steps(2)}}
  ${R} .bar .danger{left:var(--hi);right:0;${zone(ZONE.danger)}${stepsLeft(2)}}
  ${R} .tbar[data-zone="hi"] .bar{background:${RED};animation:pkb-fish-flash .3s steps(2) infinite;}
  @keyframes pkb-fish-flash{50%{background:${NAVY};}}
  ${R} .bob{position:absolute;bottom:9px;left:calc(6px + (100% - 12px) * var(--tf, .5));width:25px;height:30px;margin-left:-12.5px;}
  ${R} .bob svg{width:100%;height:100%;}
  ${R} .tbar[data-zone="hi"] .bob{animation:pkb-fish-shake .12s steps(2) infinite;}
  ${R} .tbar[data-zone="lo"] .bob{transform:translateY(4px);}
  @keyframes pkb-fish-shake{50%{transform:translate(2px,-1px);}}

  ${R} .prog{display:flex;align-items:center;gap:6px;}
  ${R} .progbar{position:relative;flex:1;height:14px;background:${NAVY};${steps(2)}}
  ${R} .progbar .rim{position:absolute;inset:2px;background:${NAVY2};}
  ${R} .progbar .cells{position:absolute;inset:4px;background:repeating-linear-gradient(90deg,${PALE} 0 7px,#b9cddd 7px 8px);}
  ${R} .progbar i{position:absolute;left:4px;top:4px;bottom:4px;width:calc((100% - 8px) * var(--pf, 0));
    background:repeating-linear-gradient(90deg,#48b8f0 0 7px,#2f8fc8 7px 8px);box-shadow:inset 0 2px 0 #a6e4ff;}
  ${R} .prog .ball{flex:none;width:24px;height:24px;transform-origin:50% 85%;}
  ${R} .prog .ball svg{width:100%;height:100%;}
  ${R} .prog[data-near="1"] .ball{animation:pkb-fish-wob .6s steps(4) infinite;}
  ${R} .prog[data-near="2"] .ball{animation:pkb-fish-wob .3s steps(4) infinite;}
  @keyframes pkb-fish-wob{25%{transform:rotate(-16deg);}75%{transform:rotate(16deg);}}

  ${R} .line{display:flex;align-items:stretch;gap:10px;}
  ${R} .msg{position:relative;flex:1;min-width:0;display:flex;align-items:center;min-height:70px;padding:12px 30px 12px 18px;background:${PAPER};
    box-shadow:inset 0 0 0 3px ${NAVY},inset 0 0 0 6px ${NAVY2},inset 0 0 0 8px ${PALE};${steps(3)}
    font-size:18px;line-height:1.35;color:#2b4a63;text-shadow:2px 2px 0 #cfdde9;}
  ${R} .msg.dots .tx{letter-spacing:.25em;font-size:1.3em;}
  ${R} .msg .more{position:absolute;right:14px;bottom:11px;font-size:13px;line-height:1;color:#e0413f;text-shadow:none;animation:pkb-fish-more .8s steps(2) infinite;}
  ${R} .msg .more.idle{color:#f0a8a8;animation:none;}
  @keyframes pkb-fish-more{50%{transform:translateY(3px)}}

  ${R} .cards{flex:none;display:flex;gap:8px;align-items:flex-end;}
  ${R} .card{flex:none;display:flex;flex-direction:column;width:80px;height:86px;padding-top:4px;border:2.5px solid ${NAVY};border-radius:12px;background:${PAPER};
    box-shadow:0 4px 0 ${DROP};overflow:hidden;touch-action:none;}
  ${R} .card .o{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;}
  ${R} .card .o svg{width:34px;height:34px;}
  ${R} .card .o .pix{color:${NAVY};} ${R} .card .o .pix svg{width:21px;height:30px;}
  ${R} .card b{flex:none;font-weight:400;font-size:12.5px;line-height:16px;padding:2px 2px 3px;background:${NAVY};color:#fff;text-align:center;white-space:nowrap;}
  ${R} .card.held,${R} .card:active:not(:disabled){transform:translateY(3px);box-shadow:0 1px 0 ${DROP};}
  ${R} .card.held b,${R} .card:active:not(:disabled) b{background:${RED};}
  ${R} .card.hot{box-shadow:0 4px 0 ${DROP},0 0 0 4px #f2c84b;animation:pkb-fish-hop .36s steps(2) infinite;}
  ${R} .card.hot b{background:${RED};}
  @keyframes pkb-fish-hop{50%{transform:translateY(-3px);}}
  ${R} .card:disabled{opacity:.45;box-shadow:0 4px 0 #9fb6c8;border-color:#7f97ab;cursor:default;} ${R} .card:disabled b{background:#7f97ab;}
  ${badgeCss(R)}
  @media (min-width:700px){ ${R} .dock{bottom:22px;} ${R} .msg{font-size:20px;} ${R} .card{width:86px;height:90px;} }
  @media (prefers-reduced-motion: reduce){ ${R} .card.hot,${R} .bob,${R} .prog .ball,${R} .bar{animation:none !important;} }`;
}

const card = (cls, icon, word) => `<button type="button" class="card ${cls}" aria-label="${esc(word)}"><span class="o">${icon}</span><b>${esc(word)}</b></button>`;

export function mountFishFrame(stage, { f, words, notice = null, select = () => {}, on }) {
  const doc = stage.ownerDocument;
  const root = doc.createElement('div');
  root.className = 'pkb-fish';
  root.innerHTML = `<style>${css(f)}</style>`
    + `<div class="chip"><img alt=""><span>${esc(words.rod)}</span></div><div class="pips" hidden></div>${roundHtml('exit close', 'close', words.close)}`
    + '<div class="dock"><div class="board">'
    + '<div class="gauge" hidden><div class="tbar"><div class="bar"><div class="rim"></div><div class="track"></div>'
    + '<div class="zones"><div class="z safe"></div><div class="z danger"></div></div></div>'
    + `<div class="bob">${BOB_ICON}</div></div>`
    + `<div class="prog"><div class="progbar"><div class="rim"></div><div class="cells"></div><i></i></div><span class="ball">${BALL}</span></div></div>`
    + '<div class="line"><div class="msg"><span class="tx"></span><span class="more">▼</span></div><div class="cards">'
    + '<button type="button" class="card act"></button>'
    + card('yes', ICONS.again, words.again) + card('no', ICONS.stop, words.stop)
    + '</div></div></div></div>';
  stage.append(root);
  const $ = selector => root.querySelector(selector);
  const act = $('.act'), msg = $('.msg'), text = $('.msg .tx'), more = $('.msg .more'), gauge = $('.gauge'), bar = $('.bar'), tbar = $('.tbar');
  const board = $('.board'), line = $('.line'), cards = $('.cards'), yes = $('.card.yes'), no = $('.card.no'), prog = $('.prog'), progBar = $('.progbar');
  act.addEventListener('pointerdown', event => { event.preventDefault(); event.stopPropagation(); on.down(); });
  act.addEventListener('contextmenu', event => event.preventDefault());
  $('.exit.close').addEventListener('click', () => { select(); on.close(); });
  yes.addEventListener('click', () => { select(); on.again(); });
  no.addEventListener('click', () => { select(); on.stop(); });
  const unbadge = bindBadge(root, { notice, arrived: words.arrived });

  let drawn = '';
  return {
    root,

    draw(s) {
      root.dataset.phase = s.phase ?? '';
      const key = JSON.stringify([s.msg, s.dots, s.more, s.act, s.hot, s.held, !!s.gauge, s.pick, !!s.last]);
      if (key !== drawn) {
        drawn = key;
        msg.classList.toggle('dots', !!s.dots);
        text.textContent = s.msg ?? '';
        more.hidden = !s.msg || !!s.dots;
        more.classList.toggle('idle', !s.more);
        const showAct = !!s.act && !s.pick;
        act.hidden = !showAct;
        if (s.act) act.innerHTML = `<span class="o">${ICONS[s.act]}</span><b>${esc(words[s.act])}</b>`;
        act.classList.toggle('held', !!s.held);
        act.classList.toggle('hot', !!s.hot);
        yes.hidden = no.hidden = !s.pick;
        cards.hidden = !showAct && !s.pick;
        yes.disabled = !!s.last;
        msg.hidden = !s.msg;
        line.hidden = !s.msg && !showAct && !s.pick;
        gauge.hidden = !s.gauge;
        board.hidden = line.hidden && !s.gauge;
        board.classList.toggle('only', !s.msg && !s.gauge);
      }
      if (s.gauge) {
        bar.style.setProperty('--lo', `${(s.gauge.lo * 100).toFixed(2)}%`);
        bar.style.setProperty('--hi', `${(s.gauge.hi * 100).toFixed(2)}%`);
        bar.style.setProperty('--t', `${(s.gauge.t * 100).toFixed(2)}%`);
        tbar.style.setProperty('--tf', s.gauge.t.toFixed(4));
        tbar.dataset.zone = s.gauge.zone;
        progBar.style.setProperty('--pf', s.gauge.prog.toFixed(4));
        prog.dataset.near = s.gauge.prog >= 0.9 ? '2' : s.gauge.prog >= 0.7 ? '1' : '0';
        root.dataset.zone = s.gauge.zone;
      } else delete root.dataset.zone;
    },
    rodPicture(url) { if (url) $('.chip img').src = url; },
    /** the zone's tries left as dots (no number) under the rod chip */
    tries({ left, max }) {
      const pips = $('.pips');
      pips.hidden = false;
      pips.innerHTML = Array.from({ length: max }, (_, i) => `<i${i < left ? '' : ' class="used"'}></i>`).join('');
    },
    remove() { unbadge(); root.remove(); },
  };
}
