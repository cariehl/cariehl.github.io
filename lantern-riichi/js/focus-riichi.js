// Riichi focus mode: the numbers behind your hand and three ways to lay them out on one screen,
// picked in Settings (Focus layout):
//   split   shanten by hand type, Tiles that help | Discards, and a carousel of target hands
//   waits   a carousel of the wait shapes you could win on (3m6m), the tiles that lead to each, its value,
//           and on your hand tiles how many waits each cut keeps and how dangerous it is
//   matrix  every tile type in a 4×9 grid, coloured by what it does for you, with stats beside
// Split and Waits are built on target hands (targets.js): ready hands within 3 draws.
// ui.js passes `d` (the same helpers focus.js gets).

import { typeOf, counts, isYaochu, suitOf, doraOf, isRed } from './tiles.js';
import { shanten, shantenRegular, shantenChiitoi, shantenKokushi } from './shanten.js';
import { dangerReport } from './bots.js';

const SUITS = ['Man', 'Pin', 'Sou'];
const HONOR_NAMES = ['East', 'South', 'West', 'North', 'White', 'Green', 'Red'];
import { findTargets, sortTargets, helpers, targetsKept, waitSets, allNeedRiichi, MAX_SHANTEN } from './targets.js';

export const LAYOUTS = [['split', 'Split'], ['waits', 'Waits'], ['matrix', 'Matrix']];

// ------------------------------------------------------------ the numbers

export function analyze(g, d, ui) {
  const H = g.h, p = H.players[0];
  const melds = p.melds.length;
  const full = p.hand.length % 3 === 2;
  const rem = d.visibleRemaining(0, p.hand);
  const c = counts(p.hand);
  const { danger, threats } = dangerReport(g, 0);
  const anyThreat = threats.some((x) => x > 0);
  const accepts = (cc, s) => {
    const out = [];
    for (let t = 0; t < 34; t++) {
      if (!rem[t] || cc[t] >= 4) continue;
      cc[t]++;
      if (shanten(cc, melds) < s) out.push(t);
      cc[t]--;
    }
    return out;
  };
  const sum = (acc) => acc.reduce((a, t) => a + rem[t], 0);
  let discards = [], s, acc;
  if (full) {
    const allowed = ui.turn ? ui.turn.opts.discards : p.hand;
    const done = new Set();
    for (const id of allowed) {
      const t = typeOf(id);
      if (done.has(t)) continue;
      done.add(t);
      c[t]--;
      const sh = shanten(c, melds);
      const a = sh >= 0 ? accepts(c, sh) : [];
      discards.push({ id, t, s: sh, acc: a, n: sum(a), danger: danger[t] });
      c[t]++;
    }
    discards.sort((a, b) => a.s - b.s || b.n - a.n || a.danger - b.danger || a.t - b.t);
    s = discards.length ? discards[0].s : shanten(c, melds);
    acc = discards.length ? discards[0].acc : [];
  } else {
    s = shanten(c, melds);
    acc = s >= 0 ? accepts(c, s) : [];
  }
  const doraT = new Set(H.doraInd.slice(0, H.doraShown).map((id) => doraOf(typeOf(id))));
  const mine = p.hand.concat(p.melds.flatMap((m) => m.tiles));
  const dora = mine.filter((id) => doraT.has(typeOf(id))).length + mine.filter(isRed).length;
  return {
    g, p, full, rem, c, s, acc, accN: sum(acc), discards, danger, threats, anyThreat, dora, doraT,
    std: shantenRegular(c, melds),
    pairs: melds ? null : shantenChiitoi(c),
    orphans: melds ? null : shantenKokushi(c),
    yaku: yakuPaths(g, p, p.hand, s),
    wall: H.wall.length,
  };
}

// Rough distance (tiles to change) to the yaku a hand can plan on. d null: out of reach.
export function yakuPaths(g, p, hand, s) {
  const c = counts(hand);
  const meldTypes = p.melds.flatMap((m) => m.tiles.map(typeOf));
  const all = counts(hand.concat(p.melds.flatMap((m) => m.tiles)));
  const closed = p.melds.every((m) => m.kind === 'ankan');
  const ready = (x) => Math.max(0, x);
  const out = [];
  out.push(closed
    ? { name: 'Riichi', short: 'Riichi', han: 1, d: ready(s), why: s <= 0 ? 'You’re ready, so you can declare riichi on your turn.' : 'Any closed hand can declare riichi once it’s ready.' }
    : { name: 'Riichi', short: 'Riichi', han: 1, d: null, why: 'You need a closed hand to declare riichi.' });
  const yao = hand.filter((id) => isYaochu(typeOf(id))).length;
  const meldYao = meldTypes.some(isYaochu);
  out.push({ name: 'All Simples', short: 'Tanyao', han: 1, d: meldYao ? null : yao, why: meldYao ? 'One of your calls has a terminal or honor in it.' : yao ? `Swap out your ${yao === 1 ? 'one terminal or honor tile' : `${yao} terminal and honor tiles`}.` : 'You have no terminals or honors.', count: `${yao} 1/9/honor` });
  const seatW = 27 + g.seatWind(0), roundW = 27 + g.roundWind;
  for (const t of [...new Set([31, 32, 33, seatW, roundW])]) {
    const n = all[t];
    if (n < 2) continue;
    const both = t === seatW && t === roundW;
    const nm = HONOR_NAMES[t - 27] + (t >= 31 ? ' dragon' : '') + (both ? ' (seat+round)' : t === seatW ? ' (seat)' : t === roundW ? ' (round)' : '');
    out.push({ name: nm, short: HONOR_NAMES[t - 27], han: both ? 2 : 1, d: n >= 3 ? 0 : 1, why: n >= 3 ? 'You have the triplet.' : 'You have a pair. One more makes the triplet.', count: `${n} held` });
  }
  let bestSuit = 0, bestOff = 99, bestOffFull = 99;
  for (let su = 0; su < 3; su++) {
    let off = 0, offFull = 0;
    for (let t = 0; t < 34; t++) {
      if (!all[t]) continue;
      const ts = suitOf(t);
      if (ts !== su && ts !== 3) off += all[t];
      if (ts !== su) offFull += all[t];
    }
    if (off < bestOff || (off === bestOff && offFull < bestOffFull)) { bestOff = off; bestOffFull = offFull; bestSuit = su; }
  }
  const meldOff = meldTypes.some((t) => suitOf(t) !== bestSuit && suitOf(t) !== 3);
  const meldOffFull = meldTypes.some((t) => suitOf(t) !== bestSuit);
  out.push({ name: `Half Flush (${SUITS[bestSuit]})`, short: `Honitsu ${SUITS[bestSuit][0].toLowerCase()}`, han: closed ? 3 : 2, d: meldOff ? null : bestOff, why: bestOff ? `${bestOff === 1 ? '1 of your tiles isn’t' : `${bestOff} of your tiles aren’t`} ${SUITS[bestSuit]} or honors.` : 'Your hand is one suit plus honors.', count: `${bestOff} off-suit` });
  if (bestOffFull <= 6) out.push({ name: `Full Flush (${SUITS[bestSuit]})`, short: `Chinitsu ${SUITS[bestSuit][0].toLowerCase()}`, han: closed ? 6 : 5, d: meldOffFull ? null : bestOffFull, why: bestOffFull ? `${bestOffFull === 1 ? '1 of your tiles isn’t' : `${bestOffFull} of your tiles aren’t`} ${SUITS[bestSuit]}.` : `Your hand is all ${SUITS[bestSuit]}.`, count: `${bestOffFull} off-suit` });
  if (!p.melds.length) {
    const sc = shantenChiitoi(c);
    let pairs = 0;
    for (let t = 0; t < 34; t++) if (c[t] >= 2) pairs++;
    out.push({ name: 'Seven Pairs', short: 'Chiitoi', han: 2, d: ready(sc), why: `You have ${pairs === 1 ? '1 pair' : `${pairs} pairs`} so far.`, count: `${pairs} pairs` });
  }
  let trips = p.melds.filter((m) => m.kind !== 'chi').length, prs = 0;
  const openRun = p.melds.some((m) => m.kind === 'chi');
  for (let t = 0; t < 34; t++) { if (c[t] >= 3) trips++; else if (c[t] === 2) prs++; }
  const tt = 8 - 2 * trips - Math.min(prs, 5 - trips);
  if (trips + prs >= 3) out.push({ name: 'All Triplets', short: 'Toitoi', han: 2, d: openRun ? null : ready(tt), why: openRun ? 'You called a run, so this can’t count.' : `You have ${trips === 1 ? '1 triplet' : `${trips} triplets`} and ${prs === 1 ? '1 pair' : `${prs} pairs`}.`, count: `${trips}T ${prs}P` });
  return out.sort((a, b) => (a.d === null) - (b.d === null) || a.d - b.d);
}

// ------------------------------------------------------------ shared pieces

export function createRiichiLayouts(d) {
  const { el, ui } = d;
  const shWord = (s) => (s === -1 ? 'Win' : s === 0 ? 'Ready' : String(s));
  const pct = (x) => Math.min(99, Math.round(x * 100));
  const awayCell = (v) => `<td class="lx-away ${v === null ? 'no' : v === 0 ? 'win' : v <= 2 ? 'near' : v <= 4 ? 'mid' : ''}">${v === null ? '–' : v === 0 ? '✓' : v}</td>`;

  const lift = (o) => () => { if (ui.turn && ui.turn.opts.discards.includes(o.id)) { ui.selected = o.id; d.render(); } };

  function yakuTable(a, { why = true } = {}) {
    const t = el('table', 'lx-tbl lx-yaku');
    t.appendChild(el('thead', '', `<tr><th>Yaku</th><th class="num">Han</th><th class="num">Away</th>${why ? '<th>Now</th>' : ''}</tr>`));
    const tb = el('tbody');
    for (const y of a.yaku) {
      const tr = el('tr', y.d === null ? 'blocked' : '');
      tr.innerHTML = `<td>${why ? y.name : y.short}</td><td class="num">${y.han}</td>${awayCell(y.d)}${why ? `<td class="muted">${y.count || (y.d === null ? y.why : '')}</td>` : ''}`;
      tb.appendChild(tr);
    }
    t.appendChild(tb);
    return t;
  }

  function stat(label, value, sub = '', cls = '') {
    return el('div', 'lx-stat ' + cls, `<small>${label}</small><b>${value}</b>${sub ? `<span>${sub}</span>` : ''}`);
  }

  const shSub = (a) => `std ${shWord(a.std)}${a.pairs !== null ? ` · chiitoi ${shWord(a.pairs)} · kokushi ${shWord(a.orphans)}` : ''}`;
  function doraStat(a) {
    const box = stat('Dora', String(a.dora), '', 'lx-dora');
    const row = el('span', 'tiles');
    for (const t of a.doraT) row.appendChild(d.typeTile(t));
    box.appendChild(row);
    return box;
  }

  // ------------------------------------------------------------ target hands

  // The search runs in a worker from 2 tiles away (it can take a second at 3); closer hands
  // are quick enough to do on the spot. One result is kept, for the hand on screen.
  let worker = null, workerFailed = false, pendingKey = null;
  let cache = { key: null, res: null };
  // While a new search runs, what's on screen stays up to HOLD ms (no "…" flash between turns).
  const HOLD = 200;
  let wait = { key: null, since: 0 };
  const view = { idx: 0, pin: null, hand: null, cut: null };

  function getWorker() {
    if (worker || workerFailed) return worker;
    try {
      worker = new Worker(new URL('./targets-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => {
        if (e.data.key !== pendingKey) return;
        pendingKey = null;
        cache = { key: e.data.key, res: e.data.res };
        d.render();
      };
      worker.onerror = () => { workerFailed = true; worker = null; pendingKey = null; d.render(); };
    } catch { workerFailed = true; worker = null; }
    return worker;
  }

  // { res: { s, targets } | null, loading } for the hand on screen
  function targetState(a) {
    const g = a.g, H = g.h, p = a.p;
    if (a.s < 0 || a.s > MAX_SHANTEN) return { res: null, loading: false };
    const job = {
      hand: p.hand.slice(), melds: p.melds.map((m) => ({ kind: m.kind, tiles: m.tiles.slice() })), rem: a.rem.slice(),
      seatWind: g.seatWind(0), roundWind: g.roundWind, dealer: g.seatWind(0) === 0, dora: H.doraInd.slice(0, H.doraShown).map(typeOf),
      discarded: [...new Set(p.discards.map((x) => typeOf(x.id)))], furiten: p.furitenRiichi ? 'riichi' : p.furitenTemp ? 'temp' : null, canCall: !p.riichi,
    };
    const key = JSON.stringify([job.hand.slice().sort((x, y) => x - y), job.melds.map((m) => m.tiles), job.rem, job.dora, job.seatWind, job.roundWind, job.discarded, job.furiten, job.canCall]);
    const handKey = job.hand.slice().sort((x, y) => x - y).join(',');
    if (view.hand !== handKey) { view.hand = handKey; view.idx = 0; }
    if (cache.key === key) return { res: cache.res, loading: false };
    const w = a.s >= 2 ? getWorker() : null;
    if (!w) {
      cache = { key, res: findTargets(job) };
      return { res: cache.res, loading: false };
    }
    if (pendingKey !== key) { pendingKey = key; w.postMessage({ key, job }); }
    if (wait.key !== key) {
      wait = { key, since: performance.now() };
      setTimeout(() => { if (pendingKey === key) d.render(); }, HOLD + 10);
    }
    return { res: null, loading: true, hold: cache.key !== null && performance.now() - wait.since < HOLD };
  }

  const sortBy = () => (d.settings.focusSort === 'value' ? 'value' : 'likely');
  const pinned = (list) => (view.pin === null ? null : list.find((tg) => tg.key === view.pin) || null);

  // The tile raised (or hovered with a mouse) for discard: Tiles that help, Target hand and the
  // waits then show the hand after that cut. null when nothing is raised.
  function cutView(a, T) {
    const id = ui.selected ?? ui.hover;
    if (!a.full || id === null || id === undefined || !a.p.hand.includes(id)) return null;
    const t = typeOf(id);
    const all = T.res ? T.res.targets : [];
    return { t, id, list: all.filter((tg) => tg.c[t] < a.c[t]), disc: a.discards.find((o) => o.t === t) || null };
  }
  const shownTargets = (T, cut) => (cut ? cut.list : T.res ? T.res.targets : []);
  // a new cut starts the carousels over
  function syncCut(cut) {
    const k = cut ? cut.t : null;
    if (view.cut !== k) { view.cut = k; view.idx = 0; }
  }
  // "after cutting [tile]" beside a heading
  function afterCut(h, cut, label = 'after cutting') {
    if (!cut) return;
    const s = el('small', 'rx-after', label);
    s.appendChild(small(cut.t, 16));
    h.appendChild(s);
  }
  // a wait shape's tiles side by side: 3m6m, 1s4s7s
  function waitTiles(ts, w, cls = '') {
    const g = el('span', 'rx-wg');
    for (const t of ts) g.appendChild(small(t, w, cls));
    return g;
  }

  const SORTS = { targets: [['likely', 'Most likely'], ['value', 'Most valuable']], waits: [['likely', 'Most tiles'], ['value', 'Best value']] };
  function sortToggle(kind = 'targets') {
    const s = el('div', 'rx-seg');
    for (const [k, label] of SORTS[kind]) {
      const b = el('button', sortBy() === k ? 'on' : '', label);
      b.onclick = () => { d.settings.focusSort = k; d.saveSettings(); view.idx = 0; d.render(); };
      s.appendChild(b);
    }
    return s;
  }

  // ------------------------------------------------------------ shared pieces (split, waits)

  const fmtPts = (n) => n.toLocaleString('en-US');
  const short = (n) => (n >= 1000 ? (n / 1000).toFixed(n % 1000 ? 1 : 0) + 'k' : String(n));
  const dgColor = (v) => (v >= 45 ? 'var(--bad)' : v >= 25 ? 'var(--accent)' : 'var(--good)');
  const vbar = (v, cls = '') => `<span class="rx-bar ${cls}"><i style="width:${v}%"></i></span>`;
  function dangerHtml(a, x) {
    if (!a.anyThreat) return '<span class="muted">–</span>';
    const v = pct(x);
    if (!v) return '<span class="rx-safe">safe</span>';
    return `<span class="rx-bar"><i style="width:${v}%;background:${dgColor(v)}"></i></span><span class="rx-n">${v}%</span>`;
  }
  function small(t, w, cls = '') {
    const e = d.typeTile(t);
    if (cls) e.classList.add(...cls.split(' '));
    e.style.setProperty('--w', w + 'px');
    return e;
  }

  // Shown beside shanten when every ready hand in reach has no yaku without riichi.
  const RQ_ALL = '<span class="rx-rq-all" title="None of the ready hands in reach has a yaku without riichi. Keep your hand closed and declare riichi to win.">Needs riichi</span>';
  // The F beside a wait's tile count: furiten on that wait in every hand, or only in some.
  const furitenWait = (f) => (f === 'some'
    ? 'In some of these hands you’re in furiten on this wait, so you could only win on it by drawing it yourself.'
    : 'You’re in furiten on this wait, so you can only win on it by drawing it yourself.');
  // A key under a waits table for the F markers in it, so a phone (no hover) can read them too.
  function furitenKey(gs) {
    const kinds = new Set(gs.map((x) => x.furiten).filter(Boolean));
    if (!kinds.size) return null;
    const k = el('div', 'rx-note rx-key');
    if ([...kinds].some((f) => f !== 'some')) k.appendChild(el('span', '', '<span class="rx-f">F</span> You’re in furiten on that wait, so you can only win on it by drawing the tile yourself.'));
    if (kinds.has('some')) k.appendChild(el('span', '', '<span class="rx-f some">F</span> You’re in furiten on that wait in some of your hands.'));
    return k;
  }
  const needsRiichi = (T) => !!(T && T.res && allNeedRiichi(T.res.targets));

  function shRow(a, T) {
    const r = el('div', 'rx-sh');
    const w = (s) => (s === null || s === undefined ? '–' : shWord(s));
    const lbl = needsRiichi(T) ? `<span class="lbl-col"><span class="lbl">Shanten</span>${RQ_ALL}</span>` : '<span class="lbl">Shanten</span>';
    r.innerHTML = `${lbl}<b class="big ${a.s <= 0 ? 'win' : ''}">${shWord(a.s)}</b>`
      + `<span class="kinds"><span><b>${w(a.std)}</b><small>Standard</small></span><span><b>${w(a.pairs)}</b><small>Chiitoitsu</small></span><span><b>${w(a.orphans)}</b><small>Kokushi M.</small></span></span>`;
    return r;
  }

  // Tile types you hold (allowed discards on your turn) with what cutting each does.
  // targets: kept-target counts ('hands'); none: tiles that help after the cut ('tiles').
  function discardRows(a, T, pin) {
    const c0 = a.c;
    const rows = [];
    if (a.full) for (const o of a.discards) rows.push({ id: o.id, t: o.t, s: o.s, tiles: o.n, danger: o.danger });
    else for (let t = 0; t < 34; t++) if (c0[t]) rows.push({ id: a.p.hand.find((id) => typeOf(id) === t), t, s: null, tiles: null, danger: a.danger[t] });
    const targets = T.res ? T.res.targets : null;
    if (targets && targets.length) for (const r of rows) {
      const kept = targetsKept(targets, c0, r.t);
      r.hands = kept.length;
      r.waits = new Set(kept.flatMap((tg) => tg.waits.map((w) => w.t))).size;
      r.pin = pin ? pin.c[r.t] < c0[r.t] : null;
    }
    const best = a.full ? a.s : null;
    for (const r of rows) r.back = best !== null && r.s > best;
    rows.sort((x, y) => (x.back - y.back) || ((y.hands ?? y.tiles ?? 0) - (x.hands ?? x.tiles ?? 0)) || x.danger - y.danger || x.t - y.t);
    return rows;
  }

  // The discards as good as the top one (same count kept, not a step back): all highlighted alike.
  const score = (r) => r.hands ?? r.tiles ?? 0;
  const isBest = (a, rows, r) => a.full && !!rows.length && !r.back && !rows[0].back && score(r) === score(rows[0]);

  // Tiles that help when there are no targets: every tile that gets you a step closer.
  function plainHelpers(a, cut) {
    const set = new Set(cut ? (cut.disc ? cut.disc.acc : []) : a.full ? a.discards.filter((o) => o.s === a.s).flatMap((o) => o.acc) : a.acc);
    return [...set].map((t) => ({ t, left: a.rem[t], value: null })).sort((x, y) => y.left - x.left || x.t - y.t);
  }

  function helpPanel(a, T, pin, cut = null) {
    const p = el('section', 'rx-panel');
    const targets = shownTargets(T, cut);
    const rows = targets.length ? helpers(targets, a.rem, pin) : plainHelpers(a, cut);
    // ready (or one cut from it): nothing left to draw but the waits themselves
    if (!rows.length && targets.length) return waitsPanel(a, T, targets, cut);
    const h = el('h4', '', `Tiles that help${pin ? ' <span class="rx-pinned">★ pinned</span>' : ''}`);
    afterCut(h, cut);
    p.appendChild(h);
    const sc = el('div', 'rx-scroll');
    const tb = el('table', 'rx-tbl');
    tb.innerHTML = `<thead><tr><th></th><th class="ctr">Left</th><th>${targets.length || T.loading ? 'Value' : ''}</th></tr></thead>`;
    const body = el('tbody');
    for (const h of rows) {
      const tr = el('tr', h.left ? '' : 'gone');
      const td = el('td', 'tc'); td.appendChild(small(h.t, 24)); tr.appendChild(td);
      tr.appendChild(el('td', 'ctr strong', String(h.left) + callChips(h)));
      tr.appendChild(el('td', 'rx-v', T.loading ? '<span class="rx-wait">…</span>' : h.value === null ? '' : `${vbar(h.value, 'gold')}<span class="rx-n">+${h.value}</span>`));
      body.appendChild(tr);
    }
    if (!rows.length) body.appendChild(el('tr', '', `<td colspan="3" class="muted rx-empty">${a.s < 0 ? 'Complete hand' : 'Nothing gets you closer'}</td>`));
    tb.appendChild(body); sc.appendChild(tb); p.appendChild(sc);
    return p;
  }

  // Ready or one cut from it: each wait shape you could be on (3m6m), with its live tiles and
  // value, sorted by tiles or value. Without a raised tile, each row names the cut that gets it.
  function waitsPanel(a, T, targets, cut) {
    const p = el('section', 'rx-panel rx-wpanel');
    const h = el('h4', '', 'Waits');
    afterCut(h, cut);
    p.appendChild(h);
    p.appendChild(sortToggle('waits'));
    const gs = waitSets(targets, a.rem, sortBy());
    const top = Math.max(1, ...gs.map((x) => x.best.pts));
    const sc = el('div', 'rx-scroll');
    const tb = el('table', 'rx-tbl');
    tb.innerHTML = '<thead><tr><th>Wait</th><th class="ctr">Left</th><th>Value</th></tr></thead>';
    const body = el('tbody');
    for (const g of gs) {
      const tr = el('tr', g.left ? '' : 'gone');
      const td = el('td', 'tg');
      td.appendChild(waitTiles(g.ts, 20));
      if (!cut && g.cuts.length) {
        const c = el('span', 'rx-wcut', 'cut');
        for (const t of g.cuts) c.appendChild(small(t, 14));
        td.appendChild(c);
      }
      tr.appendChild(td);
      tr.appendChild(el('td', 'ctr strong', String(g.left) + (g.furiten ? ` <span class="rx-f ${g.furiten}" title="${furitenWait(g.furiten)}">F</span>` : '')));
      tr.appendChild(el('td', 'rx-v', T.loading ? '<span class="rx-wait">…</span>' : g.best.pts ? `${vbar(Math.round((g.best.pts / top) * 99), 'gold')}<span class="rx-n">${short(g.best.pts)}</span>` : '<span class="neg">no yaku</span>'));
      if (!cut && g.cuts.length === 1 && ui.turn) {
        const id = a.p.hand.find((x) => typeOf(x) === g.cuts[0]);
        if (id !== undefined) tr.onclick = lift({ id });
      }
      body.appendChild(tr);
    }
    tb.appendChild(body); sc.appendChild(tb); p.appendChild(sc);
    const key = furitenKey(gs);
    if (key) p.appendChild(key);
    return p;
  }

  function discPanel(a, T, pin) {
    const p = el('section', 'rx-panel');
    const has = !!(T.res && T.res.targets.length);
    p.appendChild(el('h4', '', a.full ? 'Discards' : 'Your tiles'));
    const sc = el('div', 'rx-scroll');
    const tb = el('table', 'rx-tbl rx-disc');
    tb.innerHTML = `<thead><tr><th></th><th class="ctr">${has || T.loading ? 'Hands' : 'Tiles'}</th><th>Danger</th></tr></thead>`;
    const body = el('tbody');
    const rows = discardRows(a, T, pin);
    rows.forEach((r, i) => {
      const tr = el('tr', (!T.loading && isBest(a, rows, r) ? 'best' : '') + (r.back ? ' back' : '') + (r.pin === false ? ' breaks' : '') + (ui.selected === r.id ? ' on' : ''));
      const td = el('td', 'tc'); td.appendChild(small(r.t, 24)); tr.appendChild(td);
      const n = r.back ? `<span class="neg">↑${r.s}</span>` : T.loading ? '<span class="rx-wait">…</span>' : has ? `${r.hands}${r.pin ? ' <span class="rx-pinned">★</span>' : ''}` : r.tiles === null ? '–' : String(r.tiles);
      tr.appendChild(el('td', 'ctr strong', n));
      tr.appendChild(el('td', 'rx-v', dangerHtml(a, r.danger)));
      tr.onclick = lift(r);
      body.appendChild(tr);
    });
    tb.appendChild(body); sc.appendChild(tb); p.appendChild(sc);
    return p;
  }

  function cardHead(title, i, n, loading, right = '') {
    const head = el('div', 'rx-th');
    head.innerHTML = `<h4>${title} <small>${n ? `${i + 1} / ${n}` : ''}</small></h4>${loading ? '<span class="rx-spin" role="status" aria-label="Updating"></span><small class="rx-upd">Updating…</small>' : ''}${right}`;
    return head;
  }
  function arrows(row, n, i, onMove) {
    const prev = el('button', 'rx-arr', '‹'), next = el('button', 'rx-arr', '›');
    prev.setAttribute('aria-label', 'Previous'); next.setAttribute('aria-label', 'Next');
    prev.disabled = next.disabled = n < 2;
    prev.onclick = () => onMove((i + n - 1) % n);
    next.onclick = () => onMove((i + 1) % n);
    row.prepend(prev);
    row.appendChild(next);
  }
  const valueLine = (w, tsumo = false) => (w.pts ? `<b>${fmtPts(w.pts)}</b><small>${w.han} han ${w.fu} fu${w.limit ? ' · ' + w.limit : ''}${tsumo ? ' · tsumo' : ''}</small>${w.needsRiichi ? '<small class="rx-rq">requires riichi</small>' : ''}` : '<b class="neg">No yaku</b>');
  // Pon / Chi chips on a tile you could call toward a target, with the open hand's best value
  const callChips = (h, compact = false) => ['pon', 'chi'].filter((k) => k in h && h[k] > 0)
    .map((k) => `<span class="rx-call" title="If you call ${k} on this tile, the open hand is worth up to ${fmtPts(h[k])}.">${compact ? k[0].toUpperCase() : (k === 'pon' ? 'Pon ' : 'Chi ') + short(h[k])}</span>`).join('');
  const FURITEN = { discard: 'Furiten (tsumo only)', riichi: 'Riichi furiten (tsumo only)', temp: 'Furiten until you discard' };
  const furitenTag = (why) => `<span class="rx-furi" title="You’re in furiten, so you can’t win on someone’s discard. You can only win by drawing the tile yourself.">${why}</span>`;

  // Tags for a target hand: closed or open, whether it needs riichi to win, furiten, its limit, calls.
  function targetTags(tg, best) {
    const scoring = tg.waits.filter((w) => w.pts);
    const tags = [tg.closed ? '<span class="rx-tag">Closed</span>' : '<span class="rx-tag open">Open</span>'];
    if (tg.closed && scoring.length) {
      const rq = scoring.filter((w) => w.needsRiichi).length;
      if (rq === scoring.length) tags.push('<span class="rx-tag rq" title="This hand has no yaku without riichi, so you need to declare riichi to win with it.">Needs riichi</span>');
      else if (rq) tags.push('<span class="rx-tag rq some" title="Some of this hand’s waits have no yaku unless you declare riichi.">Riichi on some waits</span>');
      else tags.push('<span class="rx-tag ok" title="This hand can win without declaring riichi (dama).">Dama OK</span>');
    }
    if (tg.furiten) tags.push(furitenTag(FURITEN[tg.furiten]));
    if (best.limit) tags.push(`<span class="rx-tag lim">${best.limit}</span>`);
    tags.push(`<span class="rx-tag dim">${tg.waits.length} wait${tg.waits.length === 1 ? '' : 's'}</span>`);
    const nc = Object.keys(tg.calls || {}).length;
    if (nc) tags.push(`<span class="rx-tag dim" title="How many tiles you could call pon or chi on to build toward this hand.">${nc} callable</span>`);
    return tags.join('');
  }
  // Every yaku the target scores, with its han on the best wait; ones only some waits get are marked.
  function targetYaku(tg) {
    const best = tg.waits.reduce((x, w) => (w.pts > x.pts ? w : x), tg.waits[0]);
    const scoring = tg.waits.filter((w) => w.pts);
    if (!scoring.length) return '';
    const by = new Map();
    for (const w of scoring) for (const [n, h] of w.yakuHan || []) { const o = by.get(n) || { n, h: 0, k: 0 }; o.h = Math.max(o.h, h); o.k++; by.set(n, o); }
    const order = (best.yakuHan || []).map(([n]) => n);
    const list = [...by.values()].sort((a, b) => (order.indexOf(a.n) + 1 || 99) - (order.indexOf(b.n) + 1 || 99));
    return list.map((y) => `<span class="rx-yk${y.k < scoring.length ? ' some' : ''}${/^(Dora|Red Five|Ura Dora)$/.test(y.n) ? ' dora' : ''}"${y.k < scoring.length ? ' title="This yaku only counts on some of the waits."' : ''}>${y.n}<b>${typeof y.h === 'number' ? y.h : '★'}</b></span>`).join('');
  }

  // ------------------------------------------------------------ split

  function targetCard(a, T, cut = null) {
    const card = el('section', 'rx-target' + (T.loading ? ' loading' : ''));
    const list = sortTargets(shownTargets(T, cut), sortBy());
    const pin = pinned(list);
    // a raised tile can hide the pinned hand for a moment; the pin comes back with it
    if (view.pin !== null && !pin && !cut) view.pin = null;
    const i = pin ? list.indexOf(pin) : Math.min(view.idx, Math.max(0, list.length - 1));
    const tg = list[i];
    if (!tg) {
      const head = cardHead('Target hand', 0, 0, T.loading);
      afterCut(head.querySelector('h4'), cut, 'after');
      card.appendChild(head);
      card.appendChild(sortToggle());
      card.appendChild(el('div', 'rx-empty', T.loading ? 'Finding the ready hands in reach…' : cut && cut.disc && cut.disc.s > a.s ? 'Discarding this sets you back a step, and no ready hand is in reach.' : cut ? 'No ready hand is in reach after this discard.' : 'No ready hand is in reach yet.'));
      return card;
    }
    const best = tg.waits.reduce((x, w) => (w.pts > x.pts ? w : x), tg.waits[0]);
    const head = cardHead('Target hand', i, list.length, T.loading, best.pts ? `<span class="rx-hf">${best.han} han ${best.fu} fu</span>` : '<span class="rx-hf neg">No yaku</span>');
    afterCut(head.querySelector('h4'), cut, 'after');
    const pinBtn = el('button', 'rx-pin' + (pin ? ' on' : ''), pin ? '★ Pinned' : '☆ Pin');
    pinBtn.onclick = () => { view.pin = pin ? null : tg.key; d.render(); };
    head.appendChild(pinBtn);
    card.appendChild(head);
    card.appendChild(sortToggle());
    const row = el('div', 'rx-tr');
    const tiles = el('div', 'rx-tt');
    for (let t = 0; t < 34; t++) for (let k = 0; k < tg.c[t]; k++) tiles.appendChild(small(t, 26, k >= a.c[t] ? 'rx-new' : ''));
    row.appendChild(tiles);
    if (!pin) arrows(row, list.length, i, (k) => { view.idx = k; d.render(); });
    card.appendChild(row);
    card.appendChild(el('div', 'rx-tags', targetTags(tg, best)));
    const yk = targetYaku(tg);
    if (yk) card.appendChild(el('div', 'rx-yaku', yk));
    if (tg.needs.length || tg.cuts.length) {
      const path = el('div', 'rx-path');
      if (tg.needs.length) { path.appendChild(el('span', '', 'Draw')); for (const t of tg.needs) path.appendChild(small(t, 18, 'rx-new')); }
      if (tg.cuts.length) { path.appendChild(el('span', 'sep', 'Cut')); for (const t of tg.cuts) path.appendChild(small(t, 18, 'rx-cut')); }
      card.appendChild(path);
    }
    const ws = el('div', 'rx-waits');
    for (const w of tg.waits) {
      const x = el('div', 'rx-w' + (w.left ? '' : ' gone') + (w.discarded ? ' furi' : ''));
      x.appendChild(small(w.t, 22));
      x.appendChild(el('span', 'wl', `<b>${w.left}</b> left${w.discarded ? '<small class="neg">discarded</small>' : ''}`));
      x.appendChild(el('span', 'wv', valueLine(w, !!tg.furiten)));
      ws.appendChild(x);
    }
    card.appendChild(ws);
    return card;
  }

  function split(box) {
    const a = analyze(d.game(), d, ui);
    const T = targetState(a);
    const cut = cutView(a, T);
    syncCut(cut);
    const pin = pinned(shownTargets(T, cut));
    box.appendChild(shRow(a, T));
    const cols = el('div', 'rx-cols');
    cols.appendChild(helpPanel(a, T, pin, cut));
    // the Discards list keeps its numbers for every cut, so the raised tile can be compared
    cols.appendChild(discPanel(a, T, T.res ? pinned(T.res.targets) : null));
    box.appendChild(cols);
    if (a.s >= 0 && a.s <= MAX_SHANTEN) box.appendChild(targetCard(a, T, cut));
  }

  // ------------------------------------------------------------ waits

  function waits(box) {
    const a = analyze(d.game(), d, ui);
    const T = targetState(a);
    const cut = cutView(a, T);
    syncCut(cut);
    box.appendChild(shRow(a, T));
    const list = shownTargets(T, cut);
    const has = list.length > 0;
    if (!has && !T.loading) {
      // too far (or nothing in reach): the same lists Split shows
      const cols = el('div', 'rx-cols');
      cols.appendChild(helpPanel(a, T, null, cut));
      cols.appendChild(discPanel(a, T, null));
      box.appendChild(cols);
      if (cut && T.res && T.res.targets.length) box.appendChild(el('div', 'rx-note', 'No ready hand is in reach after this discard.'));
      else if (a.s >= 0) box.appendChild(el('div', 'rx-note', `Waits show up once you’re ${MAX_SHANTEN} or fewer tiles away from ready.`));
      return;
    }
    // each wait shape you could end up on (3m6m), not each tile
    const gs = has ? waitSets(list, a.rem, sortBy()) : [];
    const i = Math.min(view.idx, Math.max(0, gs.length - 1));
    const g = gs[i];
    const card = el('section', 'rx-target rx-wait' + (T.loading ? ' loading' : ''));
    const head = cardHead('Target wait', i, gs.length, T.loading);
    afterCut(head.querySelector('h4'), cut, 'after');
    card.appendChild(head);
    card.appendChild(sortToggle('waits'));
    if (!g) {
      card.appendChild(el('div', 'rx-empty', 'Finding the waits in reach…'));
      box.appendChild(card);
      return;
    }
    const row = el('div', 'rx-wrow');
    const mid = el('div', 'rx-wmid');
    mid.appendChild(waitTiles(g.ts, g.ts.length > 3 ? 30 : 38, 'rx-win'));
    mid.appendChild(el('div', 'rx-wnum', `<b>${g.left}</b><small>left to win on</small>`));
    const range = g.worst.pts !== g.best.pts ? `<span class="rng">from ${short(g.worst.pts)}</span>` : '';
    mid.appendChild(el('div', 'rx-wval', `${valueLine(g.best, g.furiten === 'all')}${range}<span class="wy">${g.best.yaku.join(', ')}</span>`));
    row.appendChild(mid);
    arrows(row, gs.length, i, (k) => { view.idx = k; d.render(); });
    card.appendChild(row);
    if (g.furiten) card.appendChild(el('div', 'rx-furirow', g.furiten === 'all'
      ? furitenTag(g.discarded ? 'Furiten (you discarded one of these)' : 'Furiten (tsumo only)') + '<small>You can’t win on a discard with this wait.</small>'
      : furitenTag(`Furiten in ${g.furitenHands} of ${g.hands} hands`) + '<small>Those hands can only win by drawing the tile yourself.</small>'));
    if (g.lead.length) {
      card.appendChild(el('div', 'rx-lh', `<span>Tiles that lead here</span><b>${g.leadN}</b><small>tiles · ${g.lead.length} kind${g.lead.length === 1 ? '' : 's'} · ${g.hands} ready hand${g.hands === 1 ? '' : 's'}</small>`));
      const chips = el('div', 'rx-lead');
      for (const x of g.lead) {
        const c = el('div', 'rx-lc' + (x.left ? '' : ' gone'));
        c.appendChild(small(x.t, 28));
        c.appendChild(el('b', '', String(x.left) + callChips(x, true)));
        chips.appendChild(c);
      }
      card.appendChild(chips);
      if (g.lead.some((x) => callChips(x, true))) card.appendChild(el('div', 'rx-note rx-key', 'P or C on a tile means you could call pon or chi on it.'));
    } else if (g.cuts.length && !cut) {
      const lh = el('div', 'rx-lh', '<span>Cut</span>');
      for (const t of g.cuts) lh.appendChild(small(t, 22));
      lh.appendChild(el('small', '', 'to wait on this.'));
      card.appendChild(lh);
    } else card.appendChild(el('div', 'rx-lh', '<span>You’re ready</span><small>You can win on this wait now.</small>'));
    box.appendChild(card);

    const all = el('section', 'rx-panel rx-list');
    all.appendChild(el('h4', '', 'All waits in reach'));
    const tb = el('table', 'rx-tbl');
    tb.innerHTML = '<thead><tr><th>Wait</th><th class="ctr">Left</th><th class="ctr">Lead</th><th class="num">Value</th></tr></thead>';
    const body = el('tbody');
    const topV = Math.max(1, ...gs.map((x) => x.best.pts));
    gs.forEach((x, k) => {
      const tr = el('tr', k === i ? 'on' : '');
      const td = el('td', 'tg'); td.appendChild(waitTiles(x.ts, 22)); tr.appendChild(td);
      tr.appendChild(el('td', 'ctr strong', String(x.left) + (x.furiten ? ` <span class="rx-f ${x.furiten}" title="${furitenWait(x.furiten)}">F</span>` : '')));
      tr.appendChild(el('td', 'ctr', x.lead.length ? String(x.leadN) : '–'));
      tr.appendChild(el('td', 'num rx-wv2', x.best.pts ? `${vbar(Math.round((x.best.pts / topV) * 100), 'gold')}<b>${short(x.best.pts)}</b><small>${x.best.han}h${x.best.fu}</small>` : '<span class="neg">no yaku</span>'));
      tr.onclick = () => { view.idx = k; d.render(); };
      body.appendChild(tr);
    });
    tb.appendChild(body);
    const sc = el('div', 'rx-scroll'); sc.appendChild(tb); all.appendChild(sc);
    const key = furitenKey(gs);
    if (key) all.appendChild(key);
    box.appendChild(all);
    if (d.settings.discardHint !== 'never') box.appendChild(el('div', 'rx-note', `<span><b class="rx-kp best">12</b> The number on a tile is how many ready hands stay in reach if you discard it.</span> <span><i class="rx-ks"></i> marks a dangerous tile.</span> <span><b class="neg">↑</b> means that discard sets you back a step.</span>`));
  }

  // Waits layout: on each of your tiles, how many waits survive cutting it, and its danger.
  // Discard hints on your tiles anywhere (Settings → Discard hints), not only in the Waits layout.
  function hints() {
    const g = d.game();
    if (!g || !g.h || ui.reveal) return;
    const a = analyze(g, d, ui);
    if (a.s < 0) return;
    decorateHand(a, targetState(a));
  }

  // True while a search for a new hand has run under HOLD ms: the hand layouts are left as they
  // are on screen until it finishes or the time is up (then they show it's updating).
  function holding() {
    const g = d.game();
    if (!g || !g.h || g.mode === 'american' || ui.reveal) return false;
    const a = analyze(g, d, ui);
    return a.s >= 0 && !!targetState(a).hold;
  }

  // The numbers last put on your tiles, by tile id, to put back on the tiles still in hand
  // while a hold lasts.
  let lastMarks = new Map();

  function decorateHand(a, T) {
    if (document.querySelector('#hand .rx-kp, #hand .rx-dgs')) return;
    const tiles = document.querySelectorAll('#hand .tile[data-id]');
    if (!tiles.length) return;
    if (T && T.hold) {
      for (const e of tiles) { const m = lastMarks.get(e.dataset.id); if (m) for (const x of m) e.appendChild(x.cloneNode(true)); }
      return;
    }
    const marks = new Map();
    const list = discardRows(a, T || { res: null }, null);
    const rows = new Map(list.map((r) => [r.t, r]));
    for (const e of tiles) {
      const t = typeOf(+e.dataset.id);
      const r = rows.get(t);
      if (!r) continue;
      // the same number the Discards list shows: ready hands kept, or tiles that help when none are in reach
      const v = r.back ? '↑' : T && T.loading ? '…' : r.hands !== undefined ? String(r.hands) : r.tiles !== null ? String(r.tiles) : '';
      const add = [];
      if (v) add.push(el('span', 'rx-kp' + (r.back ? ' back' : '') + (!(T && T.loading) && isBest(a, list, r) ? ' best' : ''), v));
      if (a.anyThreat) {
        const x = pct(r.danger);
        add.push(el('span', 'rx-dgs', `<i style="width:${Math.max(8, x)}%;background:${x ? dgColor(x) : 'var(--good)'}"></i>`));
      }
      for (const x of add) e.appendChild(x);
      marks.set(e.dataset.id, add);
    }
    if (!(T && T.loading)) lastMarks = marks;
  }

  // ------------------------------------------------------------ C: matrix

  function matrix(box) {
    const a = analyze(d.game(), d, ui);
    const wrap = el('div', 'lx-matrix');
    const disc = new Map(a.discards.map((o, i) => [o.t, { ...o, rank: i }]));
    // the cut numbers match the Discards list and your tiles: ready hands kept once any are in reach
    const T = targetState(a);
    const drows = discardRows(a, T, null);
    const dr = new Map(drows.map((r) => [r.t, r]));
    const accSet = new Set(a.acc);
    const grid = el('div', 'lx-mgrid');
    const rows = [['m', 0, 9], ['p', 9, 9], ['s', 18, 9], ['z', 27, 7]];
    for (const [nm, start, n] of rows) {
      const row = el('div', 'lx-mrow');
      row.appendChild(el('span', 'lx-mname', { m: 'Man', p: 'Pin', s: 'Sou', z: 'Hon' }[nm]));
      for (let t = start; t < start + n; t++) {
        const held = a.c[t];
        const o = disc.get(t);
        const r = o && dr.get(t);
        const isBestCut = !!r && !T.loading && isBest(a, drows, r);
        const cell = el('button', 'lx-mc' + (held ? ' held' : '') + (accSet.has(t) ? ' helps' : '') + (isBestCut ? ' best' : '') + (a.rem[t] === 0 ? ' gone' : ''));
        if (a.anyThreat && a.danger[t] > 0) cell.style.setProperty('--dg', Math.min(1, a.danger[t]).toFixed(2));
        else if (a.anyThreat) cell.classList.add('safe');
        cell.appendChild(d.typeTile(t));
        const nums = el('span', 'lx-nums');
        nums.appendChild(el('span', 'lx-held', held ? `×${held}` : ''));
        nums.appendChild(el('span', 'lx-cut', !r ? '' : r.back ? '↑' : T.loading ? '…' : String(r.hands ?? r.tiles)));
        nums.appendChild(el('span', 'lx-left', String(a.rem[t])));
        cell.appendChild(nums);
        if (o) cell.onclick = lift(o);
        row.appendChild(cell);
      }
      grid.appendChild(row);
    }
    wrap.appendChild(grid);
    const side = el('div', 'lx-mside');
    const st = el('div', 'lx-strip small');
    const sh = stat('Shanten', shWord(a.s), shSub(a), a.s <= 0 ? 'win' : a.s === 1 ? 'near' : '');
    if (needsRiichi(T)) sh.querySelector('b').insertAdjacentHTML('afterend', RQ_ALL);
    st.appendChild(sh);
    st.appendChild(stat(a.s === 0 && !a.full ? 'Waits' : 'Help', String(a.accN), `${a.acc.length} kinds`));
    st.appendChild(doraStat(a));
    st.appendChild(stat('Wall', String(a.wall)));
    side.appendChild(st);
    side.appendChild(yakuTable(a, { why: false }));
    wrap.appendChild(side);
    box.appendChild(wrap);
    box.appendChild(el('div', 'lx-legend', `<span><i class="k held"></i>in hand ×n</span><span><i class="k helps"></i>would help</span><span><i class="k best"></i>best cut</span><span>Right of each tile: <b class="hd">×n</b> held · <b>12</b> ${T.res && T.res.targets.length ? 'ready hands kept' : 'tiles that help'} if you cut it (↑ goes backwards) · <b class="lft">3</b> unseen</span>` + (a.anyThreat ? '<span><i class="k dg"></i>dangerous</span>' : '')));
  }

  return { split, waits, matrix, hints, holding };
}
