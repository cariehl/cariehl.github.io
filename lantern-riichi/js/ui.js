// The page: menu, table, result sheets, history and rules.

import { typeOf, isRed, counts, WIND_KANJI, WIND_NAMES, doraOf, tileLongName, tileName } from './tiles.js';
import { faceUrl, setTileStyle } from './tileart.js';
import { waitsOf, shanten } from './shanten.js';
import { scoreWin } from './score.js';
import { Game, roundName, RULES } from './game.js';
import { PERSONAS, AM_PERSONAS, personaById, botTurn, botReaction } from './bots.js';
import { loadHistory, addGame, makeRecord, stats, deleteGame, clearHistory, modeOf, setStarred, losesReplays, REPLAY_GAMES } from './history.js';
import * as W from './wallet.js';
import { amType, amTileName, amTileLongName, amSort } from './american/tiles.js';
import { AmericanGame } from './american/game.js';
import { createAmericanTable } from './american/table.js';
import { createFocus, LAYOUTS } from './focus.js';
import { arrangeHand, dragToArrange, arranging } from './hand-order.js';
import { morph, morphHTML, draft, commit, setText } from './morph.js';
import { setCustomCards, allCards, cardById } from './american/card.js';
import { loadCustomCards, saveCustomCards, parseCardText, cardToText, TEMPLATE } from './american/custom.js';
import { createRecorder } from './replay.js';
import { createReplayView } from './replay-view.js';
import { makeBackup, backupFileName, readBackup, restoreBackup, summarize, loadMeta, saveMeta, requestPersist, isPersisted } from './backup.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fmt = (n) => n.toLocaleString('en-US');
const signed = (n) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : '0');

// ---------------------------------------------------------------- settings & saves

const SETTINGS_KEY = 'lantern-riichi.settings.v1';
const SAVE_KEY = 'lantern-riichi.save.v1';
const settings = Object.assign(
  { mode: 'riichi', amCard: 'lantern-2026', opponents: ['mashi', 'fuku', 'kame'], length: 'south', stake: 'low', autoWin: false, noCalls: false, showWaits: true, tileStyle: 'classic', redTint: true, doraTint: true, speed: 'normal', focus: false, focusPress: 'both', autoSort: true, focusTab: 'hands', focusLayout: 'split', focusSort: 'likely', hudTab: 'table', discardHint: 'focus', amStrength: false, tournament: false },
  readJSON(SETTINGS_KEY) || {},
);
function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }
function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } }
// older saves kept corner labels as their own switch
if (settings.tileLabels && settings.tileStyle !== 'clear') settings.tileStyle = 'labels';
delete settings.tileLabels;
// focus mode always has the hand at the bottom now
delete settings.focusLow;
// Discard hints was a checkbox (on = always) before it had Never / Focus mode / Always
if (settings.discardHint === true) settings.discardHint = 'always';
if (!['never', 'focus', 'always'].includes(settings.discardHint)) settings.discardHint = 'focus';
// the List, Table and Dashboard focus layouts were replaced by Split and Waits
if (!['split', 'waits', 'matrix'].includes(settings.focusLayout)) settings.focusLayout = 'split';
// opponents are three seats now; older picks could leave fewer than three chosen
// riichi and American each keep their own three, from their own cast
for (const [key, cast, defs] of [['opponents', PERSONAS, ['mashi', 'fuku', 'kame']], ['amOpponents', AM_PERSONAS, ['dottie', 'hazel', 'pearl']]]) {
  const ids = new Set(cast.map((p) => p.id));
  const list = (Array.isArray(settings[key]) ? settings[key] : []).filter((id) => ids.has(id));
  for (const d of defs) if (list.length < 3) list.push(d);
  settings[key] = list.slice(0, 3);
}
// Discarding has no Auto any more: a phone or tablet starts on two taps, a computer on one
if (!['one', 'two', 'button'].includes(settings.tapMode)) settings.tapMode = matchMedia('(pointer: coarse)').matches ? 'two' : 'one';
if (!['double', 'hold', 'both'].includes(settings.focusPress)) settings.focusPress = 'both';
function saveSettings() { writeJSON(SETTINGS_KEY, settings); }
// Fast is what Normal used to be; each step slower is about 1.7× longer.
const SPEED = { slow: 1500, normal: 900, fast: 520 };

// ---------------------------------------------------------------- wallet & looks

const WALLET_KEY = 'lantern-riichi.wallet.v1';
const wallet = Object.assign(W.newWallet(), readJSON(WALLET_KEY) || {});
function saveWallet() { writeJSON(WALLET_KEY, wallet); }
const coins = (n) => `🪙 ${fmt(n)}`;

function applyLooks() {
  const root = document.documentElement;
  for (const kind of ['back', 'felt', 'face']) {
    const c = W.cosmeticById(wallet.equipped[kind]);
    if (c) for (const [k, v] of Object.entries(c.vars)) root.style.setProperty(k, v);
  }
  document.body.classList.toggle('labels', settings.tileStyle === 'labels');
  document.body.classList.toggle('red-tint', !!settings.redTint);
  document.body.classList.toggle('dora-tint', !!settings.doraTint);
  // on a wide desktop screen focus mode keeps the table and puts its panels either side (the HUD)
  const hud = !!settings.focus && matchMedia(HUD).matches;
  document.body.classList.toggle('focus', !!settings.focus && !hud);
  document.body.classList.toggle('hud', hud);
  setTileStyle(settings.tileStyle);
  syncSortBtn();
  placeFocusBtn();
  const focusHow = { double: 'Double-press', hold: 'Press and hold', both: 'Double-press or hold' }[settings.focusPress];
  $('#focusBtn').title = `Tap to show discard hints until you discard. ${focusHow} to turn focus mode on or off.`;
  $('#focusBtn').setAttribute('aria-label', `Discard hints. ${focusHow} for focus mode.`);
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
function placeDora(hand, r) {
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
// Your icon, in the background colour you picked (or the icon's own).
function myAvatar() {
  const c = W.cosmeticById(wallet.equipped.avatar) || W.cosmeticById('av-smile');
  return { ...c, color: settings.avatarColor || c.color };
}
const myName = () => settings.playerName || 'You';

// ---------------------------------------------------------------- tiles

// Dora tile types of the hand on the table, for the gold shading.
let doraTypes = new Set();

// Ids 136+ are American flowers and jokers; `am` also turns off red fives and dora shading.
const tType = (id) => (id >= 136 ? amType(id) : typeOf(id));
function tileEl(id, { back = false, side = false, cls = '', dora = true, am = false } = {}) {
  const face = !back && id !== null && id !== undefined;
  const red = face && !am && isRed(id);
  const isDora = face && !am && dora && doraTypes.has(typeOf(id));
  const e = el('div', 'tile' + (back ? ' back' : '') + (side ? ' side' : '') + (red ? ' red' : '') + (isDora ? ' dora' : '') + (cls ? ' ' + cls : ''));
  if (face) {
    const t = tType(id);
    const f = el('i');
    f.style.backgroundImage = faceUrl(t, red);
    e.appendChild(f);
    e.dataset.id = id;
    e.title = am ? amTileLongName(t) : tileLongName(t) + (red ? ' (red)' : '');
    const sfx = am ? 'cdb' : 'mps';
    const lbl = el('b', 'lbl s' + (t < 27 ? Math.floor(t / 9) : 3), t < 27 ? `${t % 9 + 1}<i class="sfx">${sfx[Math.floor(t / 9)]}</i>` : am ? amTileName(t) : tileName(t));
    e.appendChild(lbl);
  }
  return e;
}
const typeTile = (t, opts) => tileEl(t * 4 + 1, opts);

// rel: 0 = taken from me (closed), 1 = from the player to the right, 2 = across, 3 = left
function meldEl(m) {
  const box = el('div', 'meld');
  const tiles = m.tiles.slice().sort((a, b) => a - b);
  if (m.kind === 'ankan') {
    tiles.forEach((id, i) => box.appendChild(tileEl(id, { back: i === 0 || i === 3 })));
    return box;
  }
  let rest = tiles.filter((id) => id !== m.called && id !== m.added);
  const called = m.called ?? tiles[0];
  const sidePos = m.rel === 3 ? 0 : m.rel === 2 ? 1 : 2; // left, middle, right
  const order = rest.slice();
  if (m.kind === 'minkan') order.splice(m.rel === 2 ? 1 : sidePos === 2 ? 3 : 0, 0, called);
  else order.splice(Math.min(sidePos, order.length), 0, called);
  for (const id of order) {
    if (id === called) {
      if (m.kind === 'kakan') {
        const st = el('div', 'stack');
        st.appendChild(tileEl(m.added, { side: true }));
        st.appendChild(tileEl(called, { side: true }));
        box.appendChild(st);
      } else box.appendChild(tileEl(id, { side: true }));
    } else box.appendChild(tileEl(id));
  }
  return box;
}

// ---------------------------------------------------------------- state

let game = null;
let seats = null; // [{ name, emoji, color, persona, style }]
const ui = { turn: null, react: null, selected: null, hover: null, riichiMode: false, reveal: false, kanPick: false, peek: null, order: null };

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------- menu

const isAm = () => settings.mode === 'american';
// the opponents for the chosen game type, and that type's cast
const oppKey = () => (isAm() ? 'amOpponents' : 'opponents');
const myOpps = () => settings[oppKey()];
const cast = () => (isAm() ? AM_PERSONAS : PERSONAS);

function renderMenu() {
  const am = isAm();
  for (const b of document.querySelectorAll('#modeSeg button')) b.classList.toggle('on', b.dataset.v === settings.mode);
  const lens = am ? [['Short game', '4 hands'], ['Long game', '8 hands']] : [['East round', '4+ hands'], ['Half game', 'East + South']];
  document.querySelectorAll('#lengthSeg button').forEach((b, i) => { $('.len-name', b).textContent = lens[i][0]; $('.len-sub', b).textContent = lens[i][1]; });
  $('#cardBtn').hidden = !am;
  // one chip per seat; tapping a seat picks who sits there (the same bot may fill several)
  const row = $('#oppRow');
  row.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const p = personaById(myOpps()[i]);
    const b = el('button', 'opp-chip' + (p ? '' : ' empty'));
    b.innerHTML = p ? `<span class="av" style="--c:${p.color}">${p.emoji}</span><b>${p.name}</b><small>${p.style}</small>` : '<span class="av">+</span><b>Pick one</b>';
    b.setAttribute('aria-label', p ? `Seat ${i + 1}: ${p.name}. Change` : `Seat ${i + 1}: pick an opponent`);
    b.onclick = () => seatSheet(i);
    row.appendChild(b);
  }
  for (const b of document.querySelectorAll('#lengthSeg button')) b.classList.toggle('on', b.dataset.v === settings.length);
  $('#tourneyChk').checked = !!settings.tournament;
  $('#continueBtn').hidden = !readJSON(SAVE_KEY);
  const stakeBox = $('#stakeSeg');
  stakeBox.innerHTML = '';
  for (const st of W.STAKES) {
    const b = el('button', st.id === settings.stake ? 'on' : '', `${st.name.replace(' stakes', '')}<small>${st.buyIn ? coins(st.buyIn) : 'Free'}</small>`);
    if (!W.canAfford(wallet, st)) b.classList.add('short');
    b.onclick = () => { settings.stake = st.id; saveSettings(); renderMenu(); };
    stakeBox.appendChild(b);
  }
  const stake = W.stakeById(settings.stake);
  $('#stakeNote').textContent = !stake.buyIn ? 'No coins are at stake in a friendly game.'
    : settings.tournament ? `It costs ${coins(stake.buyIn)} to enter, and the winner gets ${coins(W.tournamentPrizes(stake)[0])}.`
      : `It costs ${coins(stake.buyIn)} to sit down, and every point is worth ${coins(stake.rate)}.`;
  const ok = myOpps().length === 3 && W.canAfford(wallet, stake);
  $('#startBtn').disabled = !ok;
  $('#startBtn').style.opacity = ok ? 1 : 0.5;
  $('#startBtn').innerHTML = myOpps().length !== 3 ? 'Pick three opponents' : `Sit down<small>${stake.buyIn ? `Buy in ${coins(stake.buyIn)}` : 'Friendly game'}</small>`;
  $('#walletCoins').textContent = coins(wallet.coins);
  $('#walletDebt').textContent = wallet.debt ? `You owe: ${coins(wallet.debt)}` : 'No debt';
  $('#walletDebt').classList.toggle('neg', wallet.debt > 0);
  $('#shortNote').hidden = W.canAfford(wallet, stake);
  $('#shortNote').textContent = W.canBorrow(wallet) ? `You need ${coins(stake.buyIn - wallet.coins)} more for this table. Visit the bank for a loan, or pick a smaller table.` : 'The bank won\'t lend you more. Pick a smaller table, play a friendly game, or visit the bank.';
  const av = myAvatar();
  $('#playerName').textContent = myName();
  $('#walletAv').textContent = av.emoji;
  $('#walletAv').style.setProperty('--c', av.color);
}

// Pick who sits in one seat, with each opponent's description. The same opponent may sit in
// more than one seat.
function seatSheet(seat) {
  return openSheet((card, done) => {
    const close = () => { done(); renderMenu(); };
    sheetHead(card, ['Seat on your right', 'Seat across from you', 'Seat on your left'][seat], { close });
    card.appendChild(el('p', 'sub', 'Pick who sits here. Each character has their own personality and playstyle. The same character can sit in multiple seats.'));
    const grid = el('div', 'persona-grid');
    for (const p of cast()) {
      const b = el('button', 'persona' + (myOpps()[seat] === p.id ? ' on' : ''));
      const elsewhere = myOpps().filter((x, i) => i !== seat && x === p.id).length;
      b.innerHTML = `<span class="av" style="--c:${p.color}">${p.emoji}</span><b>${p.name}</b><span class="style">${p.style}${elsewhere ? ' (also in another seat)' : ''}</span><p>${isAm() ? p.amBlurb : p.blurb}</p>`;
      b.onclick = () => { myOpps()[seat] = p.id; saveSettings(); close(); };
      grid.appendChild(b);
    }
    card.appendChild(grid);
  });
}

// Three different opponents at random.
function randomOpponents() {
  settings[oppKey()] = cast().map((p) => p.id).sort(() => Math.random() - 0.5).slice(0, 3);
  saveSettings();
  renderMenu();
}

// What tournament mode pays, from the numbers the wallet settles with.
function tournamentInfo() {
  const T = W.TOURNAMENT;
  const par = fmt(RULES.returnPoints);
  const rows = W.STAKES.filter((st) => st.buyIn).map((st) => `<tr><td>${st.name.replace(' stakes', '')}</td>${W.tournamentPrizes(st).map((v) => `<td class="num">${fmt(v)}</td>`).join('')}<td class="num">${fmt(st.rate * T.bonusRate)}</td></tr>`).join('');
  return openSheet((card, done) => {
    sheetHead(card, 'Tournament', { close: () => done() });
    card.appendChild(el('div', 'info-body', `
      <p>In a tournament, what matters is where you finish, not how many points you end up with. Everyone pays the table's usual buy-in, and all four buy-ins go into one pot.</p>
      <p>Players who tie split the prizes for the places they share.</p>
      <p>If you finish in 1st place, you get a bonus for every 1,000 points over ${par} in riichi, or for every point in American.</p>
      <h3 class="shop-h">What each table pays</h3>
      <table class="info-table"><thead><tr><th>Table</th><th>1st</th><th>2nd</th><th>3rd</th><th>4th</th><th>Bonus</th></tr></thead><tbody>${rows}</tbody></table>`));
    const btns = el('div', 'sheet-btns');
    btns.appendChild(btn('Got it', '', () => done()));
    card.appendChild(btns);
  });
}

$('#oppRandom').onclick = () => randomOpponents();
$('#tourneyInfo').onclick = (e) => { e.preventDefault(); e.stopPropagation(); tournamentInfo(); };
for (const b of document.querySelectorAll('#modeSeg button')) b.onclick = () => { settings.mode = b.dataset.v; saveSettings(); renderMenu(); };
$('#cardBtn').onclick = () => cardsSheet();
$('#exitBtn').onclick = () => leaveTable();
// Sort (on by default) keeps your hand sorted; dragging a tile to a new place turns it off.
$('#sortBtn').onclick = () => { settings.autoSort = settings.autoSort === false; ui.order = null; saveSettings(); syncSortBtn(); if (game) render(); };
function syncSortBtn() {
  const on = settings.autoSort !== false;
  const b = $('#sortBtn');
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
  b.title = on ? 'Sorting is on, so your hand stays in order. Drag a tile to arrange the hand yourself.' : 'Sorting is off, so your tiles stay where you put them. Tap to sort your hand.';
}
dragToArrange($('#hand'), (order) => {
  if (!game || !game.h) return;
  settings.autoSort = false;
  ui.order = order;
  saveSettings();
  syncSortBtn();
  render();
});
focusButton($('#focusBtn'), () => {
  // a tap shows the discard hints until your next discard, when they aren't showing already
  if (!game || game.mode === 'american' || !game.h || FOCUS.hintShown()) return;
  ui.peek = true;
  render();
}, () => setFocus(!settings.focus));

// The ◎ button: a tap peeks at the discard hints, a double press and/or a press and hold
// (the Focus button setting; a right click with a mouse) flips focus mode. The hold fires while
// the finger is still down; the screen then changes under it, so the lift that follows is
// swallowed wherever it lands (it would pick up the hand tile now under the finger). With
// double press on, a tap waits a moment to see whether a second one follows.
function focusButton(b, onTap, onFocus, holdMs = 450, dblMs = 280) {
  let timer = null, tapTimer = null, held = false, x = 0, y = 0;
  const hold = () => settings.focusPress !== 'double';
  const dbl = () => settings.focusPress !== 'hold';
  const cancel = () => { clearTimeout(timer); timer = null; b.classList.remove('holding'); };
  b.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    held = false; x = e.clientX; y = e.clientY;
    if (!hold()) return;
    b.classList.add('holding');
    timer = setTimeout(() => {
      timer = null; held = true;
      b.classList.remove('holding');
      clearTimeout(tapTimer); tapTimer = null;
      if (navigator.vibrate) navigator.vibrate(15);
      swallowLift();
      onFocus();
    }, holdMs);
  });
  b.addEventListener('pointermove', (e) => { if (timer && Math.hypot(e.clientX - x, e.clientY - y) > 12) cancel(); });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, cancel);
  b.addEventListener('click', (e) => {
    if (held) { held = false; e.preventDefault(); return; }
    if (!dbl()) return onTap();
    if (tapTimer) { clearTimeout(tapTimer); tapTimer = null; return onFocus(); }
    tapTimer = setTimeout(() => { tapTimer = null; onTap(); }, dblMs);
  });
  b.addEventListener('dblclick', (e) => e.preventDefault());
  // a long press on touch opens the context menu on Android; a right click is the desktop hold
  b.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (held || timer) return;
    if (e.pointerType === 'mouse' || !e.pointerType) onFocus();
  });
}

// Eat the pointerup and click of the finger that's still down, wherever they land.
function swallowLift() {
  const eat = (e) => { e.stopPropagation(); e.preventDefault(); };
  const opts = { capture: true };
  let t = null;
  const off = () => { clearTimeout(t); removeEventListener('pointerup', up, opts); removeEventListener('click', eat, opts); removeEventListener('touchend', eat, opts); };
  // the click follows the pointerup; give it a moment, then stop eating
  const up = (e) => { eat(e); clearTimeout(t); t = setTimeout(off, 350); };
  addEventListener('pointerup', up, opts);
  addEventListener('click', eat, opts);
  addEventListener('touchend', eat, opts);
  t = setTimeout(off, 10000);
}

// ---------------------------------------------------------------- cards

// Cards you typed in live in this browser only (js/american/custom.js).
let customCards = loadCustomCards();
setCustomCards(customCards);
function storeCustomCards() { saveCustomCards(customCards); setCustomCards(customCards); }

function cardsSheet() {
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

const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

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
for (const b of document.querySelectorAll('#lengthSeg button')) b.onclick = () => { settings.length = b.dataset.v; saveSettings(); renderMenu(); };
$('#tourneyChk').onchange = (e) => { settings.tournament = e.target.checked; saveSettings(); renderMenu(); };
$('#startBtn').onclick = async () => {
  if (myOpps().length !== 3) return;
  if (!await confirmOverwrite()) return;
  startGame(null);
};

// A new game takes the place of the saved one, and the saved game's buy-in is lost: ask first.
function confirmOverwrite() {
  const save = readJSON(SAVE_KEY);
  if (!save) return Promise.resolve(true);
  const buyIn = W.stakeById(save.stake || 'free').buyIn;
  return ask(buyIn
    ? { title: 'Warning!', body: `You have a game in progress. Starting a new game will <b>cancel</b> your in-progress game, and you will lose your buy-in of ${coins(buyIn)}.`, ok: `Forfeit ${coins(buyIn)}`, cancel: 'Go back', danger: true }
    : { title: 'Warning!', body: 'You have a game in progress. Starting a new game will <b>cancel</b> it.', ok: 'Start new game', cancel: 'Go back', danger: true });
}
$('#continueBtn').onclick = () => { const s = readJSON(SAVE_KEY); if (s) startGame(s); };
$('#historyBtn').onclick = () => { histMode = settings.mode; renderHistory(); show('history'); };
$('#historyBack').onclick = () => { renderMenu(); show('menu'); };
$('#rulesBtn').onclick = () => { renderRules(); show('rules'); };
$('#rulesBack').onclick = () => show('menu');
$('#bankBtn').onclick = () => bankSheet();
$('#walletAv').onclick = () => profileSheet();
$('#playerName').onclick = () => profileSheet();

const AV_COLORS = ['#5d7f74', '#3f8f6b', '#4a6fa5', '#2f8a8a', '#7a6bb0', '#a85d7a', '#c4553a', '#d9822b', '#c98b3f', '#8a6a4a', '#56606a', '#b23a48'];

// Your name, icon and its background. The first time (no name yet) it is a welcome that
// can't be closed without a name.
function profileSheet() {
  const first = !settings.playerName;
  let name = settings.playerName || '';
  let icon = wallet.equipped.avatar;
  let color = settings.avatarColor || null;
  return openSheet((card, done) => {
    const save = () => {
      name = name.trim().slice(0, 16);
      if (!name) return;
      settings.playerName = name;
      settings.avatarColor = color;
      W.equip(wallet, icon);
      saveSettings();
      saveWallet();
      done();
      renderMenu();
    };
    sheetHead(card, first ? 'Welcome!' : 'Your profile', first ? {} : { close: () => { done(); renderMenu(); } });
    if (first) card.appendChild(el('p', 'sub', 'What should we call you? Pick a name and an icon. You can change them any time by tapping your icon on the menu.'));
    const top = el('div', 'profile-top');
    const prev = el('span', 'av');
    top.appendChild(prev);
    const lab = el('label', '', 'Name');
    const input = el('input');
    Object.assign(input, { type: 'text', maxLength: 16, value: name, placeholder: 'Your name', autocomplete: 'nickname', enterKeyHint: 'done' });
    lab.appendChild(input);
    top.appendChild(lab);
    card.appendChild(top);
    card.appendChild(el('h3', 'shop-h', 'Icon'));
    const grid = el('div', 'icon-grid');
    card.appendChild(grid);
    card.appendChild(el('h3', 'shop-h', 'Background'));
    const sw = el('div', 'swatches');
    card.appendChild(sw);
    const locked = W.COSMETICS.filter((c) => c.kind === 'avatar' && !W.owns(wallet, c.id)).length;
    if (locked) card.appendChild(el('p', 'profile-more', `${locked} more icon${locked === 1 ? '' : 's'} in Customize.`));
    const btns = el('div', 'sheet-btns');
    const ok = btn(first ? 'Let’s play' : 'Save', '', save);
    btns.appendChild(ok);
    card.appendChild(btns);
    const draw = () => {
      const c = W.cosmeticById(icon) || W.cosmeticById('av-smile');
      prev.textContent = c.emoji;
      prev.style.setProperty('--c', color || c.color);
      grid.innerHTML = '';
      for (const a of W.COSMETICS.filter((x) => x.kind === 'avatar' && W.owns(wallet, x.id))) {
        const b = el('button', a.id === icon ? 'on' : '', a.emoji);
        b.setAttribute('aria-label', a.name);
        b.onclick = () => { icon = a.id; draw(); };
        grid.appendChild(b);
      }
      sw.innerHTML = '';
      for (const col of AV_COLORS) {
        const b = el('button', (color || c.color) === col ? 'on' : '');
        b.style.setProperty('--c', col);
        b.setAttribute('aria-label', `Background ${col}`);
        b.onclick = () => { color = col; draw(); };
        sw.appendChild(b);
      }
      ok.disabled = !name.trim();
      ok.style.opacity = ok.disabled ? 0.5 : 1;
    };
    input.oninput = () => { name = input.value; draw(); };
    input.onkeydown = (e) => { if (e.key === 'Enter') save(); };
    draw();
    if (first) setTimeout(() => input.focus(), 300);
  });
}
$('#shopBtn').onclick = () => shopSheet();
$('#settingsBtn').onclick = () => settingsSheet(false);

function bankSheet() {
  return openSheet((card, done) => {
    const draw = () => {
      card.innerHTML = '';
      sheetHead(card, 'The bank', { close: () => { done(); renderMenu(); } });
			card.appendChild(el('p', 'sub', `The bank can grant you loans for ${coins(W.LOAN.amount)} each, but you'll have to pay them back with ${Math.round(W.LOAN.interest * 100)}% interest.`));
			card.appendChild(el('p', 'sub', `You can have up to four loans at a time (up to ${coins(W.LOAN.maxBorrow)}). While you have a loan, half of all your winnings will go to the bank until it's paid off.`))
      const grid = el('div', 'stat-grid');
      grid.appendChild(el('div', 'stat', `<b>${coins(wallet.coins)}</b><small>coins</small>`));
      grid.appendChild(el('div', 'stat', `<b class="${wallet.debt ? 'neg' : ''}">${coins(wallet.debt)}</b><small>owed</small>`));
      grid.appendChild(el('div', 'stat', `<b>${coins(W.LOAN.maxBorrow - W.onLoan(wallet))}</b><small>left to borrow</small>`));
      card.appendChild(grid);
      const btns = el('div', 'sheet-btns');
      const next = W.nextLoan(wallet);
      const b1 = btn(`Borrow ${coins(next || W.LOAN.amount)}`, '', () => { W.borrow(wallet); saveWallet(); draw(); });
      b1.disabled = !next;
      if (b1.disabled) b1.style.opacity = 0.5;
      btns.appendChild(b1);
      const amt = Math.min(wallet.debt, wallet.coins);
      const b2 = btn(amt ? `Repay ${coins(amt)}` : 'Repay', 'ghost', () => { W.repay(wallet, amt); saveWallet(); draw(); });
      b2.disabled = !amt;
      if (!amt) b2.style.opacity = 0.5;
      btns.appendChild(b2);
      card.appendChild(btns);
      card.appendChild(el('h3', 'shop-h', ''));
      const bk = el('div', 'bankrupt');
      bk.appendChild(btn('Declare bankruptcy', 'danger', async () => {
        const lost = wallet.owned.filter((id) => W.cosmeticById(id)?.price > 0).length;
        const ok = await ask({
          title: 'Go bankrupt?',
          body: `Your debt of ${coins(wallet.debt)} will be cleared, and you will start over with ${coins(W.START_COINS)}. <b>You will lose ${lost ? `all ${lost} cosmetic${lost === 1 ? '' : 's'} you have bought` : 'any cosmetics you have bought'}</b>. This can’t be undone.`,
          ok: 'Go bankrupt',
          danger: true,
        });
        if (!ok) return;
        W.goBankrupt(wallet);
        saveWallet();
        applyLooks();
        draw();
			}));
			bk.appendChild(el('p', 'sub', `Going bankrupt will wipe your debt. You will start over with ${coins(W.START_COINS)}, <b>but the bank will take every cosmetic you have bought</b>.`));
      card.appendChild(bk);
    };
    draw();
  });
}

function shopSheet() {
  return openSheet((card, done) => {
    const draw = () => {
      const scroll = card.scrollTop;
      card.innerHTML = '';
      sheetHead(card, 'Customize', { close: () => { done(); renderMenu(); } });
      card.appendChild(el('p', 'sub', `You can spend your ${coins(wallet.coins)} here to buy cosmetics. Select any owned cosmetic to equip it.`));
      for (const [kind, label] of W.KINDS) {
        card.appendChild(el('h3', 'shop-h', label));
        const grid = el('div', 'shop-grid');
        for (const c of W.COSMETICS.filter((x) => x.kind === kind)) {
          const owned = W.owns(wallet, c.id);
          const on = wallet.equipped[kind] === c.id;
          const short = !owned && wallet.coins < c.price;
          const b = el('button', 'shop-item' + (owned ? '' : ' locked') + (on ? ' on' : '') + (short ? ' short' : ''));
          b.appendChild(previewEl(c));
          b.appendChild(el('span', 'nm', c.name));
          b.appendChild(el('span', 'fl', short ? 'Too expensive!' : c.flavor));
          b.appendChild(el('span', 'pr', on ? 'In use' : owned ? 'Owned' : coins(c.price)));
          b.onclick = () => {
            if (owned) W.equip(wallet, c.id);
            else if (wallet.coins >= c.price) {
              ask({ title: `Buy ${c.name}?`, body: `It costs ${coins(c.price)}. You have ${coins(wallet.coins)}.`, ok: 'Buy' }).then((yes) => {
                if (!yes) return;
                W.buy(wallet, c.id);
                saveWallet();
                applyLooks();
                draw();
              });
              return;
            } else return;
            saveWallet();
            applyLooks();
            draw();
          };
          grid.appendChild(b);
        }
        card.appendChild(grid);
      }
      card.scrollTop = scroll;
    };
    draw();
  });
}

function previewEl(c) {
  const box = el('span', 'pv');
  if (c.kind === 'avatar') {
    const a = el('span', 'av', c.emoji);
    a.style.setProperty('--c', c.color);
    box.appendChild(a);
    return box;
  }
  if (c.kind === 'felt') {
    box.classList.add('felt');
    box.style.background = `radial-gradient(circle at 50% 40%, ${c.vars['--felt']}, ${c.vars['--felt-2']})`;
    return box;
  }
  const t = c.kind === 'back' ? tileEl(null, { back: true }) : tileEl(32 * 4 + 1);
  for (const [k, v] of Object.entries(c.vars)) t.style.setProperty(k, v);
  box.appendChild(t);
  return box;
}

// ---------------------------------------------------------------- agents

const human = {
  decideTurn(g, seat, opts) {
    const p = g.h.players[seat];
    if (opts.canTsumo && settings.autoWin) return { type: 'tsumo' };
    if (p.riichi && !opts.canTsumo && !opts.ankan.length) return sleep(380).then(() => ({ type: 'discard', tile: opts.drawn }));
    return new Promise((resolve) => {
      ui.turn = { opts, resolve: (a) => { ui.turn = null; ui.selected = null; ui.riichiMode = false; ui.kanPick = false; resolve(a); } };
      render();
    });
  },
  decideReaction(g, seat, tile, from, opts) {
    if (opts.ron && settings.autoWin) return { type: 'ron' };
    if (!opts.ron && settings.noCalls) return { type: 'pass' };
    return new Promise((resolve) => {
      ui.react = { tile, from, opts, resolve: (a) => { ui.react = null; render(); resolve(a); } };
      render();
    });
  },
};

// the pause menu holds the bots until it closes
let pauseGate = null;
const waitUnpaused = () => pauseGate?.promise;

function botAgent(persona) {
  return {
    async decideTurn(g, seat, opts) {
      await sleep(SPEED[settings.speed] || SPEED.normal);
      await waitUnpaused();
      return botTurn(g, seat, opts, persona);
    },
    decideReaction(g, seat, tile, from, opts) {
      return botReaction(g, seat, tile, from, opts, persona);
    },
  };
}

// The American table (js/american/table.js), given what it needs from this page.
const AM = createAmericanTable({
  $, el, btn, sleep, fmt, signed, tileEl, openSheet, sheetHead, callout, settings, ui,
  game: () => game,
  seats: () => seats,
  speed: () => SPEED[settings.speed] || SPEED.normal,
  waitUnpaused: () => waitUnpaused(),
  discardStyle: () => discardStyle(),
  render: () => render(),
  renderFocus: () => FOCUS.render(),
  updateMatches: () => updateMatches(),
  deltasEl: (dl, sc) => deltasEl(dl, sc),
  helperPersona: () => personaById('kuma'),
  // hold the bots while a sheet (the card) is open over the table; returns the release
  pauseFor: () => {
    if (pauseGate) return null;
    let release;
    pauseGate = { promise: new Promise((r) => { release = r; }) };
    return () => { pauseGate = null; release(); };
  },
});

// Focus mode (js/focus.js): a big hand and a panel in place of the table.
// Replays open from the history page and go back to it where you left it.
let histScroll = 0;
const REPLAY = createReplayView({
  $, el, tileEl, meldEl, exposureEl: (e) => AM.exposureEl(e), show, roundName, signed, fmt, amSort,
  tileName: (id, am) => (am ? amTileLongName(amType(id)) : tileLongName(typeOf(id))),
  onBack: () => { show('history'); window.scrollTo(0, histScroll); },
});
function openReplay(g, i) {
  histScroll = window.scrollY;
  REPLAY.open(g, i);
}

const FOCUS = createFocus({
  $, el, settings, ui, saveSettings, typeTile,
  game: () => game,
  seats: () => seats,
  render: () => render(),
  visibleRemaining: (s, h) => visibleRemaining(s, h),
  amHands: (box) => AM.focusHands(box),
  info: () => (game.mode === 'american' ? AM.focusInfo() : riichiFocusInfo()),
});

function riichiFocusInfo() {
  const g = game, H = g.h;
  return {
    rows: [['Man', [0, 1, 2, 3, 4, 5, 6, 7, 8]], ['Pin', [9, 10, 11, 12, 13, 14, 15, 16, 17]], ['Sou', [18, 19, 20, 21, 22, 23, 24, 25, 26]], ['Honors', [27, 28, 29, 30, 31, 32, 33]]],
    unseen: visibleRemaining(0, H.players[0].hand),
    wall: H.wall.length,
    typeTile,
    tile: tileEl,
    exposures: (s) => H.players[s].melds.map(meldEl),
    discards: (s) => H.players[s].discards,
    seatLine: (s) => {
      const p = H.players[s], w = g.seatWind(s);
      return `${p.riichi ? '<span class="riichi-tag">Riichi</span>' : ''}${WIND_NAMES[w]}${w === 0 ? ' · dealer' : ''} · ${fmt(g.scores[s])}`;
    },
  };
}

function setFocus(on) {
  settings.focus = on;
  saveSettings();
  applyLooks();
  if (game) render();
}

// One line in focus mode's log for each thing that happens at the table.
let lastCaller = null;
function logEvent(type, d, g) {
  const names = seats.map((s) => s.name);
  const am = g.mode === 'american';
  const tn = (id) => (am ? amTileLongName(amType(id)) : tileLongName(typeOf(id)));
  const tt = (t) => (am ? amTileLongName(t) : tileLongName(t));
  const say = (x) => { FOCUS.note(x); };
  switch (type) {
    case 'handStart': FOCUS.reset(); ui.peek = null; ui.order = null; lastCaller = null; say(am ? g.handName() : roundName(g.round)); break;
    case 'charleston': say(`Everyone passed tiles to the ${{ 1: 'right', 2: 'across', 3: 'left' }[d.dir].replace('across', 'player across')}.`); break;
    case 'courtesy': say(`You passed ${d.counts[0] === 1 ? '1 tile' : `${d.counts[0]} tiles`} across in the courtesy pass.`); break;
    case 'discard':
      // "Rin called 5 Bam from Kuma (pung), discarded Flower" reads as one move
      // a peek at the discard hints lasts until your discard
      if (d.seat === 0) ui.peek = null;
      if (lastCaller === d.seat) FOCUS.amend(`, discarded ${tn(d.tile)}`);
      else say(`${names[d.seat]} discarded ${tn(d.tile)}${d.riichi ? ' and declared riichi' : ''}`);
      lastCaller = null;
      break;
    case 'call': {
      lastCaller = d.seat;
      const what = am ? { 3: 'pung', 4: 'kong', 5: 'quint', 6: 'sextet' }[d.exposure.n] : { pon: 'pon', chi: 'chi', minkan: 'kan' }[d.type];
      const t = am ? d.exposure.t : typeOf(d.meld.called ?? d.meld.tiles[0]);
      say(`${names[d.seat]} called ${what} on ${tt(t)} from ${names[d.from]}`);
      break;
    }
    case 'swap': say(`${names[d.seat]} swapped for a joker in ${d.owner === d.seat ? 'their own' : `${names[d.owner]}’s`} exposure`); break;
    case 'kan': say(`${names[d.seat]} declared a kan`); break;
    case 'handEnd': say(d.kind === 'mahjong' ? `${names[d.wins[0].seat]} made Mahjong!` : d.kind === 'ron' || d.kind === 'tsumo' ? `${d.wins.map((w) => names[w.seat]).join(' and ')} won by ${d.kind}.` : 'The hand ended in a draw.'); break;
  }
}

// ---------------------------------------------------------------- game flow

async function startGame(save) {
  const opp = save ? save.opponents : myOpps().slice();
  const personas = opp.map(personaById);
  const stake = W.stakeById(save ? save.stake || 'free' : settings.stake);
  if (!save) {
    if (!W.payBuyIn(wallet, stake)) { renderMenu(); return; }
    saveWallet();
  }
  const av = myAvatar();
  // seat 0 is "You" in the game's own messages; tag is the name on your card at the table
  seats = [{ name: 'You', tag: myName(), emoji: av.emoji, color: av.color, persona: null, style: 'You' }].concat(
    // the same opponent in two seats: number the repeats so the table can tell them apart
    personas.map((p, i) => {
      const dup = personas.filter((q) => q.id === p.id).length > 1;
      const nth = personas.slice(0, i + 1).filter((q) => q.id === p.id).length;
      return { name: dup ? `${p.name} ${nth}` : p.name, emoji: p.emoji, color: p.color, persona: p.id, style: p.style };
    }),
  );
  const american = save ? save.state.mode === 'american' : isAm();
  const length = save ? save.state.length : settings.length;
  const seed = (Math.random() * 2 ** 31) | 0;
  const resume = save ? save.state : null;
  if (american) {
    const agents = [AM.human, ...personas.map(AM.botAgent)];
    game = new AmericanGame({ agents, length, seed, hooks: { event: onEvent }, resume, cardId: settings.amCard });
  } else {
    const agents = [human, ...personas.map(botAgent)];
    game = new Game({ agents, length, seed, hooks: { event: onEvent }, resume });
  }
  game.opponents = opp;
  game.stake = stake;
  game.tournament = save ? !!save.tournament : !!settings.tournament;
  game.recorder = createRecorder(save && save.replays ? save.replays : []);
  Object.assign(ui, { turn: null, react: null, selected: null, riichiMode: false, reveal: false, pass: null, vote: null, courtesy: null, swapPick: false, fresh: null, amPin: null, lastDiscard: null });
  FOCUS.reset();
  document.body.classList.toggle('american', american);
  show('game');
  const g = game;
  try {
    await g.run();
  } catch (e) {
    if (e && e.message === 'quit') return;
    console.error(e);
    alert('Something went wrong: ' + e.message);
  }
}

class Quit extends Error { constructor() { super('quit'); } }

async function onEvent(type, d, g) {
  if (g !== game) throw new Quit(); // the player left this game
  await waitUnpaused();
  if (g !== game) throw new Quit();
  g.recorder.event(type, d, g);
  logEvent(type, d, g);
  if (g.mode === 'american') {
    if (type === 'handStart') writeJSON(SAVE_KEY, { state: g.handStartSnapshot, opponents: g.opponents, stake: g.stake.id, tournament: g.tournament, replays: g.recorder.replays });
    if (type === 'gameEnd') await finishGame(d, g);
    else await AM.onEvent(type, d, g);
    if (g !== game) throw new Quit();
    return;
  }
  switch (type) {
    case 'handStart':
      ui.reveal = false;
      ui.lastDiscard = null;
      writeJSON(SAVE_KEY, { state: g.handStartSnapshot, opponents: g.opponents, stake: g.stake.id, tournament: g.tournament, replays: g.recorder.replays });
      render();
      await callout(`${roundName(g.round)}${g.honba ? ` · ${g.honba} honba` : ''}`, null, 1000);
      break;
    case 'draw':
      ui.lastDiscard = null; // the discard can no longer be called
      render();
      break;
    case 'discard':
      ui.lastDiscard = d.seat;
      render(true);
      if (d.riichi) await callout('Riichi', d.seat, 750);
      break;
    case 'call':
      ui.lastDiscard = null;
      render();
      await callout({ pon: 'Pon', chi: 'Chi', minkan: 'Kan' }[d.type], d.seat, 650);
      break;
    case 'kan':
      render();
      await callout('Kan', d.seat, 650);
      break;
    case 'riichi':
    case 'dora':
      render();
      break;
    case 'handEnd':
      ui.reveal = true;
      render();
      if (d.kind === 'ron' || d.kind === 'tsumo') {
        for (const w of d.wins) await callout(d.kind === 'ron' ? 'Ron' : 'Tsumo', w.seat, 800);
      } else await sleep(600);
      await handSheet(d, g);
      break;
    case 'gameEnd':
      await finishGame(d, g);
      break;
  }
  if (g !== game) throw new Quit();
}

async function finishGame(d, g) {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
  const me = d.final.find((f) => f.seat === 0);
  // tournaments pay by place, plus a bonus for each point above par (js/wallet.js)
  const money = g.tournament
    ? W.settleTournament(wallet, g.stake, d.final, 0, g.mode === 'american' ? me.points : (me.score - RULES.returnPoints) / 1000)
    : W.settleGame(wallet, g.stake, me.points);
  saveWallet();
  const rec = makeRecord(g, seats, g.recorder.replays);
  rec.money = money;
  addGame(rec);
  // a finished game is worth keeping: ask the browser not to clear this site's data
  if (!dataKept) requestPersist().then((v) => { dataKept = v; });
  await endSheet(d, g, money);
}

async function callout(text, seat, ms) {
  const c = $('#callout');
  c.className = seat === null || seat === undefined ? '' : `at-${seat}`;
  c.textContent = text;
  c.hidden = false;
  c.style.animation = 'none';
  void c.offsetWidth;
  c.style.animation = '';
  await sleep(ms);
  c.hidden = true;
}

// ---------------------------------------------------------------- table rendering

// Corner labels and Clear tiles read in letters, so the seat winds do too.
const latinWinds = () => settings.tileStyle === 'labels' || settings.tileStyle === 'clear';

// Opponents' cards are hidden at the table; tapping its centre shows them for 10 seconds.
let oppsTimer = null;
function showOpps(on) {
  clearTimeout(oppsTimer);
  document.body.classList.toggle('show-opps', on);
  if (on) oppsTimer = setTimeout(() => showOpps(false), 10000);
}
$('#center').addEventListener('click', () => showOpps(!document.body.classList.contains('show-opps')));
$('#center').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#center').click(); } });
$('#opps').addEventListener('click', () => showOpps(false));
$('#cardFab').onclick = () => AM.cardSheet();

function render(fresh = false) {
  if (!game || !game.h) return;
  if (game.mode === 'american') return AM.render(fresh);
  const g = game, H = g.h;
  // Each part is built afresh and morphed onto the page (js/morph.js): only what changed is touched.
  setText($('.bar-dora small'), 'Dora');
  setText($('#roundName'), roundName(g.round));
  setText($('#roundSub'), `${g.honba} honba · ${g.sticks} riichi`);
  setText($('#wallLeft'), H.wall.length);
  setText($('#centerRound'), roundName(g.round));
  setText($('#centerWall'), `${H.wall.length} left`);
  setText($('#centerCount'), `${g.honba} honba · ${g.sticks} riichi`);
  doraTypes = new Set(H.doraInd.slice(0, H.doraShown).map((id) => doraOf(typeOf(id))));
  for (const row of [$('#doraRow'), $('#tableDoraRow')]) {
    morph(row, (dr) => { for (let i = 0; i < 5; i++) dr.appendChild(i < H.doraShown ? tileEl(H.doraInd[i], { dora: false }) : tileEl(null, { back: true })); });
  }
  placeDora($('#hand'), $('#hand').getBoundingClientRect());

  const turnSeat = currentTurnSeat();
  for (let s = 0; s < 4; s++) {
    const p = H.players[s];
    const layer = $(`.layer[data-rel="${s}"]`);
    morph($('.river', layer), (river) => p.discards.forEach((d, i) => {
      const side = i === p.riichiIndex;
      const cls = (d.called ? 'called' : '') + (ui.lastDiscard === s && i === p.discards.length - 1 ? ' last' + (fresh ? ' fresh' : '') : '');
      river.appendChild(tileEl(d.id, { side, cls }));
    }));
    $('.stick', layer).classList.toggle('on', p.riichi);
    morph($('.melds', layer), (melds) => { for (const m of p.melds.slice().reverse()) melds.appendChild(meldEl(m)); });
    const info = $('.seatinfo', layer);
    const wind = g.seatWind(s);
    morphHTML(info, `<span class="wind${wind === 0 ? ' dealer' : ''}${latinWinds() ? ' am' : ''}">${latinWinds() ? 'ESWN'[wind] : WIND_KANJI[wind]}</span><b>${fmt(g.scores[s])}</b>`);
    info.classList.toggle('turn', turnSeat === s);
    const plate = $(`.plate[data-rel="${s}"]`);
    if (plate) {
      const st = seats[s];
      morphHTML(plate, `<span class="av" style="--c:${st.color}">${st.emoji}</span><span class="who"><b>${esc(st.tag || st.name)}</b><small>${p.riichi ? '<span class="riichi-tag">Riichi</span>' : ''}${WIND_NAMES[wind]}${wind === 0 ? ' · dealer' : ''}</small>${s ? `<small>${st.style}</small>` : ''}</span><span class="dir">${['you', 'right', 'across', 'left'][s]}</span>`);
      plate.classList.toggle('turn', turnSeat === s);
    }
  }
  renderHand();
  renderActions();
  renderWaits();
  $('#dock').classList.toggle('acting', !!$('#actions').childElementCount);
  updateMatches();
  FOCUS.render();
}

// Highlight tiles on the table (discards and open melds) that match the tile picked in hand.
function updateMatches() {
  const pick = ui.selected ?? ui.hover;
  const t = pick === null || pick === undefined ? -1 : tType(pick);
  for (const e of document.querySelectorAll('#table .tile[data-id]')) e.classList.toggle('match', tType(+e.dataset.id) === t);
}

function currentTurnSeat() {
  const s = game.h.players.findIndex((p) => p.hand.length % 3 === 2);
  return s < 0 ? null : s;
}

function renderHand() {
  if (arranging()) return;
  const H = game.h, p = H.players[0];
  const hand = draft($('#hand'));
  hand.classList.toggle('mine', !!ui.turn);
  const t = ui.turn;
  let ids = p.hand.slice().sort((a, b) => a - b);
  let drawn = null;
  // the freshly drawn tile sits apart on the right, also while riichi discards it automatically
  const ld = H.lastDraw;
  if (p.hand.length % 3 === 2 && ld && ld.seat === 0 && p.hand.includes(ld.tile)) {
    drawn = ld.tile;
  }
  ({ ids, drawn } = arrangeHand(ids, drawn, settings, ui));
  const allowed = t ? new Set(ui.riichiMode ? t.opts.riichi : t.opts.discards) : null;
  const ready = t && settings.showWaits && !p.riichi ? readyDiscards(p) : null;
  if (ui.hover !== null && (!t || !allowed.has(ui.hover))) ui.hover = null;
  const add = (id, gap) => {
    const dim = t && !allowed.has(id);
    const r = !dim && ready ? ready.get(typeOf(id)) : undefined;
    const e = tileEl(id, { cls: (dim ? 'dim' : '') + (gap ? ' gap' : '') + (ui.selected === id ? ' sel' : '') + (r !== undefined ? ' ready' + (r ? ' noyaku' : '') : '') + (ui.react && typeOf(id) === typeOf(ui.react.tile) ? ' hl' : '') });
    e.onclick = () => onTileTap(id);
    // mouse: hovering previews the waits and matching table tiles, since one click discards
    e.onpointerenter = (ev) => { if (ev.pointerType === 'mouse') { ui.hover = id; updateMatches(); renderWaits(); FOCUS.render(); } };
    e.onpointerleave = () => { if (ui.hover === id) { ui.hover = null; updateMatches(); renderWaits(); FOCUS.render(); } };
    hand.appendChild(e);
  };
  ids.forEach((id) => add(id, false));
  if (drawn !== null) add(drawn, true);
  commit(hand);
}

// Tile types in a 14-tile hand whose discard leaves the hand ready (tenpai),
// mapped to true when that ready hand could never win for lack of a yaku.
function readyDiscards(p) {
  const out = new Map();
  if (p.hand.length % 3 !== 2) return out;
  const c = counts(p.hand);
  for (let t = 0; t < 34; t++) {
    if (!c[t]) continue;
    c[t]--;
    if (shanten(c, p.melds.length) === 0) {
      const rest = p.hand.slice();
      rest.splice(rest.findIndex((id) => typeOf(id) === t), 1);
      const y = waitYaku(rest, p);
      out.set(t, !y.closed && !y.riichi && y.waits.every((w) => !y.any.has(w)));
    }
    c[t]++;
  }
  return out;
}

// For a ready 13-tile hand: which waits win with a yaku by ron, and by ron or tsumo.
// Situational yaku (last tile, after a kan) are left out, since they can't be planned on.
function waitYaku(hand, p) {
  const waits = waitsOf(counts(hand), p.melds.length);
  const closed = p.melds.every((m) => m.kind === 'ankan');
  const ron = new Set(), any = new Set();
  const flags = game.winFlags(0, {});
  for (const w of waits) {
    const tile = w * 4 + 3; // never a red five, so the yaku check ignores red dora
    if (p.riichi || scoreWin({ hand: hand.concat(tile), winTile: tile, tsumo: false, ...flags })) { ron.add(w); any.add(w); }
    else if (scoreWin({ hand: hand.concat(tile), winTile: tile, tsumo: true, ...flags })) any.add(w);
  }
  return { waits, closed, riichi: p.riichi, ron, any };
}

// How a tap discards (the Discarding setting): 'one' tap, 'two' taps (lift, then tap again),
// or 'button' (lift, then press Discard).
function discardStyle() {
  return ['one', 'two', 'button'].includes(settings.tapMode) ? settings.tapMode : 'two';
}

function onTileTap(id) {
  const t = ui.turn;
  if (!t) return;
  const allowed = ui.riichiMode ? t.opts.riichi : t.opts.discards;
  if (!allowed.includes(id)) return;
  const style = discardStyle();
  if (style === 'button') { ui.selected = ui.selected === id ? null : id; render(); return; }
  if (style === 'one' || ui.selected === id) { discardTile(id); return; }
  ui.selected = id;
  render();
}

// A tap anywhere off the raised tile lowers it. Taps on a control (another tile, a button, a
// Discards row) are left to that control, so it can raise a different tile or act on this one.
function tapsControl(n) {
  for (; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    if (n.onclick || n.matches('button, a, input, select, textarea, label, summary, [role="button"]')) return true;
  }
  return false;
}
addEventListener('click', (e) => {
  if (ui.selected === null || ui.selected === undefined || tapsControl(e.target)) return;
  ui.selected = null;
  render();
});

function discardTile(id) {
  const t = ui.turn;
  if (!t) return;
  ui.hover = null;
  t.resolve({ type: 'discard', tile: id, riichi: ui.riichiMode });
  render();
}

function btn(label, cls, fn) {
  const b = el('button', 'btn ' + (cls || ''), label);
  b.onclick = fn;
  return b;
}

function renderActions() { morph($('#actions'), fillActions); }
function fillActions(box) {
  if (ui.turn) {
    const o = ui.turn.opts;
    if (ui.kanPick) {
      for (const t of o.ankan) box.appendChild(chiLikeBtn([t, t, t, t], () => ui.turn.resolve({ type: 'ankan', t })));
      for (const t of o.kakan) box.appendChild(chiLikeBtn([t, t, t, t], () => ui.turn.resolve({ type: 'kakan', t })));
      box.appendChild(btn('Back', 'pass', () => { ui.kanPick = false; render(); }));
      return;
    }
    if (o.canTsumo) box.appendChild(btn('Tsumo', 'ron', () => ui.turn.resolve({ type: 'tsumo' })));
    if (o.riichi.length && !ui.riichiMode) box.appendChild(btn('Riichi', '', () => { ui.riichiMode = true; ui.selected = null; render(); }));
    if (ui.riichiMode) {
      box.appendChild(el('span', 'note', 'Pick the tile to discard with your riichi.'));
      box.appendChild(btn('Cancel', 'pass', () => { ui.riichiMode = false; render(); }));
    }
    const kans = o.ankan.length + o.kakan.length;
    if (kans && !ui.riichiMode) box.appendChild(btn('Kan', '', () => {
      if (kans === 1) ui.turn.resolve(o.ankan.length ? { type: 'ankan', t: o.ankan[0] } : { type: 'kakan', t: o.kakan[0] });
      else { ui.kanPick = true; render(); }
    }));
    if (o.kyuushu) box.appendChild(btn('Abort the hand (9 terminals)', 'pass', () => ui.turn.resolve({ type: 'kyuushu' })));
    if (game.h.players[0].riichi && (o.canTsumo || o.ankan.length)) box.appendChild(btn('Discard', 'pass', () => ui.turn.resolve({ type: 'discard', tile: o.drawn })));
    else if (discardStyle() === 'button') {
      const allowed = ui.riichiMode ? o.riichi : o.discards;
      const id = allowed.includes(ui.selected) ? ui.selected : null;
      const b = id === null ? btn('Discard', 'discard-btn') : chiLikeBtn([typeOf(id)], () => discardTile(id), 'Discard');
      b.classList.add('discard-btn');
      b.disabled = id === null;
      if (b.disabled) b.style.opacity = 0.5;
      box.appendChild(b);
    }
  } else if (ui.react) {
    const { opts, tile } = ui.react;
    const t = typeOf(tile);
    if (opts.ron) box.appendChild(btn('Ron', 'ron', () => ui.react.resolve({ type: 'ron' })));
    if (opts.minkan) box.appendChild(btn('Kan', '', () => ui.react.resolve({ type: 'minkan' })));
    if (opts.pon) box.appendChild(btn('Pon', '', () => ui.react.resolve({ type: 'pon' })));
    for (const combo of opts.chi) {
      const types = [...combo.map(typeOf), t].sort((a, b) => a - b);
      box.appendChild(chiLikeBtn(types, () => ui.react.resolve({ type: 'chi', combo }), 'Chi'));
    }
    box.appendChild(btn('Skip', 'pass', () => ui.react.resolve({ type: 'pass' })));
  }
}

function chiLikeBtn(types, fn, label = '') {
  const b = el('button', 'btn chi-opt');
  if (label) b.appendChild(el('span', '', label + '&nbsp;'));
  for (const t of types) b.appendChild(typeTile(t));
  b.onclick = fn;
  return b;
}

function renderWaits() { morph($('#waits'), fillWaits); }
function fillWaits(box) {
  box.hidden = true;
  if (!settings.showWaits || !game || !game.h) return;
  const H = game.h, p = H.players[0];
  let hand = p.hand.slice();
  let label = 'Waiting on';
  if (hand.length % 3 === 2) {
    const pick = ui.selected ?? ui.hover;
    if (pick === null || !ui.turn || !hand.includes(pick)) return;
    hand.splice(hand.indexOf(pick), 1);
    label = 'Discard this tile to wait on';
  }
  const c = counts(hand);
  if (shanten(c, p.melds.length) !== 0) return;
  const waits = waitsOf(c, p.melds.length);
  if (!waits.length) return;
  const rem = visibleRemaining(0, hand);
  const y = waitYaku(hand, p);
  box.appendChild(el('span', '', label));
  for (const w of waits) {
    const it = el('span', 'w' + (y.any.has(w) ? '' : ' noyaku'));
    it.appendChild(typeTile(w));
    it.appendChild(el('span', 'n', `×${rem[w]}`));
    box.appendChild(it);
  }
  const furiten = p.discards.some((d) => waits.includes(typeOf(d.id))) || (hand.length === p.hand.length && (p.furitenTemp || p.furitenRiichi));
  if (furiten) box.appendChild(el('span', 'furiten', 'You’re in furiten, so you can’t win on a discard.'));
  const noRon = waits.filter((w) => !y.ron.has(w)).length;
  if (noRon && !y.riichi) {
    let msg;
    if (y.closed) msg = noRon === waits.length ? 'This hand has no yaku. Declare riichi, or win by drawing the tile yourself.' : 'Some of these waits have no yaku if you win on a discard. Declare riichi to be safe.';
    else if (waits.every((w) => !y.any.has(w))) msg = 'This hand has no yaku, so it can’t win.';
    else msg = noRon === waits.length && y.any.size ? 'This hand has no yaku for a win on a discard. You can only win by drawing the tile yourself.' : 'The crossed-out waits have no yaku.';
    box.appendChild(el('span', 'furiten', msg));
  }
  box.hidden = false;
}

function visibleRemaining(seat, hand) {
  const H = game.h;
  const rem = new Array(34).fill(4);
  for (const id of hand) rem[typeOf(id)]--;
  for (const p of H.players) {
    for (const d of p.discards) if (!d.called) rem[typeOf(d.id)]--;
    for (const m of p.melds) for (const id of m.tiles) rem[typeOf(id)]--;
  }
  for (const id of H.doraInd.slice(0, H.doraShown)) rem[typeOf(id)]--;
  return rem.map((x) => Math.max(0, x));
}

// ---------------------------------------------------------------- sheets

// A sheet that calls sheetHead() is a menu panel: tapping outside it (or Escape) does what
// its back arrow does, or its close button when it has no back arrow. Result sheets have no
// head and stay open until you press their button.
let sheetDismiss = null;
function openSheet(build) {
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
function sheetHead(card, title, { back = null, close = null } = {}) {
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
function ask({ title, body = '', ok = 'OK', cancel = 'Cancel', danger = false }) {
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

function handRow(hand, melds, winTile) {
  const row = el('div', 'res-hand');
  for (const id of hand.slice().sort((a, b) => a - b)) row.appendChild(tileEl(id));
  if (winTile !== undefined && winTile !== null) { row.appendChild(el('span', 'gap')); row.appendChild(tileEl(winTile, { cls: 'hl' })); }
  for (const m of melds || []) row.appendChild(meldEl(m));
  return row;
}

function tilesRow(ids, opts) {
  const r = el('div', 'tiles');
  for (const id of ids) r.appendChild(tileEl(id, opts));
  return r;
}

function winTitle(w, kind, names) {
  const verb = w.seat === 0 ? 'win' : 'wins';
  if (kind === 'tsumo') return `${names[w.seat]} ${verb} by tsumo`;
  return `${names[w.seat]} ${verb} by ron from ${names[w.from]}`;
}

function deltasEl(d, scoresAfter) {
  const box = el('div', 'deltas');
  const order = [0, 1, 2, 3].sort((a, b) => scoresAfter[b] - scoresAfter[a]);
  for (const s of order) {
    const st = seats[s];
    box.appendChild(el('span', 'av', st.emoji)).style.setProperty('--c', st.color);
    box.appendChild(el('span', '', st.name));
    box.appendChild(el('span', 'num', fmt(scoresAfter[s])));
    box.appendChild(el('span', 'num ' + (d[s] > 0 ? 'pos' : d[s] < 0 ? 'neg' : ''), signed(d[s])));
  }
  return box;
}

function winBlock(w, rec, names) {
  const b = el('div', 'win-block');
  b.appendChild(el('h2', '', winTitle(w, rec.kind, names)));
  const pointsText = w.limit || `${w.han} han ${w.fu} fu`;
  b.appendChild(el('p', 'sub', `${roundName(rec.round)}${rec.honba ? `, ${rec.honba} honba` : ''} · ${pointsText}${w.pao !== null && w.pao !== undefined ? ` · ${names[w.pao]} ${w.pao === 0 ? "are" : "is"} liable` : ''}`));
  b.appendChild(handRow(w.hand, w.melds, w.tile));
  b.appendChild(indicatorsEl(rec, w));
  const ul = el('ul', 'yaku');
  for (const y of w.yaku) ul.appendChild(el('li', '', `<span>${y.name}</span><span>${typeof y.han === 'number' ? y.han + ' han' : y.han}</span>`));
  b.appendChild(ul);
  b.appendChild(el('div', 'total', `<span>${w.yakuman ? w.limit : `${w.han} han · ${w.fu} fu`}${!w.yakuman && w.limit ? ` <small>${w.limit}</small>` : ''}</span><span>${fmt(w.points)}</span>`));
  return b;
}

// The whole dead-wall indicator set after a hand: dora indicators on top, ura below, all
// turned face up. Ones that didn't count (not flipped, or ura without riichi) are faded.
function indicatorsEl(rec, w = null) {
  const box = el('div', 'res-dora');
  const ind = rec.indicators;
  if (!ind) { // hands saved before the full set was kept
    const d1 = el('div', '', '<small>Dora indicators</small>');
    d1.appendChild(tilesRow(rec.dora || [], { dora: false }));
    box.appendChild(d1);
    if (w && w.riichi && w.ura && w.ura.length) {
      const d2 = el('div', '', '<small>Ura indicators</small>');
      d2.appendChild(tilesRow(w.ura, { dora: false }));
      box.appendChild(d2);
    }
    return box;
  }
  const uraCounts = !!(w && w.riichi);
  const set = el('div', 'ind-set');
  const row = (ids, label, counted) => {
    set.appendChild(el('small', '', label));
    const r = el('div', 'tiles');
    ids.forEach((id, i) => r.appendChild(tileEl(id, { dora: false, cls: counted(i) ? '' : 'unused' })));
    set.appendChild(r);
  };
  row(ind.dora, 'Dora', (i) => i < ind.shown);
  row(ind.ura, 'Ura', (i) => uraCounts && i < ind.shown);
  box.appendChild(set);
  return box;
}

function handSheet(rec, g) {
  const names = seats.map((s) => s.name);
  return openSheet((card, done) => {
    if (rec.kind === 'ron' || rec.kind === 'tsumo') {
      for (const w of rec.wins) card.appendChild(winBlock(w, rec, names));
    } else if (rec.kind === 'draw') {
      card.appendChild(el('h2', '', rec.nagashi.length ? 'Nagashi mangan' : 'Exhaustive draw'));
      const ready = rec.tenpai.map((s) => names[s]);
      card.appendChild(el('p', 'sub', rec.nagashi.length ? `${rec.nagashi.map((s) => names[s]).join(' and ')} discarded only terminals and honors.` : ready.length ? `${andList(ready)} ${ready.length === 1 && ready[0] !== 'You' ? 'was' : 'were'} ready.` : 'Nobody was ready.'));
      for (const h of rec.hands) {
        // "Kame was waiting on" followed by pictures of the winning tiles, then the hand itself
        const line = el('div', 'res-waits');
        line.appendChild(el('span', 'sub', `${names[h.seat]} ${h.seat === 0 ? 'were' : 'was'} waiting on`));
        const tiles = el('span', 'tiles');
        for (const t of h.waits) tiles.appendChild(typeTile(t, { dora: false }));
        line.appendChild(tiles);
        card.appendChild(line);
        card.appendChild(handRow(h.hand, h.melds));
      }
    } else {
      card.appendChild(el('h2', '', 'Abortive draw'));
      const c = rec.caller;
      if (c) {
        const you = c.seat === 0;
        card.appendChild(el('p', 'sub', `${names[c.seat]} had nine different terminals and honors on ${you ? 'your' : 'their'} first draw, so ${you ? 'you' : 'they'} called off the hand.`));
        // outline the terminals and honors, so the nine kinds are easy to count
        const row = el('div', 'res-hand');
        for (const id of c.hand.slice().sort((a, b) => a - b)) {
          const t = typeOf(id);
          row.appendChild(tileEl(id, { dora: false, cls: t >= 27 || t % 9 === 0 || t % 9 === 8 ? 'hl' : '' }));
        }
        card.appendChild(row);
      } else card.appendChild(el('p', 'sub', rec.reason));
    }
    if (rec.kind !== 'ron' && rec.kind !== 'tsumo' && rec.indicators) card.appendChild(indicatorsEl(rec));
    card.appendChild(deltasEl(rec.deltas, rec.scores));
    const btns = el('div', 'sheet-btns');
    btns.appendChild(btn(rec.last ? 'See results' : 'Next hand', 'big', () => done()));
    card.appendChild(btns);
  });
}

function endSheet(res, g, money) {
  return openSheet((card, done) => {
    const me = res.final.find((f) => f.seat === 0);
    card.appendChild(el('h2', '', ['First place!', 'Second place', 'Third place', 'Fourth place'][me.place - 1]));
    card.appendChild(el('p', 'sub', `${gameDescription(g)} It lasted ${res.log.length === 1 ? '1 hand' : `${res.log.length} hands`} and is saved in your history.`));
    card.appendChild(standingsTable(res.final, seats, g.mode === 'american'));
    if (money && money.buyIn) {
      const m = el('div', 'money');
      const paid = money.tournament
        ? `<div><small>Prize</small><b>${coins(money.payout)}</b>${money.bonus ? `<span class="bonus">including a ${coins(money.bonus)} bonus</span>` : ''}</div>`
        : `<div><small>Payout</small><b>${coins(money.payout)}</b></div>`;
      m.innerHTML = `<div><small>${money.tournament ? 'Entry' : 'Buy-in'}</small><b>${coins(money.buyIn)}</b></div>${paid}<div><small>Profit</small><b class="${money.profit > 0 ? 'pos' : money.profit < 0 ? 'neg' : ''}">${signed(money.profit)}</b></div><div><small>Wallet</small><b>${coins(wallet.coins)}</b></div>`;
      card.appendChild(m);
      if (money.repaid) card.appendChild(el('p', 'sub', `${coins(money.repaid)} went to the bank. You still owe ${coins(wallet.debt)}.`));
      else if (wallet.debt) card.appendChild(el('p', 'sub', `You owe the bank ${coins(wallet.debt)}.`));
    }
    const btns = el('div', 'sheet-btns');
    btns.appendChild(btn('History', 'ghost', () => { done(); game = null; histMode = g.mode === 'american' ? 'american' : 'riichi'; renderHistory(); show('history'); }));
    btns.appendChild(btn('Main menu', 'ghost', () => { done(); game = null; renderMenu(); show('menu'); }));
    btns.appendChild(btn('Play again', 'big', () => {
      done();
      game = null;
      // same opponents, length and table, if the wallet covers the buy-in
      settings[g.mode === 'american' ? 'amOpponents' : 'opponents'] = g.opponents.slice();
      settings.length = g.length;
      settings.mode = g.mode === 'american' ? 'american' : 'riichi';
      settings.stake = g.stake.id;
      settings.tournament = !!g.tournament;
      saveSettings();
      if (W.canAfford(wallet, g.stake)) startGame(null);
      else { renderMenu(); show('menu'); }
    }));
    card.appendChild(btns);
  });
}

// "This was a tournament half game." for the end-of-game sheet.
function gameDescription(g) {
  const kind = g.mode === 'american' ? `${g.length === 'east' ? 'short' : 'long'} American game` : g.length === 'east' ? 'East-round game' : 'half game';
  const what = (g.tournament ? 'tournament ' : '') + kind;
  return `This was ${/^[aeiouAEIOU]/.test(what) ? 'an' : 'a'} ${what}.`;
}

// "A, B and C"
const andList = (xs, word = 'and') => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${word} ${xs.at(-1)}`);

function lengthName(mode, length, tournament = false) {
  const t = tournament ? ' · tournament' : '';
  if (mode === 'american') return `American · ${length === 'east' ? 'short' : 'long'} game${t}`;
  return (length === 'east' ? 'East round' : 'Half game') + t;
}

function standingsTable(final, seatList, am = false) {
  const t = el('table', 'standings');
  for (const f of final.slice().sort((a, b) => a.place - b.place)) {
    const st = seatList[f.seat] || { name: '?', emoji: '?', color: '#555' };
    const tr = el('tr', f.seat === 0 ? 'me' : '');
    tr.innerHTML = `<td class="place">${f.place}</td><td><span class="av" style="--c:${st.color};width:28px;height:28px;font-size:16px;display:inline-grid;vertical-align:middle;margin-right:8px">${st.emoji}</span>${st.name}</td><td class="num">${am ? signed(f.score) : fmt(f.score)}</td><td class="num ${f.points >= 0 ? 'pos' : 'neg'}">${f.points > 0 ? '+' : ''}${f.points.toFixed(1)}</td>`;
    t.appendChild(tr);
  }
  return t;
}

// Settings in sections: General, then the ones for each mode. only: 'riichi' or 'american'
// shows General and that mode's section (the pause menu, during a game of that mode).
function settingToggles(card, only = null) {
  const onChange = () => { saveSettings(); applyLooks(); if (game) render(); };
  const section = (title, blurb) => {
    const h = el('h3', 'set-head', title);
    if (blurb) h.appendChild(el('small', '', blurb));
    card.appendChild(h);
  };
  // A hint is a sentence or a list of short paragraphs.
  const hintHTML = (h) => [].concat(h).map((p) => `<small>${p}</small>`).join('');
  const tog = (key, label, hint) => {
    const row = el('label', 'toggle', `<span>${label}${hintHTML(hint)}</span>`);
    const input = el('input');
    input.type = 'checkbox';
    input.checked = !!settings[key];
    input.onchange = () => { settings[key] = input.checked; onChange(); };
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
    both: 'In riichi, this shows which tiles would finish your hand once it’s ready, marks the discards that keep it ready, and warns you when you’re in furiten. In American, it shows the hand on your card that you’re closest to, above your tiles.',
  };
  section('General', 'These apply to both riichi and American games.');
  tog('showWaits', 'Show waits', WAITS[only || 'both']);
  tog('autoWin', 'Auto-win', 'Declares ron, tsumo or Mahjong for you whenever you can win.');
  tog('noCalls', 'No calls', 'You won’t be asked whether to call pon, chi, kan, pung or kong.');
  styleRow(card);
  sel('speed', 'Bot speed', 'How long the bots take on their turn.', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]);
  sel('tapMode', 'Discarding', (v) => ({
    one: 'Select a tile once to discard it.',
    two: 'Select a tile to lift it, then select it again to discard it.',
    button: 'Select a tile to lift it, then press Discard.',
  })[v], [['one', 'One tap'], ['two', 'Two taps'], ['button', 'Discard button']]);
  sel('focusPress', '◎ Focus button behavior', (v) => [`${({
    double: 'Double-press',
    hold: 'Press and hold',
    both: 'Double-press or press and hold',
  })[v]} the ◎ button at the table to turn focus mode on or off. A single tap shows discard hints until you discard.`], [['double', 'Double press'], ['hold', 'Press and hold'], ['both', 'Both']]);

  if (only !== 'american') {
    section('Riichi');
    tog('redTint', 'Red five shading', 'Tints red fives red so they’re easy to spot.');
    tog('doraTint', 'Dora shading', 'Tints dora tiles gold. A red five that’s also dora gets gold and red stripes.');
    sel('discardHint', 'Show discard hint', (v) => [({
      never: 'Discard hints only appear when you tap the ◎ button, and go away when you discard.',
      focus: 'Discard hints appear in focus mode, or when you tap the ◎ button.',
      always: 'Discard hints are always on your tiles.',
    })[v],
    'The number on each tile is how many ready hands you can still reach if you discard it, or how many tiles would help when none are in reach. The best discards are green.',
    'An ↑ means that discard sets you back a step. Once someone is close to winning, dangerous tiles get a striped edge.'], [['never', 'Never'], ['focus', 'Focus mode'], ['always', 'Always']]);
    sel('focusLayout', 'Focus layout', (v) => ({
      split: 'Focus mode shows the tiles that would help you, your best discards, and the ready hands in reach, one at a time.',
      waits: 'Focus mode lists every tile you could win on, how to get there and what each win is worth. Discard numbers show on your tiles.',
      matrix: 'Focus mode shows every tile in a grid.',
    })[v], LAYOUTS);
  }
  if (only !== 'riichi') {
    section('American');
    tog('amStrength', 'Tile strength', ['Puts a number from 0 to 99 in the corner of each of your tiles. The higher the number, the more the hands on your card want that tile, and hands you’re close to count the most.', 'Your most useful tile is 99, and 0 means no hand on your card can use it.']);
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

function settingsSheet() {
  return openSheet((card, done) => {
    sheetHead(card, 'Settings', { close: () => done() });
    settingToggles(card);
    dataControls(card);
  });
}

// ---------------------------------------------------------------- your data (js/backup.js)

// Whether the browser has promised to keep this site's data (navigator.storage.persisted).
let dataKept = false;
isPersisted().then((v) => { dataKept = v; });

const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const summaryText = (s) => `${s.games} game${s.games === 1 ? '' : 's'}${s.coins === null ? '' : `, ${coins(s.coins)}`}${s.cards ? `, ${s.cards} card${s.cards === 1 ? '' : 's'} you typed in` : ''}${s.inProgress ? ', a game in progress' : ''}`;

// Save a backup file: the share sheet on phones (Files, AirDrop, Drive), a download elsewhere.
async function exportBackup() {
  const name = backupFileName();
  const blob = new Blob([JSON.stringify(makeBackup())], { type: 'application/json' });
  let shared = false;
  try {
    const file = new File([blob], name, { type: 'application/json' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Lantern Mahjong backup' });
      shared = true;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return false; // closed the share sheet
  }
  if (!shared) {
    const url = URL.createObjectURL(blob);
    const a = el('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  saveMeta({ ...loadMeta(), lastExport: new Date().toISOString() });
  if (!dataKept) requestPersist().then((v) => { dataKept = v; });
  return true;
}

// Read a backup file and, once you confirm, replace everything saved here with it.
async function importBackup(file, status) {
  const res = readBackup(await file.text());
  if (res.error) { status.innerHTML = `<b class="neg">${esc(res.error)}</b>`; return; }
  const now = summarize(makeBackup().data);
  const ok = await ask({
    title: 'Replace your saved data?',
    body: `The backup from ${esc(fmtDate(res.backup.exported || Date.now()))} has ${esc(summaryText(res.summary))}. It replaces everything saved in this browser now (${esc(summaryText(now))}).`,
    ok: 'Replace', danger: true,
  });
  if (!ok) return;
  if (!restoreBackup(res.backup)) { status.innerHTML = '<b class="neg">This browser wouldn’t store the backup (it may be out of space). Nothing was changed.</b>'; return; }
  location.reload();
}

// The Your data section: whether the browser keeps your saves, the last backup, Export and Import.
function dataControls(card) {
  const h = el('h3', 'set-head', 'Your data');
  h.appendChild(el('small', '', 'Back up your games, coins, cards and settings.'));
  card.appendChild(h);
  const meta = loadMeta();
  card.appendChild(el('p', 'sub data-note', dataKept
    ? 'Your browser has agreed to keep everything saved here. A backup still lets you move to another device.'
    : 'Everything is saved only in this browser, and browsers can clear it. Safari does this after 7 days without a visit. Export a backup to keep your data safe or to move it to another device. On iPhone and iPad, the Home Screen app keeps its own data, so export a backup here and import it there.'));
  const last = el('p', 'sub data-last', meta.lastExport ? `Last backup: ${esc(fmtDate(meta.lastExport))}` : 'You haven’t made a backup yet.');
  card.appendChild(last);
  const status = el('div', 'data-status');
  const file = el('input');
  file.type = 'file';
  file.accept = '.json,application/json';
  file.hidden = true;
  file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) importBackup(f, status); };
  const btns = el('div', 'sheet-btns data-btns');
  btns.appendChild(btn('Import backup', 'ghost', () => { status.innerHTML = ''; file.click(); }));
  btns.appendChild(btn('Export backup', '', async () => {
    status.innerHTML = '';
    if (await exportBackup()) {
      last.textContent = `Last backup: ${fmtDate(new Date().toISOString())}`;
    }
  }));
  card.appendChild(file);
  card.appendChild(btns);
  card.appendChild(status);
}


// Back to the menu; the game (and its buy-in) stays, and restarts from the start of this hand.
function leaveTable() {
  if (!$('#sheet').hidden) return;
  game = null; renderMenu(); show('menu');
}

// pause menu
$('#pauseBtn').onclick = () => {
  if (!$('#sheet').hidden) return;
  let release;
  pauseGate = { promise: new Promise((r) => { release = r; }) };
  const unpause = () => { pauseGate = null; release(); };
  openSheet((card, done0) => {
    const done = () => { done0(); unpause(); };
    sheetHead(card, 'Paused', { close: done });
    card.appendChild(el('p', 'sub', `This is ${game.mode === 'american' ? game.handName() : roundName(game.round)}. If you leave the table, your game and buy-in are kept, and play picks up again from the start of this hand.`));
    const btns = el('div', 'sheet-btns');
    btns.appendChild(btn('Leave table', 'danger', () => { done(); leaveTable(); }));
    card.appendChild(btns);
    settingToggles(card, game.mode === 'american' ? 'american' : 'riichi');
  });
};

// ---------------------------------------------------------------- history page

// The history page's own Riichi / American switch: it never changes the menu's game style.
let histMode = settings.mode;
let histStarred = false; // show only starred games
const PLACE = ['1st', '2nd', '3rd', '4th'];
const avEl = (st, cls = '') => `<span class="av ${cls}" style="--c:${st.color}" title="${st.name}">${st.emoji}</span>`;

function renderHistory() {
  const body = $('#historyBody');
  body.innerHTML = '';
  const all = loadHistory();
  const am = histMode === 'american';
  const seg = el('div', 'hist-mode');
  for (const [v, label] of [['riichi', 'Riichi'], ['american', 'American']]) {
    const n = all.filter((g) => modeOf(g) === v).length;
    const b = el('button', histMode === v ? 'on' : '', `${label} <small>${n}</small>`);
    b.onclick = () => { histMode = v; renderHistory(); };
    seg.appendChild(b);
  }
  body.appendChild(seg);
  const list = all.filter((g) => modeOf(g) === histMode);
  if (!list.length) {
    body.appendChild(el('p', 'empty', `No finished ${am ? 'American' : 'riichi'} games yet. They show up here when a game ends.`));
    return;
  }
  const s = stats(list);
  const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '-');

  // summary: average place beside a bar of how often you finished where, then the numbers
  const sum = el('section', 'hist-sum');
  const avg = (s.place.reduce((a, n, i) => a + n * (i + 1), 0) / s.games).toFixed(2);
  const top = el('div', 'hs-top');
  top.appendChild(el('div', 'hs-avg', `<b>${avg}</b><small>average place<br>${s.games} game${s.games === 1 ? '' : 's'}</small>`));
  const bars = el('div', 'hs-places');
  s.place.forEach((n, i) => {
    const r = el('div', 'hs-pl');
    r.innerHTML = `<span>${PLACE[i]}</span><i><em style="width:${s.games ? (100 * n) / s.games : 0}%"></em></i><b>${n}</b>`;
    bars.appendChild(r);
  });
  top.appendChild(bars);
  sum.appendChild(top);
  const grid = el('div', 'hs-grid');
  const stat = (v, label, cls = '') => grid.appendChild(el('div', 'hs-stat', `<b class="${cls}">${v}</b><small>${label}</small>`));
  stat(`${s.points > 0 ? '+' : ''}${s.points.toFixed(1)}`, am ? 'points' : 'points (uma)', s.points > 0 ? 'pos' : s.points < 0 ? 'neg' : '');
  stat(signed(s.coins), 'coins', s.coins > 0 ? 'pos' : s.coins < 0 ? 'neg' : '');
  stat(pct(s.wins, s.hands), 'hands won');
  stat(s.wins ? fmt(Math.round(s.winPoints / s.wins)) : '-', 'average win');
  stat(pct(s.dealIns, s.hands), am ? 'fed a win' : 'dealt in');
  if (am) stat(s.wins ? pct(s.jokerless || 0, s.wins) : '-', 'jokerless');
  else stat(pct(s.riichi, s.hands), 'riichi');
  stat(pct(s.open, s.hands), am ? 'exposed' : 'opened');
  stat(pct(s.place[0], s.games), 'first place');
  sum.appendChild(grid);
  body.appendChild(sum);

  if (am) {
    body.appendChild(el('h2', '', 'Your card'));
    body.appendChild(AM.cardProgressEl());
  }
  if (s.best) {
    body.appendChild(el('h2', '', 'Best hand'));
    const b = el('div', 'hist-best');
    const date = `<span class="meta">${new Date(s.best.date).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>`;
    if (am) {
      b.appendChild(el('div', 'hb-head', `<span><b>${s.best.section}</b>${s.best.jokerless ? ' · jokerless' : ''}</span><span><b class="gold">${fmt(s.best.points)}</b> ${date}</span>`));
      b.appendChild(el('div', 'meta', s.best.handText));
      b.appendChild(AM.winHandRow(s.best));
    } else {
      b.appendChild(el('div', 'hb-head', `<span><b>${s.best.yakuman ? s.best.limit : `${s.best.han} han ${s.best.fu} fu${s.best.limit ? ' · ' + s.best.limit : ''}`}</b></span><span><b class="gold">${fmt(s.best.points)}</b> ${date}</span>`));
      b.appendChild(el('div', 'meta', s.best.yaku.map((y) => y.name).join(', ')));
      b.appendChild(handRow(s.best.hand, s.best.melds, s.best.tile));
    }
    body.appendChild(b);
  }
  // games, with a filter for starred ones
  const nStar = list.filter((g) => g.starred).length;
  if (!nStar) histStarred = false;
  const gh = el('h2', 'games-h', 'Games');
  if (nStar) {
    const f = el('button', 'star-filter' + (histStarred ? ' on' : ''), `★ Starred ${nStar}`);
    f.onclick = () => { histStarred = !histStarred; renderHistory(); };
    gh.appendChild(f);
  }
  body.appendChild(gh);
  const games = el('div', 'hist-games');
  for (const g of histStarred ? list.filter((x) => x.starred) : list) games.appendChild(gameRow(g));
  body.appendChild(games);
  body.appendChild(el('p', 'hist-note', `Replays are kept for your last ${REPLAY_GAMES} games. Star a game (☆) to keep its replays for good.`));
  const clear = btn('Clear history', 'danger small', async () => {
    if (await ask({ title: `Delete every ${am ? 'American' : 'riichi'} game?`, body: `Your saved games of this style and their stats are removed for good.${nStar ? ` Your ${nStar} starred game${nStar === 1 ? ' is' : 's are'} kept.` : ''}`, ok: 'Delete all', danger: true })) {
      clearHistory((g) => modeOf(g) === histMode && !g.starred);
      renderHistory();
    }
  });
  clear.classList.add('hist-clear');
  body.appendChild(clear);
}

function gameRow(g) {
  const row = el('div', 'game-row');
  const me = g.final.find((f) => f.seat === 0);
  const head = el('button', 'gr-head');
  const opp = g.seats.slice(1).map((st) => avEl(st)).join('');
  const d = new Date(g.date);
  const when = d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const money = g.money && g.money.buyIn ? `<span class="${g.money.profit >= 0 ? 'pos' : 'neg'}">🪙 ${signed(g.money.profit)}</span>` : '<span class="meta">friendly</span>';
  head.innerHTML = `<span class="medal p${me.place}">${me.place}</span>` +
    `<span class="gr-mid"><b>${g.mode === 'american' ? (g.length === 'east' ? 'Short game' : 'Long game') : lengthName(g.mode, g.length)}</b><span class="meta">${g.tournament ? 'Tournament · ' : ''}${when}</span></span>` +
    `<span class="opp">${opp}</span>` +
    `<span class="pts"><b class="${me.points >= 0 ? 'pos' : 'neg'}">${me.points > 0 ? '+' : ''}${me.points.toFixed(1)}</b>${money}</span>`;
  const star = el('button', 'star-btn' + (g.starred ? ' on' : ''), g.starred ? '★' : '☆');
  star.setAttribute('aria-label', g.starred ? 'Unstar this game' : 'Star this game to keep its replays');
  star.title = g.starred ? 'This game is starred, so its replays are kept.' : 'Star this game to keep its replays.';
  star.onclick = async () => {
    if (g.starred && losesReplays(g.id) && !await ask({ title: 'Unstar this game?', body: `It is older than your last ${REPLAY_GAMES} games, so its replays will be deleted.`, ok: 'Unstar', danger: true })) return;
    const y = window.scrollY;
    setStarred(g.id, !g.starred);
    renderHistory();
    window.scrollTo(0, y);
  };
  const detail = el('div', 'game-detail');
  detail.hidden = true;
  head.onclick = () => {
    detail.hidden = !detail.hidden;
    row.classList.toggle('open', !detail.hidden);
    if (!detail.hidden && !detail.childElementCount) buildDetail(detail, g);
  };
  const line = el('div', 'gr-line');
  line.appendChild(head);
  line.appendChild(star);
  row.appendChild(line);
  row.appendChild(detail);
  return row;
}

// Final table in one line per player, then each hand.
function finalLine(g) {
  const am = g.mode === 'american';
  const box = el('div', 'gd-final');
  for (const f of g.final.slice().sort((a, b) => a.place - b.place)) {
    const st = g.seats[f.seat] || { name: '?', emoji: '?', color: '#555' };
    box.appendChild(el('div', 'gd-p' + (f.seat === 0 ? ' me' : ''), `<span class="medal sm p${f.place}">${f.place}</span>${avEl(st, 'xs')}<span class="nm">${st.name}</span><span class="num">${am ? signed(f.score) : fmt(f.score)}</span><span class="num ${f.points >= 0 ? 'pos' : 'neg'}">${f.points > 0 ? '+' : ''}${f.points.toFixed(1)}</span>`));
  }
  return box;
}

function buildDetail(box, g) {
  box.appendChild(finalLine(g));
  const names = g.seats.map((s) => s.name);
  const ul = el('ul', 'hand-log');
  // a ▶ Replay button on each hand that was recorded
  const replayBtn = (li, i) => {
    if (!g.replays || !g.replays[i]) return;
    const b = btn('▶ Replay', 'ghost small replay-btn', () => openReplay(g, i));
    $('.hl-head', li).appendChild(b);
  };
  (g.hands || []).forEach((h, i) => {
    if (g.mode === 'american') { const li = AM.historyItem(h, names); replayBtn(li, i); ul.appendChild(li); return; }
    const li = el('li');
    let title = '', right = '';
    if (h.kind === 'ron' || h.kind === 'tsumo') {
      title = h.wins.map((w) => (h.kind === 'tsumo' ? `${names[w.seat]} tsumo` : `${names[w.seat]} ron off ${names[w.from]}`)).join(' & ');
      right = h.wins.map((w) => fmt(w.points)).join(' / ');
    } else if (h.kind === 'draw') {
      title = h.nagashi && h.nagashi.length ? 'Nagashi mangan' : `Draw · ready: ${h.tenpai.length ? h.tenpai.map((s) => names[s]).join(', ') : 'nobody'}`;
    } else title = `Abortive draw · ${h.reason}`;
    const myDelta = h.deltas[0];
    li.appendChild(el('div', 'hl-head', `<span><b>${roundName(h.round)}${h.honba ? `-${h.honba}` : ''}</b> ${title}</span><span class="${myDelta > 0 ? 'pos' : myDelta < 0 ? 'neg' : 'meta'}">${signed(myDelta)}</span>`));
    for (const w of h.wins || []) {
      li.appendChild(el('div', 'yk', `${right ? `<b>${fmt(w.points)}</b> · ` : ''}${w.yakuman ? w.limit : `${w.han} han ${w.fu} fu${w.limit ? ' ' + w.limit : ''}`}: ${w.yaku.map((y) => (typeof y.han === 'number' && y.han > 1 ? `${y.name} ${y.han}` : y.name)).join(', ')}`));
      li.appendChild(handRow(w.hand, w.melds, w.tile));
    }
    replayBtn(li, i);
    ul.appendChild(li);
  });
  box.appendChild(ul);
  if (g.hands && g.hands.length && !(g.replays && g.replays.some(Boolean))) box.appendChild(el('p', 'hist-note', `No replays for this game: they are kept for your last ${REPLAY_GAMES} games and starred ones.`));
  const del = btn('Delete this game', 'danger small', async () => {
    if (await ask({ title: 'Delete this game?', body: 'It is removed from your history and stats.', ok: 'Delete', danger: true })) { deleteGame(g.id); renderHistory(); }
  });
  del.classList.add('gd-del');
  box.appendChild(del);
}

// ---------------------------------------------------------------- rules page

const YAKU_LIST = [
  ['Riichi', '1', 'Declare with a closed ready hand; costs 1000 points.'],
  ['Ippatsu', '1', 'Win within one go-round of riichi, before any call.'],
  ['Fully Concealed Hand', '1', 'Win by tsumo with a closed hand.'],
  ['Pinfu', '1', 'Closed; four runs, a non-scoring pair, a two-sided wait.'],
  ['Pure Double Sequence', '1', 'Closed; two identical runs.'],
  ['All Simples', '1', 'Only 2-8 number tiles. Open is fine.'],
  ['Dragon / Seat Wind / Round Wind', '1 each', 'A triplet of a dragon, your seat wind, or the round wind.'],
  ['Under the Sea / River', '1', 'Win on the last tile drawn, or the last discard.'],
  ['After a Kan', '1', 'Win on the replacement tile after a kan.'],
  ['Robbing a Kan', '1', 'Ron on a tile someone adds to a pon.'],
  ['Double Riichi', '2', 'Riichi on your very first discard, before any call.'],
  ['Seven Pairs', '2', 'Seven different pairs. Always 25 fu.'],
  ['Mixed Triple Sequence', '2 (1 open)', 'The same run in all three suits.'],
  ['Pure Straight', '2 (1 open)', '1-9 in one suit.'],
  ['Half Outside Hand', '2 (1 open)', 'Every set and the pair have a terminal or honor.'],
  ['All Triplets', '2', 'Four triplets.'],
  ['Three Concealed Triplets', '2', ''],
  ['Triple Triplets', '2', 'The same number triplet in all three suits.'],
  ['Three Kans', '2', ''],
  ['Little Three Dragons', '2', 'Two dragon triplets and a dragon pair.'],
  ['All Terminals and Honors', '2', ''],
  ['Half Flush', '3 (2 open)', 'One suit plus honors.'],
  ['Terminals in All Sets', '3 (2 open)', 'Every set and the pair have a 1 or 9; no honors.'],
  ['Twice Pure Double Sequence', '3', 'Closed; two pairs of identical runs.'],
  ['Full Flush', '6 (5 open)', 'One suit only.'],
  ['Yakuman', '13+', 'Thirteen Orphans, Four Concealed Triplets, Big Three Dragons, Little/Big Four Winds, All Honors, All Green, All Terminals, Nine Gates, Four Kans, Blessing of Heaven/Earth. Double yakuman for the 13-sided Thirteen Orphans, single-wait Four Concealed Triplets, Pure Nine Gates and Big Four Winds.'],
];

function renderRules() {
  const body = $('#rulesBody');
  body.classList.add('rules-body');
  $('#rulesTitle').textContent = isAm() ? 'American rules' : 'Rules & yaku';
  if (isAm()) {
    body.innerHTML = AM.rulesHtml(AM_PERSONAS);
    const b = btn('See the card', 'ghost', () => AM.cardSheet());
    b.style.marginTop = '16px';
    body.insertBefore(b, body.children[4]);
    return;
  }
  body.innerHTML = `
  <h2>The table</h2>
  <p>Four players, 136 tiles with three red fives. Everyone starts on ${fmt(RULES.startPoints)}. A <b>half game</b> plays the East and South rounds; an <b>East round</b> game plays East only. If nobody has ${fmt(RULES.returnPoints)} when the last round ends, play continues into the next wind until someone does. The game also ends when anyone drops below zero, and the dealer stops the game in the final hand by winning or being ready while in first place.</p>
  <p>Final points: (score − 30,000) ÷ 1000, plus uma +15 / +5 / −5 / −15, plus 20 to first place. Leftover riichi sticks go to first place.</p>
  <h2>Coins</h2>
  <p>You start with 10,000 coins. Every table but the friendly one has a buy-in, and pays out the buy-in plus your final points times the table's rate, never less than zero. Out of coins? The bank lends 5,000 at a time (you owe 5,500), up to 22,000 owed, and takes half of your winnings until it's paid back. Spend coins in the shop on tile backs, table felt, tile faces and avatars.</p>
  <p><b>Tournament</b> (under Game Length) pays by place instead of by points: the four buy-ins are the prize pool, split 2 / 1⅓ / ⅔ / 0 buy-ins for 1st to 4th (the +15 / +5 / −5 / −15 uma of riichi tournaments), with tied players sharing. A big game adds a bonus: half the table's rate for every 1,000 points you finish above 30,000.</p>
  <h2>Your turn</h2>
  <p>Draw, then discard. Tap a tile to lift it and tap again to throw it (one click with a mouse). A complete hand is four sets (runs or triplets) and a pair, and it needs at least one yaku; dora only add to a hand that has one.</p>
  <h2>Rules in play</h2>
  <ul>
    <li>Open tanyao (All Simples) counts. Red fives and kan dora are on; ura dora for riichi.</li>
    <li>No swap-calling: after a chi or pon you can't discard the same tile, or the other end of the run you called.</li>
    <li>Furiten: no ron if any of your waits is in your own discards, or you passed a winning tile since your last discard (for the rest of the hand once in riichi). Tsumo is always allowed.</li>
    <li>Double ron is allowed; a triple ron is an abortive draw. Honba and riichi sticks go to the winner closest to the discarder's right.</li>
    <li>Abortive draws: nine different terminals and honors on your first draw, four of the same wind discarded first, four riichi, four kans by different players.</li>
    <li>Exhaustive draw: 3000 points move from the hands that aren't ready to those that are. Nagashi mangan pays as a mangan tsumo.</li>
    <li>Liability (pao) for feeding the last dragon of Big Three Dragons or the last wind of Big Four Winds.</li>
    <li>13 han is counted yakuman; no kiriage mangan (4 han 30 fu = 7,700).</li>
  </ul>
  <h2>Yaku</h2>
  <table class="yaku-table">${YAKU_LIST.map(([n, h, d]) => `<tr><td>${n}${d ? `<small>${d}</small>` : ''}</td><td>${h}</td></tr>`).join('')}</table>
  <h2>The bots</h2>
  <table class="yaku-table">${PERSONAS.map((p) => `<tr><td>${p.emoji} <b>${p.name}</b> · ${p.style}<small>${p.blurb}</small></td><td></td></tr>`).join('')}</table>`;
}

// ---------------------------------------------------------------- boot

applyLooks();
renderMenu();
show('menu');
// first launch (or the first since names arrived): ask who's playing
if (!settings.playerName) profileSheet();
