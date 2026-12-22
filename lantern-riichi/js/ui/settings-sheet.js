// The Settings panel (also shown, for one game type, in the pause menu).

import { faceUrl } from '../tileart.js';
import { isRed, typeOf } from '../tiles.js';
import { dataControls } from './data.js';
import { el } from './dom.js';
import { applyLooks } from './looks.js';
import { openSheet, sheetHead } from './sheets.js';
import { game, saveSettings, settings } from './state.js';
import { render } from './table.js';
import { tileEl } from './tile-els.js';
import { txt } from '../text.js';

// Settings in sections: General, then the ones for each mode. only: 'riichi', 'american' or 'chinese'
// shows General and that mode's section (the pause menu, during a game of that mode); 'rogue' only
// the tile looks the roguelite uses.
// Rows show rather than tell: most carry a small live example (demo) of what they change, drawn
// with the table's own tiles and buttons, and only a short line of text where a picture can't say it.
export function settingToggles(card, only = null) {
  // Rows whose hint, example or visibility depends on a setting refresh after every change.
  const refreshers = [];
  const refresh = () => { for (const f of refreshers) f(); };
  const onChange = () => { refresh(); saveSettings(); applyLooks(); if (game) render(); };
  const section = (title, blurb) => {
    const h = el('h3', 'set-head', title);
    if (blurb) h.appendChild(el('small', '', blurb));
    card.appendChild(h);
  };
  // A hint is a sentence or a list of short paragraphs.
  const hintHTML = (h) => [].concat(h || []).map((p) => `<small>${p}</small>`).join('');
  // The text column of a row: its name, an optional example (a function of the settings that
  // returns an element) and an optional hint. say() redraws the example and the hint.
  const textCol = (label, hint, demo, value) => {
    const col = el('span', 'set-txt', label);
    const pic = el('span', 'set-demo');
    pic.setAttribute('aria-hidden', 'true');
    const text = el('span', 'hint');
    if (demo) col.appendChild(pic);
    col.appendChild(text);
    const say = () => {
      text.innerHTML = hintHTML(typeof hint === 'function' ? hint(value()) : hint);
      if (demo) pic.replaceChildren(demo(value()));
    };
    return { col, say };
  };
  // then: runs after the switch changes, before the settings are saved.
  // when (a function) hides the row while it says no.
  const tog = (key, label, { hint, demo, then, when } = {}) => {
    const row = el('label', 'toggle');
    const { col, say: sayText } = textCol(label, hint, demo, () => !!settings[key]);
    const say = () => { sayText(); if (when) row.hidden = !when(); };
    row.appendChild(col);
    say();
    refreshers.push(say);
    const input = el('input');
    input.type = 'checkbox';
    input.checked = !!settings[key];
    input.onchange = () => { settings[key] = input.checked; if (then) then(input.checked); onChange(); };
    row.appendChild(input);
    card.appendChild(row);
  };
  // hint and demo: as for tog, but functions of the chosen value (each option shown on its own).
  const sel = (key, label, options, { hint, demo } = {}) => {
    const row = el('label', 'toggle');
    const { col, say } = textCol(label, hint, demo, () => settings[key]);
    row.appendChild(col);
    const s = el('select');
    for (const [v, t] of options) { const o = el('option', '', t); o.value = v; s.appendChild(o); }
    s.value = settings[key];
    s.onchange = () => { settings[key] = s.value; onChange(); };
    say();
    refreshers.push(say);
    row.appendChild(s);
    card.appendChild(row);
  };

  // the roguelite has no opponents or turns, so it shows only how its tiles look
  if (only === 'rogue') {
    styleRow(card);
    tog('redTint', txt('settings.redTint'), { demo: () => tileRow([16, 52, 88]) });
    tog('doraTint', txt('settings.doraTint'), { demo: () => tileRow([60, 16], [60, 16]) });
    tog('rogueHints', txt('settings.rogueHints'), { hint: txt('settings.rogueHints.hint') });
    tog('rogueSingle', txt('settings.rogueSingle'), { hint: txt('settings.rogueSingle.hint') });
    tog('rogueDoubleTap', txt('settings.rogueDoubleTap'), { hint: txt('settings.rogueDoubleTap.hint') });
    return;
  }
  const mode = only || 'riichi';
  section(txt('settings.general'), txt('settings.generalNote'));
  tog('showWaits', txt('settings.showWaits'), {
    hint: { riichi: null, american: txt('settings.showWaits.american'), chinese: null, all: txt('settings.showWaits.all') }[only || 'all'],
    demo: only === 'american' ? null : (on) => dim(waitsDemo(mode), !on),
  });
  tog('autoWin', txt('settings.autoWin'), { hint: txt('settings.autoWin.hint') });
  tog('noCalls', txt('settings.noCalls'), { demo: (on) => callsDemo(mode, on) });
  styleRow(card);
  // only an upright phone has a two-row hand, so bigger screens don't get the switch
  tog('largeTiles', txt('settings.largeTiles'), { hint: txt('settings.largeTiles.hint'), demo: largeDemo, when: () => Math.min(screen.width, screen.height) <= 600 });
  sel('speed', txt('settings.speed'), [['slow', txt('settings.speed.slow')], ['normal', txt('settings.speed.normal')], ['fast', txt('settings.speed.fast')]], { demo: speedDemo });
  sel('tapMode', txt('settings.tapMode'), [['one', txt('settings.tapMode.one')], ['two', txt('settings.tapMode.two')], ['button', txt('settings.tapMode.button')]], { demo: tapDemo });
  tog('dragSort', txt('settings.dragSort'), { hint: (on) => (on ? txt('settings.dragSort.hint') : txt('settings.dragSort.off')), demo: dragDemo });
  // focus mode and discard hints aren't built for Hong Kong games yet, so its pause menu leaves them out
  if (only === 'chinese') return;
  // the ◎ button is the only way in and out of focus mode, so hiding it also turns focus mode off
  tog('focusBtn', txt('settings.focusBtn'), { hint: txt('settings.focusBtn.hint'), demo: (on) => dim(roundBtn('◎'), !on), then: (on) => { if (!on) settings.focus = false; } });
  sel('discardHint', txt('settings.discardHint'), [['never', txt('settings.discardHint.never')], ['focus', txt('settings.discardHint.focus')], ['always', txt('settings.discardHint.always')]], {
    hint: (v) => txt(`settings.discardHint.${v}.hint`),
    demo: () => hintDemo(only),
  });
  // with the hints always on there's nothing for the button to do, so the switch hides too
  tog('hintBtn', txt('settings.hintBtn'), { hint: txt('settings.hintBtn.hint'), demo: (on) => dim(roundBtn(BULB), !on), when: () => settings.discardHint !== 'always' });

  if (!only || only === 'riichi') {
    section(txt('settings.riichi'));
    // the shading itself comes from the body's classes (applyLooks), so these tiles show the live setting
    tog('redTint', txt('settings.redTint'), { demo: () => tileRow([16, 52, 88]) });
    tog('doraTint', txt('settings.doraTint'), { demo: () => tileRow([60, 16], [60, 16]) });
    tog('riichiAutoDiscard', txt('settings.autoDiscard'), { hint: txt('settings.autoDiscard.hint') });
  }
}

const BULB = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/></svg>';

// A tile for an example: no data-id, so nothing at the table treats it as a real tile.
function demoTile(id, { dora = false, cls = '', am = false } = {}) {
  const e = tileEl(id, { dora: false, cls, am });
  e.removeAttribute('data-id');
  e.removeAttribute('title');
  if (dora) e.classList.add('dora');
  return e;
}
function tileRow(ids, doras = []) {
  const row = el('span', 'sd-tiles');
  for (const id of ids) row.appendChild(demoTile(id, { dora: doras.includes(id) }));
  return row;
}
const dim = (e, off) => { e.classList.toggle('sd-off', off); return e; };
const roundBtn = (face) => el('span', 'sd-round', face);

// What the waits strip above your hand looks like once you're one tile from winning.
function waitsDemo(mode) {
  const box = el('span', 'sd-waits');
  box.appendChild(el('span', '', txt('table.waitingOn')));
  // 1 and 4 of circles, each with how many are left; Hong Kong crosses out a wait short of 3 faan
  [[9, 3], [12, 2]].forEach(([t, n], i) => {
    const w = el('span', 'w' + (mode === 'chinese' && i === 1 ? ' noyaku' : ''));
    w.appendChild(demoTile(t * 4));
    w.appendChild(el('span', 'n', txt('table.left', { n })));
    box.appendChild(w);
  });
  if (mode === 'riichi') box.appendChild(el('span', 'sd-tag bad', txt('settings.demo.furiten')));
  return box;
}

// The call buttons you'd be offered, struck out when calls are off.
function callsDemo(mode, off) {
  const keys = { riichi: ['pon', 'chi', 'kan'], chinese: ['cn.pung', 'cn.chow', 'cn.kong'], american: ['cn.pung', 'cn.kong'] }[mode];
  const box = el('span', 'sd-calls' + (off ? ' struck' : ''));
  for (const k of keys) box.appendChild(el('span', 'sd-btn', txt(`table.${k}`)));
  return box;
}

// Four seats taking turns at the chosen bot speed: the lit dot moves on once per turn.
function speedDemo(v) {
  const box = el('span', 'sd-speed');
  box.style.setProperty('--turn', `${({ slow: 1500, normal: 900, fast: 520 })[v] || 900}ms`);
  for (let i = 0; i < 4; i++) { const d = el('i'); d.style.setProperty('--i', i); box.appendChild(d); }
  return box;
}

// How a discard goes: a tap (👆) on a tile, a lift, and then a second tap or the Discard button.
function tapDemo(v) {
  const box = el('span', 'sd-tap');
  const step = (lifted, mark) => {
    const s = el('span', 'sd-step');
    s.appendChild(demoTile(20, { cls: lifted ? 'sd-lift' : '' }));
    s.appendChild(el('span', 'sd-finger', mark));
    return s;
  };
  const arrow = () => el('span', 'sd-arrow', '→');
  const river = () => { const r = el('span', 'sd-river'); r.appendChild(demoTile(20)); return r; };
  box.appendChild(step(false, '👆'));
  if (v === 'two') { box.appendChild(arrow()); box.appendChild(step(true, '👆')); }
  if (v === 'button') { box.appendChild(arrow()); box.appendChild(step(true, '')); box.appendChild(el('span', 'sd-btn primary', txt('table.discard'))); }
  box.appendChild(arrow());
  box.appendChild(river());
  return box;
}

// Your hand in a phone's width: one row of small tiles, or two rows of bigger ones.
function largeDemo(on) {
  const box = el('span', 'sd-large' + (on ? ' on' : ''));
  for (const id of [0, 4, 8, 40, 44, 48, 76, 80, 84, 108, 112, 124, 128, 132]) box.appendChild(demoTile(id));
  return box;
}

// A tile picked up and dragged back to a gap further left; when off, the hand stays in order.
function dragDemo(on) {
  const box = el('span', 'sd-drag');
  if (!on) { for (const id of [0, 4, 8, 28, 112]) box.appendChild(demoTile(id)); return box; }
  box.appendChild(demoTile(0));
  box.appendChild(el('span', 'sd-gap'));
  for (const id of [8, 28, 112]) box.appendChild(demoTile(id));
  box.appendChild(demoTile(4, { cls: 'sd-lift sd-moving' }));
  box.appendChild(el('span', 'sd-drag-arrow', '<svg viewBox="0 0 100 16" preserveAspectRatio="none"><path d="M96 14 Q52 -6 8 12" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="4 3"/><path d="M3 9 L9 14 L13 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'));
  return box;
}

// The numbers a discard hint puts on your tiles, the best ones green. The menu shows the riichi
// and the American kind, each under its flag; a game's pause menu shows its own.
function hintDemo(only) {
  const box = el('span', 'sd-hints');
  const kinds = only ? [only] : ['riichi', 'american'];
  for (const k of kinds) {
    const row = el('span', 'sd-hint-row');
    if (!only) row.appendChild(el('span', 'sd-flag', FLAGS[k]));
    const am = k === 'american';
    const tiles = am ? [[4, '8', 'best'], [20, '93', ''], [76, '99', ''], [124, '55', '']] : [[4, '36', 'best'], [20, '30', ''], [76, '–', 'back'], [124, '6', '']];
    for (const [id, n, cls] of tiles) {
      const t = el('span', 'sd-hint');
      t.appendChild(el('b', 'sd-num ' + cls, n));
      t.appendChild(demoTile(id, { am }));
      row.appendChild(t);
    }
    box.appendChild(row);
  }
  return box;
}
const FLAGS = {
  riichi: '<svg class="flag" viewBox="0 0 30 20"><rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="6" fill="#bc002d"/></svg>',
  american: '<svg class="flag" viewBox="0 0 38 20"><rect width="38" height="20" fill="#b22234"/><path d="M0 2.3h38M0 5.4h38M0 8.5h38M0 11.5h38M0 14.6h38M0 17.7h38" stroke="#fff" stroke-width="1.54"/><rect width="15.2" height="10.8" fill="#3c3b6e"/></svg>',
};

// Tile style picker: each choice shows a few tiles drawn in that style, one of them a dora.
function styleRow(card) {
  const row = el('div', 'toggle style-row', `<span>${txt('settings.tileStyle')}</span>`);
  const opts = el('div', 'style-opts');
  const choices = [['classic', txt('settings.tileStyle.classic')], ['labels', txt('settings.tileStyle.labels')], ['clear', txt('settings.tileStyle.clear')]];
  for (const [v, name] of choices) {
    const b = el('button', 'style-opt' + (settings.tileStyle === v ? ' on' : ''));
    b.type = 'button';
    const tiles = el('div', 'style-tiles');
    for (const id of [5, 16, 61, 121]) {
      const e = tileEl(id, { cls: v === 'labels' ? 'show-lbl' : 'no-lbl' });
      e.firstChild.style.backgroundImage = faceUrl(typeOf(id), isRed(id), v === 'clear' ? 'clear' : 'classic');
      e.removeAttribute('data-id');
      if (id === 61) e.classList.add('dora'); // shows the Dora shading setting
      tiles.appendChild(e);
    }
    b.appendChild(tiles);
    b.appendChild(el('small', '', name));
    b.onclick = () => {
      settings.tileStyle = v; saveSettings(); applyLooks(); if (game) render();
      for (const o of opts.children) o.classList.toggle('on', o === b);
    };
    opts.appendChild(b);
  }
  row.appendChild(opts);
  card.appendChild(row);
}

export function settingsSheet() {
  return openSheet((card, done) => {
    sheetHead(card, txt('menu.settings'), { close: () => done() });
    settingToggles(card);
    dataControls(card);
  });
}
