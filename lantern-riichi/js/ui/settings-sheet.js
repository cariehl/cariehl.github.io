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
// shows General and that mode's section (the pause menu, during a game of that mode).
export function settingToggles(card, only = null) {
  // Rows whose hint or visibility depends on another setting refresh after every change.
  const refreshers = [];
  const refresh = () => { for (const f of refreshers) f(); };
  const onChange = () => { refresh(); saveSettings(); applyLooks(); if (game) render(); };
  const section = (title, blurb) => {
    const h = el('h3', 'set-head', title);
    if (blurb) h.appendChild(el('small', '', blurb));
    card.appendChild(h);
  };
  // A hint is a sentence or a list of short paragraphs.
  const hintHTML = (h) => [].concat(h).map((p) => `<small>${p}</small>`).join('');
  // then: runs after the switch changes, before the settings are saved.
  // hint can be a function of the settings; when (also a function) hides the row while it says no.
  const tog = (key, label, hint, then, when) => {
    const row = el('label', 'toggle', `<span>${label}<span class="hint"></span></span>`);
    const text = row.querySelector('.hint');
    const say = () => {
      text.innerHTML = hintHTML(typeof hint === 'function' ? hint() : hint);
      if (when) row.hidden = !when();
    };
    say();
    if (typeof hint === 'function' || when) refreshers.push(say);
    const input = el('input');
    input.type = 'checkbox';
    input.checked = !!settings[key];
    input.onchange = () => { settings[key] = input.checked; if (then) then(input.checked); onChange(); };
    row.appendChild(input);
    card.appendChild(row);
  };
  // hint: as for tog, or a function of the chosen value (each option explained on its own).
  const sel = (key, label, hint, options) => {
    const text = el('span', 'hint');
    const row = el('label', 'toggle', `<span>${label}</span>`);
    row.firstChild.appendChild(text);
    const say = () => { text.innerHTML = hintHTML(typeof hint === 'function' ? hint(settings[key]) : hint); };
    const s = el('select');
    for (const [v, t] of options) { const o = el('option', '', t); o.value = v; s.appendChild(o); }
    s.value = settings[key];
    s.onchange = () => { settings[key] = s.value; say(); onChange(); };
    say();
    row.appendChild(s);
    card.appendChild(row);
  };

  const WAITS = {
    riichi: txt('settings.showWaits.riichi'),
    american: txt('settings.showWaits.american'),
    chinese: txt('settings.showWaits.chinese'),
    both: txt('settings.showWaits.all'),
  };
  section(txt('settings.general'), txt('settings.generalNote'));
  tog('showWaits', txt('settings.showWaits'), WAITS[only || 'both']);
  tog('autoWin', txt('settings.autoWin'), txt('settings.autoWin.hint'));
  tog('noCalls', txt('settings.noCalls'), txt('settings.noCalls.hint'));
  styleRow(card);
  sel('speed', txt('settings.speed'), txt('settings.speed.hint'), [['slow', txt('settings.speed.slow')], ['normal', txt('settings.speed.normal')], ['fast', txt('settings.speed.fast')]]);
  sel('tapMode', txt('settings.tapMode'), (v) => ({
    one: txt('settings.tapMode.one.hint'),
    two: txt('settings.tapMode.two.hint'),
    button: txt('settings.tapMode.button.hint'),
  })[v], [['one', txt('settings.tapMode.one')], ['two', txt('settings.tapMode.two')], ['button', txt('settings.tapMode.button')]]);
  tog('dragSort', txt('settings.dragSort'), txt('settings.dragSort.hint'));
  // focus mode and discard hints aren't built for Hong Kong games yet, so its pause menu leaves them out
  if (only === 'chinese') return;
  // the ◎ button is the only way in and out of focus mode, so hiding it also turns focus mode off
  tog('focusBtn', txt('settings.focusBtn'), txt('settings.focusBtn.hint'), (on) => { if (!on) settings.focus = false; });
  const HINT_NUMS = {
    riichi: [txt('settings.discardHint.riichi'), txt('settings.discardHint.riichi2')],
    american: [txt('settings.discardHint.american')],
  };
  sel('discardHint', txt('settings.discardHint'), (v) => [({
    never: txt('settings.discardHint.never.hint'),
    focus: txt('settings.discardHint.focus.hint'),
    always: txt('settings.discardHint.always.hint'),
  })[v], ...(only ? HINT_NUMS[only] : [...HINT_NUMS.riichi, ...HINT_NUMS.american])], [['never', txt('settings.discardHint.never')], ['focus', txt('settings.discardHint.focus')], ['always', txt('settings.discardHint.always')]]);
  // with the hints always on there's nothing for the button to do, so the switch hides too
  tog('hintBtn', txt('settings.hintBtn'), txt('settings.hintBtn.hint'), null, () => settings.discardHint !== 'always');

  if (!only || only === 'riichi') {
    section(txt('settings.riichi'));
    tog('redTint', txt('settings.redTint'), txt('settings.redTint.hint'));
    tog('doraTint', txt('settings.doraTint'), () => (settings.redTint ? txt('settings.doraTint.hintRed') : txt('settings.doraTint.hint')));
    tog('riichiAutoDiscard', txt('settings.autoDiscard'), txt('settings.autoDiscard.hint'));
  }
}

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
