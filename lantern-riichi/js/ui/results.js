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
import { txt } from '../text.js';
import { yakuName } from '../yaku-names.js';

function winTitle(w, kind, names) {
  const you = w.seat === 0 ? '.you' : '';
  if (kind === 'tsumo') return txt(`results.winTsumo${you}`, { who: names[w.seat] });
  return txt(`results.winRon${you}`, { who: names[w.seat], from: names[w.from] });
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
  const you = w.seat === 0 ? '.you' : '';
  b.appendChild(el('h2', '', w.from === null ? txt(`results.cn.winSelf${you}`, { who: names[w.seat] }) : txt(`results.cn.winDiscard${you}`, { who: names[w.seat], from: names[w.from] })));
  const limit = w.items.some((x) => x.limit);
  b.appendChild(el('p', 'sub', txt('results.cn.sub', { round: roundName(rec.round), value: limit ? txt('results.cn.limitHand') : txt('results.cn.faan', { n: w.faan }) })));
  const row = handRow(w.hand, w.melds, w.tile);
  if (w.flowers && w.flowers.length) row.appendChild(flowersEl(w.flowers));
  b.appendChild(row);
  const ul = el('ul', 'yaku');
  for (const y of w.items) ul.appendChild(el('li', '', `<span>${y.name} <small class="cn-name">${y.cn}</small></span><span>${y.limit ? txt('results.cn.limit') : txt('results.cn.faan', { n: y.faan })}</span>`));
  b.appendChild(ul);
  const raw = w.items.reduce((n, x) => n + (x.limit ? 0 : x.faan), 0);
  const capped = !limit && raw > w.faan;
  b.appendChild(el('div', 'total', `<span>${txt('results.cn.faan', { n: w.faan })}${limit ? ` <small>${txt('results.cn.limit')}</small>` : capped ? ` <small>${txt('results.cn.capped')}</small>` : ''}</span><span>${fmt(w.points)}</span>`));
  return b;
}

function winBlock(w, rec, names) {
  const b = el('div', 'win-block');
  b.appendChild(el('h2', '', winTitle(w, rec.kind, names)));
  const pointsText = yakuName(w.limit) || txt('yaku.hanFu', { han: w.han, fu: w.fu });
  const round = rec.honba ? txt('results.roundHonba', { round: roundName(rec.round), honba: rec.honba }) : roundName(rec.round);
  b.appendChild(el('p', 'sub', w.pao !== null && w.pao !== undefined ? txt(w.pao === 0 ? 'results.subLiable.you' : 'results.subLiable', { round, value: pointsText, who: names[w.pao] }) : txt('results.sub', { round, value: pointsText })));
  b.appendChild(handRow(w.hand, w.melds, w.tile));
  b.appendChild(indicatorsEl(rec, w));
  const ul = el('ul', 'yaku');
  for (const y of w.yaku) ul.appendChild(el('li', '', `<span>${yakuName(y.name)}</span><span>${typeof y.han === 'number' ? txt('yaku.han', { han: y.han }) : yakuName(y.han)}</span>`));
  b.appendChild(ul);
  b.appendChild(el('div', 'total', `<span>${w.yakuman ? yakuName(w.limit) : txt('results.hanFu', { han: w.han, fu: w.fu })}${!w.yakuman && w.limit ? ` <small>${yakuName(w.limit)}</small>` : ''}</span><span>${fmt(w.points)}</span>`));
  return b;
}

// The whole dead-wall indicator set after a hand: dora indicators on top, ura below, all
// turned face up. Ones that didn't count (not flipped, or ura without riichi) are faded.
function indicatorsEl(rec, w = null) {
  const box = el('div', 'res-dora');
  const ind = rec.indicators;
  if (!ind) { // hands saved before the full set was kept
    const d1 = el('div', '', `<small>${txt('results.doraIndicators')}</small>`);
    d1.appendChild(tilesRow(rec.dora || [], { dora: false }));
    box.appendChild(d1);
    if (w && w.riichi && w.ura && w.ura.length) {
      const d2 = el('div', '', `<small>${txt('results.uraIndicators')}</small>`);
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
  row(ind.dora, txt('results.dora'), (i) => i < ind.shown);
  row(ind.ura, txt('results.ura'), (i) => uraCounts && i < ind.shown);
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
      card.appendChild(el('h2', '', cn ? txt('results.wallGame') : nagashi.length ? txt('results.nagashi') : txt('results.exhaustive')));
      const ready = rec.tenpai.map((s) => names[s]);
      if (cn) card.appendChild(el('p', 'sub', txt('results.wallGameNote')));
      else card.appendChild(el('p', 'sub', nagashi.length ? txt('results.nagashiNote', { who: nagashi.map((s) => names[s]).join(` ${txt('common.and')} `) }) : ready.length ? txt(ready.length === 1 && ready[0] !== txt('common.you') ? 'results.readyOne' : 'results.readyMany', { who: andList(ready) }) : txt('results.readyNone')));
      for (const h of rec.hands) {
        // "Kame was waiting on" followed by pictures of the winning tiles, then the hand itself
        const line = el('div', 'res-waits');
        line.appendChild(el('span', 'sub', txt(h.seat === 0 ? 'results.waitingOn.you' : 'results.waitingOn', { who: names[h.seat] })));
        const tiles = el('span', 'tiles');
        for (const t of h.waits) tiles.appendChild(typeTile(t, { dora: false }));
        line.appendChild(tiles);
        card.appendChild(line);
        const row = handRow(h.hand, h.melds);
        if (h.flowers && h.flowers.length) row.appendChild(flowersEl(h.flowers));
        card.appendChild(row);
      }
    } else {
      card.appendChild(el('h2', '', txt('results.abortive')));
      const c = rec.caller;
      if (c) {
        const you = c.seat === 0;
        card.appendChild(el('p', 'sub', txt(you ? 'results.nineCalled.you' : 'results.nineCalled', { who: names[c.seat] })));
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
    btns.appendChild(btn(rec.last ? txt('results.seeResults') : txt('results.nextHand'), 'big', () => done()));
    card.appendChild(btns);
  });
}

// Endless games: a line with what your points are worth, above the buttons, and a Cash out button
// beside Next hand that shows the profit against what you brought. The game ends once this sheet closes.
export function addCashOut(card, btns, rec, done) {
  const g = game;
  if (!g || !g.endless || rec.last) return;
  const value = cashValue(g);
  card.appendChild(el('p', 'sub cash-have', txt('results.youHave', { coins: coins(value) })));
  const profit = value - (g.bring || 0);
  const tone = profit > 0 ? 'pos' : profit < 0 ? 'neg' : '';
  btns.appendChild(btn(txt('results.cashOut', { profit: `<span class="${tone}">🪙 ${signed(profit)}</span>` }), 'ghost', () => { g.cashOut = true; done(); }));
}

export function endSheet(res, g, money) {
  return openSheet((card, done) => {
    const me = res.final.find((f) => f.seat === 0);
    card.appendChild(el('h2', '', res.endless ? (res.cashedOut ? txt('results.cashedOut') : txt('results.outOfPoints')) : txt(`results.place${me.place}`)));
    card.appendChild(el('p', 'sub', txt('results.lasted', { game: gameDescription(g), n: res.log.length })));
    card.appendChild(standingsTable(res.final, seats, g.mode === 'american' || g.mode === 'chinese'));
    if (money && money.buyIn) {
      const m = el('div', 'money');
      const paid = `<div><small>${money.endless ? txt('results.money.cashedOut') : txt('results.money.payout')}</small><b>${coins(money.payout)}</b></div>`;
      m.innerHTML = `<div><small>${money.endless ? txt('results.money.brought') : txt('results.money.buyIn')}</small><b>${coins(money.buyIn)}</b></div>${paid}<div><small>${txt('results.money.profit')}</small><b class="${money.profit > 0 ? 'pos' : money.profit < 0 ? 'neg' : ''}">${signed(money.profit)}</b></div><div><small>${txt('results.money.wallet')}</small><b>${coins(wallet.coins)}</b></div>`;
      card.appendChild(m);
      if (money.repaid) card.appendChild(el('p', 'sub', txt('results.repaid', { repaid: coins(money.repaid), debt: coins(wallet.debt) })));
      else if (wallet.debt) card.appendChild(el('p', 'sub', txt('results.debt', { debt: coins(wallet.debt) })));
    }
    const btns = el('div', 'sheet-btns');
    if (g.online) {
      // the host goes back to the table's lobby with the same friends; a friend waits there
      const host = g.online.role === 'host';
      if (!host) card.appendChild(el('p', 'sub', txt('online.nextGame')));
      btns.appendChild(btn(txt(host ? 'online.closeTable' : 'online.leaveTable'), 'ghost', () => { done(); g.online.leave(); setGame(null); renderMenu(); show('menu'); }));
      if (host) btns.appendChild(btn(txt('results.playAgain'), 'big', () => { done(); setGame(null); renderMenu(); show('menu'); g.online.again(); }));
      card.appendChild(btns);
      return;
    }
    btns.appendChild(btn(txt('results.history'), 'ghost', () => { done(); setGame(null); openHistory(modeName(g.mode)); }));
    btns.appendChild(btn(txt('results.mainMenu'), 'ghost', () => { done(); setGame(null); renderMenu(); show('menu'); }));
    btns.appendChild(btn(txt('results.playAgain'), 'big', () => {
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
  const mode = g.mode === 'american' ? 'am' : g.mode === 'chinese' ? 'cn' : 'riichi';
  const len = g.length === 'endless' ? 'endless' : g.length === 'east' ? 'east' : 'south';
  return txt(`results.was.${mode}.${len}`);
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
