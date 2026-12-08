// Result sheets: the end of a hand (wins, draws, the dora indicators, score changes) and the
// end of a game (standings and coins).

import * as W from '../wallet.js';
import { roundName } from '../game.js';
import { typeOf } from '../tiles.js';
import { andList, btn, coins, el, fmt, show, signed } from './dom.js';
import { openHistory } from './history-page.js';
import { renderMenu } from './menu.js';
import { startGame } from './play.js';
import { openSheet } from './sheets.js';
import { OPP_KEY, cashValue, game, modeName, saveSettings, seats, setGame, settings, wallet } from './state.js';
import { flowersEl, handRow, tileEl, tilesRow, typeTile } from './tile-els.js';

function winTitle(w, kind, names) {
  const verb = w.seat === 0 ? 'win' : 'wins';
  if (kind === 'tsumo') return `${names[w.seat]} ${verb} by tsumo`;
  return `${names[w.seat]} ${verb} by ron from ${names[w.from]}`;
}

export function deltasEl(d, scoresAfter) {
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

// Hong Kong: a win, its faan items (with their Chinese names), the flowers and what it paid.
export function cnWinBlock(w, rec, names) {
  const b = el('div', 'win-block');
  const verb = w.seat === 0 ? 'win' : 'wins';
  b.appendChild(el('h2', '', w.from === null ? `${names[w.seat]} ${verb} on a self-drawn tile` : `${names[w.seat]} ${verb} on ${names[w.from]}’s discard`));
  const limit = w.items.some((x) => x.limit);
  b.appendChild(el('p', 'sub', `${roundName(rec.round)} · ${limit ? 'Limit hand' : `${w.faan} faan`}`));
  const row = handRow(w.hand, w.melds, w.tile);
  if (w.flowers && w.flowers.length) row.appendChild(flowersEl(w.flowers));
  b.appendChild(row);
  const ul = el('ul', 'yaku');
  for (const y of w.items) ul.appendChild(el('li', '', `<span>${y.name} <small class="cn-name">${y.cn}</small></span><span>${y.limit ? 'Limit' : `${y.faan} faan`}</span>`));
  b.appendChild(ul);
  const raw = w.items.reduce((n, x) => n + (x.limit ? 0 : x.faan), 0);
  const capped = !limit && raw > w.faan;
  b.appendChild(el('div', 'total', `<span>${w.faan} faan${limit ? ' <small>Limit</small>' : capped ? ' <small>The most a hand can score</small>' : ''}</span><span>${fmt(w.points)}</span>`));
  return b;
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

export function handSheet(rec, g) {
  const names = seats.map((s) => s.name);
  return openSheet((card, done) => {
    const cn = g.mode === 'chinese';
    if (rec.kind === 'ron' || rec.kind === 'tsumo') {
      for (const w of rec.wins) card.appendChild(cn ? cnWinBlock(w, rec, names) : winBlock(w, rec, names));
    } else if (rec.kind === 'draw') {
      const nagashi = rec.nagashi || [];
      card.appendChild(el('h2', '', cn ? 'Wall game' : nagashi.length ? 'Nagashi mangan' : 'Exhaustive draw'));
      const ready = rec.tenpai.map((s) => names[s]);
      if (cn) card.appendChild(el('p', 'sub', 'Nobody won before the wall ran out, so nobody pays. The dealer keeps the deal.'));
      else card.appendChild(el('p', 'sub', nagashi.length ? `${nagashi.map((s) => names[s]).join(' and ')} discarded only terminals and honors.` : ready.length ? `${andList(ready)} ${ready.length === 1 && ready[0] !== 'You' ? 'was' : 'were'} ready.` : 'Nobody was ready.'));
      for (const h of rec.hands) {
        // "Kame was waiting on" followed by pictures of the winning tiles, then the hand itself
        const line = el('div', 'res-waits');
        line.appendChild(el('span', 'sub', `${names[h.seat]} ${h.seat === 0 ? 'were' : 'was'} waiting on`));
        const tiles = el('span', 'tiles');
        for (const t of h.waits) tiles.appendChild(typeTile(t, { dora: false }));
        line.appendChild(tiles);
        card.appendChild(line);
        const row = handRow(h.hand, h.melds);
        if (h.flowers && h.flowers.length) row.appendChild(flowersEl(h.flowers));
        card.appendChild(row);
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
    addCashOut(card, btns, rec, done);
    btns.appendChild(btn(rec.last ? 'See results' : 'Next hand', 'big', () => done()));
    card.appendChild(btns);
  });
}

// Endless games: a line with what your points are worth, above the buttons, and a Cash out button
// beside Next hand that shows the profit against what you brought. The game ends once this sheet closes.
export function addCashOut(card, btns, rec, done) {
  const g = game;
  if (!g || !g.endless || rec.last) return;
  const value = cashValue(g);
  card.appendChild(el('p', 'sub cash-have', `You have ${coins(value)}.`));
  const profit = value - (g.bring || 0);
  const tone = profit > 0 ? 'pos' : profit < 0 ? 'neg' : '';
  btns.appendChild(btn(`Cash out <span class="${tone}">🪙 ${signed(profit)}</span>`, 'ghost', () => { g.cashOut = true; done(); }));
}

export function endSheet(res, g, money) {
  return openSheet((card, done) => {
    const me = res.final.find((f) => f.seat === 0);
    card.appendChild(el('h2', '', res.endless ? (res.cashedOut ? 'Cashed out' : 'Out of points') : ['First place!', 'Second place', 'Third place', 'Fourth place'][me.place - 1]));
    card.appendChild(el('p', 'sub', `${gameDescription(g)} It lasted ${res.log.length === 1 ? '1 hand' : `${res.log.length} hands`} and is saved in your history.`));
    card.appendChild(standingsTable(res.final, seats, g.mode === 'american' || g.mode === 'chinese'));
    if (money && money.buyIn) {
      const m = el('div', 'money');
      const paid = money.endless ? `<div><small>Cashed out</small><b>${coins(money.payout)}</b></div>` : `<div><small>Payout</small><b>${coins(money.payout)}</b></div>`;
      m.innerHTML = `<div><small>${money.endless ? 'Brought' : 'Buy-in'}</small><b>${coins(money.buyIn)}</b></div>${paid}<div><small>Profit</small><b class="${money.profit > 0 ? 'pos' : money.profit < 0 ? 'neg' : ''}">${signed(money.profit)}</b></div><div><small>Wallet</small><b>${coins(wallet.coins)}</b></div>`;
      card.appendChild(m);
      if (money.repaid) card.appendChild(el('p', 'sub', `${coins(money.repaid)} went to the bank. You still owe ${coins(wallet.debt)}.`));
      else if (wallet.debt) card.appendChild(el('p', 'sub', `You owe the bank ${coins(wallet.debt)}.`));
    }
    const btns = el('div', 'sheet-btns');
    btns.appendChild(btn('History', 'ghost', () => { done(); setGame(null); openHistory(modeName(g.mode)); }));
    btns.appendChild(btn('Main menu', 'ghost', () => { done(); setGame(null); renderMenu(); show('menu'); }));
    btns.appendChild(btn('Play again', 'big', () => {
      done();
      setGame(null);
      // same opponents, length and table, if the wallet covers the buy-in
      settings[OPP_KEY[modeName(g.mode)]] = g.opponents.slice();
      settings.length = g.length;
      settings.mode = modeName(g.mode);
      settings.stake = g.stake.id;
      if (g.endless) settings.bring = g.bring;
      saveSettings();
      if (g.endless ? W.canEndless(wallet, g.stake) : W.canAfford(wallet, g.stake)) startGame(null);
      else { renderMenu(); show('menu'); }
    }));
    card.appendChild(btns);
  });
}

// "This was a half game." for the end-of-game sheet.
function gameDescription(g) {
  const cn = g.mode === 'chinese' ? 'Hong Kong ' : '';
  const kind = g.length === 'endless' ? (g.mode === 'american' ? 'endless American game' : `endless ${cn}game`)
    : g.mode === 'american' ? `${g.length === 'east' ? 'short' : 'long'} American game` : g.length === 'east' ? `${cn}East-round game` : `${cn}half game`;
  return `This was ${/^[aeiouAEIOU]/.test(kind) ? 'an' : 'a'} ${kind}.`;
}

// "A, B and C"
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
