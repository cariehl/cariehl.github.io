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
import { discardStyle, game, holdBots, modeName, saveSettings, settings, ui } from './state.js';

// focus mode is the game's own feature, so the tours always show its name in its own colour
const FM = '<b class="tour-fm">focus mode</b>';
const MODE_NAME = { riichi: 'Riichi', american: 'American', chinese: 'Hong Kong' };

// ---------------------------------------------------------------- the ? button

export function openTours() {
  if (active) return;
  if (!settings.menuTourSeen) { menuTour(); return; }
  openSheet((card, done) => {
    sheetHead(card, 'Take a tour', { close: () => done() });
    card.appendChild(el('p', 'sub', 'Which part of the game would you like to see?'));
    const list = el('div', 'tour-pick');
    const menuOpt = el('button', 'tour-opt', '<b>The main menu</b><small>How to set up a game, from choosing your opponents to sitting down.</small>');
    menuOpt.onclick = () => { done(); menuTour(); };
    list.appendChild(menuOpt);
    // the table tour plays the game type picked here; this doesn't change the menu's pick
    let mode = modeName(settings.mode);
    const tableOpt = el('div', 'tour-opt', '<b>The game table</b><small>Play a practice hand while the tour shows you around the table. Nothing is saved, and it costs no coins.</small>');
    const go = el('button', 'btn', `Tour the ${MODE_NAME[mode]} table`);
    const seg = modePicker(mode, (m) => { mode = m; go.textContent = `Tour the ${MODE_NAME[m]} table`; });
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
  seg.setAttribute('aria-label', 'Game type for the table tour');
  for (const m of ['riichi', 'american', 'chinese']) {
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
let tourMode = 'riichi';

function menuSteps() {
  const am = modeName(settings.mode) === 'american';
  tourMode = modeName(settings.mode);
  return [
    {
      title: 'Welcome to Lantern Mahjong',
      text: '<p>Late night? Mid-day? Lantern Mahjong is always open!</p><p>This short tour will show you around the main menu, one part at a time.</p><p>Tap <b>Next</b> to continue. You can skip the tour at any time with the ✕ in the corner.</p>',
    },
    {
      target: () => [$('#walletAv')],
      title: 'Your avatar',
      text: '<p>This is you. Looking good!</p><p>You can change your name and icon at any time by tapping them.</p>',
    },
    {
      target: () => [$('#menu .wallet')],
      title: 'Your wallet',
		text: '<p>We’ve given you a starter bankroll of 10,000 coins. You can spend your coins to "buy in" to our Low, Medium, and High stakes tables (and of course, you can always play friendly matches for free).</p><p>You can also spend your coins to purchase cosmetic upgrades in <b>Customize</b>. The <b>Bank</b> will offer you a loan if you run out of coins, but be careful; if you go bankrupt, you’ll have to forfeit all of your purchased cosmetics!</p>',
    },
    {
      target: withHead('#modeSeg'),
      title: 'Game type',
      text: `<p>We offer three different types of mahjong: Japanese Riichi, American (with a custom card), and Hong Kong style.</p><p>Press the ${INFO} button to read about each game's unique rules.</p>`,
    },
    {
      when: () => am,
      target: () => [$('#cardHead'), $('#cardCur')],
      title: 'Your card',
      text: '<p>American mahjong is played from a card of winning hands. Tap <b>Change</b> to pick a different card, or create your own.</p>',
    },
    {
      target: withHead('#oppRow'),
      title: 'Opponents',
      text: '<p>These are your opponents. Don’t worry, they don’t bite - although they might take a bite out of your wallet, if you deal into them!</p><p>Tap a seat to see everyone’s playing style, and to select who is sitting there. Tap <b>🎲 Random</b> to shuffle all the seats.</p>',
    },
    {
      target: withHead('#lengthSeg'),
      title: 'Game length',
      text: '<p>You can choose how long your games last. Most games last 4 or 8 rounds, and points are tallied at the end.</p><p>In <b>Endless</b> mode, you choose how many coins you want to bring to the table. The game lasts until you decide to cash out (or lose all your coins!)</p>',
    },
    {
      target: () => [$('#stakeSeg').previousElementSibling, $('#stakeSeg'), $('#bringRow'), $('#shortNote')],
      title: 'Table stakes',
      text: `<p>Every table except <b>Friendly</b> has a buy-in. When you play a table with a buy-in, your final placement determines how many coins you earn. You will gain or lose coins based on how well you do, but you can never lose more than your buy-in.</p><p>Tap the ${INFO} button for more details about table stakes.</p>`,
    },
    {
      target: () => [$('#menu .menu-btns')],
      title: 'Sit down',
      text: '<p>When you’re ready to play, tap <b>Sit down</b> to start a game.</p><p>If you want to leave a game partway through, a <b>Continue</b> button will appear here so you can pick it up from the start of the most recent hand.</p><p>You can always start a different game at a new table, but this will end your in-progress game, and your buy-in will be forfeit.</p>',
    },
    {
      target: () => [$('#menu .menu-links')],
      title: 'History and settings',
      text: '<p>You can view your <b>Game History</b> here, with statistics and a replay of each hand.</p><p>Tap the ⚙ button to open the <b>Settings</b>, where you can change the appearance of the tiles, how fast your opponents play, and more.</p>',
    },
    {
      target: () => [$('#tourBtn')],
      title: 'That’s the main menu!',
      text: '<p>Tap this <b>?</b> button if you ever want to see this tour again.</p><p>Next, you can take a tour of the game table while you play a practice hand. Pick which game type’s table you’d like to see.</p>',
      extra: () => modePicker(tourMode, (m) => { tourMode = m; }),
      last: true,
      reached: () => { if (!settings.menuTourSeen) { settings.menuTourSeen = true; saveSettings(); syncTourBtn(); } },
      buttons: [['Done', 'ghost', 'done'], ['Tour the table', '', 'table']],
    },
  ];
}

export async function menuTour() {
  const how = await runTour(menuSteps(), { scroller: $('#menu') });
  if (how === 'table') tableTour(tourMode);
}

// ---------------------------------------------------------------- the table tour

function tapText() {
  return {
    one: 'Tap a tile to discard it.',
    two: 'Tap a tile to lift it, then tap it again to discard it.',
    button: 'Tap a tile to lift it, then press <b>Discard</b> to discard it.',
  }[discardStyle()];
}

// the table's buttons, one line each, for the ones this table shows
const SVG = (id) => { const s = $(`#${id} svg`); return s ? s.outerHTML : ''; };
function tableBtnLines(mode) {
  const lines = [];
  const shown = (id) => { const b = $(`#${id}`); return b && !b.hidden; };
  if (shown('hintBtn')) lines.push([SVG('hintBtn'), mode === 'american' ? 'Shows how useful each of your tiles is. Low numbers are the safest to let go.' : 'Shows which tiles are best to discard.']);
  if (shown('focusBtn')) lines.push(['◎', `Turns on ${FM}, which swaps the table for a big view of your hand and helpful numbers about it.`]);
  return lines.map(([ico, t]) => `<div class="tour-row"><span class="tour-ico">${ico}</span><p>${t}</p></div>`);
}

function tableSteps(mode) {
  const am = mode === 'american', cn = mode === 'chinese', riichi = mode === 'riichi';
  const ruleWord = am ? 'the hands' : cn ? 'the faan' : 'the yaku';
  return [
    {
      title: `The mahjong table`,
      text: `<p>This is the mahjong table. The current ${MODE_NAME[mode]} game is in progress; let's take a look around.</p><p>Tap <b>Next</b> to look around the table, or ✕ to leave at any time.</p>`,
    },
    {
      target: () => [$('#center')],
      title: 'The middle of the table',
      text: am
        ? '<p>The middle shows what’s happening now, like which hand of the game this is and how many tiles are left in the wall. During the Charleston, it shows which way the tiles are being passed.</p><p>Each player’s score sits along the edge, next to their seat, and the dealer is marked with a red tag.</p>'
        : `<p>The middle shows the current round and how many tiles are left in the wall. Each player’s seat wind and score sit along the edge, next to their seat${cn ? '' : ', and the dealer’s wind is highlighted'}.</p>`,
    },
    {
      target: () => [...document.querySelectorAll('#opps .plate:not(.me)')],
      enter: () => document.body.classList.add('show-opps'),
      leave: () => document.body.classList.remove('show-opps'),
      title: 'Your opponents',
      text: '<p>Tap the middle of the table to remember who you are playing against. Tap again to hide the reminders.</p>',
    },
    {
      target: () => [$('#table')],
      title: 'Discards and Calls',
      text: `<p>Whenever a player discards a card, it goes in the middle of the table in front of them.</p><p>Players may call discards with ${am ? '"pong", "kung", "quint", and "sextet"' : cn ? '"chow", "pung", and "kong"' : '"chi", "pon", and "kan"'} to finish certain ${am ? 'groups' : 'sets'}. The ${am ? 'group' : 'set'} then goes face up at the edge of the table, in front of the player who called it.</p>`,
    },
    {
      when: () => riichi,
      target: () => [$('#tableDora'), $('#bar .bar-dora')],
      title: 'Dead wall',
      text: '<p>This is the dead wall. Each faceup tile is a dora indicator; a 3m here means 4m is dora this round. Each dora in your winning hand is worth 1 han, but dora (and red fives) do not count as yaku on their own.</p>',
    },
    {
      target: () => [$('#hand')],
      title: 'Your hand',
      text: am
        ? `<p>These are your tiles. At the start of the game, you will pass them around to other players during the Charleston. After that, you draw one tile per turn and discard one (unless you get a Mah Jongg!).</p><p>${tapText()} (can be changed in Settings)</p>${settings.dragSort === false ? '' : '<p>You can drag a tile to put it anywhere in your hand.</p>'}`
        : `<p>These are your tiles. ${tapText()} (can be changed in Settings)</p>${settings.dragSort === false ? '' : '<p>You can drag a tile to put it anywhere in your hand.</p>'}<p>When you can ${cn ? 'call a tile or win' : 'call a tile, declare riichi or win'}, buttons for it appear just above your hand.</p><p>If you’re one tile away from winning, the tiles you’re waiting for will also show above your hand (can be changed in Settings).</p>`,
    },
    {
      when: () => am,
      target: () => [$('#waits'), $('#actions')],
      title: 'Your next move',
      text: '<p>Above your tiles is the hand on your card that you’re closest to, and how many tiles away from it you are. You can turn this preview off in Settings, under "Show waits".</p><p>The buttons for your next move appear here too, like calling a discard or declaring Mah Jongg. During the Charleston, you can press <b>Suggest</b> to have the tiles to pass picked for you, then <b>Pass</b>.</p>',
    },
    {
      when: () => am,
      target: () => [$('#cardFab')],
      title: 'Your card',
      text: '<p>Tap <b>Card</b> to see every hand on the card, and how close you are to each one.</p>',
    },
    {
      target: () => [$('#tableBtns')],
      title: 'Helpers',
      text: () => {
        const lines = tableBtnLines(mode), one = lines.length === 1;
        return `<p>${one ? 'This button sits' : 'These buttons sit'} beside your hand.</p>${lines.join('')}<p>${one ? 'You can hide it in Settings.' : 'You can hide any of them in Settings.'}</p>`;
      },
    },
    {
      target: () => [$('#bar .bar-btns')],
      title: 'Help, pause and leave',
      text: `<div class="tour-row"><span class="tour-ico">?</span><p>Opens Game Rules &amp; Info, with the rules, ${ruleWord}, and a guide to everything on the screen.</p></div><div class="tour-row"><span class="tour-ico">⚙</span><p>Pauses the game and opens the settings.</p></div><div class="tour-row"><span class="tour-ico">${SVG('exitBtn')}</span><p>Leaves the table. A real game is saved, and you can carry on from the menu later.</p></div>`,
    },
    {
      title: 'You’re ready to play!',
      text: '<p>That’s the whole table. Ready to play? To start a practice game, go back to the main menu and start a Friendly match.</p><p>To see this tour again, tap the <b>?</b> on the main menu.</p>',
      last: true,
      buttons: [['Back to the menu', '', 'done']],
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
    box.setAttribute('aria-label', 'Guided tour');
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
      const count = el('span', 'tour-count', waiting ? '' : `${i + 1} of ${steps.length}`);
      const x = el('button', 'icon-btn tour-x', '✕');
      x.setAttribute('aria-label', 'Leave the tour');
      x.onclick = () => finish('left');
      head.append(count, x);
      card.appendChild(head);
      card.appendChild(el('h2', '', s.title));
      card.appendChild(el('div', 'tour-text', typeof s.text === 'function' ? s.text() : s.text));
      if (s.extra) card.appendChild(s.extra());
      const dots = el('div', 'tour-dots');
      if (!waiting) for (let n = 0; n < steps.length; n++) dots.appendChild(el('i', n === i ? 'on' : n < i ? 'done' : ''));
      card.appendChild(dots);
      const btns = el('div', 'tour-btns');
      const b = (label, cls, fn) => { const e = el('button', 'btn ' + cls, label); e.onclick = fn; btns.appendChild(e); return e; };
      if (i > 0) b('Back', 'ghost', () => go(i - 1));
      if (s.buttons) for (const [label, cls, how] of s.buttons) b(label, cls, () => finish(how));
      else {
        const next = b(waiting ? 'Dealing…' : 'Next', 'tour-next', () => go(i + 1));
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
