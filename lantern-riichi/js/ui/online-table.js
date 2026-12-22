// Online tables in the page (js/online.js): the Play with friends button, an invite link's
// ?join=ABCD, the notices over the table, and a friend's side of a game, where the host's
// game is drawn from a stand-in (js/net/view.js mirrorGame).

import * as W from '../wallet.js';
import { allCards, CARDS, cardById, setCustomCards } from '../american/card.js';
import { compileCard } from '../american/hands.js';
import { personaById } from '../bots.js';
import { createOnline } from '../online.js';
import { $, andList, btn, el, show } from './dom.js';
import { renderMenu } from './menu.js';
import { AM, FOCUS, human, onEvent, startGame } from './play.js';
import { ask, closeSheet, openSheet, sheetHead } from './sheets.js';
import { game, myAvatar, myName, readJSON, saveSettings, setGame, setSeats, settings, ui, writeJSON } from './state.js';
import { applyLooks } from './looks.js';
import { render } from './table.js';
import { setCnTiles } from './tile-els.js';
import { txt } from '../text.js';

// A small line over the table for online news ("Ann is back."), and a lasting one while the
// game waits on someone.
let noticeTimer = null;
function notice(text) {
  const n = $('#netNote');
  clearTimeout(noticeTimer);
  n.textContent = text;
  n.hidden = false;
  n.classList.remove('waiting');
  noticeTimer = setTimeout(() => { n.hidden = true; }, 4000);
}
function waiting(text) {
  const n = $('#netNote');
  clearTimeout(noticeTimer);
  n.hidden = !text;
  n.classList.toggle('waiting', !!text);
  if (text) n.textContent = text;
}

function resetTable() {
  Object.assign(ui, { held: null, seen: null, turn: null, react: null, selected: null, riichiMode: false, kanPick: false, reveal: false, pass: null, vote: null, courtesy: null, swapPick: false, fresh: null, amPin: null, lastDiscard: null, order: null, peek: null });
  FOCUS.reset();
  if (game && game.h) render();
}

const ONLINE = createOnline({
  $, el, btn, openSheet, sheetHead, settings, saveSettings, personaById, myName, myAvatar, readJSON, writeJSON, notice, waiting, ask, andList,
  renderMenu: () => renderMenu(),
  startHosted: (table) => startGame(null, { online: table }),
  enterGuest(g, seatList) {
    closeSheet();
    setGame(g);
    setSeats(seatList);
    g.opponents = seatList.slice(1).map((st) => st.persona);
    g.stake = W.stakeById('free');
    resetTable();
    document.body.classList.toggle('american', g.mode === 'american');
    document.body.classList.toggle('chinese', g.mode === 'chinese');
    setCnTiles(g.mode === 'chinese');
    applyLooks();
    show('game');
    render();
  },
  isCurrent: (g) => g === game,
  onEvent: (type, d, g) => onEvent(type, d, g),
  humanFor: (g) => (g.mode === 'american' ? AM.human : human),
  resetTable,
  leaveToMenu: () => { closeSheet(); setGame(null); renderMenu(); show('menu'); },
  // the host's card, which may be one they typed in: kept for this visit only, never saved
  useCard(g, card) {
    let c = cardById(card.id);
    if (c.id !== card.id || JSON.stringify(c.sections) !== JSON.stringify(card.sections)) {
      c = { ...card, id: `online-${card.id}` };
      setCustomCards(allCards().filter((x) => !CARDS.includes(x) && x.id !== c.id).concat(c));
    }
    g.card = c;
    g.cc = compileCard(c);
    g.cardId = g.localCardId = c.id;
  },
});

$('#friendsBtn').innerHTML = `${txt('online.friends')}<small>${txt('online.friends.sub')}</small>`;
$('#friendsBtn').onclick = () => ONLINE.playSheet();

// ?join=ABCD on the address (an invite link) opens the join sheet with the code filled in.
// Returns whether there was one.
export function joinFromLink() {
  const q = new URLSearchParams(location.search).get('join');
  if (!q) return false;
  const u = new URL(location.href);
  u.searchParams.delete('join');
  history.replaceState(null, '', u);
  ONLINE.joinSheet(q);
  return true;
}
