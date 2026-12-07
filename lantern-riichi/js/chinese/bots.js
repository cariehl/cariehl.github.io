// The bots' Hong Kong play. Each plays like the riichi persona it is built on (same weights in
// p, js/bots.js), with its own name, face and description. Tile efficiency comes from shanten and
// tiles that help, as in riichi; the difference is the three-faan minimum, so every bot keeps an
// eye on where its faan will come from (flowers, dragon and wind pungs, a flush, all pungs, a
// concealed hand) and won't call its way into a hand that can't win.

import { typeOf, counts, isHonor, suitOf, numOf } from '../tiles.js';
import { CN_PERSONAS } from '../bots.js';
import { cnShanten, cnWaits } from './game.js';
import { cnType, bonusSet, bonusSeat } from './tiles.js';
import { scoreHand, MIN_FAAN } from './score.js';

export { CN_PERSONAS };

// ------------------------------------------------------------------ what the bot can see

function remaining(game, seat) {
  const H = game.h;
  const rem = new Array(34).fill(4);
  for (const id of H.players[seat].hand) rem[typeOf(id)]--;
  for (const p of H.players) {
    for (const d of p.discards) if (!d.called) rem[typeOf(d.id)]--;
    for (const m of p.melds) for (const id of m.tiles) rem[typeOf(id)]--;
  }
  for (let t = 0; t < 34; t++) if (rem[t] < 0) rem[t] = 0;
  return rem;
}

function ukeire(c, melds, s, rem) {
  let uk = 0;
  for (let t = 0; t < 34; t++) {
    if (!rem[t] || c[t] >= 4) continue;
    c[t]++;
    if (cnShanten(c, melds) < s) uk += rem[t];
    c[t]--;
  }
  return uk;
}

const valueTypes = (game, seat) => new Set([31, 32, 33, 27 + game.seatWind(seat), 27 + game.roundWind]);

// ------------------------------------------------------------------ faan plans

function flowerFaan(game, seat) {
  const p = game.h.players[seat];
  const ft = p.flowers.map(cnType);
  if (!ft.length) return 1;
  let f = ft.filter((t) => bonusSeat(t) === game.seatWind(seat)).length;
  for (const set of [0, 1]) if (ft.filter((t) => bonusSet(t) === set).length === 4) f += 2;
  return f;
}

// A rough count of the faan this hand is heading for: what is already certain, and the
// likeliest extra (a flush, all pungs) given its shape. Used to steer discards and calls.
export function faanPlan(game, seat, c, melds) {
  const vt = valueTypes(game, seat);
  const open = melds.some((m) => m.kind !== 'ankan');
  const meldTs = melds.map((m) => m.tiles.map(typeOf));
  let sure = flowerFaan(game, seat);
  let likely = 0;
  for (const m of melds) {
    const t = typeOf(m.tiles[0]);
    if (m.kind !== 'chi' && vt.has(t)) sure += t === 27 + game.seatWind(seat) && t === 27 + game.roundWind ? 2 : 1;
  }
  for (const t of vt) {
    const two = t === 27 + game.seatWind(seat) && t === 27 + game.roundWind ? 2 : 1;
    if (c[t] >= 3) sure += two;
    else if (c[t] === 2) likely += 0.45 * two;
  }
  if (!open) likely += 1.3; // concealed, and a fair chance of drawing the tile yourself
  else likely += 0.3; // self-drawn
  // suits
  const suitN = [0, 0, 0];
  let honors = 0;
  for (let t = 0; t < 34; t++) { if (t < 27) suitN[suitOf(t)] += c[t]; else honors += c[t]; }
  for (const ts of meldTs) for (const t of ts) if (t < 27) suitN[suitOf(t)]++; else honors++;
  const best = suitN.indexOf(Math.max(...suitN));
  const off = suitN.reduce((s, n, i) => (i === best ? s : s + n), 0);
  const meldsIn = meldTs.every((ts) => ts.every((t) => t >= 27 || suitOf(t) === best));
  let flush = 0;
  if (meldsIn && off <= 6) {
    // the further from one suit, the less likely; an open hand has fewer tiles left to change
    const odds = [1, 0.8, 0.62, 0.45, 0.3, 0.18, 0.1][off] * (open ? 0.9 : 1);
    flush = 3 * odds;
    if (!honors && off <= 1) flush = Math.max(flush, 7 * odds * 0.6);
  }
  // all pungs
  let pungs = 0;
  if (melds.every((m) => m.kind !== 'chi')) {
    const pairs = c.filter((x) => x >= 2).length, trips = c.filter((x) => x >= 3).length;
    const sets = melds.length + trips + Math.max(0, pairs - trips - 1);
    if (melds.length + pairs >= 4) pungs = 3 * Math.min(1, Math.max(0, (sets - 1) / 4));
  }
  return { sure, likely, flush, pungs, flushSuit: best, flushOff: off, honors, total: sure + likely + Math.max(flush, pungs), open, vt };
}

// The best faan among the waits of a ready hand (13 - 3 x melds tiles): by discard, and self-drawn.
function readyValue(game, seat, hand) {
  const p = game.h.players[seat];
  const waits = cnWaits(counts(hand), p.melds.length);
  let ron = 0, tsumo = 0;
  for (const w of waits) {
    const tile = w * 4 + 3;
    const base = { hand: hand.concat(tile), melds: p.melds, flowers: p.flowers, winTile: tile, seatWind: game.seatWind(seat), roundWind: game.roundWind };
    const r1 = scoreHand({ ...base, selfDrawn: false });
    const r2 = scoreHand({ ...base, selfDrawn: true });
    if (r1) ron = Math.max(ron, r1.faan);
    if (r2) tsumo = Math.max(tsumo, r2.faan);
  }
  return { waits, ron, tsumo };
}

// ------------------------------------------------------------------ danger

// How close each opponent looks: exposed sets, and how those sets hint at a flush.
function threatOf(game, o) {
  const q = game.h.players[o];
  const open = q.melds.filter((m) => m.kind !== 'ankan').length;
  if (open >= 3) return 0.8;
  if (open === 2) return 0.4;
  if (game.h.wall.length < 20 && open === 1) return 0.25;
  return 0;
}

function flushSuitOf(q) {
  const suits = new Set(q.melds.flatMap((m) => m.tiles.map(typeOf)).filter((t) => t < 27).map(suitOf));
  return suits.size === 1 ? [...suits][0] : -1;
}

function dangerMap(game, seat, rem) {
  const out = new Array(34).fill(0);
  let maxThreat = 0;
  for (let o = 0; o < 4; o++) {
    if (o === seat) continue;
    const th = threatOf(game, o);
    if (!th) continue;
    maxThreat = Math.max(maxThreat, th);
    const q = game.h.players[o];
    const safe = new Set(q.discards.map((d) => typeOf(d.id)));
    const fs = flushSuitOf(q);
    for (let t = 0; t < 34; t++) {
      let d;
      if (safe.has(t)) d = 0;
      else if (isHonor(t)) d = rem[t] === 0 ? 0.02 : rem[t] === 1 ? 0.15 : 0.5;
      else {
        const n = numOf(t);
        d = n === 1 || n === 9 ? 0.5 : n === 2 || n === 8 ? 0.7 : 0.9;
        if (fs >= 0) d *= suitOf(t) === fs ? 1.8 : 0.4;
      }
      out[t] += th * d;
    }
  }
  return { danger: out, maxThreat };
}

// ------------------------------------------------------------------ discards

function evaluateDiscards(game, seat, persona, ids) {
  const H = game.h, p = H.players[seat];
  const melds = p.melds;
  const c = counts(p.hand);
  const rem = remaining(game, seat);
  const { danger, maxThreat } = dangerMap(game, seat, rem);
  const value = persona.p.value;
  const out = [];
  const seen = new Set();
  for (const id of ids) {
    const t = typeOf(id);
    if (seen.has(t)) continue;
    seen.add(t);
    c[t]--;
    const s = cnShanten(c, melds.length);
    const uk = s >= 0 ? ukeire(c, melds.length, s, rem) : 0;
    const plan = faanPlan(game, seat, c, melds);
    let score = -s * 1000 + uk * 8;
    // faan: a hand short of three is worth much less; more faan is worth a little more
    const need = MIN_FAAN - plan.total;
    if (need > 0) score -= need * (s <= 1 ? 260 : s === 2 ? 140 : 70);
    score += Math.min(plan.total, 10) * (6 + 30 * value);
    // callers and value hunters steer toward a flush or all pungs, which calls can still finish
    if (!persona.p.closed) score += Math.max(plan.flush, plan.pungs) * (35 * persona.p.call + 30 * value);
    if (plan.vt.has(t) && c[t] >= 1) score -= 10; // breaking up a value pair
    if (isHonor(t) && !plan.vt.has(t)) score += 8;
    // a ready hand whose waits can't make three faan isn't really ready
    if (s === 0) {
      const rest = p.hand.slice();
      rest.splice(rest.indexOf(id), 1);
      const rv = readyValue(game, seat, rest);
      const live = rv.waits.reduce((n, w) => n + rem[w], 0);
      if (rv.ron >= MIN_FAAN) score += 60 + rv.ron * (10 + 25 * value) + live * 4;
      else if (rv.tsumo >= MIN_FAAN) score += 10 + live * 2;
      else score -= 700;
    }
    c[t]++;
    out.push({ t, s, uk, score, danger: danger[t] });
  }
  return { list: out, maxThreat, c };
}

function shouldFold(persona, best, maxThreat) {
  if (!maxThreat || persona.p.defense <= 0) return false;
  const reach = best.s <= 0 ? 1 : best.s === 1 ? 0.35 : 0.08;
  return reach * 1.3 < persona.p.defense * maxThreat;
}

export function chooseDiscard(game, seat, persona, ids, drawn) {
  const ev = evaluateDiscards(game, seat, persona, ids);
  const list = ev.list.slice().sort((a, b) => b.score - a.score);
  const fold = shouldFold(persona, list[0], ev.maxThreat);
  if (fold) list.sort((a, b) => a.danger - b.danger || b.score - a.score);
  else if (ev.maxThreat) {
    const w = 140 * persona.p.defense * ev.maxThreat;
    list.sort((a, b) => b.score - w * b.danger * (b.s <= 0 ? 0.3 : 1) - (a.score - w * a.danger * (a.s <= 0 ? 0.3 : 1)));
  }
  const t = list[0].t;
  const same = ids.filter((id) => typeOf(id) === t);
  return { t, id: drawn !== null && same.includes(drawn) ? drawn : same[0], fold };
}

// ------------------------------------------------------------------ turns and calls

export function cnBotTurn(game, seat, opts, persona) {
  const p = game.h.players[seat];
  if (opts.canTsumo && !persona.p.noWin) return { type: 'tsumo' };
  const { maxThreat } = dangerMap(game, seat, remaining(game, seat));
  for (const t of opts.ankan) {
    const c = counts(p.hand);
    const s0 = cnShanten(c, p.melds.length);
    c[t] -= 4;
    if (cnShanten(c, p.melds.length + 1) <= s0 + 1 && !(maxThreat && persona.p.defense > 1)) return { type: 'ankan', t };
  }
  if (opts.kakan.length && (!maxThreat || persona.p.defense < 0.5)) return { type: 'kakan', t: opts.kakan[0] };
  const choice = chooseDiscard(game, seat, persona, opts.discards, opts.drawn);
  return { type: 'discard', tile: choice.id };
}

export function cnBotReaction(game, seat, tile, from, opts, persona) {
  if (opts.ron && !persona.p.noWin) return { type: 'ron' };
  if (persona.p.closed || persona.p.call <= 0) return { type: 'pass' };
  const H = game.h, p = H.players[seat];
  const t = typeOf(tile);
  const c = counts(p.hand);
  const s0 = cnShanten(c, p.melds.length);
  const rem = remaining(game, seat);
  const { maxThreat } = dangerMap(game, seat, rem);
  const vt = valueTypes(game, seat);
  const before = faanPlan(game, seat, c, p.melds);
  const tries = [];
  if (opts.pon) tries.push({ type: 'pon', combo: opts.pon });
  for (const combo of opts.chi) tries.push({ type: 'chi', combo });
  let best = null;
  for (const tr of tries) {
    const hand = p.hand.slice();
    for (const id of tr.combo) hand.splice(hand.indexOf(id), 1);
    const melds = p.melds.concat([{ kind: tr.type, tiles: [...tr.combo, tile] }]);
    const cc = counts(hand);
    let s1 = 9, plan = null;
    for (let x = 0; x < 34; x++) {
      if (!cc[x]) continue;
      cc[x]--;
      const s = cnShanten(cc, melds.length);
      if (s < s1 || (s === s1 && plan)) {
        const pl = faanPlan(game, seat, cc, melds);
        if (s < s1 || pl.total > plan.total) { s1 = s; plan = pl; }
      }
      cc[x]++;
    }
    if (!plan) continue;
    const valuePung = tr.type === 'pon' && vt.has(t);
    const improve = s1 < s0;
    // the hand after the call has to be heading for three faan
    const enough = plan.sure + Math.max(plan.flush, plan.pungs) * 0.9 + (plan.likely - 0.3) >= MIN_FAAN - 0.2;
    if (!enough) continue;
    const call = persona.p.call;
    let ok;
    if (valuePung) ok = improve || s1 <= s0;
    else if (!improve) ok = false;
    else if (call >= 0.9) ok = true;
    else if (call >= 0.5) ok = s1 <= 2 || plan.flush >= 2 || plan.pungs >= 2;
    else ok = s1 <= 1 && (persona.p.value < 0.9 || plan.total >= before.total);
    if (ok && persona.p.value >= 0.9 && plan.total < 4 && s1 > 1) ok = false; // the value hunter wants more than the minimum
    if (ok && maxThreat) {
      if (persona.p.defense >= 1) ok = s1 === 0;
      else if (persona.p.defense > 0) ok = s1 <= 1;
    }
    if (ok && (!best || s1 < best.s1 || (s1 === best.s1 && tr.type === 'pon'))) best = { ...tr, s1 };
  }
  if (best) return { type: best.type, combo: best.combo };
  if (opts.minkan && !maxThreat && (persona.p.call >= 0.5 || vt.has(t))) {
    const cc = counts(p.hand); cc[t] -= 3;
    if (cnShanten(cc, p.melds.length + 1) <= s0) {
      const plan = faanPlan(game, seat, cc, p.melds.concat([{ kind: 'minkan', tiles: [...opts.minkan, tile] }]));
      if (plan.total >= MIN_FAAN) return { type: 'minkan' };
    }
  }
  return { type: 'pass' };
}

export function makeCnBot(persona) {
  return {
    persona,
    decideTurn: (game, seat, opts) => cnBotTurn(game, seat, opts, persona),
    decideReaction: (game, seat, tile, from, opts) => cnBotReaction(game, seat, tile, from, opts, persona),
  };
}

