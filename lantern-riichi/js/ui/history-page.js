// The history page: stats, best hand, the list of games and their hands, and replays.

import { amSort, amTileLongName, amType } from '../american/tiles.js';
import { roundName } from '../game.js';
import { REPLAY_GAMES, clearHistory, deleteGame, loadHistory, losesReplays, modeOf, setStarred, stats } from '../history.js';
import { createReplayView } from '../replay-view.js';
import { tileLongName, typeOf, winDoraTypes } from '../tiles.js';
import { cnTileLongName, cnType } from '../chinese/tiles.js';
import { scoreBadge } from '../score-badge.js';
import { $, btn, el, fmt, show, signed } from './dom.js';
import { AM } from './play.js';
import { ask } from './sheets.js';
import { settings } from './state.js';
import { flowersEl, handRow, meldEl, setCnTiles, tileEl } from './tile-els.js';
import { txt } from '../text.js';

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

const MODE_NAME = { riichi: txt('history.mode.riichi'), american: txt('history.mode.american'), chinese: txt('history.mode.chinese') };
// The history page's own Riichi / American / Hong Kong switch: it never changes the menu's game style.
let histMode = settings.mode;
let histStarred = false; // show only starred games
const PLACE = [1, 2, 3, 4].map((n) => txt(`common.place${n}`));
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
  for (const [v, label] of [['chinese', txt('common.chinese')], ['riichi', txt('common.riichi')], ['american', txt('common.american')]]) {
    const n = all.filter((g) => modeOf(g) === v).length;
    const b = el('button', histMode === v ? 'on' : '', `${label} <small>${n}</small>`);
    b.onclick = () => { histMode = v; renderHistory(); };
    seg.appendChild(b);
  }
  body.appendChild(seg);
  const list = all.filter((g) => modeOf(g) === histMode);
  if (!list.length) {
    // faded outlines of the game rows to come, so the empty page shows what will fill it
    const ghost = el('div', 'hist-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 3; i++) ghost.appendChild(el('div', 'hg-row', '<i class="hg-place"></i><span class="hg-lines"><i></i><i></i></span><i class="hg-num"></i>'));
    body.appendChild(ghost);
    body.appendChild(el('p', 'empty', txt('history.empty', { mode: MODE_NAME[histMode] || MODE_NAME.riichi })));
    return;
  }
  const s = stats(list);
  const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '-');

  // summary: average place beside a bar of how often you finished where, then the numbers
  const sum = el('section', 'hist-sum');
  const avg = (s.place.reduce((a, n, i) => a + n * (i + 1), 0) / s.games).toFixed(2);
  const top = el('div', 'hs-top');
  top.appendChild(el('div', 'hs-avg', `<b>${avg}</b><small>${txt('history.avgPlace', { n: s.games })}</small>`));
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
  stat(`${s.points > 0 ? '+' : ''}${s.points.toFixed(1)}`, am || cn ? txt('history.stat.points') : txt('history.stat.uma'), s.points > 0 ? 'pos' : s.points < 0 ? 'neg' : '');
  stat(signed(s.coins), txt('history.stat.coins'), s.coins > 0 ? 'pos' : s.coins < 0 ? 'neg' : '');
  stat(pct(s.wins, s.hands), txt('history.stat.won'));
  stat(s.wins ? fmt(Math.round(s.winPoints / s.wins)) : '-', txt('history.stat.avgWin'));
  stat(pct(s.dealIns, s.hands), am ? txt('history.stat.fed') : txt('history.stat.dealtIn'));
  if (am) stat(s.wins ? pct(s.jokerless || 0, s.wins) : '-', txt('history.stat.jokerless'));
  else if (cn) stat(s.wins ? (s.winFaan / s.wins).toFixed(1) : '-', txt('history.stat.avgFaan'));
  else stat(pct(s.riichi, s.hands), txt('history.stat.riichi'));
  stat(pct(s.open, s.hands), am ? txt('history.stat.exposed') : txt('history.stat.opened'));
  stat(pct(s.place[0], s.games), txt('history.stat.first'));
  sum.appendChild(grid);
  body.appendChild(sum);

  if (am) {
    body.appendChild(el('h2', '', txt('history.yourCard')));
    body.appendChild(AM.cardProgressEl());
  }
  if (s.best) {
    body.appendChild(el('h2', '', txt('history.bestHand')));
    const b = el('div', 'hist-best');
    const date = `<span class="meta">${new Date(s.best.date).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>`;
    if (am) {
      b.appendChild(el('div', 'hb-head', `<span><b>${s.best.section}</b>${s.best.jokerless ? txt('history.bestJokerless') : ''}</span><span><b class="gold">${fmt(s.best.points)}</b> ${date}</span>`));
      b.appendChild(el('div', 'meta', s.best.handText));
      b.appendChild(AM.winHandRow(s.best));
    } else if (cn) {
      const lim = s.best.items.some((x) => x.limit);
      b.appendChild(el('div', 'hb-head', `<span><b>${lim ? txt('results.cn.limitHand') : txt('results.cn.faan', { n: s.best.faan })}</b></span><span><b class="gold">${fmt(s.best.points)}</b> ${date}</span>`));
      b.appendChild(el('div', 'meta', s.best.items.map((y) => y.name).join(', ')));
      const row = handRow(s.best.hand, s.best.melds, s.best.tile, { dora: false });
      if (s.best.flowers && s.best.flowers.length) row.appendChild(flowersEl(s.best.flowers));
      b.appendChild(row);
    } else {
      b.appendChild(el('div', 'hb-head', `<span>${scoreBadge(s.best)}</span><span><b class="gold">${fmt(s.best.points)}</b> ${date}</span>`));
      b.appendChild(handRow(s.best.hand, s.best.melds, s.best.tile, { dora: winDoraTypes(s.best, s.best) }));
    }
    body.appendChild(b);
  }
  // games, with a filter for starred ones
  const nStar = list.filter((g) => g.starred).length;
  if (!nStar) histStarred = false;
  const gh = el('h2', 'games-h', txt('history.games'));
  if (nStar) {
    const f = el('button', 'star-filter' + (histStarred ? ' on' : ''), txt('history.starred', { n: nStar }));
    f.onclick = () => { histStarred = !histStarred; renderHistory(); };
    gh.appendChild(f);
  }
  body.appendChild(gh);
  const games = el('div', 'hist-games');
  for (const g of histStarred ? list.filter((x) => x.starred) : list) games.appendChild(gameRow(g));
  body.appendChild(games);
  body.appendChild(el('p', 'hist-note', txt('history.replaysKept', { n: REPLAY_GAMES })));
  const clear = btn(txt('history.clear'), 'danger small', async () => {
    if (await ask({ title: txt('history.clearTitle', { mode: MODE_NAME[histMode] || MODE_NAME.riichi }), body: txt('history.clearBody') + (nStar ? ` ${txt('history.clearKeeps', { n: nStar })}` : ''), ok: txt('history.clearOk'), danger: true })) {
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
  const money = g.money && g.money.buyIn ? `<span class="${g.money.profit >= 0 ? 'pos' : 'neg'}">🪙 ${signed(g.money.profit)}</span>` : `<span class="meta">${txt('history.friendly')}</span>`;
  head.innerHTML = `<span class="medal p${me.place}">${me.place}</span>` +
    `<span class="gr-mid"><b>${lengthName(g.mode, g.length)}</b><span class="meta">${g.online ? txt('history.online', { when }) : g.tournament ? txt('history.tournament', { when }) : when}</span></span>` +
    `<span class="opp">${opp}</span>` +
    `<span class="pts"><b class="${me.points >= 0 ? 'pos' : 'neg'}">${me.points > 0 ? '+' : ''}${me.points.toFixed(1)}</b>${money}</span>`;
  const star = el('button', 'star-btn' + (g.starred ? ' on' : ''), g.starred ? '★' : '☆');
  star.setAttribute('aria-label', g.starred ? txt('history.unstarAria') : txt('history.starAria'));
  star.title = g.starred ? txt('history.starredTitle') : txt('history.starTitle');
  star.onclick = async () => {
    if (g.starred && losesReplays(g.id) && !await ask({ title: txt('history.unstarTitle'), body: txt('history.unstarBody', { n: REPLAY_GAMES }), ok: txt('history.unstarOk'), danger: true })) return;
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
    const b = btn(txt('history.replay'), 'ghost small replay-btn', () => openReplay(g, i));
    $('.hl-head', li).appendChild(b);
  };
  (g.hands || []).forEach((h, i) => {
    if (g.mode === 'american') { const li = AM.historyItem(h, names); replayBtn(li, i); ul.appendChild(li); return; }
    const li = el('li');
    let title = '', right = '';
    if (g.mode === 'chinese') {
      if (h.wins.length) {
        const w = h.wins[0];
        title = w.from === null ? txt('history.cn.self', { who: names[w.seat] }) : txt('history.cn.off', { who: names[w.seat], from: names[w.from] });
      } else title = txt('history.cn.wall', { ready: h.tenpai.length ? h.tenpai.map((s) => names[s]).join(', ') : txt('history.nobody') });
      const myDelta = h.deltas[0];
      li.appendChild(el('div', 'hl-head', `<span><b>${roundName(h.round)}</b> ${title}</span><span class="${myDelta > 0 ? 'pos' : myDelta < 0 ? 'neg' : 'meta'}">${signed(myDelta)}</span>`));
      for (const w of h.wins) {
        const lim = w.items.some((x) => x.limit);
        li.appendChild(el('div', 'yk', `<b>${fmt(w.points)}</b> · ${lim ? txt('results.cn.limitHand') : txt('results.cn.faan', { n: w.faan })}: ${w.items.map((y) => (y.faan > 1 && !y.limit ? `${y.name} ${y.faan}` : y.name)).join(', ')}`));
        const row = handRow(w.hand, w.melds, w.tile, { dora: false });
        if (w.flowers && w.flowers.length) row.appendChild(flowersEl(w.flowers));
        li.appendChild(row);
      }
      replayBtn(li, i);
      ul.appendChild(li);
      return;
    }
    if (h.kind === 'ron' || h.kind === 'tsumo') {
      title = h.wins.map((w) => (h.kind === 'tsumo' ? txt('history.tsumo', { who: names[w.seat] }) : txt('history.ron', { who: names[w.seat], from: names[w.from] }))).join(' & ');
      right = h.wins.map((w) => fmt(w.points)).join(' / ');
    } else if (h.kind === 'draw') {
      title = h.nagashi && h.nagashi.length ? txt('results.nagashi') : txt('history.draw', { ready: h.tenpai.length ? h.tenpai.map((s) => names[s]).join(', ') : txt('history.nobody') });
    } else title = txt('history.abort', { reason: h.reason });
    const myDelta = h.deltas[0];
    li.appendChild(el('div', 'hl-head', `<span><b>${roundName(h.round)}${h.honba ? `-${h.honba}` : ''}</b> ${title}</span><span class="${myDelta > 0 ? 'pos' : myDelta < 0 ? 'neg' : 'meta'}">${signed(myDelta)}</span>`));
    for (const w of h.wins || []) {
      li.appendChild(el('div', 'yk', `${right ? `<b>${fmt(w.points)}</b>` : ''}${scoreBadge(w)}`));
      li.appendChild(handRow(w.hand, w.melds, w.tile, { dora: winDoraTypes(h, w) }));
    }
    replayBtn(li, i);
    ul.appendChild(li);
  });
  box.appendChild(ul);
  if (g.hands && g.hands.length && !(g.replays && g.replays.some(Boolean))) box.appendChild(el('p', 'hist-note', txt('history.noReplays', { n: REPLAY_GAMES })));
  const del = btn(txt('history.delete'), 'danger small', async () => {
    if (await ask({ title: txt('history.deleteTitle'), body: txt('history.deleteBody'), ok: txt('history.deleteOk'), danger: true })) { deleteGame(g.id); renderHistory(); }
  });
  del.classList.add('gd-del');
  box.appendChild(del);
}

// A game's row title: its length (and Hong Kong's game type, since the riichi page shows both).
function lengthName(mode, length) {
  const m = mode === 'american' ? 'am' : mode === 'chinese' ? 'cn' : 'riichi';
  return txt(`history.length.${m}.${length === 'endless' ? 'endless' : length === 'east' ? 'east' : 'south'}`);
}
