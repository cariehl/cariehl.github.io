// Pop-up sheets: the menu panels and result sheets (openSheet, sheetHead), and the small
// yes/no pop-up (ask).

import { $, btn, el } from './dom.js';

// A sheet that calls sheetHead() is a menu panel: tapping outside it (or Escape) does what
// its back arrow does, or its close button when it has no back arrow. Result sheets have no
// head and stay open until you press their button.
let sheetDismiss = null;
export function openSheet(build) {
  return new Promise((resolve) => {
    const card = $('#sheetCard');
    card.innerHTML = '';
    card.scrollTop = 0;
    sheetDismiss = null;
    build(card, (v) => { $('#sheet').hidden = true; sheetDismiss = null; resolve(v); });
    $('#sheet').hidden = false;
  });
}

// The one header every menu panel uses: back arrow on the left (when there is somewhere to
// go back to), a title that stays put while the panel scrolls, and ✕ on the right.
export function sheetHead(card, title, { back = null, close = null } = {}) {
  const h = el('div', 'sh-head');
  const b = el('button', 'icon-btn sh-back', '←');
  b.setAttribute('aria-label', 'Back');
  if (back) b.onclick = back; else b.style.visibility = 'hidden';
  h.appendChild(b);
  h.appendChild(el('h2')).textContent = title;
  const x = el('button', 'icon-btn sh-close', '✕');
  x.setAttribute('aria-label', 'Close');
  if (close) x.onclick = close; else x.style.visibility = 'hidden';
  h.appendChild(x);
  card.appendChild(h);
  sheetDismiss = back || close;
  return h;
}

$('#sheet').addEventListener('click', (e) => { if (e.target === e.currentTarget && sheetDismiss && $('#ask').hidden) sheetDismiss(); });

// A small yes/no pop-up above everything else. body may hold HTML.
let askCancel = null;
export function ask({ title, body = '', ok = 'OK', cancel = 'Cancel', danger = false }) {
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
