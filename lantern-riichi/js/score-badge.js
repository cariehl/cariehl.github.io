// The score badge: a winning hand's value as one short label ("3 han 40 fu", "6 han Haneman",
// "Yakuman"), which opens a list of the hand's yaku when you point at it or tap it.
//
// scoreBadge() returns HTML, so it drops into the string templates the screens are built from,
// and keeps the yaku in a data attribute. One set of listeners on the document opens the
// popover for any badge, so badges redrawn by js/morph.js need no handlers of their own.
// This module imports only the game's text, to keep it safe to load from anywhere.

import { txt } from './text.js';
import { yakuName } from './yaku-names.js';

const escHtml = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const DORA = /^(Dora|Red Fives?|Ura Dora)$/;

// The badge's text, as parts: the han and fu, then the limit name when there is one.
// Fu stops mattering from 5 han, so it's left out there.
export function badgeParts(w) {
  const limit = w.limit || '';
  const yakuman = w.yakuman || (/Yakuman$/.test(limit) && limit !== 'Counted Yakuman');
  if (yakuman) return { value: '', limit: limit || 'Yakuman' };
  const value = w.han >= 5 || !w.fu ? txt('yaku.han', { han: w.han }) : txt('yaku.hanFu', { han: w.han, fu: w.fu });
  return { value, limit: limit === 'Counted Yakuman' ? 'Yakuman' : limit };
}

export const badgeText = (w) => { const p = badgeParts(w); return [p.value, p.limit].filter(Boolean).join(' '); };

// The yaku as [name, han] pairs, from either shape the game uses: [{ name, han }] or
// targets.js's yakuHan pairs. A third entry of true marks a yaku that only counts on some waits.
function yakuPairs(w) {
  if (w.yakuHan) return w.yakuHan.map((y) => [y[0], y[1], !!y[2]]);
  return (w.yaku || []).map((y) => (typeof y === 'string' ? [y, ''] : [y.name, y.han, !!y.some]));
}

// w: { han, fu, limit, yakuman?, yaku | yakuHan, points? }. opts.cls adds classes.
export function scoreBadge(w, opts = {}) {
  const p = badgeParts(w);
  const data = { y: yakuPairs(w), t: [w.yakuman ? '' : w.han < 5 && w.fu ? txt('yaku.hanFu', { han: w.han, fu: w.fu }) : txt('yaku.han', { han: w.han }), yakuName(w.limit || '')], p: w.points || w.pts || 0 };
  ensureListeners();
  return `<button type="button" class="sbadge${p.limit ? ' lim' : ''}${opts.cls ? ' ' + opts.cls : ''}" aria-haspopup="dialog" aria-expanded="false" data-sb="${escHtml(JSON.stringify(data))}">`
    + `${p.value ? `<span class="sb-v">${p.value}</span>` : ''}${p.limit ? `<span class="sb-l">${escHtml(yakuName(p.limit))}</span>` : ''}</button>`;
}

// ------------------------------------------------------------ the popover

let pop = null, anchor = null, pinned = false, leaveTimer = 0, shown = '', frame = 0;

function popoverHtml(d) {
  const rows = d.y.map(([n, h, some]) => `<li class="${DORA.test(n) ? 'dora' : ''}${some ? ' some' : ''}"><span>${escHtml(yakuName(n))}${some ? '<i class="sb-dot"></i>' : ''}</span><b>${typeof h === 'number' ? txt('yaku.han', { han: h }) : escHtml(yakuName(h))}</b></li>`).join('');
  const total = [d.t[0], d.t[1]].filter(Boolean).join(', ');
  const pts = d.p ? `<span class="sb-pts">${d.p.toLocaleString('en-US')}</span>` : '';
  const note = d.y.some((y) => y[2]) ? `<p class="sb-note"><i class="sb-dot"></i>${txt('yaku.badge.some')}</p>` : '';
  return `<ul>${rows || `<li><span>${txt('yaku.badge.none')}</span></li>`}</ul><div class="sb-total"><span>${escHtml(total)}</span>${pts}</div>${note}`;
}

function place() {
  if (!pop || !anchor) return;
  const r = anchor.getBoundingClientRect();
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  const left = Math.max(8, Math.min(vw - pw - 8, r.left + r.width / 2 - pw / 2));
  const below = r.bottom + 6 + ph <= vh - 8 || r.top - 6 - ph < 8;
  pop.style.left = `${left}px`;
  pop.style.top = `${below ? r.bottom + 6 : r.top - 6 - ph}px`;
  pop.classList.toggle('above', !below);
}

function open(b, pin) {
  clearTimeout(leaveTimer);
  if (anchor && anchor !== b) anchor.setAttribute('aria-expanded', 'false');
  anchor = b; pinned = pin;
  if (!pop) {
    pop = document.createElement('div');
    pop.className = 'sb-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', txt('yaku.badge.aria'));
    pop.addEventListener('pointerenter', () => clearTimeout(leaveTimer));
    pop.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pinned) leaveTimer = setTimeout(close, 120); });
  }
  fill();
  document.body.appendChild(pop);
  place();
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(follow);
}

function fill() {
  shown = anchor.dataset.sb;
  let d;
  try { d = JSON.parse(shown); } catch { d = { y: [], t: ['', ''], p: 0 }; }
  pop.innerHTML = popoverHtml(d);
  anchor.setAttribute('aria-expanded', 'true');
}

// While open, keep up with the screen redrawing around the badge: follow it if it moves,
// show the new list if its hand changed, and close if the badge is gone.
function follow() {
  if (!anchor) return;
  if (!anchor.isConnected) { close(); return; }
  if (anchor.dataset.sb !== shown) fill();
  place();
  frame = requestAnimationFrame(follow);
}

export function closeScoreBadge() {
  clearTimeout(leaveTimer);
  cancelAnimationFrame(frame);
  if (anchor) anchor.setAttribute('aria-expanded', 'false');
  anchor = null; pinned = false;
  if (pop) pop.remove();
}
const close = closeScoreBadge;

let listening = false;
function ensureListeners() {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  // Capture, so a tap on a badge inside a clickable row opens the badge and doesn't also
  // trigger the row.
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.sbadge');
    if (b) {
      e.preventDefault(); e.stopPropagation();
      if (anchor === b && pinned) close(); else open(b, true);
    } else if (pop && !pop.contains(e.target)) close();
  }, true);
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const b = e.target.closest && e.target.closest('.sbadge');
    if (b && anchor !== b && !pinned) open(b, false);
    else if (b) clearTimeout(leaveTimer);
  });
  document.addEventListener('pointerout', (e) => {
    if (e.pointerType !== 'mouse' || pinned || !anchor) return;
    const b = e.target.closest && e.target.closest('.sbadge');
    if (b === anchor && !anchor.contains(e.relatedTarget)) leaveTimer = setTimeout(close, 120);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && anchor) { const a = anchor; close(); a.focus(); } });
  // The popover is placed against the screen, so anything that moves the badge closes it.
  window.addEventListener('scroll', (e) => { if (anchor && !(pop && pop.contains(e.target))) close(); }, true);
  window.addEventListener('resize', () => close());
}
