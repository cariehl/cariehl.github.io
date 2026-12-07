// The history page: stats, best hand, the list of games and their hands, and replays.

import { amSort, amTileLongName, amType } from '../american/tiles.js';
import { roundName } from '../game.js';
import { REPLAY_GAMES, clearHistory, deleteGame, loadHistory, losesReplays, modeOf, setStarred, stats } from '../history.js';
import { createReplayView } from '../replay-view.js';
import { tileLongName, typeOf } from '../tiles.js';
import { cnTileLongName, cnType } from '../chinese/tiles.js';
import { $, btn, el, fmt, show, signed } from './dom.js';
import { AM } from './play.js';
import { ask } from './sheets.js';
import { settings } from './state.js';
import { flowersEl, handRow, meldEl, setCnTiles, tileEl } from './tile-els.js';

// Replays open from the history page and go back to it where you left it.
let histScroll = 0;
const REPLAY = createReplayView({
  $, el, tileEl, meldEl, exposureEl: (e) => AM.exposureEl(e), show, roundName, signed, fmt, amSort,
  tileName: (id, am) => (am ? amTileLongName(amType(id)) : id >= 152 ? cnTileLongName(cnType(id)) : tileLongName(typeOf(id))),
  onBack: () => { show('history'); window.scrollTo(0, histScroll); },
});
function openReplay(g, i) {
  histScroll = window.scrollY;
  REPLAY.open(g, i);
}

const MODE_NAME = { riichi: 'riichi', american: 'American', chinese: 'Chinese' };
// The history page's own Riichi / American / Chinese switch: it never changes the menu's game style.
let histMode = settings.mode;
let histStarred = false; // show only starred games
const PLACE = ['1st', '2nd', '3rd', '4th'];
const avEl = (st, cls = '') => `<span class="av ${cls}" style="--c:${st.color}" title="${st.name}">${st.emoji}</span>`;
// Open the history page on one game type's tab.
export function openHistory(mode) { histMode = mode; renderHistory(); show('history'); }

function renderHistory() {
  const body = $('#historyBody');
  body.innerHTML = '';
  const all = loadHistory();
  const am = histMode === 'american', cn = histMode === 'chinese';
  setCnTiles(cn); // Hong Kong hands have no red fives
  const seg = el('div', 'hist-mode');
  for (const [v, label] of [['riichi', 'Riichi'], ['american', 'American'], ['chinese', 'Chinese']]) {
    const n = all.filter((g) => modeOf(g) === v).length;
    const b = el('button', histMode === v ? 'on' : '', `${label} <small>${n}</small>`);
    b.onclick = () => { histMode = v; renderHistory(); };
    seg.appendChild(b);
  }
  body.appendChild(seg);
  const list = all.filter((g) => modeOf(g) === histMode);
  if (!list.length) {
    body.appendChild(el('p', 'empty', `No finished ${MODE_NAME[histMode] || 'riichi'} games yet. They show up here when a game ends.`));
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
  stat(`${s.points > 0 ? '+' : ''}${s.points.toFixed(1)}`, am || cn ? 'points' : 'points (uma)', s.points > 0 ? 'pos' : s.points < 0 ? 'neg' : '');
  stat(signed(s.coins), 'coins', s.coins > 0 ? 'pos' : s.coins < 0 ? 'neg' : '');
  stat(pct(s.wins, s.hands), 'hands won');
  stat(s.wins ? fmt(Math.round(s.winPoints / s.wins)) : '-', 'average win');
  stat(pct(s.dealIns, s.hands), am ? 'fed a win' : 'dealt in');
  if (am) stat(s.wins ? pct(s.jokerless || 0, s.wins) : '-', 'jokerless');
  else if (cn) stat(s.wins ? (s.winFaan / s.wins).toFixed(1) : '-', 'average faan');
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
    } else if (cn) {
      const lim = s.best.items.some((x) => x.limit);
      b.appendChild(el('div', 'hb-head', `<span><b>${lim ? 'Limit hand' : `${s.best.faan} faan`}</b></span><span><b class="gold">${fmt(s.best.points)}</b> ${date}</span>`));
      b.appendChild(el('div', 'meta', s.best.items.map((y) => y.name).join(', ')));
      const row = handRow(s.best.hand, s.best.melds, s.best.tile);
      if (s.best.flowers && s.best.flowers.length) row.appendChild(flowersEl(s.best.flowers));
      b.appendChild(row);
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
    if (await ask({ title: `Delete every ${MODE_NAME[histMode] || 'riichi'} game?`, body: `Your saved games of this style and their stats are removed for good.${nStar ? ` Your ${nStar} starred game${nStar === 1 ? ' is' : 's are'} kept.` : ''}`, ok: 'Delete all', danger: true })) {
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
    `<span class="gr-mid"><b>${g.mode === 'american' ? (g.length === 'endless' ? 'Endless' : g.length === 'east' ? 'Short game' : 'Long game') : lengthName(g.mode, g.length)}</b><span class="meta">${g.tournament ? 'Tournament · ' : ''}${when}</span></span>` +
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
  const am = g.mode === 'american' || g.mode === 'chinese';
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
    if (g.mode === 'chinese') {
      if (h.wins.length) {
        const w = h.wins[0];
        title = w.from === null ? `${names[w.seat]} self-drawn` : `${names[w.seat]} off ${names[w.from]}`;
      } else title = `Wall game · ready: ${h.tenpai.length ? h.tenpai.map((s) => names[s]).join(', ') : 'nobody'}`;
      const myDelta = h.deltas[0];
      li.appendChild(el('div', 'hl-head', `<span><b>${roundName(h.round)}</b> ${title}</span><span class="${myDelta > 0 ? 'pos' : myDelta < 0 ? 'neg' : 'meta'}">${signed(myDelta)}</span>`));
      for (const w of h.wins) {
        const lim = w.items.some((x) => x.limit);
        li.appendChild(el('div', 'yk', `<b>${fmt(w.points)}</b> · ${lim ? 'Limit hand' : `${w.faan} faan`}: ${w.items.map((y) => (y.faan > 1 && !y.limit ? `${y.name} ${y.faan}` : y.name)).join(', ')}`));
        const row = handRow(w.hand, w.melds, w.tile);
        if (w.flowers && w.flowers.length) row.appendChild(flowersEl(w.flowers));
        li.appendChild(row);
      }
      replayBtn(li, i);
      ul.appendChild(li);
      return;
    }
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

function lengthName(mode, length, tournament = false) {
  const t = tournament ? ' · tournament' : '';
  if (mode === 'chinese') return `Chinese · ${length === 'endless' ? 'endless' : length === 'east' ? 'East round' : 'half game'}${t}`;
  if (length === 'endless') return mode === 'american' ? 'American · endless' : 'Endless';
  if (mode === 'american') return `American · ${length === 'east' ? 'short' : 'long'} game${t}`;
  return (length === 'east' ? 'East round' : 'Half game') + t;
}
