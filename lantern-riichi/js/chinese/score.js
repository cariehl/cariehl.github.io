// Hong Kong scoring: faan for a winning hand, and what each player pays.
//
// The rules (they also read this way in the help panel, js/help.js):
//   - A hand needs at least MIN_FAAN faan to win. Faan add up, to at most MAX_FAAN;
//     limit hands are worth MAX_FAAN outright.
//   - Points per faan follow BASE (doubling to 4 faan, then half steps), the usual
//     "half-spicy" table. A discarder pays double and the other two the base; on a
//     self-drawn win all three pay double.
// No DOM here.

import { WIND_NAMES, counts, typeOf, isHonor, isTerminal, isDragon, isWind, isYaochu, suitOf, YAOCHU } from '../tiles.js';
import { decompositions } from '../score.js';
import { cnType, bonusSet, bonusSeat, BONUS_NAMES } from './tiles.js';
import { txt } from '../text.js';

export const MIN_FAAN = 3;
export const MAX_FAAN = 10;
export const BASE = [1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128];
export const basePoints = (faan) => BASE[Math.max(0, Math.min(MAX_FAAN, faan))];

// What each seat pays the winner: { discarder, others } on a discard, { each } when self-drawn.
export function payment(faan, selfDrawn) {
  const b = basePoints(faan);
  return selfDrawn ? { each: 2 * b } : { discarder: 2 * b, others: b };
}

const DRAGON_NAMES = { 31: txt('faan.white'), 32: txt('faan.green'), 33: txt('faan.red') };

// Faan items: name, Chinese name, faan. `limit` marks a limit hand.
const F = {
  selfDrawn: [txt('faan.selfDrawn'), txt('faan.selfDrawn.cn'), 1],
  concealed: [txt('faan.concealed'), txt('faan.concealed.cn'), 1],
  noFlowers: [txt('faan.noFlowers'), txt('faan.noFlowers.cn'), 1],
  seatFlower: [txt('faan.seatFlower'), txt('faan.seatFlower.cn'), 1],
  flowerSet: [txt('faan.flowerSet'), txt('faan.flowerSet.cn'), 2],
  seasonSet: [txt('faan.seasonSet'), txt('faan.seasonSet.cn'), 2],
  dragon: [txt('faan.dragon'), txt('faan.dragon.cn'), 1],
  seatWind: [txt('faan.seatWind'), txt('faan.seatWind.cn'), 1],
  roundWind: [txt('faan.roundWind'), txt('faan.roundWind.cn'), 1],
  allChows: [txt('faan.allChows'), txt('faan.allChows.cn'), 1],
  allPungs: [txt('faan.allPungs'), txt('faan.allPungs.cn'), 3],
  halfFlush: [txt('faan.halfFlush'), txt('faan.halfFlush.cn'), 3],
  fullFlush: [txt('faan.fullFlush'), txt('faan.fullFlush.cn'), 7],
  mixedTerminals: [txt('faan.mixedTerminals'), txt('faan.mixedTerminals.cn'), 1],
  smallDragons: [txt('faan.smallDragons'), txt('faan.smallDragons.cn'), 5],
  bigDragons: [txt('faan.bigDragons'), txt('faan.bigDragons.cn'), 8],
  smallWinds: [txt('faan.smallWinds'), txt('faan.smallWinds.cn'), 6],
  lastTile: [txt('faan.lastTile'), txt('faan.lastTile.cn'), 1],
  lastDiscard: [txt('faan.lastDiscard'), txt('faan.lastDiscard.cn'), 1],
  replacement: [txt('faan.replacement'), txt('faan.replacement.cn'), 1],
  robbing: [txt('faan.robbing'), txt('faan.robbing.cn'), 1],
  // limit hands
  thirteenOrphans: [txt('faan.thirteenOrphans'), txt('faan.thirteenOrphans.cn'), 'limit'],
  nineGates: [txt('faan.nineGates'), txt('faan.nineGates.cn'), 'limit'],
  allHonors: [txt('faan.allHonors'), txt('faan.allHonors.cn'), 'limit'],
  allTerminals: [txt('faan.allTerminals'), txt('faan.allTerminals.cn'), 'limit'],
  fourConcealed: [txt('faan.fourConcealed'), txt('faan.fourConcealed.cn'), 'limit'],
  fourKongs: [txt('faan.fourKongs'), txt('faan.fourKongs.cn'), 'limit'],
  bigWinds: [txt('faan.bigWinds'), txt('faan.bigWinds.cn'), 'limit'],
  heavenly: [txt('faan.heavenly'), txt('faan.heavenly.cn'), 'limit'],
  earthly: [txt('faan.earthly'), txt('faan.earthly.cn'), 'limit'],
  eightFlowers: [txt('faan.eightFlowers'), txt('faan.eightFlowers.cn'), 'limit'],
};
export const FAAN_ITEMS = F;

const item = (key, label = null, faan = null) => {
  const [name, cn, f] = F[key];
  return { key, name: label || name, cn, faan: f === 'limit' ? MAX_FAAN : faan ?? f, limit: f === 'limit' };
};

function meldSet(m) {
  const ts = m.tiles.map(typeOf);
  if (m.kind === 'chi') return { kind: 'seq', t: Math.min(...ts), open: true };
  return { kind: m.kind === 'pon' ? 'trip' : 'kan', t: ts[0], open: m.kind !== 'ankan' };
}

// Is this (13 + 1 tile, no melds) thirteen orphans?
function isThirteenOrphans(c) {
  let pair = 0;
  for (const t of YAOCHU) { if (!c[t]) return false; if (c[t] === 2) pair++; }
  return pair === 1 && c.reduce((a, b) => a + b, 0) === 14;
}

function isNineGates(c) {
  const suit = [0, 9, 18].find((s) => c.slice(s, s + 9).reduce((a, b) => a + b, 0) === 14);
  if (suit === undefined) return false;
  const need = [3, 1, 1, 1, 1, 1, 1, 1, 3];
  return need.every((n, i) => c[suit + i] >= n);
}

// Score a hand. Returns null when the tiles don't make a winning hand, else
// { faan, limit, items: [{ key, name, cn, faan, limit }] } with faan capped at MAX_FAAN.
//   hand: ids of the concealed tiles, the winning tile included (14 - 3 x melds of them)
//   melds: [{ kind: 'chi' | 'pon' | 'minkan' | 'ankan' | 'kakan', tiles }]
//   flowers: ids of the bonus tiles set aside
//   selfDrawn, seatWind (0-3), roundWind (0-3), and the situational flags
//   lastTile, replacement, robbing, heavenly, earthly.
export function scoreHand({
  hand, melds = [], flowers = [], winTile, selfDrawn = false, seatWind = 0, roundWind = 0,
  lastTile = false, replacement = false, robbing = false, heavenly = false, earthly = false,
}) {
  const c = counts(hand);
  const winT = typeOf(winTile);
  const concealedHand = melds.every((m) => m.kind === 'ankan');
  const situational = [];
  if (heavenly) situational.push(item('heavenly'));
  if (earthly) situational.push(item('earthly'));
  const ft = flowers.map(cnType);
  if (ft.length === 8) situational.push(item('eightFlowers'));

  // Thirteen orphans is the one hand that isn't four sets and a pair.
  if (!melds.length && isThirteenOrphans(c)) return finish([item('thirteenOrphans'), ...situational]);

  const decs = decompositions(c.slice());
  if (!decs.length) return null;

  let best = null;
  for (const d of decs) {
    const sets = d.sets.map((s) => {
      // a pung completed by a discard is an exposed pung, unless the tile went into a chow
      const open = s.kind === 'trip' && s.t === winT && !selfDrawn && !d.sets.some((x) => x.kind === 'seq' && winT >= x.t && winT <= x.t + 2) && d.pair !== winT;
      return { kind: s.kind, t: s.t, open, closed: !open };
    }).concat(melds.map((m) => ({ ...meldSet(m), closed: m.kind === 'ankan' })));
    const r = scoreSets(d.pair, sets, { c, melds, ft, winT, concealedHand, selfDrawn, seatWind, roundWind, lastTile, replacement, robbing, situational });
    if (!best || r.faan > best.faan || (r.faan === best.faan && r.raw > best.raw)) best = r;
  }
  return best;
}

function finish(items) {
  const limits = items.filter((x) => x.limit);
  if (limits.length) return { faan: MAX_FAAN, limit: true, raw: MAX_FAAN * limits.length, items: limits };
  const raw = items.reduce((s, x) => s + x.faan, 0);
  return { faan: Math.min(MAX_FAAN, raw), limit: raw >= MAX_FAAN, raw, items };
}

function scoreSets(pair, sets, ctx) {
  const { ft, concealedHand, selfDrawn, seatWind, roundWind } = ctx;
  const items = ctx.situational.slice();
  const trips = sets.filter((s) => s.kind !== 'seq');
  const tripT = trips.map((s) => s.t);
  const all = [pair, ...sets.flatMap((s) => (s.kind === 'seq' ? [s.t, s.t + 1, s.t + 2] : [s.t]))];

  // limit hands
  if (all.every(isHonor)) items.push(item('allHonors'));
  if (all.every(isTerminal)) items.push(item('allTerminals'));
  if (trips.length === 4 && trips.every((s) => s.closed)) items.push(item('fourConcealed'));
  if (sets.filter((s) => s.kind === 'kan').length === 4) items.push(item('fourKongs'));
  if (tripT.filter(isWind).length === 4) items.push(item('bigWinds'));
  if (concealedHand && !ctx.melds.length && isNineGates(ctx.c)) items.push(item('nineGates'));
  if (items.some((x) => x.limit)) return finish(items);

  // how it was won
  if (selfDrawn) items.push(item('selfDrawn'));
  if (concealedHand) items.push(item('concealed'));
  if (ctx.lastTile) items.push(item(selfDrawn ? 'lastTile' : 'lastDiscard'));
  if (ctx.replacement && selfDrawn) items.push(item('replacement'));
  if (ctx.robbing) items.push(item('robbing'));

  // flowers and seasons
  if (!ft.length) items.push(item('noFlowers'));
  for (const t of ft) if (bonusSeat(t) === seatWind) items.push(item('seatFlower', txt(bonusSet(t) ? 'faan.seatSeasonOf' : 'faan.seatFlowerOf', { name: BONUS_NAMES[t - 36] })));
  if (ft.filter((t) => bonusSet(t) === 0).length === 4) items.push(item('flowerSet'));
  if (ft.filter((t) => bonusSet(t) === 1).length === 4) items.push(item('seasonSet'));

  // dragons
  const dr = tripT.filter(isDragon);
  if (dr.length === 3) items.push(item('bigDragons'));
  else if (dr.length === 2 && isDragon(pair)) items.push(item('smallDragons'));
  else for (const t of dr) items.push(item('dragon', txt('faan.dragonOf', { dragon: DRAGON_NAMES[t] })));

  // winds
  const wi = tripT.filter(isWind);
  if (wi.length === 3 && isWind(pair)) items.push(item('smallWinds'));
  else {
    if (wi.includes(27 + seatWind)) items.push(item('seatWind', txt('faan.seatWindOf', { wind: WIND_NAMES[seatWind] })));
    if (wi.includes(27 + roundWind)) items.push(item('roundWind', txt('faan.roundWindOf', { wind: WIND_NAMES[roundWind] })));
  }

  // shape
  if (sets.every((s) => s.kind === 'seq')) items.push(item('allChows'));
  if (trips.length === 4) items.push(item('allPungs'));

  // suits
  const suits = new Set(all.filter((t) => t < 27).map(suitOf));
  const honors = all.some(isHonor);
  if (suits.size === 1) items.push(item(honors ? 'halfFlush' : 'fullFlush'));
  if (all.every(isYaochu) && honors && all.some((t) => !isHonor(t))) items.push(item('mixedTerminals'));

  return finish(items);
}
