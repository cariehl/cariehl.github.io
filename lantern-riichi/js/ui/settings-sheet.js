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
    riichi: 'Shows which tiles would finish your hand once it’s ready, marks the discards that keep it ready, and warns you when you’re in furiten.',
    american: 'Shows the hand on your card that you’re closest to, above your tiles.',
    chinese: 'Shows which tiles would finish your hand once it’s ready, marks the discards that keep it ready, and crosses out waits that can’t reach 3 faan.',
    both: 'In riichi and Hong Kong, this shows which tiles would finish your hand once it’s ready and marks the discards that keep it ready. It also warns you about furiten in riichi, and about waits short of 3 faan in Hong Kong.<br/>In American, it shows the hand on your card that you’re closest to, above your tiles.',
  };
  section('General', 'These apply to every game type.');
  tog('showWaits', 'Show waits', WAITS[only || 'both']);
  tog('autoWin', 'Auto-win', 'Declares ron, tsumo or Mahjong for you whenever you can win.');
  tog('noCalls', 'No calls', 'You won’t be asked whether to call pon, chi, kan, chow, pung or kong.');
  styleRow(card);
  sel('speed', 'Bot speed', 'How long the bots take on their turn.', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]);
  sel('tapMode', 'Discarding', (v) => ({
    one: 'Select a tile once to discard it.',
    two: 'Select a tile to lift it, then select it again to discard it.',
    button: 'Select a tile to lift it, then press Discard.',
  })[v], [['one', 'One tap'], ['two', 'Two taps'], ['button', 'Discard button']]);
  tog('dragSort', 'Drag to sort', 'Lets you drag tiles to rearrange them in your hand. Your order stays until the next hand is dealt. When off, your hand always stays sorted.');
  // focus mode and discard hints aren't built for Hong Kong games yet, so its pause menu leaves them out
  if (only === 'chinese') return;
  // the ◎ button is the only way in and out of focus mode, so hiding it also turns focus mode off
  tog('focusBtn', 'Show focus mode button', 'Show the ◎ <b>Focus mode</b> button at the table. <b>Focus mode</b> lets you focus on your hand and see which tiles are best for you.', (on) => { if (!on) settings.focus = false; });
  const HINT_NUMS = {
    riichi: ['In riichi, the number on each tile is how many ready hands you can still reach if you discard it, or how many tiles would help when none are in reach. The best discards are green.',
      'A dash (–) means that discard sets you back a step. Once someone is close to winning, dangerous tiles get a striped edge.'],
    american: ['In American, the number on each tile is its strength, from 0 to 99. The more the hands on your card want a tile, the higher its number, and hands you’re close to count the most. Your most useful tile is 99, and 0 means no hand on your card can use it. When you’re choosing tiles to discard or pass, the weakest ones are green.'],
  };
  sel('discardHint', 'Show discard hint', (v) => [({
    never: 'Discard hints only appear when you tap the hint button, and go away when you discard.',
    focus: 'Discard hints appear in focus mode, or when you tap the hint button at the table.',
    always: 'Discard hints are always on your tiles.',
  })[v], ...(only ? HINT_NUMS[only] : [...HINT_NUMS.riichi, ...HINT_NUMS.american])], [['never', 'Never'], ['focus', 'Focus mode'], ['always', 'Always']]);
  // with the hints always on there's nothing for the button to do, so the switch hides too
  tog('hintBtn', 'Show discard hint button', 'Shows the lightbulb button that turns on discard hints until you discard. It hides itself whenever the hints are already on.', null, () => settings.discardHint !== 'always');

  if (!only || only === 'riichi') {
    section('Riichi');
    tog('redTint', 'Red five shading', '"Red Five" tiles get a red tint.');
    tog('doraTint', 'Dora shading', () => (settings.redTint ? 'Tints dora tiles gold. A red five that’s also dora gets gold and red stripes.' : 'Tints dora tiles gold.'));
    tog('riichiAutoDiscard', 'Auto-discard in riichi', 'After you declare riichi, each tile you draw is discarded for you, as quickly as the bots take their turns. Turn this off to discard each one yourself.');
  }
}

// Tile style picker: each choice shows a few tiles drawn in that style, one of them a dora.
function styleRow(card) {
  const row = el('div', 'toggle style-row', '<span>Tile style</span>');
  const opts = el('div', 'style-opts');
  const choices = [['classic', 'Classic'], ['labels', 'Corner labels'], ['clear', 'Clear']];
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
    sheetHead(card, 'Settings', { close: () => done() });
    settingToggles(card);
    dataControls(card);
  });
}
