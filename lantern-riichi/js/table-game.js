// What the three tables share. TableGame is the game around the hands for all of them
// (seats, scores, endless play, saves, dealing, asking the other three about a discard,
// closing a hand and the game). RoundGame adds what riichi (js/game.js) and Hong Kong
// (js/chinese/game.js) also share: winds and rounds with a dealer who can keep the deal,
// melds, kongs and calls. American (js/american/game.js) extends TableGame directly: its deal
// passes after every hand, and it has exposures instead of melds. No DOM here.
//
// A game provides:
//   playHand(), reactionOptions(o, tile, from, flags)
//   isOpen(player)                          whether a player has shown anything (RoundGame: an open meld)
//   gameEnds(record, ...how)                only for games that are not endless; how is what
//   nextHand(...how)                        finishHand was given after the record
// and may override:
//   saved()                                 its own fields for snapshot()
//   handNotes(record, players)              extra fields on each hand's record
//   canReact(opts)                          whether reaction options leave anything to ask
//   missedWin(seat)                         a seat could have completed on a tile but didn't take it
//   finalPoints(seat, place, start)         the points a seat takes from the game
//   resultNotes()                           extra fields on the game's result

import { WIND_NAMES, typeOf } from './tiles.js';
import { txt } from './text.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.state = () => a;
  return f;
}

// Seats from first place to last. Equal scores go to whoever sits first from the first dealer.
// Shared by all three game types.
export function rankSeats(scores, firstDealer) {
  const fromDealer = (s) => (s - firstDealer + 4) % 4;
  return [0, 1, 2, 3].sort((a, b) => scores[b] - scores[a] || fromDealer(a) - fromDealer(b));
}

export function roundName(round) {
  return txt('rounds.round', { wind: WIND_NAMES[Math.floor(round / 4) % 4], n: (round % 4) + 1 });
}

export const meldRecord = (m) => ({ kind: m.kind, tiles: m.tiles.slice(), called: m.called, added: m.added, rel: m.rel });

// Same tile ids, in any order.
const sameIds = (a, b) => !!a && !!b && a.length === b.length && a.every((id) => b.includes(id));

// A pung or kong beats a chow.
const CALL_RANK = { minkan: 2, pon: 2, chi: 1 };

// The chow shapes [a, b] (offsets from t) that the counts c can make with a suited tile type t.
export function chowShapes(c, t) {
  const n = t % 9;
  return [[-2, -1], [-1, 1], [1, 2]].filter(([a, b]) => n + a >= 0 && n + b <= 8 && c[t + a] && c[t + b]);
}

export class TableGame {
  // length 'east' | 'south' | 'endless'. Endless: hands go on until seat 0 has no points
  // left or the player cashes out (set cashOut, and the game ends after the current hand).
  // startPoints is everyone's score when no startScores are given; final points are the
  // change in score divided by pointsPer.
  constructor({ agents, length, seed = Date.now(), hooks = {}, resume = null, startScores = null }, { startPoints = 0, pointsPer = 1 } = {}) {
    this.agents = agents;
    this.hooks = hooks;
    this.startPoints = startPoints;
    this.pointsPer = pointsPer;
    this.length = length = resume ? resume.length : length;
    this.endless = length === 'endless';
    this.cashOut = false;
    if (resume) {
      Object.assign(this, structuredClone(resume));
      this.rng = mulberry32(resume.rngState);
    } else {
      this.rng = mulberry32(seed);
      this.seed = seed;
      this.scores = startScores ? startScores.slice() : [startPoints, startPoints, startPoints, startPoints];
      this.startScores = this.scores.slice();
      this.firstDealer = Math.floor(this.rng() * 4);
      this.log = [];
      this.handNo = 0;
    }
    this.over = false;
    this.h = null;
  }

  saved() { return {}; }

  // What a save needs to restart the current hand from its beginning.
  snapshot() {
    const { seed, scores, startScores, firstDealer, log, handNo, length } = this;
    return structuredClone({ ...this.saved(), seed, scores, startScores, firstDealer, log, handNo, length, rngState: this.rng.state() });
  }

  async emit(type, data = {}) {
    if (this.hooks.event) await this.hooks.event(type, data, this);
  }

  seatWind(seat) { return (seat - this.dealer + 4) % 4; }

  ranking() {
    return rankSeats(this.scores, this.firstDealer);
  }

  async run() {
    while (!this.over) await this.playHand();
    return this.result;
  }

  // ---------------------------------------------------------------- dealing

  // The tile ids, shuffled with the game's own random numbers.
  shuffled(ids) {
    const tiles = ids.slice();
    for (let i = tiles.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    return tiles;
  }

  // Thirteen tiles to each player from the front of the wall, one at a time from the dealer.
  deal(H) {
    for (let r = 0; r < 13; r++) for (let k = 0; k < 4; k++) H.players[(this.dealer + k) % 4].hand.push(H.wall.shift());
  }

  // ---------------------------------------------------------------- reactions

  canReact() { return false; }
  missedWin() {}

  // Offer a tile to the other three, in turn order. Seats with nothing to do aren't asked.
  // Returns each asked seat with its options and its answer.
  async ask(from, tile, flags = {}) {
    const asks = [];
    for (let k = 1; k < 4; k++) {
      const o = (from + k) % 4;
      const opts = this.reactionOptions(o, tile, from, flags);
      if (this.canReact(opts)) asks.push({ seat: o, opts });
      else if (opts.completes) this.missedWin(o);
    }
    if (!asks.length) return [];
    const answers = await Promise.all(asks.map(({ seat, opts }) => Promise.resolve(this.agents[seat].decideReaction(this, seat, tile, from, opts))));
    return asks.map(({ seat, opts }, i) => ({ seat, opts, a: answers[i] || { type: 'pass' } }));
  }

  // Take the caller's tiles out of their hand and mark the discard as called. Returns the caller.
  takeDiscard(call) {
    const H = this.h, q = H.players[call.seat], from = H.players[call.from];
    for (const id of call.combo) q.hand.splice(q.hand.indexOf(id), 1);
    from.discards[from.discards.length - 1].called = true;
    return q;
  }

  // ---------------------------------------------------------------- endings

  // The winner's concealed tiles, sorted, without the winning tile.
  concealedAtWin(seat, tile, selfDrawn, order = (a, b) => a - b) {
    const p = this.h.players[seat];
    return (selfDrawn ? p.hand.filter((id) => id !== tile) : p.hand.slice()).sort(order);
  }

  handNotes() {}

  async finishHand(record, ...how) {
    const P = this.h ? this.h.players : [];
    record.open = [0, 1, 2, 3].filter((s) => P[s] && this.isOpen(P[s]));
    this.handNotes(record, P);
    this.log.push(record);
    this.handNo++;
    const end = this.endless ? this.scores[0] <= 0 : this.gameEnds(record, ...how);
    record.last = end;
    await this.emit('handEnd', record);
    this.nextHand(...how);
    if (end || (this.endless && this.cashOut)) await this.endGame();
  }

  finalPoints(s, place, start) {
    return (this.scores[s] - start[s]) / this.pointsPer;
  }

  resultNotes() {
    return this.mode ? { mode: this.mode } : {};
  }

  async endGame() {
    const order = this.ranking();
    const start = this.startScores || [this.startPoints, this.startPoints, this.startPoints, this.startPoints];
    const final = [0, 1, 2, 3].map((s) => {
      const place = order.indexOf(s);
      return { seat: s, score: this.scores[s], place: place + 1, points: Math.round(this.finalPoints(s, place, start) * 10) / 10 };
    });
    this.over = true;
    this.result = {
      final, order, log: this.log, length: this.length, firstDealer: this.firstDealer,
      ...this.resultNotes(),
      ...(this.endless ? { endless: true, cashedOut: this.scores[0] > 0 } : {}),
    };
    await this.emit('gameEnd', this.result);
  }
}

// Riichi and Hong Kong: play goes in rounds of four deals (East, South...), and a dealer may
// keep the deal. Players make melds: chow (chi), pung (pon), and kongs from a discard
// (minkan), from the hand (ankan) or added to a pung (kakan).
export class RoundGame extends TableGame {
  constructor(opts, rules) {
    super(opts, rules);
    this.lastRound = this.endless ? Infinity : this.length === 'east' ? 3 : 7;
    if (!opts.resume) {
      this.round = 0;
      this.dealer = this.firstDealer;
    }
  }

  saved() {
    const { round, dealer } = this;
    return { round, dealer };
  }

  get roundWind() { return Math.floor(this.round / 4) % 4; }

  // The dealer and round of the next hand.
  nextDeal(dealerContinues) {
    return dealerContinues ? { dealer: this.dealer, round: this.round } : { dealer: (this.dealer + 1) % 4, round: this.round + 1 };
  }

  isOpen(p) {
    return p.melds.some((m) => m.kind !== 'ankan');
  }

  // ---------------------------------------------------------------- turns

  // Closed kongs on any four of a kind in hand, and added kongs on any pung whose fourth tile is in hand.
  addKongs(opts, c, p) {
    for (let t = 0; t < 34; t++) if (c[t] === 4) opts.ankan.push(t);
    for (const m of p.melds) if (m.kind === 'pon' && c[typeOf(m.tiles[0])]) opts.kakan.push(typeOf(m.tiles[0]));
  }

  // The agent's answer if it is allowed; otherwise discard the drawn tile, or the last tile in hand.
  validateTurn(act, opts) {
    const fallback = { type: 'discard', tile: opts.discards.includes(opts.drawn) ? opts.drawn : opts.discards[opts.discards.length - 1] };
    if (!act || typeof act !== 'object') return fallback;
    if (act.type === 'tsumo') return opts.canTsumo ? act : fallback;
    if (act.type === 'kyuushu') return opts.kyuushu ? act : fallback;
    if (act.type === 'ankan') return opts.ankan.includes(act.t) ? act : fallback;
    if (act.type === 'kakan') return opts.kakan.includes(act.t) ? act : fallback;
    if (act.type === 'discard' && opts.discards.includes(act.tile)) {
      if (act.riichi && !opts.riichi.includes(act.tile)) return { type: 'discard', tile: act.tile };
      return act;
    }
    return fallback;
  }

  // ---------------------------------------------------------------- reactions

  canReact(opts) {
    return !!(opts.ron || opts.pon || opts.minkan || opts.chi.length);
  }

  // Ask the other three about a tile: the seats that win on it, in turn order, each with its
  // options, and otherwise the strongest call. flags.chankan: the tile was added to a pung to
  // make a kong; flags.ankan: it went into a closed kong (riichi lets thirteen orphans rob that).
  async askOthers(from, tile, flags) {
    const winners = [];
    let call = null;
    for (const { seat, opts, a } of await this.ask(from, tile, flags)) {
      if (a.type === 'ron' && opts.ron) {
        winners.push({ seat, opts });
        continue;
      }
      if (opts.completes) this.missedWin(seat);
      const c2 = this.callFor(seat, a, opts);
      if (c2 && (!call || CALL_RANK[c2.type] > CALL_RANK[call.type])) call = { ...c2, from };
    }
    return { winners, call: winners.length ? null : call };
  }

  // The call an answer asks for, if the options allow it. A combo the options don't hold
  // exactly falls back to one with the same tile types, then to the first choice.
  callFor(seat, a, opts) {
    if (a.type === 'pon' && opts.pon) return { seat, type: 'pon', combo: (opts.pons || []).find((cb) => sameIds(cb, a.combo)) || opts.pon };
    if (a.type === 'minkan' && opts.minkan) return { seat, type: 'minkan', combo: opts.minkan };
    if (a.type === 'chi' && opts.chi.length) {
      const pick = opts.chi.find((cb) => sameIds(cb, a.combo)) || opts.chi.find((cb) => a.combo && cb.map(typeOf).join() === a.combo.map(typeOf).join()) || opts.chi[0];
      return { seat, type: 'chi', combo: pick };
    }
    return null;
  }

  // Move a called discard and the caller's tiles into a new meld, and return it.
  takeCall(call, tile, rel) {
    const H = this.h, q = this.takeDiscard(call);
    const meld = { kind: call.type, tiles: [...call.combo, tile].sort((a, b) => a - b), called: tile, from: call.from, rel };
    q.melds.push(meld);
    H.uninterrupted = false;
    if (call.type === 'minkan') H.kans++;
    return meld;
  }

  // Make a closed kong from hand, or add the fourth tile to a pung. Returns the meld and the
  // tile the other players may rob it for.
  takeKan(seat, kind, t) {
    const H = this.h, p = H.players[seat];
    H.uninterrupted = false;
    let meld, robTile;
    if (kind === 'ankan') {
      const ids = p.hand.filter((id) => typeOf(id) === t);
      for (const id of ids) p.hand.splice(p.hand.indexOf(id), 1);
      meld = { kind: 'ankan', tiles: ids, from: seat, rel: 0 };
      p.melds.push(meld);
      robTile = ids[0];
    } else {
      const id = p.hand.find((x) => typeOf(x) === t);
      p.hand.splice(p.hand.indexOf(id), 1);
      meld = p.melds.find((m) => m.kind === 'pon' && typeOf(m.tiles[0]) === t);
      meld.kind = 'kakan';
      meld.added = id;
      meld.tiles = meld.tiles.concat(id).sort((a, b) => a - b);
      robTile = id;
    }
    H.kans++;
    return { meld, robTile };
  }

  // A seat's hand and melds for a hand's record.
  handRecord(seat) {
    const p = this.h.players[seat];
    return { seat, hand: p.hand.slice(), melds: p.melds.map(meldRecord) };
  }
}
