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
import { RoundGame, meldRecord, chowShapes, roundName } from '../table-game.js';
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

export class ChineseGame extends RoundGame {
  // length 'east' | 'south' | 'endless' (see TableGame). Everyone starts on 0, or on startScores.
  constructor({ length = 'east', ...rest }) {
    super({ ...rest, length }, { startPoints: 0, pointsPer: CN_RULES.pointsPer });
    this.mode = 'chinese';
    if (!rest.resume) this.repeat = 0; // how many hands in a row this dealer has kept the deal
    // the riichi table reads these; Hong Kong has no sticks or honba
    this.honba = 0;
    this.sticks = 0;
  }

  saved() {
    return { mode: 'chinese', ...super.saved(), repeat: this.repeat };
  }

  handName() { return roundName(this.round); }

  // ---------------------------------------------------------------- one hand

  async playHand() {
    this.handStartSnapshot = this.snapshot();
    const tiles = this.shuffled(TILE_IDS);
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
    this.deal(H);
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
    if (!afterCall && H.wall.length > 0) this.addKongs(opts, c, p);
    return opts;
  }

  // What seat o may do with a discard (or, when robbing, an added kong's tile).
  reactionOptions(o, tile, from, { chankan: robbing = false } = {}) {
    const H = this.h, q = H.players[o];
    const t = typeOf(tile);
    const opts = { ron: false, ronResult: null, short: null, pon: null, minkan: null, chi: [], completes: false, chankan: robbing };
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
      for (const [a, b] of chowShapes(c, t)) opts.chi.push([ids(t + a, 1)[0], ids(t + b, 1)[0]]);
    }
    return opts;
  }

  // Ask the other three. A win beats a pung or kong, which beats a chow; when two players
  // want to win on the same tile, the one next in turn takes it.
  async reactions(from, tile, flags) {
    const { winners, call } = await this.askOthers(from, tile, flags);
    if (!winners.length) return { win: null, call };
    const { seat, opts } = winners[0];
    return { win: { seat, from, tile, result: opts.ronResult, robbing: !!flags.chankan }, call: null };
  }

  async doCall(call, tile, rel) {
    const meld = this.takeCall(call, tile, rel);
    await this.emit('call', { seat: call.seat, type: call.type, meld, from: call.from });
  }

  // Concealed kong, or a tile added to an exposed pung (which another player may rob to win).
  async doKan(seat, kind, t) {
    const { meld, robTile: added } = this.takeKan(seat, kind, t);
    const robTile = kind === 'kakan' ? added : null;
    await this.emit('kan', { seat, kind, meld });
    if (robTile !== null) {
      const res = await this.reactions(seat, robTile, { chankan: true });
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
      hand: this.concealedAtWin(seat, tile, selfDrawn),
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
      hands: ready.map((s) => ({ ...this.handRecord(s), flowers: H.players[s].flowers.slice(), waits: cnWaits(counts(H.players[s].hand), H.players[s].melds.length) })),
    };
    // the dealer keeps the deal after a wall game
    return this.finishHand(record, true);
  }

  handNotes(record, P) {
    record.flowers = P.map((p) => p.flowers.slice());
  }

  // A game ends when its last round has been played.
  gameEnds(record, dealerContinues) {
    return this.nextDeal(dealerContinues).round > this.lastRound;
  }

  nextHand(dealerContinues) {
    this.repeat = dealerContinues ? this.repeat + 1 : 0;
    Object.assign(this, this.nextDeal(dealerContinues));
  }
}

export { WIND_NAMES };
