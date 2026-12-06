// American cards: picking one, and typing in or editing your own (js/american/custom.js).

import { allCards, cardById, setCustomCards } from '../american/card.js';
import { TEMPLATE, cardToText, loadCustomCards, parseCardText, saveCustomCards } from '../american/custom.js';
import { btn, el, esc } from './dom.js';
import { renderMenu } from './menu.js';
import { AM } from './play.js';
import { ask, openSheet, sheetHead } from './sheets.js';
import { saveSettings, settings } from './state.js';

// Cards you typed in live in this browser only (js/american/custom.js).
let customCards = loadCustomCards();
setCustomCards(customCards);
function storeCustomCards() { saveCustomCards(customCards); setCustomCards(customCards); }

export function cardsSheet() {
  return openSheet((box, done) => {
    sheetHead(box, 'Cards', { close: () => done() });
    box.appendChild(el('p', 'sub', 'The American Mah Jongg cards you can play against. Use one of the default Lantern cards, or add your own.'));
    for (const card of allCards()) {
      const row = el('div', 'card-pick' + (card.id === settings.amCard ? ' on' : ''));
      const n = card.sections.reduce((a, sec) => a + sec.hands.length, 0);
      const pick = el('button', 'cp-main', `<span class="cp-dot"></span><span><b>${esc(card.name)}</b><small>${n} hands · ${card.custom ? 'yours, saved in this browser' : 'original, built in'}</small></span>`);
      pick.onclick = () => { settings.amCard = card.id; saveSettings(); renderMenu(); done(); cardsSheet(); };
      row.appendChild(pick);
      const acts = el('div', 'cp-acts');
      acts.appendChild(btn('View', 'ghost small', () => { done(); AM.cardSheet(card.id, () => cardsSheet()); }));
      if (card.custom) {
        acts.appendChild(btn('Edit', 'ghost small', () => { done(); cardEditor(card); }));
        acts.appendChild(btn('Delete', 'danger small', async () => {
          if (!await ask({ title: `Delete “${card.name}”?`, body: 'Your record of hands made on it is kept.', ok: 'Delete', danger: true })) return;
          customCards = customCards.filter((c) => c.id !== card.id);
          storeCustomCards();
          if (settings.amCard === card.id) { settings.amCard = 'lantern-2026'; saveSettings(); }
          renderMenu(); done(); cardsSheet();
        }));
      }
      row.appendChild(acts);
      box.appendChild(row);
    }
    const btns = el('div', 'sheet-btns');
    btns.appendChild(btn('Add your card', '', () => { done(); cardEditor(null); }));
    box.appendChild(btns);
  });
}

// Type or paste a card, or load a .txt file; the hands are checked as you type.
function cardEditor(card) {
  return openSheet((box, done) => {
    const back = async () => {
      if (ta.value !== start && !await ask({ title: 'Discard your changes?', body: 'What you typed here hasn’t been saved.', ok: 'Discard', danger: true })) return;
      done();
      cardsSheet();
    };
    sheetHead(box, card ? `Edit ${card.name}` : 'Add your card', { back });
    box.appendChild(el('p', 'sub', 'One hand per line, in the card’s own order. Write each group with a suit letter: groups with the same letter share a suit, different letters are different suits (any suits you like), just like the card’s colours. <b>0</b> is Soap (White dragon), <b>D</b> the dragon of the group’s suit, <b>F</b> a flower, <b>N E W S</b> winds. After the hand, separated by <b>|</b>: its value, <b>C</b> if concealed, <b>shift 1</b> for “any consecutive numbers” (<b>shift 2</b> for any even or odd), and a note. Write <b>or</b> between versions of one hand. <b>[Name]</b> starts a section, <b>#</b> names the card.'));
    box.appendChild(el('pre', 'cp-example', esc('# My 2026 card\n[2026]\nFFFF 2026a 222b 222c or FFFF 2026a 555b 555c | 25 | Kongs 2s or 5s\n[Quints]\n11111a 2222b 33333c | 40 | shift 1 | Any 3 consec. nos.\n[Singles and Pairs]\nFF 2026a 2026b 22c 66c | 50 | C')));
    const ta = el('textarea', 'cp-text');
    ta.spellcheck = false;
    ta.value = card ? card.source : TEMPLATE;
    const start = ta.value;
    box.appendChild(ta);
    const status = el('div', 'cp-status');
    box.appendChild(status);
    let parsed = null;
    const check = () => {
      parsed = parseCardText(ta.value, card ? card.id : `custom-${Date.now().toString(36)}`);
      const n = parsed.card ? parsed.card.sections.reduce((a, sec) => a + sec.hands.length, 0) : 0;
      status.innerHTML = `<b class="${n ? 'pos' : 'neg'}">${n} hand${n === 1 ? '' : 's'} read</b>${parsed.card ? ` in ${parsed.card.sections.length} section${parsed.card.sections.length === 1 ? '' : 's'}, card “${esc(parsed.card.name)}”` : ''}` +
        (parsed.errors.length ? `<ul class="cp-errs">${parsed.errors.slice(0, 8).map((e) => `<li>Line ${e.line}: ${esc(e.msg)}</li>`).join('')}${parsed.errors.length > 8 ? `<li>…and ${parsed.errors.length - 8} more</li>` : ''}</ul>` : '');
      save.disabled = !n;
      save.style.opacity = n ? 1 : 0.5;
    };
    ta.oninput = check;
    const file = el('input');
    file.type = 'file';
    file.accept = '.txt,text/plain';
    file.hidden = true;
    file.onchange = async () => { const f = file.files[0]; if (f) { ta.value = await f.text(); check(); } };
    box.appendChild(file);
    const btns = el('div', 'sheet-btns');
    btns.appendChild(btn('Load a .txt file', 'ghost', () => file.click()));
    btns.appendChild(btn('Copy the Lantern card as a start', 'ghost', async () => {
      if (ta.value.trim() && ta.value !== TEMPLATE && !await ask({ title: 'Replace what you typed?', body: 'The Lantern card’s hands take the place of everything in the box.', ok: 'Replace' })) return;
      ta.value = cardToText(cardById('lantern-2026'));
      check();
    }));
    const save = btn('Save card', 'big', async () => {
      if (!parsed || !parsed.card) return;
      if (parsed.errors.length && !await ask({ title: 'Save anyway?', body: `${parsed.errors.length} line${parsed.errors.length === 1 ? '' : 's'} couldn’t be read and will be left out.`, ok: 'Save' })) return;
      const i = customCards.findIndex((c) => c.id === parsed.card.id);
      if (i >= 0) customCards[i] = parsed.card; else customCards.push(parsed.card);
      storeCustomCards();
      settings.amCard = parsed.card.id;
      saveSettings();
      renderMenu();
      done();
      cardsSheet();
    });
    btns.appendChild(save);
    box.appendChild(btns);
    check();
  });
}
