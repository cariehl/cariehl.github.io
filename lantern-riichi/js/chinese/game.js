// Hong Kong mahjong: one table of four, hand after hand. No DOM here; it runs the same in
// the browser and under Node.
//
// The state has the same shape as the riichi table (js/game.js) where the two games agree,
// so the table, the replays and the bots' tile counting can read either: h.players[s] has
// hand, melds (kind 'chi' | 'pon' | 'minkan' | 'ankan' | 'kakan'), discards, plus flowers,
// the bonus tiles set aside. There is no dead wall, dora or riichi.
//
// Seats are 0-3 and never move. The deal stays with a dealer who wins or when the wall runs
// out, and passes to the right otherwise; four deals make a round (East, South...).
// Each seat has an agent with two (possibly async) methods, in the riichi shape:
//   decideTurn(game, seat, opts)               -> { type: 'discard', tile } | { type: 'tsumo' }
//                                                 | { type: 'ankan', t } | { type: 'kakan', t }
//   decideReaction(game, seat, tile, from, opts) -> { type: 'ron' | 'pon' | 'minkan' | 'pass' } | { type: 'chi', combo }
// 'tsumo' is a self-drawn win and 'ron' a win on a discard; the table calls them both Mahjong.
// hooks.event(type, data, game) is awaited after everything that happens.

import { typeOf, counts, WIND_NAMES } from '../tiles.js';
import { shantenRegular, shantenKokushi } from '../shanten.js';
import { mulberry32, roundName } from '../game.js';
import { TILE_IDS, isBonus } from './tiles.js';
import { scoreHand, payment, MIN_FAAN, MAX_FAAN, BASE } from './score.js';

export const CN_RULES = {
  pointsPer: 4, // final points (for coins and history) = score / pointsPer
  minFaan: MIN_FAAN,
  maxFaan: MAX_FAAN,
  base: BASE, // base points by faan
};

// Shanten for Hong Kong hands: four sets and a pair, or thirteen orphans (no seven pairs).
export function cnShanten(c, melds = 0) {
  const s = shantenRegular(c, melds);
  return melds ? s : Math.min(s, shantenKokushi(c));
}

export function cnWaits(c, melds = 0) {
  const out = [];
  for (let t = 0; t < 34; t++) {
    if (c[t] >= 4) continue;
    c[t]++;
    if (cnShanten(c, melds) === -1) out.push(t);
    c[t]--;
  }
  return out;
}

const meldRecord = (m) => ({ kind: m.kind, tiles: m.tiles.slice(), called: m.called, added: m.added, rel: m.rel });

export class ChineseGame {
  // length 'east' | 'south' | 'endless'. Endless: hands go on until seat 0's score is 0 or
  // less, or the player cashes out (set cashOut; the game ends after the current hand).
  constructor({ agents, length = 'east', seed = Date.now(), hooks = {}, resume = null, startScores = null }) {
    this.mode = 'chinese';
    this.agents = agents;
    this.hooks = hooks;
    this.length = length = resume ? resume.length : length;
    this.endless = length === 'endless';
    this.lastRound = this.endless ? Infinity : length === 'east' ? 3 : 7;
    this.cashOut = false;
    if (resume) {
      Object.assign(this, structuredClone(resume));
      this.rng = mulberry32(resume.rngState);
    } else {
      this.rng = mulberry32(seed);
      this.seed = seed;
      this.scores = startScores ? startScores.slice() : [0, 0, 0, 0];
      this.startScores = this.scores.slice();
      this.round = 0;
      this.firstDealer = Math.floor(this.rng() * 4);
      this.dealer = this.firstDealer;
      this.repeat = 0; // how many hands in a row this dealer has kept the deal
      this.log = [];
      this.handNo = 0;
    }
    // the riichi table reads these; Hong Kong has no sticks or honba
    this.honba = 0;
    this.sticks = 0;
    this.over = false;
    this.h = null;
  }

  snapshot() {
    const { seed, scores, startScores, round, firstDealer, dealer, repeat, log, handNo, length } = this;
    return structuredClone({ mode: 'chinese', seed, scores, startScores, round, firstDealer, dealer, repeat, log, handNo, length, rngState: this.rng.state() });
  }

  async emit(type, data = {}) {
    if (this.hooks.event) await this.hooks.event(type, data, this);
  }

  seatWind(seat) { return (seat - this.dealer + 4) % 4; }
  get roundWind() { return Math.floor(this.round / 4) % 4; }
  handName() { return roundName(this.round); }

  async run() {
    while (!this.over) await this.playHand();
    return this.result;
  }

  // ---------------------------------------------------------------- one hand

  async playHand() {
    this.handStartSnapshot = this.snapshot();
    const tiles = TILE_IDS.slice();
    for (let i = tiles.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    const H = (this.h = {
      wall: tiles,
      // riichi-shaped fields the table reads
      doraInd: [], uraInd: [], doraShown: 0,
      kans: 0,
      uninterrupted: true,
      discardsMade: 0,
      discardLog: [],
      players: [0, 1, 2, 3].map(() => ({
        hand: [], melds: [], discards: [], flowers: [], riichi: false, riichiIndex: -1, pendingRiichi: false,
        furitenTemp: false, furitenRiichi: false,
      })),
      lastDraw: null,
    });
    for (let r = 0; r < 13; r++) for (let k = 0; k < 4; k++) H.players[(this.dealer + k) % 4].hand.push(H.wall.shift());
    H.players[this.dealer].hand.push(H.wall.shift());
    for (const p of H.players) p.hand.sort((a, b) => a - b);
    await this.emit('handStart', { round: this.round, dealer: this.dealer, repeat: this.repeat });

    // Bonus tiles in the deal are set aside and replaced from the back of the wall, dealer first,
    // until nobody holds one.
    for (let again = true; again;) {
      again = false;
      for (let k = 0; k < 4; k++) {
        const seat = (this.dealer + k) % 4;
        const p = H.players[seat];
        const found = p.hand.filter(isBonus);
        if (!found.length) continue;
        again = true;
        p.hand = p.hand.filter((id) => !isBonus(id));
        p.flowers.push(...found);
        const drawn = found.map(() => H.wall.pop());
        p.hand.push(...drawn);
        p.hand.sort((a, b) => a - b);
        await this.emit('flower', { seat, tiles: found, replaced: drawn, deal: true });
      }
    }

    let seat = this.dealer;
    let mode = 'first'; // first (the dealer's opening turn) | draw | replace | call (discard without drawing)
    for (;;) {
      const p = H.players[seat];
      let drawn = null;
      let replacement = false;
      if (mode === 'draw' || mode === 'replace') {
        if (!H.wall.length) return this.wallGame();
        replacement = mode === 'replace';
        drawn = replacement ? H.wall.pop() : H.wall.shift();
        p.hand.push(drawn);
        H.lastDraw = { seat, tile: drawn, rinshan: replacement };
        await this.emit('draw', { seat, tile: drawn, rinshan: replacement });
        // a bonus tile goes beside the hand and the player draws again from the back
        while (isBonus(drawn)) {
          p.hand.splice(p.hand.indexOf(drawn), 1);
          p.flowers.push(drawn);
          if (!H.wall.length) {
            await this.emit('flower', { seat, tiles: [drawn], replaced: [] });
            return this.wallGame();
          }
          const next = H.wall.pop();
          p.hand.push(next);
          H.lastDraw = { seat, tile: next, rinshan: true };
          await this.emit('flower', { seat, tiles: [drawn], replaced: [next] });
          drawn = next;
          replacement = true;
        }
      } else if (mode === 'first') {
        drawn = p.hand[p.hand.length - 1];
        H.lastDraw = { seat, tile: drawn, rinshan: false };
      }

      const opts = this.turnOptions(seat, drawn, replacement, mode === 'call');
      const act = this.validateTurn(await this.agents[seat].decideTurn(this, seat, opts), opts);

      if (act.type === 'tsumo') return this.settle({ seat, from: null, tile: drawn, result: opts.tsumoResult });
      if (act.type === 'ankan' || act.type === 'kakan') {
        const robbed = await this.doKan(seat, act.type, act.t);
        if (robbed) return robbed;
        mode = 'replace';
        continue;
      }

      const tile = act.tile;
      p.hand.splice(p.hand.indexOf(tile), 1);
      p.hand.sort((a, b) => a - b);
      p.discards.push({ id: tile, tsumogiri: tile === drawn, riichi: false, called: false });
      H.discardsMade++;
      H.discardLog.push(typeOf(tile));
      await this.emit('discard', { seat, tile, tsumogiri: tile === drawn });

      const res = await this.reactions(seat, tile, {});
      if (res.win) return this.settle(res.win);
      if (res.call) {
        seat = res.call.seat;
        await this.doCall(res.call, tile, (res.call.from - seat + 4) % 4);
        mode = res.call.type === 'minkan' ? 'replace' : 'call';
        continue;
      }
      if (!H.wall.length) return this.wallGame();
      seat = (seat + 1) % 4;
      mode = 'draw';
    }
  }

  // ---------------------------------------------------------------- options

  // Score `hand` (14 - 3 x melds ids, the winning tile included) for `seat`.
  score(seat, hand, winTile, selfDrawn, extra = {}) {
    const H = this.h, p = H.players[seat];
    if (cnShanten(counts(hand), p.melds.length) !== -1) return null;
    return scoreHand({
      hand, melds: p.melds, flowers: p.flowers, winTile, selfDrawn,
      seatWind: this.seatWind(seat), roundWind: this.roundWind, ...extra,
    });
  }

  turnOptions(seat, drawn, replacement, afterCall) {
    const H = this.h, p = H.players[seat];
    const c = counts(p.hand);
    const opts = { drawn, rinshan: replacement, afterCall, canTsumo: false, tsumoResult: null, short: null, ankan: [], kakan: [], riichi: [], kyuushu: false, discards: p.hand.slice() };
    if (!afterCall && drawn !== null) {
      const first = H.uninterrupted && p.discards.length === 0;
      const r = this.score(seat, p.hand, drawn, true, {
        lastTile: !H.wall.length, replacement,
        heavenly: first && seat === this.dealer, earthly: first && seat !== this.dealer,
      });
      if (r && r.faan >= MIN_FAAN) { opts.canTsumo = true; opts.tsumoResult = r; }
      else if (r) opts.short = r; // a complete hand without enough faan
    }
    if (!afterCall && H.wall.length > 0) {
      for (let t = 0; t < 34; t++) if (c[t] === 4) opts.ankan.push(t);
      for (const m of p.melds) if (m.kind === 'pon' && c[typeOf(m.tiles[0])]) opts.kakan.push(typeOf(m.tiles[0]));
    }
    return opts;
  }

  validateTurn(act, opts) {
    const fallback = { type: 'discard', tile: opts.discards.includes(opts.drawn) ? opts.drawn : opts.discards[opts.discards.length - 1] };
    if (!act || typeof act !== 'object') return fallback;
    if (act.type === 'tsumo') return opts.canTsumo ? act : fallback;
    if (act.type === 'ankan') return opts.ankan.includes(act.t) ? act : fallback;
    if (act.type === 'kakan') return opts.kakan.includes(act.t) ? act : fallback;
    if (act.type === 'discard' && opts.discards.includes(act.tile)) return { type: 'discard', tile: act.tile };
    return fallback;
  }

  // What seat o may do with a discard (or, when robbing, an added kong's tile).
  reactionOptions(o, tile, from, { robbing = false } = {}) {
    const H = this.h, q = H.players[o];
    const t = typeOf(tile);
    const opts = { ron: false, ronResult: null, short: null, pon: null, minkan: null, chi: [], completes: false };
    const r = this.score(o, q.hand.concat(tile), tile, false, { lastTile: !H.wall.length && !robbing, robbing });
    if (r) {
      opts.completes = true;
      if (r.faan >= MIN_FAAN) { opts.ron = true; opts.ronResult = r; } else opts.short = r;
    }
    if (robbing || !H.wall.length) return opts; // the last discard can only be taken to win
    const c = counts(q.hand);
    const ids = (type, n) => q.hand.filter((id) => typeOf(id) === type).slice(0, n);
    if (c[t] >= 2) opts.pon = ids(t, 2);
    if (c[t] >= 3) opts.minkan = ids(t, 3);
    if (o === (from + 1) % 4 && t < 27) {
      const n = t % 9;
      for (const [a, b] of [[-2, -1], [-1, 1], [1, 2]]) {
        if (n + a < 0 || n + b > 8 || !c[t + a] || !c[t + b]) continue;
        opts.chi.push([ids(t + a, 1)[0], ids(t + b, 1)[0]]);
      }
    }
    return opts;
  }

  // Ask the other three. A win beats a pung or kong, which beats a chow; when two players
  // want to win on the same tile, the one next in turn takes it.
  async reactions(from, tile, flags) {
    const asks = [];
    for (let k = 1; k < 4; k++) {
      const o = (from + k) % 4;
      const opts = this.reactionOptions(o, tile, from, flags);
      opts.chankan = !!flags.robbing;
      if (opts.ron || opts.pon || opts.minkan || opts.chi.length) asks.push({ seat: o, opts });
    }
    if (!asks.length) return { win: null, call: null };
    const answers = await Promise.all(asks.map(({ seat, opts }) => Promise.resolve(this.agents[seat].decideReaction(this, seat, tile, from, opts))));
    let win = null, call = null;
    const rank = { minkan: 2, pon: 2, chi: 1 };
    asks.forEach(({ seat, opts }, i) => {
      const a = answers[i] || { type: 'pass' };
      if (a.type === 'ron' && opts.ron) {
        if (!win) win = { seat, from, tile, result: opts.ronResult, robbing: !!flags.robbing };
        return;
      }
      let c2 = null;
      if (a.type === 'pon' && opts.pon) c2 = { seat, type: 'pon', combo: opts.pon };
      if (a.type === 'minkan' && opts.minkan) c2 = { seat, type: 'minkan', combo: opts.minkan };
      if (a.type === 'chi' && opts.chi.length) {
        const pick = opts.chi.find((cb) => a.combo && cb.map(typeOf).join() === a.combo.map(typeOf).join()) || opts.chi[0];
        c2 = { seat, type: 'chi', combo: pick };
      }
      if (c2 && (!call || rank[c2.type] > rank[call.type])) call = { ...c2, from };
    });
    return win ? { win, call: null } : { win: null, call };
  }

  async doCall(call, tile, rel) {
    const H = this.h, q = H.players[call.seat], from = H.players[call.from];
    for (const id of call.combo) q.hand.splice(q.hand.indexOf(id), 1);
    from.discards[from.discards.length - 1].called = true;
    const meld = { kind: call.type, tiles: [...call.combo, tile].sort((a, b) => a - b), called: tile, from: call.from, rel };
    q.melds.push(meld);
    H.uninterrupted = false;
    if (call.type === 'minkan') H.kans++;
    await this.emit('call', { seat: call.seat, type: call.type, meld, from: call.from });
  }

  // Concealed kong, or a tile added to an exposed pung (which another player may rob to win).
  async doKan(seat, kind, t) {
    const H = this.h, p = H.players[seat];
    H.uninterrupted = false;
    let meld, robTile = null;
    if (kind === 'ankan') {
      const ids = p.hand.filter((id) => typeOf(id) === t);
      for (const id of ids) p.hand.splice(p.hand.indexOf(id), 1);
      meld = { kind: 'ankan', tiles: ids, from: seat, rel: 0 };
      p.melds.push(meld);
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
    await this.emit('kan', { seat, kind, meld });
    if (robTile !== null) {
      const res = await this.reactions(seat, robTile, { robbing: true });
      if (res.win) {
        // the robbed tile leaves the kong
        meld.kind = 'pon';
        meld.tiles = meld.tiles.filter((id) => id !== robTile);
        delete meld.added;
        return this.settle(res.win);
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- endings

  async settle({ seat, from, tile, result, robbing = false }) {
    const H = this.h, p = H.players[seat];
    const selfDrawn = from === null;
    const pay = payment(result.faan, selfDrawn);
    const deltas = [0, 0, 0, 0];
    for (let s = 0; s < 4; s++) {
      if (s === seat) continue;
      const amt = selfDrawn ? pay.each : s === from ? pay.discarder : pay.others;
      deltas[s] -= amt;
      deltas[seat] += amt;
    }
    for (let s = 0; s < 4; s++) this.scores[s] += deltas[s];
    const entry = {
      seat, from, tile, faan: result.faan, limit: result.limit, items: result.items, points: deltas[seat], robbing,
      // the riichi result sheet and history read these names
      han: result.faan, yaku: result.items.map((x) => ({ name: x.name, han: x.faan })),
      hand: (selfDrawn ? p.hand.filter((id) => id !== tile) : p.hand.slice()).sort((a, b) => a - b),
      melds: p.melds.map(meldRecord), flowers: p.flowers.slice(),
    };
    const record = {
      round: this.round, dealer: this.dealer, repeat: this.repeat, kind: selfDrawn ? 'tsumo' : 'ron',
      wins: [entry], deltas, scores: this.scores.slice(),
    };
    return this.finishHand(record, seat === this.dealer);
  }

  async wallGame() {
    const H = this.h;
    const ready = [0, 1, 2, 3].filter((s) => {
      const p = H.players[s];
      return cnShanten(counts(p.hand), p.melds.length) === 0;
    });
    const record = {
      round: this.round, dealer: this.dealer, repeat: this.repeat, kind: 'draw', wins: [], tenpai: ready, deltas: [0, 0, 0, 0], scores: this.scores.slice(),
      hands: ready.map((s) => ({ seat: s, hand: H.players[s].hand.slice(), melds: H.players[s].melds.map(meldRecord), flowers: H.players[s].flowers.slice(), waits: cnWaits(counts(H.players[s].hand), H.players[s].melds.length) })),
    };
    // the dealer keeps the deal after a wall game
    return this.finishHand(record, true);
  }

  ranking() {
    return [0, 1, 2, 3].sort((a, b) => this.scores[b] - this.scores[a] || ((a - this.firstDealer + 4) % 4) - ((b - this.firstDealer + 4) % 4));
  }

  async finishHand(record, dealerContinues) {
    const P = this.h ? this.h.players : [];
    record.open = [0, 1, 2, 3].filter((s) => P[s] && P[s].melds.some((m) => m.kind !== 'ankan'));
    record.flowers = P.map((p) => p.flowers.slice());
    this.log.push(record);
    this.handNo++;
    const dealer = dealerContinues ? this.dealer : (this.dealer + 1) % 4;
    const round = dealerContinues ? this.round : this.round + 1;
    const end = this.endless ? this.scores[0] <= 0 : round > this.lastRound;
    record.last = end;
    await this.emit('handEnd', record);
    this.repeat = dealerContinues ? this.repeat + 1 : 0;
    Object.assign(this, { dealer, round });
    if (end || (this.endless && this.cashOut)) await this.endGame();
  }

  async endGame() {
    const order = this.ranking();
    const start = this.startScores || [0, 0, 0, 0];
    const final = [0, 1, 2, 3].map((s) => ({ seat: s, score: this.scores[s], place: order.indexOf(s) + 1, points: Math.round(((this.scores[s] - start[s]) / CN_RULES.pointsPer) * 10) / 10 }));
    this.over = true;
    this.result = { final, order, log: this.log, length: this.length, firstDealer: this.firstDealer, mode: 'chinese', ...(this.endless ? { endless: true, cashedOut: this.scores[0] > 0 } : {}) };
    await this.emit('gameEnd', this.result);
  }
}

export { WIND_NAMES };
