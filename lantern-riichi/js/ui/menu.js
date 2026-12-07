// The main menu: game type, opponents, length, stakes and Sit down, and starting over
// a saved game.

import * as W from '../wallet.js';
import { SECRET_PERSONA, personaById } from '../bots.js';
import { addGame, makeRecord } from '../history.js';
import { cardById } from '../american/card.js';
import { RULES } from '../game.js';
import { cardsSheet } from './cards.js';
import { $, coins, el, fmt, show, signed } from './dom.js';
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
  // American: the selected card, under Game Type, with a button to change it
  $('#cardCur').hidden = $('#cardHead').hidden = !am;
  if (am) $('#cardName').textContent = cardById(settings.amCard).name;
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
    const intro = el('div', 'seat-intro');
    intro.appendChild(seatMap(seat));
    intro.appendChild(el('p', 'sub', 'Pick who sits here. Each character has their own personality and playstyle. The same character can sit in multiple seats.'));
    card.appendChild(intro);
    const grid = el('div', 'persona-grid');
    // Sid, the test-only bot, is never offered here; he shows only if a test seated him
    const list = cast().concat(myOpps()[seat] === SECRET_PERSONA.id ? [SECRET_PERSONA] : []);
    for (const p of list) {
      const b = el('button', 'persona' + (myOpps()[seat] === p.id ? ' on' : ''));
      const elsewhere = myOpps().filter((x, i) => i !== seat && x === p.id).length;
      b.innerHTML = `<span class="av" style="--c:${p.color}">${p.emoji}</span><b>${p.name}</b><span class="style">${p.style}</span>${elsewhere ? '<span class="seat-note">Also sitting in another seat</span>' : ''}<p>${blurbOf(p)}</p>`;
      b.onclick = () => { myOpps()[seat] = p.id; saveSettings(); close(); };
      grid.appendChild(b);
    }
    card.appendChild(grid);
  });
}

// A small top-down view of the table: you at the bottom, the seat being picked lit up.
// Seats run in turn order, so seat 0 is on your right, 1 across and 2 on your left.
function seatMap(seat) {
  const map = el('div', 'seat-map');
  map.setAttribute('role', 'img');
  map.setAttribute('aria-label', ['The seat on your right', 'The seat across from you', 'The seat on your left'][seat] + ' is highlighted.');
  map.appendChild(el('div', 'sm-table'));
  const me = myAvatar();
  const spots = [['you', me, true]].concat([0, 1, 2].map((i) => [['right', 'top', 'left'][i], personaById(myOpps()[i]), i === seat]));
  for (const [pos, p, lit] of spots) {
    const s = el('span', `av sm-seat sm-${pos}` + (pos === 'you' ? ' me' : lit ? ' lit' : ''));
    if (p) { s.style.setProperty('--c', p.color); s.textContent = p.emoji; } else s.textContent = '+';
    map.appendChild(s);
  }
  map.appendChild(el('span', 'sm-label', 'You'));
  return map;
}

// Three different opponents at random.
function randomOpponents() {
  settings[oppKey()] = cast().map((p) => p.id).sort(() => Math.random() - 0.5).slice(0, 3);
  saveSettings();
  renderMenu();
}

$('#oppRandom').onclick = () => randomOpponents();
for (const b of document.querySelectorAll('#modeSeg button')) b.onclick = () => { settings.mode = b.dataset.v; saveSettings(); renderMenu(); };
$('#cardBtn').onclick = () => cardsSheet();
$('#stakeInfoBtn').onclick = () => stakesSheet();

// The Table Stakes ⓘ panel: a short intro, the stakes table for standard or Endless games
// (whichever Game Length is picked), how your result is counted, and a one-line example in the
// picked game type and stake. Colours tie the parts together: buy-in or coins brought in gold,
// uma or points in teal, coins per uma in violet, and what you get back in green.
function stakesSheet() {
  openSheet((card, done) => {
    sheetHead(card, 'Table Stakes', { close: done });
    card.appendChild(stakesInfo());
  });
}

export function stakesInfo(mode = settings.mode, endless = settings.length === 'endless', stakeId = settings.stake) {
  const m = modeName(mode);
  const per = PER_POINT(m);
  const picked = W.stakeById(stakeId);
  const st = picked.rate ? picked : W.stakeById('low'); // the example needs coins at stake
  const inC = (t) => `<span class="stk-in">${t}</span>`, pt = (t) => `<span class="stk-pt">${t}</span>`;
  const rate = (t) => `<span class="stk-rate">${t}</span>`, out = (t) => `<span class="stk-out">${t}</span>`;
  const name = (x) => x.name.replace(' stakes', '');
  const uma = m === 'riichi' && !endless; // riichi games are settled in uma; the rest by score
  const unit = uma ? 'uma' : `${fmt(per)} points`;
  const table = (head, rows) => `<table class="stk-table"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  const stakeRows = W.STAKES.filter((x) => !endless || x.rate).map((x) => `<tr class="${x.id === picked.id ? 'on' : ''}"><td>${name(x)}</td>`
    + `<td>${endless ? inC(coins(W.endlessMin(x))) : x.buyIn ? inC(coins(x.buyIn)) : 'Free'}</td><td>${x.rate ? rate(coins(x.rate)) : '–'}</td></tr>`);
  const stakes = table(['Stakes', endless ? 'Bring at least' : 'Buy-in', `Each ${unit}`], stakeRows);
  let html;
  if (endless) {
    const bring = 50 * st.rate, end = 62;
    html = `<p>An Endless game has no buy-in. Instead you ${inC('bring coins')}, and they become your starting points. You can cash out after any hand, and your points turn back into coins at the same rate.</p>
      ${stakes}
      <p>For example, if you bring ${inC(coins(bring))} to a ${name(st)} table, you start on ${pt(fmt(50 * per))} points. If you cash out on ${pt(fmt(end * per))}, you leave with ${out(coins(end * st.rate))}. If you run out of points, you leave with nothing.</p>`;
  } else if (uma) {
    const places = RULES.uma.map((u, i) => u + (i ? 0 : RULES.oka)); // 1st also gets the oka
    const won = 3 + places[1], pay = st.buyIn + won * st.rate;
    html = `<p>When you sit down at a table, you pay a ${inC('buy-in')}. How well you do decides whether you walk away with a profit or a loss, but you can never lose more than your buy-in.</p>
      ${stakes}
      <p>Your ${pt('<i>uma</i>')} comes from your score and your placement. You earn 1 uma for every 1,000 points above ${fmt(RULES.returnPoints)}, or lose 1 for every 1,000 below it. Then you get a bonus for your place.</p>
      ${table(['Place', 'Bonus uma'], places.map((u, i) => `<tr><td>${['1st', '2nd', '3rd', '4th'][i]}</td><td>${pt(signed(u))}</td></tr>`))}
      <p>For example, if you finish 2nd with ${fmt(RULES.returnPoints + 3000)} points at a ${name(st)} table, you earn 3 + ${places[1]} = ${pt(`${won} uma`)}. You walk away with ${inC(coins(st.buyIn))} + ${won} × ${rate(coins(st.rate))} = ${out(coins(pay))}.</p>`;
  } else {
    const end = 8 * per, pay = st.buyIn + 8 * st.rate;
    html = `<p>When you sit down at a table, you pay a ${inC('buy-in')}. How well you do decides whether you walk away with a profit or a loss, but you can never lose more than your buy-in.</p>
      ${stakes}
      <p>Everyone starts on 0 points. Every ${fmt(per)} points you finish above 0 wins you coins, and every ${fmt(per)} below 0 costs you coins.</p>
      <p>For example, if you finish on ${pt(signed(end))} at a ${name(st)} table, you walk away with ${inC(coins(st.buyIn))} + 8 × ${rate(coins(st.rate))} = ${out(coins(pay))}.</p>`;
  }
  return el('div', 'stk-info', html);
}
for (const b of document.querySelectorAll('#lengthSeg button')) b.onclick = () => { settings.length = b.dataset.v; saveSettings(); renderMenu(); };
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
