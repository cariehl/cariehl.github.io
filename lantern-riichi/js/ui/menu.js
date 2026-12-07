// The main menu: game type, opponents, length, stakes and Sit down, and starting over
// a saved game.

import * as W from '../wallet.js';
import { personaById } from '../bots.js';
import { RULES } from '../game.js';
import { addGame, makeRecord } from '../history.js';
import { cardsSheet } from './cards.js';
import { $, btn, coins, el, fmt, show } from './dom.js';
import { openHistory } from './history-page.js';
import { startGame } from './play.js';
import { settingsSheet } from './settings-sheet.js';
import { ask, openSheet, sheetHead } from './sheets.js';
import { PER_POINT, SAVE_KEY, blurbOf, cast, isAm, modeName, myAvatar, myName, myOpps, oppKey, readJSON, saveSettings, saveWallet, settings, wallet } from './state.js';
import { bankSheet, profileSheet, shopSheet } from './wallet-sheets.js';

export function renderMenu() {
  const am = isAm();
  const endless = settings.length === 'endless';
  if (endless && !W.stakeById(settings.stake).rate) settings.stake = 'low'; // no friendly endless table
  for (const b of document.querySelectorAll('#modeSeg button')) b.classList.toggle('on', b.dataset.v === settings.mode);
  const lens = (am ? [['Short game', '4 hands'], ['Long game', '8 hands']] : [['East round', '4+ hands'], ['Half game', 'East + South']]).concat([['Endless', 'No hand limit']]);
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
  $('#tourneyRow').hidden = endless; // tournaments have a fixed length
  $('#continueBtn').hidden = !readJSON(SAVE_KEY);
  const stakeBox = $('#stakeSeg');
  stakeBox.innerHTML = '';
  stakeBox.classList.toggle('endless', endless);
  for (const st of W.STAKES) {
    if (endless && !st.rate) continue;
    const b = el('button', st.id === settings.stake ? 'on' : '', `${st.name.replace(' stakes', '')}<small>${endless ? `${coins(st.rate)} / point` : st.buyIn ? coins(st.buyIn) : 'Free'}</small>`);
    if (endless ? !W.canEndless(wallet, st) : !W.canAfford(wallet, st)) b.classList.add('short');
    b.onclick = () => { settings.stake = st.id; saveSettings(); renderMenu(); };
    stakeBox.appendChild(b);
  }
  const stake = W.stakeById(settings.stake);
  $('#stakeNote').textContent = endless ? `Every point is worth ${coins(stake.rate)}, and you need to bring at least ${coins(W.endlessMin(stake))}.`
    : !stake.buyIn ? 'No coins are at stake in a friendly game.'
      : settings.tournament ? `It costs ${coins(stake.buyIn)} to enter, and the winner gets ${coins(W.tournamentPrizes(stake)[0])}.`
        : `It costs ${coins(stake.buyIn)} to sit down, and every point is worth ${coins(stake.rate)}.`;
  // endless: how many coins to bring, in whole points, up to everything in your wallet
  const canSit = endless ? W.canEndless(wallet, stake) : W.canAfford(wallet, stake);
  $('#bringRow').hidden = !endless || !canSit;
  if (endless && canSit) {
    settings.bring = W.clampBring(wallet, stake, settings.bring ?? stake.buyIn);
    const r = $('#bringRange');
    r.min = W.endlessMin(stake);
    r.max = Math.floor(wallet.coins / stake.rate) * stake.rate;
    r.step = stake.rate;
    r.value = settings.bring;
    const pts = settings.bring / stake.rate;
    const box = $('#bringInput');
    box.min = r.min; box.max = r.max; box.step = stake.rate;
    if (document.activeElement !== box) box.value = settings.bring;
    $('#bringPts').textContent = `That’s ${fmt(pts)} ${pts === 1 ? 'point' : 'points'}, so you start on ${fmt(pts * PER_POINT(settings.mode))}.`;
  }
  const ok = myOpps().length === 3 && canSit;
  $('#startBtn').disabled = !ok;
  $('#startBtn').style.opacity = ok ? 1 : 0.5;
  $('#startBtn').innerHTML = myOpps().length !== 3 ? 'Pick three opponents' : `Sit down<small>${endless ? `Bring ${coins(settings.bring)}` : stake.buyIn ? `Buy in ${coins(stake.buyIn)}` : 'Friendly game'}</small>`;
  $('#walletCoins').textContent = coins(wallet.coins);
  $('#walletDebt').textContent = wallet.debt ? `You owe: ${coins(wallet.debt)}` : 'No debt';
  $('#walletDebt').classList.toggle('neg', wallet.debt > 0);
  $('#shortNote').hidden = canSit;
  $('#shortNote').textContent = endless ? `You need at least ${coins(W.endlessMin(stake))} for this table. Visit the bank for a loan, or pick a smaller table.` : W.canBorrow(wallet) ? `You need ${coins(stake.buyIn - wallet.coins)} more for this table. Visit the bank for a loan, or pick a smaller table.` : 'The bank won\'t lend you more. Pick a smaller table, play a friendly game, or visit the bank.';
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
      b.innerHTML = `<span class="av" style="--c:${p.color}">${p.emoji}</span><b>${p.name}</b><span class="style">${p.style}</span>${elsewhere ? '<span class="seat-note">Also sitting in another seat</span>' : ''}<p>${blurbOf(p)}</p>`;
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
      <p>If you finish in 1st place, you get a bonus for every 1,000 points over ${par} in riichi, or for every point in American and Chinese.</p>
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
for (const b of document.querySelectorAll('#lengthSeg button')) b.onclick = () => { settings.length = b.dataset.v; saveSettings(); renderMenu(); };
$('#tourneyChk').onchange = (e) => { settings.tournament = e.target.checked; saveSettings(); renderMenu(); };
$('#bringRange').oninput = (e) => { settings.bring = +e.target.value; renderMenu(); };
$('#bringRange').onchange = () => saveSettings();
// typing an amount: the slider follows as you type; on leaving the box it snaps to whole points in range
$('#bringInput').oninput = (e) => { const v = +e.target.value; if (v > 0) { settings.bring = v; renderMenu(); } };
$('#bringInput').onchange = (e) => { settings.bring = +e.target.value || 0; e.target.blur(); renderMenu(); saveSettings(); };
$('#bringInput').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };
$('#startBtn').onclick = async () => {
  if (myOpps().length !== 3) return;
  if (!await confirmOverwrite()) return;
  startGame(null);
};

// A new game takes the place of the saved one, and the saved game's buy-in is lost: ask first.
// A saved endless game is cashed out instead, for the points you had when its hand began.
async function confirmOverwrite() {
  const save = readJSON(SAVE_KEY);
  if (!save) return true;
  if (save.state && save.state.length === 'endless') {
    const value = W.cashOutValue(W.stakeById(save.stake), save.state.scores[0] / PER_POINT(save.state.mode));
    const ok = await ask({ title: 'Cash out your endless game?', body: `You have an endless game in progress. Starting a new game will <b>cash it out</b> for ${coins(value)}.`, ok: `Cash out ${coins(value)}`, cancel: 'Go back' });
    if (ok) cashOutSave(save);
    return ok;
  }
  const buyIn = W.stakeById(save.stake || 'free').buyIn;
  return ask(buyIn
    ? { title: 'Warning!', body: `You have a game in progress. Starting a new game will <b>cancel</b> your in-progress game, and you will lose your buy-in of ${coins(buyIn)}.`, ok: `Forfeit ${coins(buyIn)}`, cancel: 'Go back', danger: true }
    : { title: 'Warning!', body: 'You have a game in progress. Starting a new game will <b>cancel</b> it.', ok: 'Start new game', cancel: 'Go back', danger: true });
}
// End a saved endless game: pay out its points and keep it in your history.
function cashOutSave(save) {
  const st = save.state, per = PER_POINT(st.mode);
  const money = W.settleEndless(wallet, W.stakeById(save.stake), save.bring || 0, st.scores[0] / per);
  saveWallet();
  const start = st.startScores || [0, 0, 0, 0];
  const order = [0, 1, 2, 3].sort((a, b) => st.scores[b] - st.scores[a] || a - b);
  const final = [0, 1, 2, 3].map((s) => ({ seat: s, score: st.scores[s], place: order.indexOf(s) + 1, points: Math.round(((st.scores[s] - start[s]) / per) * 10) / 10 }));
  const av = myAvatar();
  const seatList = [{ name: 'You', tag: myName(), emoji: av.emoji, color: av.color, persona: null, style: 'You' }]
    .concat(save.opponents.map(personaById).map((p) => ({ name: p.name, emoji: p.emoji, color: p.color, persona: p.id, style: p.style })));
  const rec = makeRecord({ mode: modeName(st.mode), cardId: st.cardId, length: 'endless', result: { final, log: st.log, firstDealer: st.firstDealer } }, seatList, save.replays);
  rec.money = money;
  addGame(rec);
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}
$('#continueBtn').onclick = () => { const s = readJSON(SAVE_KEY); if (s) startGame(s); };
$('#historyBtn').onclick = () => openHistory(settings.mode);
$('#historyBack').onclick = () => { renderMenu(); show('menu'); };
$('#bankBtn').onclick = () => bankSheet();
$('#walletAv').onclick = () => profileSheet();
$('#playerName').onclick = () => profileSheet();
$('#shopBtn').onclick = () => shopSheet();
$('#settingsBtn').onclick = () => settingsSheet(false);
