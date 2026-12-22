// What one seat at an online table may see, turned so that seat is seat 0.
//
// The host runs the real game. Every page draws "you" as seat 0, so before anything goes to
// a friend at seat k, the host turns it round by k (seat s becomes (s - k + 4) % 4) and hides
// what that seat can't see: the other hands, the wall and the face-down dora. The friend's
// page rebuilds a stand-in game from it (mirrorGame) and draws it as if it were its own.
// No DOM here, so it is tested under Node (tests/online.test.js).

import { Game } from '../game.js';
import { AM_RULES, AmericanGame } from '../american/game.js';
import { ChineseGame } from '../chinese/game.js';

export const HIDDEN = -1; // a tile this seat can't see

// Keys whose value is a seat number (or null).
const SEAT = new Set(['seat', 'from', 'dealer', 'firstDealer', 'owner', 'pao', 'dragons', 'winds']);
// Keys whose value is a list of seats.
const SEAT_LIST = new Set(['tenpai', 'nagashi', 'riichi', 'open', 'order', 'kanSeats']);
// Keys whose value has one entry per seat, in seat order.
const PER_SEAT = new Set(['players', 'scores', 'startScores', 'deltas', 'final', 'passed', 'blind', 'got', 'counts', 'votes', 'offers']);

const turnSeat = (s, k) => (typeof s === 'number' && s >= 0 && s < 4 ? (s - k + 4) % 4 : s);

// Turn every seat in a record, event or state round by k. Works on a copy.
export function rotate(value, k, key = null) {
  if (value === null || typeof value !== 'object') return SEAT.has(key) ? turnSeat(value, k) : value;
  if (Array.isArray(value)) {
    if (SEAT_LIST.has(key) && value.every((x) => typeof x === 'number')) return value.map((s) => turnSeat(s, k));
    const out = value.map((x) => rotate(x, k));
    // a hand record's flowers are one list per seat; a player's own flowers are tiles
    const perSeat = PER_SEAT.has(key) || (key === 'flowers' && value.every(Array.isArray));
    if (perSeat && out.length === 4) return [0, 1, 2, 3].map((i) => out[(i + k) % 4]);
    return out;
  }
  if (value instanceof Set) return Array.from(value);
  const out = {};
  for (const [kk, v] of Object.entries(value)) out[kk] = rotate(v, k, kk);
  return out;
}

const hide = (ids) => ids.map(() => HIDDEN);

// Another player as you see them: their hand face down, and nothing about being furiten, which
// would tell you they are ready and what they passed up.
function seenByOthers(p) {
  const q = { ...p, hand: hide(p.hand) };
  for (const key of ['furitenTemp', 'furitenRiichi']) if (key in q) q[key] = false;
  return q;
}

// The table as seat k sees it, turned so k is seat 0.
export function viewFor(g, k) {
  const am = g.mode === 'american';
  const base = {
    mode: am ? 'american' : g.mode === 'chinese' ? 'chinese' : 'riichi', length: g.length, endless: !!g.endless, handNo: g.handNo, firstDealer: g.firstDealer,
    scores: g.scores, startScores: g.startScores, log: g.log, over: !!g.over,
  };
  // the real seed would let a friend's page work out the whole wall, so a name for the game goes
  // out in its place (American card records use it to count each hand once)
  base.seed = (g.online && g.online.id) || null;
  if (am) base.cardId = g.cardId;
  else Object.assign(base, { round: g.round, honba: g.honba, sticks: g.sticks, dealer: g.dealer, lastRound: g.lastRound });
  if (g.mode === 'chinese') base.repeat = g.repeat;
  if (g.h) {
    const H = g.h;
    const h = {};
    for (const [key, v] of Object.entries(H)) {
      if (key === 'players' || key === 'wall' || key === 'doraInd' || key === 'uraInd' || key === 'rinshan') continue;
      h[key] = v;
    }
    h.players = H.players.map((p, s) => (s === k ? p : seenByOthers(p)));
    h.wall = H.wall.length; // only the count goes out; mirrorGame turns it back into a list
    if (!am) {
      h.doraInd = (H.doraInd || []).map((id, i) => (i < H.doraShown ? id : HIDDEN));
      h.uraInd = hide(H.uraInd || []);
      if (H.rinshan) h.rinshan = hide(H.rinshan); // Hong Kong has no dead wall
    }
    if (H.lastDraw && H.lastDraw.seat !== k) h.lastDraw = { ...H.lastDraw, tile: HIDDEN };
    base.h = h;
  } else base.h = null;
  return rotate(base, k);
}

// An event as seat k may see it: other seats' draws and passes are hidden.
export function eventFor(type, d, k) {
  let e = d;
  if (type === 'draw' && d.seat !== k) e = { ...d, tile: HIDDEN };
  // Hong Kong: flowers go face up, but the tiles drawn to replace them don't
  if (type === 'flower' && d.seat !== k) e = { ...d, replaced: hide(d.replaced) };
  if (type === 'charleston') {
    // you see what you passed and what reached you; after a blind pass that is in `got`, and
    // the tiles you passed on without looking stay unseen
    const into = (k - d.dir + 4) % 4;
    e = { ...d, passed: d.passed.map((ids, s) => (s === k || (s === into && !d.got) ? ids : hide(ids))) };
    if (d.got) e.got = d.got.map((ids, s) => (s === k ? ids : hide(ids)));
  }
  return rotate(e, k);
}

// The options a decision comes with. Only an American joker swap names a seat (its owner);
// everything else in them is tiles, so the rest goes as it is.
export function optsFor(opts, k) {
  if (!opts || typeof opts !== 'object') return opts;
  const o = structuredClone(opts);
  if (Array.isArray(o.swaps)) for (const s of o.swaps) s.owner = turnSeat(s.owner, k);
  return o;
}
// An answer from seat k, turned back to the host's seats (again, only a swap's owner).
export function answerFrom(a, k) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return a;
  return a.owner === undefined ? a : { ...a, owner: turnSeat(a.owner, (4 - k) % 4) };
}

// A stand-in game built from a view, drawn by the page in place of a real one. Update it in
// place (the page keeps a reference to it) with the next view.
export function mirrorGame(view, prev = null) {
  const Cls = view.mode === 'american' ? AmericanGame : view.mode === 'chinese' ? ChineseGame : Game;
  const g = prev && Object.getPrototypeOf(prev) === Cls.prototype ? prev : Object.create(Cls.prototype);
  const keep = { cc: g.cc, card: g.card, online: g.online, opponents: g.opponents, stake: g.stake, recorder: g.recorder };
  for (const key of Object.keys(g)) if (!(key in keep)) delete g[key];
  const { h, ...rest } = view;
  Object.assign(g, rest);
  if (view.mode === 'american') g.totalHands = g.endless ? Infinity : AM_RULES.hands[g.length] || 8;
  if (h) {
    g.h = { ...h, wall: Array(h.wall).fill(HIDDEN) };
    if (h.kuikae) g.h.kuikae = new Set(h.kuikae);
  } else g.h = null;
  g.agents = [];
  g.hooks = {};
  return g;
}
