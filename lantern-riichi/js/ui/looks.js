// How the page looks: equipped cosmetics, tile style and shading, focus mode or the HUD,
// and where the table buttons, the ◎ button and the dora panel sit.

import * as W from '../wallet.js';
import { setTileStyle } from '../tileart.js';
import { $ } from './dom.js';
import { game, saveSettings, settings, wallet } from './state.js';
import { render } from './table.js';

export function applyLooks() {
  const root = document.documentElement;
  for (const kind of ['back', 'felt', 'face']) {
    const c = W.cosmeticById(wallet.equipped[kind]);
    if (c) for (const [k, v] of Object.entries(c.vars)) root.style.setProperty(k, v);
  }
  document.body.classList.toggle('labels', settings.tileStyle === 'labels');
  document.body.classList.toggle('red-tint', !!settings.redTint);
  document.body.classList.toggle('dora-tint', !!settings.doraTint);
  // on a wide desktop screen focus mode keeps the table and puts its panels either side (the HUD)
  const focus = focusAllowed() && !!settings.focus;
  const hud = focus && matchMedia(HUD).matches;
  document.body.classList.toggle('focus', focus && !hud);
  document.body.classList.toggle('hud', hud);
  setTileStyle(settings.tileStyle);
  syncSortBtn();
  syncTableBtns();
  dockFocusBtns();
  placeFocusBtn();
}

// The table buttons: discard hints, Sort and ◎ (focus mode). Each one can be hidden in
// Settings. The hint button also hides when the hints are on anyway: always, or in focus mode
// when that's the setting. In American the hint is tile strength.
// Focus mode and discard hints aren't built for Hong Kong games yet: there, both buttons hide
// and the table stays as it is.
export const focusAllowed = () => !(game && game.mode === 'chinese');
export function syncTableBtns() {
  const focusOn = !!settings.focus;
  const auto = settings.discardHint === 'always' || (focusOn && settings.discardHint === 'focus');
  $('#hintBtn').hidden = settings.hintBtn === false || auto || !focusAllowed();
  $('#sortBtn').hidden = settings.sortBtn === false;
  $('#focusBtn').hidden = settings.focusBtn === false || !focusAllowed();
  const f = $('#focusBtn');
  f.setAttribute('aria-pressed', String(focusOn));
  f.title = focusOn ? 'Focus mode is on. Tap to go back to the table.' : 'Tap to turn on focus mode: a big hand and a panel of numbers in place of the table.';
}

// In focus mode the table buttons sit at the end of the Hand / Tiles / Table tab row; elsewhere
// they float over the table (#tableBtns).
function dockFocusBtns() {
  const to = document.body.classList.contains('focus') ? $('#focus .fx-btns') : $('#tableBtns');
  for (const id of ['#hintBtn', '#sortBtn', '#focusBtn']) {
    const b = $(id);
    if (b.parentNode !== to) to.appendChild(b);
  }
}

const HUD = '(min-width: 1200px) and (min-height: 600px) and (min-aspect-ratio: 5/4)';
matchMedia(HUD).addEventListener('change', () => { applyLooks(); if (game) render(); });

// In portrait the ◎ button floats at the bottom right, within thumb reach, just above
// whatever is pinned to the bottom of the screen (the hand and its buttons, or focus mode's tabs).
const PORTRAIT = '(max-aspect-ratio: 1/1)';
// In landscape, at the table, ⚙ and ◎ sit either side of your hand (--hand-mid: from the
// bottom of the screen to the middle of the hand).
function placeFocusBtn() {
  const g = document.getElementById('game');
  if (!g) return;
  if (!matchMedia(PORTRAIT).matches) {
    const hand = document.getElementById('hand');
    const r = hand.getBoundingClientRect();
    if (r.height) g.style.setProperty('--hand-mid', `${Math.round(innerHeight - (r.top + r.height / 2))}px`);
    placeDora(hand, r);
    return;
  }
  const top = (s) => { const e = document.querySelector(s); const r = e && e.getBoundingClientRect(); return r && r.height ? r.top : Infinity; };
  let t = innerHeight;
  if (!document.body.classList.contains('focus')) t = Math.min(top('#dock'), top('#actions'), top('#waits'));
  else t = top('#focus .fx-head');
  g.style.setProperty('--fab-b', `${Math.max(0, Math.round(innerHeight - Math.min(t, innerHeight)))}px`);
}
// In landscape the dora panel sits in the hand row, left of your tiles and as tall as one of
// them where there's room, when a full hand (14 tiles) leaves room for it at all; otherwise
// it stays above the hand.
export function placeDora(hand, r) {
  const g = document.getElementById('game');
  const t = hand.querySelector('.tile');
  const tr = t && t.getBoundingClientRect();
  if (!tr || !tr.width) return;
  const handW = 14 * (tr.width + 2) + tr.width * 0.35;
  const room = (r.width - handW) / 2 + r.left - 24;
  // as tall as a hand tile, or as big as the room beside the hand allows (label and padding: 56px)
  const doraW = Math.min(Math.floor((tr.height - 10) / 1.34), Math.floor((room - 56) / 5) - 1);
  const fits = doraW >= 20;
  g.classList.toggle('dora-inrow', fits);
  g.style.setProperty('--dora-w', `${fits ? doraW : 20}px`);
}
addEventListener('resize', placeFocusBtn);
matchMedia(PORTRAIT).addEventListener('change', placeFocusBtn);
if (window.ResizeObserver) {
  const ro = new ResizeObserver(placeFocusBtn);
  for (const s of ['#dock', '#hand', '#actions', '#waits', '#focus .fx-head']) { const e = document.querySelector(s); if (e) ro.observe(e); }
}

export function syncSortBtn() {
  const on = settings.autoSort !== false;
  const b = $('#sortBtn');
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
  b.title = on ? 'Sorting is on, so your hand stays in order. Drag a tile to arrange the hand yourself.' : 'Sorting is off, so your tiles stay where you put them. Tap to sort your hand.';
}

export function setFocus(on) {
  settings.focus = on;
  saveSettings();
  applyLooks();
  if (game) render();
}
