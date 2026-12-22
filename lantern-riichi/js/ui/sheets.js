// Pop-up sheets: the menu panels and result sheets (openSheet, sheetHead), and the small
// yes/no pop-up (ask).

import { $, btn, el } from './dom.js';
import { txt } from '../text.js';

// A sheet that calls sheetHead() is a menu panel: tapping outside it (or Escape) does what
// its back arrow does, or its close button when it has no back arrow. Result sheets have no
// head and stay open until you press their button.
let sheetDismiss = null;
let sheetFinish = null;
export function openSheet(build) {
  return new Promise((resolve) => {
    const card = $('#sheetCard');
    card.innerHTML = '';
    card.scrollTop = 0;
    sheetDismiss = null;
    const finish = (v) => { $('#sheet').hidden = true; sheetDismiss = null; if (sheetFinish === finish) sheetFinish = null; resolve(v); };
    sheetFinish = finish;
    build(card, finish);
    $('#sheet').hidden = false;
  });
}

// Close whatever sheet is open as if it were done (an online game moving on without you).
export function closeSheet() { if (sheetFinish) sheetFinish(); }

// The one header every menu panel uses: back arrow on the left (when there is somewhere to
// go back to), a title that stays put while the panel scrolls, and ✕ on the right.
// info (optional): HTML or an element for a panel that the ⓘ button next to ✕ opens and
// closes. It drops down under the head, and a tap anywhere else closes it.
export function sheetHead(card, title, { back = null, close = null, info = null } = {}) {
  const h = el('div', 'sh-head' + (info ? ' with-info' : ''));
  const b = el('button', 'icon-btn sh-back', '←');
  b.setAttribute('aria-label', txt('common.back'));
  if (back) b.onclick = back; else b.style.visibility = 'hidden';
  h.appendChild(b);
  h.appendChild(el('h2')).textContent = title;
  const x = el('button', 'icon-btn sh-close', '✕');
  x.setAttribute('aria-label', txt('common.close'));
  if (close) x.onclick = close; else x.style.visibility = 'hidden';
  if (info) {
    const right = el('div', 'sh-right');
    const i = el('button', 'icon-btn sh-info', 'i');
    i.setAttribute('aria-label', txt('common.howToRead'));
    i.setAttribute('aria-expanded', 'false');
    const panel = el('div', 'sh-panel');
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    if (typeof info === 'string') panel.innerHTML = info; else panel.appendChild(info);
    const toggle = (open) => { panel.hidden = !open; i.setAttribute('aria-expanded', String(open)); i.classList.toggle('on', open); };
    i.onclick = () => toggle(panel.hidden);
    // the sheet's card is reused by the next sheet, so the listener goes once this head is gone
    const outside = (e) => {
      if (!h.isConnected) { card.removeEventListener('click', outside); return; }
      if (!panel.hidden && !panel.contains(e.target) && !i.contains(e.target)) toggle(false);
    };
    card.addEventListener('click', outside);
    right.appendChild(i);
    right.appendChild(x);
    h.appendChild(right);
    h.appendChild(panel);
  } else h.appendChild(x);
  card.appendChild(h);
  sheetDismiss = back || close;
  return h;
}

$('#sheet').addEventListener('click', (e) => { if (e.target === e.currentTarget && sheetDismiss && $('#ask').hidden) sheetDismiss(); });

// A small yes/no pop-up above everything else. body may hold HTML.
let askCancel = null;
export function ask({ title, body = '', ok = txt('common.ok'), cancel = txt('common.cancel'), danger = false }) {
  return new Promise((resolve) => {
    const box = $('#ask'), card = $('#askCard');
    card.innerHTML = '';
    const finish = (v) => { box.hidden = true; askCancel = null; resolve(v); };
    card.appendChild(el('h2')).textContent = title;
    if (body) card.appendChild(el('p', 'sub', body));
    const btns = el('div', 'sheet-btns');
    btns.appendChild(btn(cancel, 'ghost', () => finish(false)));
    btns.appendChild(btn(ok, danger ? 'danger solid' : '', () => finish(true)));
    card.appendChild(btns);
    askCancel = () => finish(false);
    box.hidden = false;
  });
}
$('#ask').addEventListener('click', (e) => { if (e.target === e.currentTarget && askCancel) askCancel(); });
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (askCancel) askCancel();
  else if (!$('#sheet').hidden && sheetDismiss) sheetDismiss();
});
