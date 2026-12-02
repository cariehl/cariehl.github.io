// Target hands for the riichi focus layouts (focus-riichi.js). A target is a ready (tenpai)
// hand you can reach from your hand in exactly `shanten` draw-and-cut steps, each step getting
// one tile closer. Every wait of every target is scored with scoreWin, by ron (riichi counted
// when the hand is closed), so the layouts can show what each tile, cut and wait is worth.
// The search grows fast with shanten (about 40 ms at 2 away, about a second at 3), so callers
// stop at MAX_SHANTEN and run it in targets-worker.js.

import { shanten, waitsOf } from './shanten.js';
import { scoreWin } from './score.js';

export const MAX_SHANTEN = 3;
const MAX_TARGETS = 4000;

/*
 job = {
   hand: closed tile ids (13 or 14 minus 3 per meld), melds: [{kind, tiles}],
   rem: unseen copies per tile type, seatWind, roundWind, dealer, dora: [indicator types]
 }
 Returns { s, targets: [{ c, tiles, needs, cuts, waits: [{t, left, han, fu, pts, limit, yaku}], live, ev, needLeft }], capped }
*/
export function findTargets(job) {
  const { hand, melds = [], rem } = job;
  const m = melds.length;
  const c0 = new Array(34).fill(0);
  for (const id of hand) c0[id >> 2]++;
  const full = hand.length % 3 === 2;
  const s0 = shanten(c0, m);
  const found = new Map();
  let capped = false;
  if (s0 < 0 || s0 > MAX_SHANTEN) return { s: s0, targets: [], capped };
  const used = new Array(34).fill(0);
  const record = (c) => {
    const k = c.join('');
    if (!found.has(k)) {
      if (found.size >= MAX_TARGETS) { capped = true; return; }
      found.set(k, c.slice());
    }
  };
  // c holds a full hand (14 - 3m) `s` steps from ready: cut a tile that keeps it there, then
  // (unless that leaves it ready) draw one that gets a step closer.
  const cut = (c, s) => {
    for (let d = 0; d < 34 && !capped; d++) {
      if (!c[d]) continue;
      c[d]--;
      if (shanten(c, m) === s) { if (s === 0) record(c); else draw(c, s); }
      c[d]++;
    }
  };
  // c holds 13 - 3m tiles, `s` from ready: draw a tile that gets a step closer.
  const draw = (c, s) => {
    for (let t = 0; t < 34 && !capped; t++) {
      if (c[t] >= 4 || used[t] >= rem[t]) continue;
      c[t]++;
      if (shanten(c, m) === s - 1) { used[t]++; cut(c, s - 1); used[t]--; }
      c[t]--;
    }
  };
  const c = c0.slice();
  if (full) cut(c, s0);
  else if (s0 === 0) record(c);
  else draw(c, s0);

  // tile ids for scoring: your own ids first (so red fives count), then plain copies
  const byType = new Map();
  for (const id of hand) { if (!byType.has(id >> 2)) byType.set(id >> 2, []); byType.get(id >> 2).push(id); }
  const meldIds = new Set(melds.flatMap((x) => x.tiles));
  const idsFor = (cc, extra = -1) => {
    const out = [];
    for (let t = 0; t < 34; t++) {
      const n = cc[t] + (t === extra ? 1 : 0);
      const mine = byType.get(t) || [];
      const plain = [1, 2, 3, 0].map((k) => t * 4 + k).filter((id) => !mine.includes(id) && !meldIds.has(id));
      const pool = mine.concat(plain);
      for (let k = 0; k < n; k++) out.push(pool[k]);
    }
    return out;
  };
  const closed = melds.every((x) => x.kind === 'ankan');
  const targets = [];
  for (const tc of found.values()) {
    const needs = [], cuts = [];
    for (let t = 0; t < 34; t++) {
      for (let k = c0[t]; k < tc[t]; k++) needs.push(t);
      for (let k = tc[t]; k < c0[t]; k++) cuts.push(t);
    }
    const waits = waitsOf(tc.slice(), m).map((w) => {
      const ids = idsFor(tc, w);
      const winTile = ids.filter((id) => id >> 2 === w).pop();
      const r = scoreWin({ hand: ids, melds, winTile, tsumo: false, riichi: closed, seatWind: job.seatWind, roundWind: job.roundWind, dealer: job.dealer, dora: job.dora, ura: [] });
      return { t: w, left: Math.max(0, rem[w] - Math.max(0, tc[w] - c0[w])), han: r ? r.han : 0, fu: r ? r.fu : 0, pts: r ? r.total : 0, limit: r ? r.limit : '', yaku: r ? r.yaku.map((y) => y.name) : [] };
    });
    const live = waits.reduce((a, w) => a + w.left, 0);
    const ev = live ? waits.reduce((a, w) => a + w.left * w.pts, 0) / live : 0;
    // how likely, roughly: the unseen copies of each tile you still need, times the live waits
    const needLeft = needs.reduce((a, t) => a * rem[t], 1);
    targets.push({ c: tc, key: tc.join(''), tiles: tc.flatMap((n, t) => Array(n).fill(t)), needs, cuts, waits, live, ev, needLeft, likely: needLeft * live });
  }
  return { s: s0, targets, capped };
}

// Sort targets: 'likely' (most reachable first) or 'value' (most points first).
export function sortTargets(list, by) {
  const l = list.slice();
  if (by === 'value') l.sort((a, b) => b.ev - a.ev || b.likely - a.likely);
  else l.sort((a, b) => b.likely - a.likely || b.ev - a.ev);
  return l;
}

// Tiles that help: every tile a target still needs, valued 1-99 by the targets it feeds
// (each weighted by its points and how likely it is). pinned: only that target counts.
export function helpers(targets, rem, pinned = null) {
  const by = new Map();
  for (const tg of pinned ? [pinned] : targets) for (const t of new Set(tg.needs)) {
    const o = by.get(t) || { t, left: rem[t], n: 0, v: 0 };
    o.n++;
    o.v += tg.ev * tg.likely;
    by.set(t, o);
  }
  const out = [...by.values()];
  const top = Math.max(1, ...out.map((o) => o.v));
  for (const o of out) o.value = Math.max(1, Math.round((o.v / top) * 99));
  return out.sort((a, b) => b.value - a.value || b.left - a.left || a.t - b.t);
}

// How many targets survive cutting one tile of type d from a hand with counts c0.
export function targetsKept(targets, c0, d) {
  return targets.filter((tg) => tg.c[d] < c0[d]);
}

// Every winning tile some target waits on, with the tiles that lead to a hand waiting on it.
export function waitGroups(targets, rem, by = 'likely') {
  const map = new Map();
  for (const tg of targets) for (const w of tg.waits) {
    let g = map.get(w.t);
    if (!g) map.set(w.t, (g = { t: w.t, left: w.left, lead: new Map(), hands: 0, best: w, worst: w }));
    g.hands++;
    if (w.pts > g.best.pts) g.best = w;
    if (w.pts < g.worst.pts) g.worst = w;
    for (const t of new Set(tg.needs)) g.lead.set(t, (g.lead.get(t) || 0) + 1);
  }
  const out = [...map.values()].map((g) => {
    const lead = [...g.lead.keys()].map((t) => ({ t, left: rem[t], n: g.lead.get(t) })).sort((a, b) => b.n - a.n || b.left - a.left || a.t - b.t);
    const leadN = lead.reduce((a, x) => a + x.left, 0);
    return { t: g.t, left: g.left, hands: g.hands, best: g.best, worst: g.worst, lead, leadN, likely: (leadN || 1) * g.left };
  });
  if (by === 'value') out.sort((a, b) => b.best.pts - a.best.pts || b.likely - a.likely || a.t - b.t);
  else out.sort((a, b) => b.likely - a.likely || b.best.pts - a.best.pts || a.t - b.t);
  return out;
}
