// American cards: picking one, and typing in or editing your own (js/american/custom.js).

import { allCards, cardById, setCustomCards } from '../american/card.js';
import { TEMPLATE, cardToText, loadCustomCards, parseCardText, saveCustomCards } from '../american/custom.js';
import { btn, el, esc } from './dom.js';
import { renderMenu } from './menu.js';
import { AM } from './play.js';
import { ask, openSheet, sheetHead } from './sheets.js';
import { saveSettings, settings } from './state.js';
import { txt } from '../text.js';

// Cards you typed in live in this browser only (js/american/custom.js).
let customCards = loadCustomCards();
setCustomCards(customCards);
function storeCustomCards() { saveCustomCards(customCards); setCustomCards(customCards); }

export function cardsSheet() {
  return openSheet((box, done) => {
    sheetHead(box, txt('cards.title'), { close: () => done() });
    box.appendChild(el('p', 'sub', txt('cards.intro')));
    for (const card of allCards()) {
      const row = el('div', 'card-pick' + (card.id === settings.amCard ? ' on' : ''));
      const n = card.sections.reduce((a, sec) => a + sec.hands.length, 0);
      const pick = el('button', 'cp-main', `<span class="cp-dot"></span><span><b>${esc(card.name)}</b><small>${txt(card.custom ? 'cards.countYours' : 'cards.countBuiltIn', { n })}</small></span>`);
      pick.onclick = () => { settings.amCard = card.id; saveSettings(); renderMenu(); done(); cardsSheet(); };
      row.appendChild(pick);
      const acts = el('div', 'cp-acts');
      acts.appendChild(btn(txt('cards.view'), 'ghost small', () => { done(); AM.cardSheet(card.id, () => cardsSheet()); }));
      if (card.custom) {
        acts.appendChild(btn(txt('cards.edit'), 'ghost small', () => { done(); cardEditor(card); }));
        acts.appendChild(btn(txt('cards.delete'), 'danger small', async () => {
          if (!await ask({ title: txt('cards.deleteTitle', { name: card.name }), body: txt('cards.deleteBody'), ok: txt('cards.delete'), danger: true })) return;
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
    btns.appendChild(btn(txt('cards.add'), '', () => { done(); cardEditor(null); }));
    box.appendChild(btns);
  });
}

// Type or paste a card, or load a .txt file; the hands are checked as you type.
function cardEditor(card) {
  return openSheet((box, done) => {
    const back = async () => {
      if (ta.value !== start && !await ask({ title: txt('cards.discardTitle'), body: txt('cards.discardBody'), ok: txt('cards.discardOk'), danger: true })) return;
      done();
      cardsSheet();
    };
    sheetHead(box, card ? txt('cards.editTitle', { name: card.name }) : txt('cards.add'), { back });
    box.appendChild(el('p', 'sub', txt('cards.how')));
    box.appendChild(el('pre', 'cp-example', esc(txt('cards.example'))));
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
      status.innerHTML = `<b class="${n ? 'pos' : 'neg'}">${txt('cards.read', { n })}</b>${parsed.card ? txt('cards.readIn', { n: parsed.card.sections.length, name: esc(parsed.card.name) }) : ''}` +
        (parsed.errors.length ? `<ul class="cp-errs">${parsed.errors.slice(0, 8).map((e) => `<li>${txt('cards.lineError', { line: e.line, msg: esc(e.msg) })}</li>`).join('')}${parsed.errors.length > 8 ? `<li>${txt('cards.moreErrors', { n: parsed.errors.length - 8 })}</li>` : ''}</ul>` : '');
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
    btns.appendChild(btn(txt('cards.load'), 'ghost', () => file.click()));
    btns.appendChild(btn(txt('cards.copy'), 'ghost', async () => {
      if (ta.value.trim() && ta.value !== TEMPLATE && !await ask({ title: txt('cards.copyTitle'), body: txt('cards.copyBody'), ok: txt('cards.copyOk') })) return;
      ta.value = cardToText(cardById('lantern-2026'));
      check();
    }));
    const save = btn(txt('cards.save'), 'big', async () => {
      if (!parsed || !parsed.card) return;
      if (parsed.errors.length && !await ask({ title: txt('cards.saveAnyway'), body: txt('cards.saveAnywayBody', { n: parsed.errors.length }), ok: txt('cards.saveOk') })) return;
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
