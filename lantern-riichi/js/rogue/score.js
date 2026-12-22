// Scoring the roguelite's hand: chips × mult, built step by step so the table can count it up.
// No DOM.
//
// A round builds one hand. Groups played one at a time along the way (runs, triplets, quads) sit
// on the table as open sets; the play that completes the hand scores it. Played all at once, the
// hand is closed: a self-drawn closed win, with Fully Concealed Hand and everything else a closed
// hand gets. With groups on the table it is open, as if those sets were called; only a kan played
// from the hand (all four tiles at once) stays concealed and leaves the hand closed.
//
// The hand starts from its riichi reading: chips = fu, and mult = 1 plus each yaku's han (plus its
// family's level bonus). Then every tile of the hand adds its chips (9 for 1s and 9s, 8 for 2s and 8s, down to 5 for 5s; 10 for honors),
// and charms add theirs, tile by tile and then for the hand.
//
// ctx, as charms see it: { win, open, names (Set of yaku names), yakuCount (yaku other than dora),
//   han, fu, trips, seqs, tiles (types of the scored tiles), discards, single (single discard
//   mode), money, isDora(t, id) }

import { counts, doraOf, isRed, isHonor, suitOf, typeOf } from '../tiles.js';
import { basePoints, decompositions, scoreWin } from '../score.js';
import { shanten, shantenRegular } from '../shanten.js';
import { CHARMS, FAMILIES, charmById, familyOf, tileChips } from './rules.js';

// red fives, and the tiles a run has turned red (reds, a list of ids)
export const isRedIn = (id, reds) => isRed(id) || !!reds?.includes(id);

const FAMILY = new Map(FAMILIES.map((f) => [f.id, f]));
const DORA_NAMES = new Set(['Dora', 'Red Five', 'Ura Dora']);
// Every hand is scored as won on the last tile of the wall, so that an open hand with no yaku
// still has a reading; that yaku is then taken off again.
const STAND_IN = 'Under the Sea';

// The charms in play order, with each Still Pond standing in for the charm to its right.
export function activeCharms(charms) {
  return charms.map((c, i) => {
    let j = i;
    while (j < charms.length && charmById(charms[j].id).mirror) j++;
    if (j >= charms.length) return null;
    // a copy, so scoring several readings of one hand doesn't grow a charm several times
    return { def: charmById(charms[j].id), data: { ...charms[j] }, at: i, from: j };
  }).filter(Boolean);
}

// What one played group is: 'chi' (a run), 'pon' (a triplet), 'kan' (four of a kind) or null.
export function groupKind(ids) {
  const t = ids.map(typeOf).sort((a, b) => a - b);
  if (t.length === 4) return t.every((x) => x === t[0]) ? 'kan' : null;
  if (t.length !== 3) return null;
  if (t[0] === t[1] && t[1] === t[2]) return 'pon';
  if (t[0] < 27 && suitOf(t[0]) === suitOf(t[2]) && t[1] === t[0] + 1 && t[2] === t[0] + 2) return 'chi';
  return null;
}

// `ids` as nothing but kans, or null.
export function onlyKans(ids) {
  const c = counts(ids);
  if (!ids.length || c.some((n) => n && n !== 4)) return null;
  return c.flatMap((n, t) => (n ? [ids.filter((id) => typeOf(id) === t)] : []));
}

// Whether `ids` hold all four of some tile.
export const hasKan = (ids) => counts(ids).includes(4);

// Whether the groups on the table opened the hand (a concealed kan doesn't).
export const isOpen = (melds) => melds.some((m) => m.kind !== 'ankan');

// Splits `ids` into whole groups (runs, triplets, quads), using every tile, at most `max` of
// them; returns the list of tile lists, or null when the tiles don't split that way. Triplets
// are tried before runs, so 111222333 is played as three triplets, and tiles that are all kans
// are always played as kans.
export function splitGroups(ids, max = 4) {
  if (!ids.length || ids.length > 4 * max) return null;
  const sorted = ids.slice().sort((a, b) => typeOf(a) - typeOf(b) || a - b);
  const kans = onlyKans(sorted);
  if (kans) return kans.length <= max ? kans : null;
  const out = [];
  const go = (left) => {
    if (!left.length) return true;
    if (out.length >= max) return false;
    const first = left[0], t = typeOf(first);
    const same = left.filter((id) => typeOf(id) === t);
    const tries = [];
    if (same.length >= 3) tries.push(same.slice(0, 3));
    if (same.length >= 4) tries.push(same.slice(0, 4));
    if (t < 27 && t % 9 <= 6) {
      const b = left.find((id) => typeOf(id) === t + 1), c = left.find((id) => typeOf(id) === t + 2);
      if (b !== undefined && c !== undefined) tries.push([first, b, c]);
    }
    for (const g of tries) {
      out.push(g);
      if (go(left.filter((id) => !g.includes(id)))) return true;
      out.pop();
    }
    return false;
  };
  return go(sorted) ? out.map((g) => g.slice()) : null;
}

// Whether `ids` hold any group that could be played on its own.
export function hasGroup(ids) {
  const c = counts(ids);
  for (let t = 0; t < 34; t++) {
    if (c[t] >= 3) return true;
    if (t < 27 && t % 9 <= 6 && c[t] && c[t + 1] && c[t + 2]) return true;
  }
  return false;
}

// Whether `ids`, with `m` groups already on the table, finish the hand.
export function completes(ids, m = 0) {
  if (ids.length !== 14 - 3 * m) return false;
  const c = counts(ids);
  return (m ? shantenRegular(c, m) : shanten(c)) === -1;
}

// The ways `ids` finish the hand with kans among them, each a list of the kans' tiles: a hand is
// one tile longer for each kan. No kans is one way ([]); an empty list means they don't finish it.
export function winKans(ids, m = 0) {
  const k = ids.length - (14 - 3 * m);
  if (k < 0 || k > 4 - m) return [];
  if (!k) return completes(ids, m) ? [[]] : [];
  const c = counts(ids);
  const quads = c.flatMap((n, t) => (n === 4 ? [t] : []));
  const out = [];
  const pick = (from, chosen) => {
    if (chosen.length === k) {
      if (completes(ids.filter((id) => !chosen.includes(typeOf(id))), m + k)) out.push(chosen.map((t) => ids.filter((id) => typeOf(id) === t)));
      return;
    }
    for (let i = from; i < quads.length; i++) pick(i + 1, chosen.concat(quads[i]));
  };
  pick(0, []);
  return out;
}

// Tiles away from the best complete hand inside `ids`, with `m` groups on the table (-1: one is there).
export function awayFromWin(ids, m = 0) {
  const c = counts(ids);
  let s = shantenRegular(c, m);
  if (!m) {
    let pairs = 0, kinds = 0;
    for (let t = 0; t < 34; t++) { if (c[t]) kinds++; if (c[t] >= 2) pairs++; }
    s = Math.min(s, 6 - Math.min(pairs, 7) + Math.max(0, 7 - kinds));
    if (ids.length >= 14) s = Math.min(s, shanten(c));
  }
  return Math.max(-1, s);
}

// Every way to finish the hand from `ids` with `m` groups on the table, as lists of ids
// (red tiles preferred). A win that could use a kan is listed both without and with it.
export function winsInside(ids, m = 0, reds = []) {
  const c = counts(ids);
  const found = new Map();
  const add = (use) => {
    const key = use.join(',');
    if (found.has(key)) return;
    const left = use.slice();
    const order = ids.slice().sort((a, b) => (isRedIn(b, reds) ? 1 : 0) - (isRedIn(a, reds) ? 1 : 0));
    const pick = [];
    for (const id of order) if (left[typeOf(id)] > 0) { left[typeOf(id)]--; pick.push(id); }
    found.set(key, ids.filter((id) => pick.includes(id)));
  };
  // the wins found so far, then the same ones with the fourth tile of their triplets
  const done = () => {
    const wins = [...found.values()];
    for (const w of wins.slice()) {
      const n = counts(w);
      let more = w;
      for (let t = 0; t < 34; t++) {
        if (n[t] !== 3 || c[t] !== 4) continue;
        const next = ids.filter((id) => more.includes(id) || typeOf(id) === t);
        if (winKans(next, m).length) more = next;
      }
      if (more !== w) wins.push(more);
    }
    return wins;
  };
  // a pair and the sets still needed
  const use = new Array(34).fill(0);
  const rec = (i, need) => {
    if (!need) { add(use); return; }
    for (; i < 34; i++) {
      if (c[i] - use[i] >= 3) { use[i] += 3; rec(i, need - 1); use[i] -= 3; }
      if (i < 27 && i % 9 <= 6 && c[i] - use[i] && c[i + 1] - use[i + 1] && c[i + 2] - use[i + 2]) {
        use[i]++; use[i + 1]++; use[i + 2]++; rec(i, need - 1); use[i]--; use[i + 1]--; use[i + 2]--;
      }
    }
  };
  for (let p = 0; p < 34; p++) {
    if (c[p] < 2) continue;
    use[p] += 2;
    if (m >= 4) add(use); else rec(0, 4 - m);
    use[p] -= 2;
  }
  if (m) return done();
  // seven pairs
  const pairTypes = [];
  for (let t = 0; t < 34; t++) if (c[t] >= 2) pairTypes.push(t);
  if (pairTypes.length >= 7 && pairTypes.length <= 12) {
    const pick = (from, chosen) => {
      if (chosen.length === 7) { const u = new Array(34).fill(0); for (const t of chosen) u[t] = 2; add(u); return; }
      for (let k = from; k <= pairTypes.length - (7 - chosen.length); k++) pick(k + 1, chosen.concat(pairTypes[k]));
    };
    pick(0, []);
  }
  // thirteen orphans
  const yao = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
  if (yao.every((t) => c[t])) for (const p of yao) if (c[p] >= 2) { const u = new Array(34).fill(0); for (const t of yao) u[t] = 1; u[p] = 2; add(u); }
  return done();
}

// ('kan' is an open kan in runs saved before kans could be concealed)
const meldFor = (m) => ({ kind: m.kind === 'kan' ? 'minkan' : m.kind, tiles: m.tiles });

// The riichi readings of a finished hand, one per tile it could have been won on.
function readings(ids, r) {
  const out = [];
  const seen = new Set();
  const melds = (r.melds || []).map(meldFor);
  const seats = r.allSeats ? [false, true] : [false];
  for (const id of ids) for (const allSeatWinds of seats) {
    const t = typeOf(id);
    const key = t + (allSeatWinds ? 34 : 0);
    if (seen.has(key)) continue;
    seen.add(key);
    const w = scoreWin({
      hand: ids, melds, winTile: id, tsumo: true, haitei: true, seatWind: r.seat || 0, roundWind: r.wind,
      allSeatWinds, riichi: r.riichi, doubleRiichi: r.riichi && r.doubleRiichi, ippatsu: r.riichi && r.ippatsu, dora: r.noDora ? [] : r.dora, ura: r.noDora ? [] : r.ura, reds: r.reds,
    });
    if (!w) continue;
    let yaku = w.yaku.filter((y) => y.name !== STAND_IN);
    if (r.noDora) yaku = yaku.filter((y) => !DORA_NAMES.has(y.name));
    const han = w.yakuman ? w.han : yaku.reduce((s, y) => s + y.han, 0);
    out.push({ ...w, yaku, han, limit: basePoints(han, w.fu, w.yakuman).limit });
  }
  return out;
}

// Scores the play that finishes the hand. r, what scoring needs to know about the run:
// { charms, levels, wind, dora, ura, riichi, doubleRiichi, ippatsu, allSeats, noDora, boss, deadSuit, money, discards, melds, reds }.
// Returns the best-scoring reading, or null when `ids` don't finish the hand. Its `kans` are the
// kans among `ids` (lists of tiles), scored as concealed kans.
export function scorePlay(ids, r) {
  const melds = r.melds || [];
  const results = winKans(ids, melds.length).flatMap((kans) => {
    const rest = kans.length ? ids.filter((id) => !kans.some((k) => k.includes(id))) : ids;
    const ctx = kans.length ? { ...r, melds: melds.concat(kans.map((tiles) => ({ kind: 'ankan', tiles }))) } : r;
    return readings(rest, ctx).map((w) => ({ ...build(rest, w, ctx), ids, kans }));
  });
  results.sort((a, b) => b.total - a.total);
  return results[0] || null;
}

// The tile types that are dora right now, with the ura dora once riichi has turned them over.
export const doraTypesOf = (r) => new Set(r.noDora ? [] : r.dora.concat(r.riichi ? r.ura : []).map(doraOf));

function build(ids, w, r) {
  const boss = r.boss || {};
  const melds = r.melds || [];
  const scored = melds.flatMap((m) => m.tiles).concat(ids);
  const steps = [];
  let chips = 0, mult = 1;
  // each step carries what it added and the running totals after it (tc, tm)
  const push = (s) => { steps.push({ ...s, tc: chips, tm: mult }); };
  const doraTypes = doraTypesOf(r);
  const isDora = (t, id) => doraTypes.has(t) || (!r.noDora && isRedIn(id, r.reds));
  const yaku = [];
  let han = 0;
  const fu = w.fu;
  chips = fu;
  push({ k: 'fu', fu });
  for (const y of w.yaku) {
    const fam = familyOf(y.name, w.yakuman);
    const lvl = r.levels[fam] || 1;
    const f = FAMILY.get(fam);
    const h = typeof y.han === 'number' ? y.han : y.han === 'Double Yakuman' ? 26 : 13;
    han += h;
    mult += h + (lvl - 1) * f.mult;
    chips += (lvl - 1) * f.chips;
    yaku.push({ name: y.name, han: h, fam, lvl });
    push({ k: 'yaku', name: y.name, han: h, lvl });
  }
  // runs and triplets, for charms that count them (the reading with the most of each)
  let trips = melds.filter((m) => m.kind !== 'chi').length, seqs = melds.length - trips;
  let bt = 0, bs = 0;
  for (const d of decompositions(counts(ids))) {
    bt = Math.max(bt, d.sets.filter((s) => s.kind === 'trip').length);
    bs = Math.max(bs, d.sets.filter((s) => s.kind === 'seq').length);
  }
  trips += bt; seqs += bs;
  if (boss.halveBase) {
    chips = Math.floor(chips / 2);
    mult = Math.max(1, Math.floor(mult / 2));
    push({ k: 'boss' });
  }
  const base = { chips, mult };
  const ctx = {
    win: true, open: isOpen(melds), names: new Set(yaku.map((y) => y.name)), yakuCount: yaku.filter((y) => !DORA_NAMES.has(y.name)).length,
    han, fu, trips, seqs, tiles: scored.map(typeOf), discards: r.discards, single: !!r.single, money: r.money, isDora,
  };
  const active = activeCharms(r.charms);
  const apply = (eff, extra) => {
    if (!eff) return;
    if (eff.chips) chips += eff.chips;
    if (eff.mult) mult += eff.mult;
    if (eff.xmult) mult = Math.round(mult * eff.xmult * 100) / 100;
    push({ ...extra, ...eff });
  };
  // charms that grow with plays count this one first
  for (const a of active) if (a.def.grow) a.def.grow(ctx, a.data);
  for (const id of scored) {
    const t = typeOf(id);
    if (boss.deadSuit && t < 27 && suitOf(t) === r.deadSuit) { push({ k: 'dead', id }); continue; }
    let times = 1;
    for (const a of active) if (a.def.again) times += a.def.again(ctx, t) || 0;
    for (let n = 0; n < times; n++) {
      const tc = boss.honorChips === 0 && isHonor(t) ? 0 : tileChips(t);
      chips += tc;
      push({ k: 'tile', id, add: tc, again: n > 0 });
      for (const a of active) if (a.def.tile) apply(a.def.tile(ctx, t, id), { k: 'charm', at: a.at, id });
    }
  }
  for (const a of active) if (a.def.hand) apply(a.def.hand(ctx, a.data), { k: 'charm', at: a.at });
  const total = Math.floor(chips * mult);
  return {
    win: true, open: ctx.open, yaku, fu, han, limit: w.limit, scored, ids, base,
    chips, mult, total, steps,
    // what charms that grow will hold once this hand is played
    grown: active.filter((a) => a.def.grow && a.from === a.at).map((a) => ({ at: a.at, n: a.data.n })),
  };
}

export { CHARMS };
