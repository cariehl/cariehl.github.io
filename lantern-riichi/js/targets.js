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
   rem: unseen copies per tile type, seatWind, roundWind, dealer, dora: [indicator types],
   discarded: tile types in your own discards, furiten: 'riichi' | 'temp' | null (the hand's
   current furiten that isn't about your discards)
 }
 A target is furiten when one of its waits is in your discards (or, for the hand you hold now,
 when the game already has you in furiten). It can't ron, so its waits are scored by tsumo.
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
  // score a win on w with closed counts cc plus extra melds (as tile types)
  function score(cc, extra, w, riichi, tsumo) {
    const ids = idsFor(cc, w);
    const used = new Set(ids);
    const em = extra.map(({ kind, types }) => ({ kind, tiles: types.map((t) => { const id = [1, 2, 3, 0].map((k) => t * 4 + k).find((x) => !used.has(x) && !meldIds.has(x)); used.add(id); return id; }) }));
    const winTile = ids.filter((id) => id >> 2 === w).pop();
    return scoreWin({ hand: ids, melds: melds.concat(em), winTile, tsumo, riichi, seatWind: job.seatWind, roundWind: job.roundWind, dealer: job.dealer, dora: job.dora, ura: [] });
  }
  function bestWith(tc, types, kind, wts, tsumo) {
    const cc = tc.slice();
    for (const t of types) cc[t]--;
    let best = 0;
    for (const w of wts) { const r = score(cc, [{ kind, types }], w, false, tsumo); if (r && r.total > best) best = r.total; }
    return best;
  }
  const discarded = new Set(job.discarded || []);
  const targets = [];
  for (const tc of found.values()) {
    const needs = [], cuts = [];
    for (let t = 0; t < 34; t++) {
      for (let k = c0[t]; k < tc[t]; k++) needs.push(t);
      for (let k = tc[t]; k < c0[t]; k++) cuts.push(t);
    }
    const wts = waitsOf(tc.slice(), m);
    const isNow = !needs.length && !cuts.length;
    // riichi furiten lasts the hand; a missed ron only until your next discard
    const furiten = wts.some((w) => discarded.has(w)) ? 'discard' : job.furiten === 'riichi' || (isNow && job.furiten === 'temp') ? job.furiten : null;
    const waits = wts.map((w) => {
      const r = score(tc, [], w, closed, !!furiten);
      // closed hands: would it still win without riichi (dama)?
      const dama = closed && r ? score(tc, [], w, false, !!furiten) : r;
      return { t: w, left: Math.max(0, rem[w] - Math.max(0, tc[w] - c0[w])), han: r ? r.han : 0, fu: r ? r.fu : 0, pts: r ? r.total : 0, limit: r ? r.limit : '', yaku: r ? r.yaku.map((y) => y.name) : [], yakuHan: r ? r.yaku.map((y) => [y.name, y.han]) : [], discarded: discarded.has(w), needsRiichi: !!r && !dama };
    });
    // an open hand can't riichi: a target with no yaku on any wait is no target at all
    if (!closed && waits.every((w) => !w.pts)) continue;
    // calls: each tile this target still needs that you could pon or chi instead of drawing,
    // and the best the hand is then worth (open: no riichi). 0: the call leaves no yaku.
    const calls = {};
    if (job.canCall !== false) for (const t of new Set(needs)) {
      const o = {};
      if (c0[t] >= 2 && tc[t] >= 3) o.pon = bestWith(tc, [t, t, t], 'pon', wts, !!furiten);
      if (t < 27) {
        const base = t - (t % 9);
        for (const st of [t - 2, t - 1, t]) {
          if (st < base || st + 2 > base + 8) continue;
          const seq = [st, st + 1, st + 2];
          if (!seq.every((x) => tc[x] >= 1 && (x === t || c0[x] >= 1))) continue;
          o.chi = Math.max(o.chi ?? 0, bestWith(tc, seq, 'chi', wts, !!furiten));
        }
      }
      if ('pon' in o || 'chi' in o) calls[t] = o;
    }
    const live = waits.reduce((a, w) => a + w.left, 0);
    const ev = live ? waits.reduce((a, w) => a + w.left * w.pts, 0) / live : 0;
    // how likely, roughly: the unseen copies of each tile you still need, times the live waits
    const needLeft = needs.reduce((a, t) => a * rem[t], 1);
    targets.push({ furiten, closed, calls, c: tc, key: tc.join(''), tiles: tc.flatMap((n, t) => Array(n).fill(t)), needs, cuts, waits, live, ev, needLeft, likely: needLeft * live });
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

// True when every target needs riichi to win: each is closed and none of its waits has a
// yaku without riichi. Then the hand has to stay closed and declare riichi to win at all.
export function allNeedRiichi(targets) {
  return targets.length > 0 && targets.every((tg) => tg.closed && tg.waits.some((w) => w.pts) && tg.waits.every((w) => !w.pts || w.needsRiichi));
}

// Tiles that help: every tile a target still needs, valued 1-99 by the targets it feeds
// (each weighted by its points and how likely it is). pinned: only that target counts.
export function helpers(targets, rem, pinned = null) {
  const by = new Map();
  for (const tg of pinned ? [pinned] : targets) for (const t of new Set(tg.needs)) {
    const o = by.get(t) || { t, left: rem[t], n: 0, v: 0 };
    o.n++;
    const cl = tg.calls && tg.calls[t];
    if (cl) for (const k of ['pon', 'chi']) if (k in cl) o[k] = Math.max(o[k] ?? 0, cl[k]);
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
    if (!g) map.set(w.t, (g = { t: w.t, left: w.left, lead: new Map(), calls: new Map(), hands: 0, furitenHands: 0, best: w, worst: w, discarded: w.discarded }));
    g.hands++;
    if (tg.furiten) g.furitenHands++;
    if (w.pts > g.best.pts) g.best = w;
    if (w.pts < g.worst.pts) g.worst = w;
    for (const t of new Set(tg.needs)) {
      g.lead.set(t, (g.lead.get(t) || 0) + 1);
      const cl = tg.calls && tg.calls[t];
      if (cl) { const o = g.calls.get(t) || {}; for (const k of ['pon', 'chi']) if (k in cl) o[k] = Math.max(o[k] ?? 0, cl[k]); g.calls.set(t, o); }
    }
  }
  const out = [...map.values()].map((g) => {
    const lead = [...g.lead.keys()].map((t) => ({ t, left: rem[t], n: g.lead.get(t), ...(g.calls.get(t) || {}) })).sort((a, b) => b.n - a.n || b.left - a.left || a.t - b.t);
    const leadN = lead.reduce((a, x) => a + x.left, 0);
    return { t: g.t, left: g.left, hands: g.hands, furiten: g.furitenHands === g.hands ? 'all' : g.furitenHands ? 'some' : null, furitenHands: g.furitenHands, discarded: g.discarded, best: g.best, worst: g.worst, lead, leadN, likely: (leadN || 1) * g.left };
  });
  if (by === 'value') out.sort((a, b) => b.best.pts - a.best.pts || b.likely - a.likely || a.t - b.t);
  else out.sort((a, b) => b.likely - a.likely || b.best.pts - a.best.pts || a.t - b.t);
  return out;
}

// Ready hands grouped by their wait shape: every target that waits on the same tiles (3m6m, a
// 1-2-3 sanmenchan, a tanki) is one group, so the waits read as the shapes you could end up on.
// left: live copies of the group's tiles. ev: the best target's average win (by live waits).
// by 'likely': most tiles to win on first (tile acceptance); 'value': most points first.
export function waitSets(targets, rem, by = 'likely') {
  const map = new Map();
  for (const tg of targets) {
    const ts = tg.waits.map((w) => w.t).sort((x, y) => x - y);
    const key = ts.join(',');
    let g = map.get(key);
    if (!g) map.set(key, (g = { key, ts, left: new Map(), lead: new Map(), calls: new Map(), cuts: new Set(), hands: 0, furitenHands: 0, best: tg.waits[0], worst: tg.waits[0], ev: 0, likely: 0, discarded: tg.waits.some((w) => w.discarded) }));
    g.hands++;
    if (tg.furiten) g.furitenHands++;
    g.ev = Math.max(g.ev, tg.ev);
    g.likely += tg.likely;
    for (const w of tg.waits) {
      g.left.set(w.t, Math.max(g.left.get(w.t) ?? 0, w.left));
      if (w.pts > g.best.pts) g.best = w;
      if (w.pts < g.worst.pts) g.worst = w;
    }
    for (const t of tg.cuts) g.cuts.add(t);
    for (const t of new Set(tg.needs)) {
      g.lead.set(t, (g.lead.get(t) || 0) + 1);
      const cl = tg.calls && tg.calls[t];
      if (cl) { const o = g.calls.get(t) || {}; for (const k of ['pon', 'chi']) if (k in cl) o[k] = Math.max(o[k] ?? 0, cl[k]); g.calls.set(t, o); }
    }
  }
  const out = [...map.values()].map((g) => {
    const lead = [...g.lead.keys()].map((t) => ({ t, left: rem[t], n: g.lead.get(t), ...(g.calls.get(t) || {}) })).sort((a, b) => b.n - a.n || b.left - a.left || a.t - b.t);
    return {
      key: g.key, ts: g.ts, waits: g.ts.map((t) => ({ t, left: g.left.get(t) })), left: [...g.left.values()].reduce((a, n) => a + n, 0),
      hands: g.hands, furiten: g.furitenHands === g.hands ? 'all' : g.furitenHands ? 'some' : null, furitenHands: g.furitenHands, discarded: g.discarded,
      best: g.best, worst: g.worst, ev: g.ev, likely: g.likely, cuts: [...g.cuts].sort((a, b) => a - b), lead, leadN: lead.reduce((a, x) => a + x.left, 0),
    };
  });
  if (by === 'value') out.sort((a, b) => b.best.pts - a.best.pts || b.ev - a.ev || b.left - a.left || b.likely - a.likely || a.key.localeCompare(b.key));
  else out.sort((a, b) => b.left - a.left || b.likely - a.likely || b.best.pts - a.best.pts || a.key.localeCompare(b.key));
  return out;
}
