// Guided tours, started by the ? button on the main menu. The main menu tour walks through the
// menu one part at a time. The table tour deals a practice hand (startGame's demo option in
// play.js: free, never saved, no history) and walks through the table. Each step lights up one
// part of the screen and shows a short caption under or over it, and ✕ or Escape leaves the tour
// at any point. The first time you reach the menu tour's last step, settings.menuTourSeen is
// saved; from then on the ? button asks which tour you want. On the very first launch the menu
// tour starts by itself once the welcome sheet (your name and icon) is closed (js/ui.js).
//
// The table's own ? button is separate: it opens Game Rules & Info (js/help.js).

import { $, el } from './dom.js';
import { applyLooks } from './looks.js';
import { render } from './table.js';
import { renderMenu } from './menu.js';
import { leaveTable, startGame } from './play.js';
import { openSheet, sheetHead } from './sheets.js';
import { txt, paras } from '../text.js';
import { discardStyle, game, holdBots, modeName, saveSettings, settings, ui } from './state.js';

// focus mode is the game's own feature, so the tours always show its name in its own colour
const FM = `<b class="tour-fm">${txt('tour.focusMode')}</b>`;
const MODE_NAME = { riichi: txt('common.riichi'), american: txt('common.american'), chinese: txt('common.chinese') };

// ---------------------------------------------------------------- the ? button

export function openTours() {
  if (active) return;
  if (!settings.menuTourSeen) { menuTour(); return; }
  openSheet((card, done) => {
    sheetHead(card, txt('tour.pick.title'), { close: () => done() });
    card.appendChild(el('p', 'sub', txt('tour.pick.ask')));
    const list = el('div', 'tour-pick');
    const menuOpt = el('button', 'tour-opt', txt('tour.pick.menu'));
    menuOpt.onclick = () => { done(); menuTour(); };
    list.appendChild(menuOpt);
    // the table tour plays the game type picked here; this doesn't change the menu's pick
    let mode = modeName(settings.mode);
    const tableOpt = el('div', 'tour-opt', txt('tour.pick.table'));
    const go = el('button', 'btn', txt('tour.pick.go', { mode: MODE_NAME[mode] }));
    const seg = modePicker(mode, (m) => { mode = m; go.textContent = txt('tour.pick.go', { mode: MODE_NAME[m] }); });
    go.onclick = () => { done(); tableTour(mode); };
    tableOpt.append(seg, go);
    list.appendChild(tableOpt);
    card.appendChild(list);
  });
}

// A row of the three game types, with the menu's flags, for picking which table to tour.
// Picking one here doesn't change the game type picked on the menu.
function modePicker(mode, pick) {
  const seg = el('div', 'seg tour-modes');
  seg.setAttribute('aria-label', txt('tour.pick.modesAria'));
  for (const m of ['chinese', 'riichi', 'american']) {
    const b = el('button', m === mode ? 'on' : '');
    b.dataset.v = m;
    const flag = document.querySelector(`#modeSeg button[data-v="${m}"] .flag`);
    if (flag) b.appendChild(flag.cloneNode(true));
    b.append(MODE_NAME[m]);
    b.onclick = () => { for (const x of seg.children) x.classList.toggle('on', x === b); pick(m); };
    seg.appendChild(b);
  }
  return seg;
}

// ---------------------------------------------------------------- the main menu tour

// Each step: target (elements to light up; a step whose elements are all hidden is skipped),
// when (whether the step applies), title, text (HTML), and for the last step its buttons.
const withHead = (s) => () => { const e = $(s); return e ? [e.previousElementSibling, e] : []; };
const INFO = '<span class="tour-i">i</span>';

// the game type picked on the menu tour's last step, for the table tour that may follow
let tourMode = 'chinese';

function menuSteps() {
  const am = () => modeName(settings.mode) === 'american';
  tourMode = modeName(settings.mode);
  return [
    {
      title: txt('tour.menu.welcome.title'),
      text: paras(txt('tour.menu.welcome')),
      // which game to play, picked right away; this does change the menu's pick, and the
      // steps after it follow (the American card step comes and goes)
      extra: (t) => {
        const wrap = el('div', 'tour-ask');
        wrap.appendChild(el('p', '', txt('tour.menu.welcome.pick')));
        wrap.appendChild(modePicker(modeName(settings.mode), (m) => {
          settings.mode = m; tourMode = m; saveSettings(); renderMenu(); t.repick();
        }));
        return wrap;
      },
    },
    {
      target: () => [$('#walletAv')],
      title: txt('tour.menu.avatar.title'),
      text: paras(txt('tour.menu.avatar')),
    },
    {
      target: () => [$('#menu .wallet')],
      title: txt('tour.menu.wallet.title'),
      text: paras(txt('tour.menu.wallet')),
    },
    {
      target: withHead('#modeSeg'),
      title: txt('tour.menu.gameType.title'),
      text: paras(txt('tour.menu.gameType', { info: INFO })),
    },
    {
      when: am,
      target: () => [$('#cardHead'), $('#cardCur')],
      title: txt('tour.menu.card.title'),
      text: paras(txt('tour.menu.card')),
    },
    {
      target: withHead('#oppRow'),
      title: txt('tour.menu.opponents.title'),
      text: paras(txt('tour.menu.opponents')),
    },
    {
      target: withHead('#lengthSeg'),
      title: txt('tour.menu.length.title'),
      text: paras(txt('tour.menu.length')),
    },
    {
      target: () => [$('#stakeSeg').previousElementSibling, $('#stakeSeg'), $('#bringRow'), $('#shortNote')],
      title: txt('tour.menu.stakes.title'),
      text: paras(txt('tour.menu.stakes', { info: INFO })),
    },
    {
      target: () => [$('#menu .menu-btns')],
      title: txt('tour.menu.sitDown.title'),
      text: paras(txt('tour.menu.sitDown')),
    },
    {
      target: () => [$('#menu .menu-links')],
      title: txt('tour.menu.links.title'),
      text: paras(txt('tour.menu.links')),
    },
    {
      target: () => [$('#tourBtn')],
      title: txt('tour.menu.end.title'),
      text: paras(txt('tour.menu.end')),
      extra: () => modePicker(tourMode, (m) => { tourMode = m; }),
      last: true,
      reached: () => { if (!settings.menuTourSeen) { settings.menuTourSeen = true; saveSettings(); syncTourBtn(); } },
      buttons: [[txt('tour.done'), 'ghost', 'done'], [txt('tour.tourTable'), '', 'table']],
    },
  ];
}

export async function menuTour() {
  const how = await runTour(menuSteps(), { scroller: $('#menu') });
  if (how === 'table') tableTour(tourMode);
}

// ---------------------------------------------------------------- the table tour

function tapText() {
  return txt(`tour.tap.${discardStyle()}`);
}

// the table's buttons, one line each, for the ones this table shows
const SVG = (id) => { const s = $(`#${id} svg`); return s ? s.outerHTML : ''; };
function tableBtnLines(mode) {
  const lines = [];
  const shown = (id) => { const b = $(`#${id}`); return b && !b.hidden; };
  if (shown('hintBtn')) lines.push([SVG('hintBtn'), mode === 'american' ? txt('tour.table.hintBtn.am') : txt('tour.table.hintBtn')]);
  if (shown('focusBtn')) lines.push(['◎', txt('tour.table.focusBtn', { fm: FM })]);
  return lines.map(([ico, t]) => `<div class="tour-row"><span class="tour-ico">${ico}</span><p>${t}</p></div>`);
}

function tableSteps(mode) {
  const am = mode === 'american', cn = mode === 'chinese', riichi = mode === 'riichi';
  // the texts that differ by game type end in .am, .cn or .riichi
  const kind = am ? 'am' : cn ? 'cn' : 'riichi';
  const drag = settings.dragSort === false ? '' : txt('tour.table.drag');
  return [
    {
      title: txt('tour.table.intro.title'),
      text: paras(txt('tour.table.intro', { mode: MODE_NAME[mode] })),
    },
    {
      target: () => [$('#center')],
      title: txt('tour.table.middle.title'),
      text: paras(txt(`tour.table.middle.${kind}`)),
    },
    {
      target: () => [...document.querySelectorAll('#opps .plate:not(.me)')],
      enter: () => document.body.classList.add('show-opps'),
      leave: () => document.body.classList.remove('show-opps'),
      title: txt('tour.table.opponents.title'),
      text: paras(txt('tour.table.opponents')),
    },
    {
      target: () => [$('#table')],
      title: txt('tour.table.calls.title'),
      text: paras(txt(`tour.table.calls.${kind}`)),
    },
    {
      when: () => riichi,
      target: () => [$('#tableDora'), $('#bar .bar-dora')],
      title: txt('tour.table.deadWall.title'),
      text: paras(txt('tour.table.deadWall')),
    },
    {
      target: () => [$('#hand')],
      title: txt('tour.table.hand.title'),
      text: paras(txt(`tour.table.hand.${kind}`, { tap: tapText(), drag })),
    },
    {
      when: () => am,
      target: () => [$('#waits'), $('#actions')],
      title: txt('tour.table.next.title'),
      text: paras(txt('tour.table.next')),
    },
    {
      when: () => am,
      target: () => [$('#cardFab')],
      title: txt('tour.table.card.title'),
      text: paras(txt('tour.table.card')),
    },
    {
      target: () => [$('#tableBtns')],
      title: txt('tour.table.helpers.title'),
      text: () => {
        const lines = tableBtnLines(mode), one = lines.length === 1;
        return `<p>${one ? txt('tour.table.helpers.one') : txt('tour.table.helpers.many')}</p>${lines.join('')}<p>${one ? txt('tour.table.helpers.hideOne') : txt('tour.table.helpers.hideMany')}</p>`;
      },
    },
    {
      target: () => [$('#bar .bar-btns')],
      title: txt('tour.table.bar.title'),
      text: `<div class="tour-row"><span class="tour-ico">?</span><p>${txt(`tour.table.bar.help.${kind}`)}</p></div><div class="tour-row"><span class="tour-ico">⚙</span><p>${txt('tour.table.bar.pause')}</p></div><div class="tour-row"><span class="tour-ico">${SVG('exitBtn')}</span><p>${txt('tour.table.bar.exit')}</p></div>`,
    },
    {
      title: txt('tour.table.end.title'),
      text: paras(txt('tour.table.end')),
      last: true,
      buttons: [[txt('tour.backToMenu'), '', 'done']],
    },
  ];
}

// the practice hand is ready once it's waiting on you and the opening callout has gone
function tableReady() {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const check = () => {
      const waiting = ui.turn || ui.react || ui.pass;
      if ((waiting && $('#callout').hidden) || Date.now() - t0 > 8000 || !game) resolve();
      else setTimeout(check, 100);
    };
    check();
  });
}

async function tableTour(mode) {
  // the tour shows the table itself, so focus mode is off for the practice hand (not saved)
  const focus = settings.focus;
  settings.focus = false;
  startGame(null, { demo: mode });
  const g = game;
  let release = null;
  await runTour(tableSteps(mode), {
    ready: tableReady().then(() => { if (game === g) { release = holdBots(); seedTable(g); } }),
  });
  document.body.classList.remove('show-opps');
  settings.focus = focus;
  if (release) release();
  if (game === g) leaveTable();
  applyLooks();
  renderMenu();
}

// So the tour has something to light up, the practice table gets a few example discards for
// everyone and one called set for each opponent, taken from the wall so no tile shows twice.
// They exist only in this practice hand, which is thrown away when the tour ends; a real game
// draws its own table from the start.
function seedTable(g) {
  const H = g.h, am = g.mode === 'american';
  const take = (n, ok = () => true) => {
    const out = [];
    for (let i = H.wall.length - 1; i >= 0 && out.length < n; i--) if (H.wall[i] < 136 && ok(H.wall[i])) out.push(...H.wall.splice(i, 1));
    return out;
  };
  for (let s = 0; s < 4; s++) {
    const p = H.players[s];
    p.discards.push(...take(s ? 6 : 5).map((id) => ({ id })));
    if (!s) continue;
    // a pung of the first tile type the wall still holds three of
    const byType = {};
    for (const id of H.wall) if (id < 136) (byType[id >> 2] ||= []).push(id);
    const t = +Object.keys(byType).find((k) => byType[k].length >= 3);
    const tiles = take(3, (id) => id >> 2 === t);
    if (tiles.length < 3) continue;
    const called = tiles[2];
    if (am) p.exposures.push({ t, n: 3, tiles, called, from: (s + 3) % 4 });
    else p.melds.push({ kind: 'pon', tiles, called, rel: 3, from: (s + 3) % 4 });
  }
  render();
}

// ---------------------------------------------------------------- the tour itself

let active = null;

// Shows the steps in turn. Resolves with 'left' when the player leaves with ✕ or Escape, or
// with the action of the last step's button they pressed.
// ready (optional): a promise the first step waits on before Next works and the other steps
// are chosen (the table's parts only exist once the hand is dealt).
// scroller (optional): the element that scrolls to bring each step into view.
function runTour(all, { ready = null, scroller = null } = {}) {
  return new Promise((resolve) => {
    const box = el('div', 'tour');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', txt('tour.aria'));
    const spot = el('div', 'tour-spot');
    const card = el('div', 'tour-card');
    box.append(spot, card);
    document.body.appendChild(box);

    const targets = (s) => (s.target ? s.target().filter((e) => e && e.getClientRects().length && !e.hidden) : []);
    let steps = [all[0]];
    let i = 0, cur = null, raf = 0, stillFor = 0, last = '', side = null, waiting = !!ready;

    // the steps that apply here and have something on screen; a step that shows its part
    // itself (enter) is checked while it's showing
    const pick = () => {
      steps = all.filter((s, n) => n === 0 || ((!s.when || s.when()) && (!s.target || s.enter || targets(s).length)));
    };
    if (ready) ready.then(() => { if (!active || active.box !== box) return; pick(); waiting = false; draw(); });
    else pick();

    const finish = (how) => {
      if (cur && cur.leave) cur.leave();
      cancelAnimationFrame(raf);
      removeEventListener('keydown', keys, true);
      box.classList.add('out');
      setTimeout(() => box.remove(), 220);
      active = null;
      resolve(how);
    };
    const go = (n) => {
      if (cur && cur.leave) cur.leave();
      i = Math.max(0, Math.min(steps.length - 1, n));
      cur = steps[i];
      if (cur.enter) cur.enter();
      if (cur.reached) cur.reached();
      const t = targets(cur);
      if (t.length && scroller) t[0].scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      card.classList.remove('in');
      stillFor = 0; last = ''; side = null;
      draw();
    };

    // the caption for the current step
    function draw() {
      const s = cur;
      card.innerHTML = '';
      const head = el('div', 'tour-head');
      const count = el('span', 'tour-count', waiting ? '' : txt('tour.count', { i: i + 1, n: steps.length }));
      const x = el('button', 'icon-btn tour-x', '✕');
      x.setAttribute('aria-label', txt('tour.leave'));
      x.onclick = () => finish('left');
      head.append(count, x);
      card.appendChild(head);
      card.appendChild(el('h2', '', s.title));
      card.appendChild(el('div', 'tour-text', typeof s.text === 'function' ? s.text() : s.text));
      if (s.extra) card.appendChild(s.extra({ repick: () => { pick(); i = steps.indexOf(cur); draw(); } }));
      const dots = el('div', 'tour-dots');
      if (!waiting) for (let n = 0; n < steps.length; n++) dots.appendChild(el('i', n === i ? 'on' : n < i ? 'done' : ''));
      card.appendChild(dots);
      const btns = el('div', 'tour-btns');
      const b = (label, cls, fn) => { const e = el('button', 'btn ' + cls, label); e.onclick = fn; btns.appendChild(e); return e; };
      if (i > 0) b(txt('tour.back'), 'ghost', () => go(i - 1));
      if (s.buttons) for (const [label, cls, how] of s.buttons) b(label, cls, () => finish(how));
      else {
        const next = b(waiting ? txt('tour.dealing') : txt('tour.next'), 'tour-next', () => go(i + 1));
        next.disabled = waiting;
      }
      card.appendChild(btns);
      const focus = btns.lastChild;
      if (focus && !focus.disabled) focus.focus({ preventScroll: true });
    }

    // Each frame, the light follows its target (the menu scrolls, the table settles), and the
    // caption fades in once the target has stopped moving.
    function frame() {
      raf = requestAnimationFrame(frame);
      const t = targets(cur);
      const vw = innerWidth, vh = innerHeight;
      let r = null;
      for (const e of t) {
        const q = e.getBoundingClientRect();
        if (!q.width && !q.height) continue;
        r = r ? { l: Math.min(r.l, q.left), t: Math.min(r.t, q.top), r: Math.max(r.r, q.right), b: Math.max(r.b, q.bottom) } : { l: q.left, t: q.top, r: q.right, b: q.bottom };
      }
      const pad = 8;
      if (r) r = { l: Math.max(4, r.l - pad), t: Math.max(4, r.t - pad), r: Math.min(vw - 4, r.r + pad), b: Math.min(vh - 4, r.b + pad) };
      const key = r ? `${Math.round(r.l)},${Math.round(r.t)},${Math.round(r.r)},${Math.round(r.b)}` : 'none';
      stillFor = key === last ? stillFor + 1 : 0;
      last = key;
      if (r) Object.assign(spot.style, { left: `${r.l}px`, top: `${r.t}px`, width: `${r.r - r.l}px`, height: `${r.b - r.t}px` });
      else Object.assign(spot.style, { left: `${vw / 2}px`, top: `${vh / 2}px`, width: '0px', height: '0px' });
      spot.classList.toggle('none', !r);
      // place the caption below the light if it fits, else above, else beside it (landscape),
      // else over the far end of it
      const ch = card.offsetHeight, cw = card.offsetWidth, gap = 12;
      let top = (vh - ch) / 2, left = (vw - cw) / 2;
      if (r) {
        if (!side || stillFor === 0) {
          side = vh - r.b >= ch + gap + 8 ? 'below' : r.t >= ch + gap + 8 ? 'above'
            : vw - r.r >= cw + gap + 8 ? 'right' : r.l >= cw + gap + 8 ? 'left'
              : (r.t + r.b) / 2 > vh / 2 ? 'top' : 'bottom';
        }
        const mid = (r.t + r.b - ch) / 2;
        if (side === 'below') top = r.b + gap;
        else if (side === 'above') top = r.t - gap - ch;
        else if (side === 'right') { top = mid; left = r.r + gap; }
        else if (side === 'left') { top = mid; left = r.l - gap - cw; }
        else top = side === 'top' ? Math.max(8, Math.min(r.t, vh * 0.12)) : vh - ch - 12;
      }
      card.style.top = `${Math.max(8, Math.min(vh - ch - 8, top))}px`;
      card.style.left = `${Math.max(8, Math.min(vw - cw - 8, left))}px`;
      if (stillFor > 3 && !card.classList.contains('in')) card.classList.add('in');
    }

    function keys(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish('left'); }
      else if ((e.key === 'ArrowRight') && !waiting && !cur.buttons) { e.preventDefault(); go(i + 1); }
      else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); go(i - 1); }
    }
    addEventListener('keydown', keys, true);
    active = { box };
    go(0);
    raf = requestAnimationFrame(frame);
  });
}

// ---------------------------------------------------------------- the button

// Until the menu tour has been seen once, the ? button glows softly to invite a first look.
export function syncTourBtn() {
  $('#tourBtn').classList.toggle('fresh', !settings.menuTourSeen);
}
$('#tourBtn').onclick = () => openTours();
syncTourBtn();
