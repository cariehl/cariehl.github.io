// The game: one table of four, hand after hand, under four-player ranked rules.
// No DOM here; it runs the same in the browser and under Node.
//
// Seats are 0-3 and never move; the dealer moves round the table. Each seat has an
// agent with two (possibly async) methods:
//   decideTurn(game, seat, opts)               -> { type: 'discard', tile, riichi? } | { type: 'tsumo' }
//                                                 | { type: 'ankan', t } | { type: 'kakan', t } | { type: 'kyuushu' }
//   decideReaction(game, seat, tile, from, opts) -> { type: 'ron' | 'pon' | 'minkan' | 'pass' } | { type: 'chi' | 'pon', combo }
//   (opts.chi and opts.pons list a separate choice for each way a red five can go in or stay out;
//   opts.pon is the first pon choice, used when an answer names no combo)
// hooks.event(type, data, game) is awaited after everything that happens, so a UI can animate.

import { typeOf, isRed, counts, isYaochu, isWind, isDragon, YAOCHU, WIND_NAMES } from './tiles.js';
import { shanten, waitsOf } from './shanten.js';
import { scoreWin, payment } from './score.js';
import { RoundGame, meldRecord, chowShapes } from './table-game.js';

export { mulberry32, rankSeats, roundName } from './table-game.js';

export const RULES = {
  startPoints: 25000,
  returnPoints: 30000, // a player must reach this to end the game after the last round
  uma: [15, 5, -5, -15],
  oka: 20, // (30000 - 25000) * 4 / 1000, to first place
};

export class Game extends RoundGame {
  // length 'east' | 'south' | 'endless' (see TableGame). In endless games everyone starts on
  // startScores (the opponents start where you do and may go below 0); no uma, no busting.
  constructor({ length = 'south', ...rest }) {
    super({ ...rest, length }, { startPoints: RULES.startPoints, pointsPer: 1000 });
    if (!rest.resume) {
      this.honba = 0;
      this.sticks = 0;
    }
  }

  saved() {
    const { honba, sticks } = this;
    return { ...super.saved(), honba, sticks };
  }
  // All Last (オーラス): the final scheduled hand, South 4 in a half-round game or East 4 in an
  // East-only one, dealer repeats included. If nobody has reached returnPoints by then, play goes
  // on into the next wind, and its fourth hand is the last again (the game ends after it).
  get isAllLast() { return !this.endless && (this.round === this.lastRound || this.round === this.lastRound + 4); }

  // ---------------------------------------------------------------- one hand

  async playHand() {
    this.handStartSnapshot = this.snapshot();
    const tiles = this.shuffled(Array.from({ length: 136 }, (_, i) => i));
    const dead = tiles.splice(tiles.length - 14, 14);
    const H = (this.h = {
      wall: tiles,
      doraInd: dead.slice(0, 5),
      uraInd: dead.slice(5, 10),
      rinshan: dead.slice(10, 14),
      doraShown: 1,
      pendingDora: 0,
      kans: 0,
      kanSeats: [],
      uninterrupted: true,
      discardsMade: 0,
      discardLog: [],
      firstWinds: [],
      players: [0, 1, 2, 3].map(() => ({
        hand: [], melds: [], discards: [], riichi: false, doubleRiichi: false, ippatsu: false,
        pendingRiichi: false, furitenTemp: false, furitenRiichi: false, nagashi: true, pao: {}, riichiIndex: -1,
      })),
      lastDraw: null,
    });
    this.deal(H);
    for (const p of H.players) p.hand.sort((a, b) => a - b);
    await this.emit('handStart', { round: this.round, honba: this.honba, sticks: this.sticks, dealer: this.dealer });

    let seat = this.dealer;
    let mode = 'draw'; // draw | rinshan | call (discard without drawing)
    for (;;) {
      const p = H.players[seat];
      let drawn = null;
      let rinshan = false;
      if (mode === 'draw') {
        if (!H.wall.length) return this.exhaustiveDraw();
        drawn = H.wall.shift();
      } else if (mode === 'rinshan') {
        drawn = H.rinshan.shift();
        H.wall.pop(); // the dead wall stays at 14 tiles
        rinshan = true;
      }
      if (drawn !== null) {
        p.hand.push(drawn);
        H.lastDraw = { seat, tile: drawn, rinshan };
        await this.emit('draw', { seat, tile: drawn, rinshan });
      }

      const opts = this.turnOptions(seat, drawn, rinshan, mode === 'call');
      const act = this.validateTurn(await this.agents[seat].decideTurn(this, seat, opts), opts);

      if (act.type === 'tsumo') {
        return this.settleWins([{ seat, from: null, tile: drawn, result: opts.tsumoResult }]);
      }
      if (act.type === 'kyuushu') return this.abort('A player had nine different terminals and honors on their first draw.', seat);
      if (act.type === 'ankan' || act.type === 'kakan') {
        const robbed = await this.doKan(seat, act.type, act.t);
        if (robbed) return robbed;
        mode = 'rinshan';
        continue;
      }

      // discard
      const tile = act.tile;
      p.hand.splice(p.hand.indexOf(tile), 1);
      p.hand.sort((a, b) => a - b);
      if (p.riichi) p.ippatsu = false;
      p.furitenTemp = false;
      const declaring = !!act.riichi && opts.riichi.includes(tile);
      const tsumogiri = tile === drawn;
      p.discards.push({ id: tile, tsumogiri, riichi: declaring, called: false });
      if (!isYaochu(typeOf(tile))) p.nagashi = false;
      if (declaring) {
        p.pendingRiichi = true;
        p.doubleRiichi = H.uninterrupted && p.discards.length === 1;
        p.riichiIndex = p.discards.length - 1;
      }
      H.discardsMade++;
      H.discardLog.push(typeOf(tile));
      if (H.discardsMade <= 4) H.firstWinds.push(typeOf(tile));
      await this.emit('discard', { seat, tile, tsumogiri, riichi: declaring });
      if (H.pendingDora) await this.revealDora(H.pendingDora);
      H.pendingDora = 0;

      const res = await this.reactions(seat, tile, {});
      if (res.rons.length) {
        if (res.rons.length === 3) return this.abort('Three players called ron on the same tile.');
        return this.settleWins(res.rons);
      }
      if (declaring) {
        p.pendingRiichi = false;
        p.riichi = true;
        p.ippatsu = true;
        p.riichiLogIndex = H.discardLog.length;
        this.scores[seat] -= 1000;
        this.sticks++;
        await this.emit('riichi', { seat });
        if (H.players.every((q) => q.riichi)) return this.abort('All four players declared riichi.');
      }
      if (H.uninterrupted && H.discardsMade === 4 && !res.call && H.firstWinds.every((t) => isWind(t) && t === H.firstWinds[0])) {
        return this.abort('All four players discarded the same wind on their first turn.');
      }
      if (H.kans === 4 && new Set(H.kanSeats).size > 1 && !res.call) return this.abort('Four kans were declared by more than one player.');

      if (res.call) {
        seat = res.call.seat;
        await this.doCall(res.call, tile, (res.call.from - seat + 4) % 4);
        mode = res.call.type === 'minkan' ? 'rinshan' : 'call';
        continue;
      }
      if (!H.wall.length) return this.exhaustiveDraw();
      seat = (seat + 1) % 4;
      mode = 'draw';
    }
  }

  // ---------------------------------------------------------------- options

  winFlags(seat, extra) {
    const H = this.h, p = H.players[seat];
    return {
      melds: p.melds.map((m) => ({ kind: m.kind, tiles: m.tiles })),
      seatWind: this.seatWind(seat),
      roundWind: this.roundWind,
      dealer: seat === this.dealer,
      riichi: p.riichi,
      doubleRiichi: p.doubleRiichi,
      ippatsu: p.ippatsu,
      dora: H.doraInd.slice(0, H.doraShown).map(typeOf),
      ura: H.uraInd.slice(0, H.doraShown).map(typeOf),
      ...extra,
    };
  }

  waits(seat) {
    const p = this.h.players[seat];
    return waitsOf(counts(p.hand), p.melds.length);
  }

  isFuriten(seat) {
    const p = this.h.players[seat];
    if (p.furitenTemp || p.furitenRiichi) return true;
    const w = this.waits(seat);
    return p.discards.some((d) => w.includes(typeOf(d.id)));
  }

  turnOptions(seat, drawn, rinshan, afterCall) {
    const H = this.h, p = H.players[seat];
    const c = counts(p.hand);
    const opts = { drawn, rinshan, afterCall, canTsumo: false, ankan: [], kakan: [], riichi: [], kyuushu: false, discards: [] };
    const first = H.uninterrupted && p.discards.length === 0;
    if (drawn !== null && shanten(c, p.melds.length) === -1) {
      const r = scoreWin({
        hand: p.hand, winTile: drawn, tsumo: true,
        ...this.winFlags(seat, {
          haitei: !H.wall.length && !rinshan, rinshan,
          tenhou: first && seat === this.dealer, chiihou: first && seat !== this.dealer,
        }),
      });
      if (r) { opts.canTsumo = true; opts.tsumoResult = r; }
    }
    if (drawn !== null && H.wall.length > 0 && H.kans < 4) {
      if (p.riichi) {
        const t = typeOf(drawn);
        if (c[t] === 4) {
          const before = c.slice(); before[t]--;
          const after = c.slice(); after[t] = 0;
          const w1 = waitsOf(before, p.melds.length), w2 = waitsOf(after, p.melds.length + 1);
          if (w1.length && w1.join() === w2.join()) opts.ankan.push(t);
        }
      } else {
        this.addKongs(opts, c, p);
      }
    }
    if (first && drawn !== null && YAOCHU.filter((t) => c[t]).length >= 9) opts.kyuushu = true;

    if (p.riichi) opts.discards = [drawn];
    else {
      let forbidden = new Set();
      if (afterCall) forbidden = this.h.kuikae || new Set();
      opts.discards = p.hand.filter((id) => !forbidden.has(typeOf(id)));
      const closed = p.melds.every((m) => m.kind === 'ankan');
      // in endless games the opponents' points can go below zero, so only you need the 1,000
      const canPay = this.scores[seat] >= 1000 || (this.endless && seat !== 0);
      if (closed && drawn !== null && canPay && H.wall.length >= 4) {
        const seen = new Set();
        for (const id of p.hand) {
          const t = typeOf(id);
          if (seen.has(t)) { if (opts.riichi.some((x) => typeOf(x) === t)) opts.riichi.push(id); continue; }
          seen.add(t);
          c[t]--;
          if (shanten(c, p.melds.length) === 0 && waitsOf(c, p.melds.length).length) opts.riichi.push(id);
          c[t]++;
        }
      }
    }
    return opts;
  }

  reactionOptions(o, tile, from, { chankan = false, ankan = false } = {}) {
    const H = this.h, q = H.players[o];
    const t = typeOf(tile);
    const opts = { ron: false, pon: null, minkan: null, chi: [], ronResult: null, completes: false, chankan: chankan || ankan };
    const c = counts(q.hand);
    c[t]++;
    if (shanten(c, q.melds.length) === -1) {
      opts.completes = true;
      if (!this.isFuriten(o)) {
        const r = scoreWin({
          hand: q.hand.concat(tile), winTile: tile, tsumo: false,
          ...this.winFlags(o, { houtei: !H.wall.length && !chankan, chankan }),
        });
        if (r && (!ankan || r.yaku.some((y) => y.name.startsWith('Thirteen Orphans')))) { opts.ron = true; opts.ronResult = r; }
      }
    }
    c[t]--;
    if (chankan || ankan || q.riichi || !H.wall.length) return opts;
    const ids = (type, n) => q.hand.filter((id) => typeOf(id) === type).slice(0, n);
    // Ways to take n tiles of a type from the hand that differ in whether the red five goes
    // into the meld: with a red five and a plain one in hand, both are offered.
    const picks = (type, n) => {
      const all = q.hand.filter((id) => typeOf(id) === type);
      const red = all.filter(isRed), plain = all.filter((id) => !isRed(id));
      const out = [];
      if (red.length && plain.length >= n - 1) out.push([...red.slice(0, 1), ...plain.slice(0, n - 1)].sort((a, b) => a - b));
      if (plain.length >= n) out.push(plain.slice(0, n));
      return out;
    };
    opts.pons = [];
    if (c[t] >= 2) {
      for (const combo of picks(t, 2)) if (this.hasLegalDiscard(q.hand, combo, new Set([t]))) opts.pons.push(combo);
      opts.pon = opts.pons[0] || null;
    }
    if (c[t] >= 3 && H.kans < 4) opts.minkan = ids(t, 3);
    if (o === (from + 1) % 4 && t < 27) {
      const n = t % 9;
      for (const [a, b] of chowShapes(c, t)) {
        const forbid = new Set([t]);
        if (a === 1 && n + 3 <= 8) forbid.add(t + 3);
        if (b === -1 && n - 3 >= 0) forbid.add(t - 3);
        for (const x of picks(t + a, 1)) for (const y of picks(t + b, 1)) {
          const combo = [x[0], y[0]];
          if (this.hasLegalDiscard(q.hand, combo, forbid)) opts.chi.push(combo);
        }
      }
    }
    return opts;
  }

  hasLegalDiscard(hand, combo, forbid) {
    const rest = hand.slice();
    for (const id of combo) rest.splice(rest.indexOf(id), 1);
    return rest.some((id) => !forbid.has(typeOf(id)));
  }

  // Ask the other three what they do with a tile. Returns { rons: [...], call }; every seat
  // that calls ron wins (a double ron, or three, which aborts the hand).
  async reactions(from, tile, flags) {
    const { winners, call } = await this.askOthers(from, tile, flags);
    const rons = winners.map(({ seat, opts }) => ({ seat, from, tile, result: opts.ronResult, chankan: !!flags.chankan }));
    return { rons, call };
  }

  missedWin(seat) {
    const p = this.h.players[seat];
    p.furitenTemp = true;
    if (p.riichi) p.furitenRiichi = true;
  }

  async doCall(call, tile, rel) {
    const H = this.h, seat = call.seat, q = H.players[seat];
    const meld = this.takeCall(call, tile, rel);
    H.players[call.from].nagashi = false;
    const t = typeOf(tile);
    for (const p of H.players) p.ippatsu = false;
    // kuikae: no swapping the called tile straight back
    const kk = new Set([t]);
    if (call.type === 'chi') {
      const lo = Math.min(...call.combo.map(typeOf));
      const n = t % 9;
      if (lo === t + 1 && n + 3 <= 8) kk.add(t + 3);
      if (lo === t - 2 && n - 3 >= 0) kk.add(t - 3);
    }
    H.kuikae = kk;
    // liability for big three dragons / big four winds
    if (call.type !== 'chi') {
      const trips = q.melds.filter((m) => m.kind !== 'chi').map((m) => typeOf(m.tiles[0]));
      if (isDragon(t) && trips.filter(isDragon).length === 3) q.pao.dragons = call.from;
      if (isWind(t) && trips.filter(isWind).length === 4) q.pao.winds = call.from;
    }
    if (call.type === 'minkan') {
      H.kanSeats.push(seat);
      H.pendingDora++;
    }
    await this.emit('call', { seat, type: call.type, meld, from: call.from });
  }

  // Closed kan or added kan. Returns a settled hand if someone robs it.
  async doKan(seat, kind, t) {
    const H = this.h;
    const { meld, robTile } = this.takeKan(seat, kind, t);
    for (const q of H.players) q.ippatsu = false;
    H.kanSeats.push(seat);
    await this.emit('kan', { seat, kind, meld });
    const res = await this.reactions(seat, robTile, kind === 'ankan' ? { ankan: true } : { chankan: true });
    if (res.rons.length) {
      if (res.rons.length === 3) return this.abort('Three players called ron on the same tile.');
      return this.settleWins(res.rons);
    }
    if (kind === 'ankan') await this.revealDora(1);
    else H.pendingDora++;
    return null;
  }

  async revealDora(n) {
    const H = this.h;
    for (let i = 0; i < n && H.doraShown < 5; i++) {
      H.doraShown++;
      await this.emit('dora', { indicator: H.doraInd[H.doraShown - 1] });
    }
  }

  // ---------------------------------------------------------------- endings

  async settleWins(wins) {
    const H = this.h;
    if (H.pendingDora) { H.doraShown = Math.min(5, H.doraShown + H.pendingDora); H.pendingDora = 0; }
    const deltas = [0, 0, 0, 0];
    const entries = [];
    // ura and new dora may change the score: recompute with the final indicators
    wins.forEach((w, i) => {
      const p = H.players[w.seat];
      const tsumo = w.from === null;
      const hand = tsumo ? p.hand.slice() : p.hand.concat(w.tile);
      const first = H.uninterrupted && p.discards.length === 0;
      const extra = tsumo
        ? { haitei: !H.wall.length && !H.lastDraw.rinshan, rinshan: H.lastDraw.rinshan, tenhou: first && w.seat === this.dealer, chiihou: first && w.seat !== this.dealer }
        : { houtei: !H.wall.length && !w.chankan, chankan: !!w.chankan };
      const r = scoreWin({ hand, winTile: w.tile, tsumo, ...this.winFlags(w.seat, extra) }) || w.result;
      const dealer = w.seat === this.dealer;
      const honba = i === 0 ? this.honba : 0;
      const pao = !r.yakuman ? undefined : r.yaku.some((y) => y.name === 'Big Three Dragons') ? p.pao.dragons : r.yaku.some((y) => y.name === 'Big Four Winds') ? p.pao.winds : undefined;
      let gained = 0;
      if (tsumo) {
        const pay = payment(r.base, dealer, true, honba);
        for (let s = 0; s < 4; s++) {
          if (s === w.seat) continue;
          const amt = dealer || s === this.dealer ? (dealer ? pay.fromOthers : pay.fromDealer) : pay.fromOthers;
          const payer = pao !== undefined ? pao : s;
          deltas[payer] -= amt;
          gained += amt;
        }
      } else {
        const amt = payment(r.base, dealer, false, honba).ron;
        if (pao !== undefined && pao !== w.from) {
          const half = Math.ceil(amt / 2 / 100) * 100;
          deltas[pao] -= half;
          deltas[w.from] -= amt - half;
        } else deltas[w.from] -= amt;
        gained = amt;
      }
      if (i === 0 && this.sticks) { gained += this.sticks * 1000; this.sticks = 0; }
      deltas[w.seat] += gained;
      entries.push({
        seat: w.seat, from: w.from, tile: w.tile, han: r.han, fu: r.fu, yakuman: r.yakuman, limit: r.limit,
        yaku: r.yaku, points: gained, pao: pao !== undefined ? pao : null,
        hand: this.concealedAtWin(w.seat, w.tile, tsumo), melds: p.melds.map(meldRecord),
        riichi: p.riichi, ura: p.riichi ? H.uraInd.slice(0, H.doraShown) : [],
      });
    });
    for (let s = 0; s < 4; s++) this.scores[s] += deltas[s];
    const dealerWon = wins.some((w) => w.seat === this.dealer);
    const record = {
      round: this.round, honba: this.honba, dealer: this.dealer, kind: wins[0].from === null ? 'tsumo' : 'ron',
      wins: entries, deltas, scores: this.scores.slice(), dora: H.doraInd.slice(0, H.doraShown),
    };
    return this.finishHand(record, dealerWon, !dealerWon);
  }

  tenpaiSeats() {
    return [0, 1, 2, 3].filter((s) => {
      const p = this.h.players[s];
      const c = counts(p.hand);
      return shanten(c, p.melds.length) === 0 && waitsOf(c, p.melds.length).length > 0;
    });
  }

  async exhaustiveDraw() {
    const H = this.h;
    const tenpai = this.tenpaiSeats();
    const deltas = [0, 0, 0, 0];
    const nagashi = [0, 1, 2, 3].filter((s) => {
      const p = H.players[s];
      return p.nagashi && p.discards.length && p.discards.every((d) => isYaochu(typeOf(d.id)) && !d.called);
    });
    if (nagashi.length) {
      for (const s of nagashi) {
        const dealer = s === this.dealer;
        const pay = payment(2000, dealer, true, 0);
        for (let o = 0; o < 4; o++) {
          if (o === s) continue;
          const amt = dealer ? pay.fromOthers : o === this.dealer ? pay.fromDealer : pay.fromOthers;
          deltas[o] -= amt;
          deltas[s] += amt;
        }
      }
    } else if (tenpai.length && tenpai.length < 4) {
      const gain = 3000 / tenpai.length, loss = 3000 / (4 - tenpai.length);
      for (let s = 0; s < 4; s++) deltas[s] = tenpai.includes(s) ? gain : -loss;
    }
    for (let s = 0; s < 4; s++) this.scores[s] += deltas[s];
    const record = {
      round: this.round, honba: this.honba, dealer: this.dealer, kind: 'draw', tenpai, nagashi, deltas, scores: this.scores.slice(),
      hands: tenpai.map((s) => ({ ...this.handRecord(s), waits: this.waits(s) })),
    };
    return this.finishHand(record, tenpai.includes(this.dealer), false);
  }

  // `seat` is the player who called the draw, when one did (nine terminals); their hand is kept for the summary.
  async abort(reason, seat = null) {
    const record = { round: this.round, honba: this.honba, dealer: this.dealer, kind: 'abort', reason, deltas: [0, 0, 0, 0], scores: this.scores.slice() };
    if (seat !== null) record.caller = this.handRecord(seat);
    return this.finishHand(record, true, false);
  }

  handNotes(record, P) {
    record.riichi = [0, 1, 2, 3].filter((s) => P[s] && P[s].riichi);
    // the whole indicator set, flipped and not, for the result sheet
    if (this.h) record.indicators = { dora: this.h.doraInd.slice(), ura: this.h.uraInd.slice(), shown: this.h.doraShown };
  }

  // After the last scheduled round, play goes on into the next wind until someone has
  // returnPoints, and stops after that wind in any case. Anyone below zero ends it at once.
  gameEnds(record, dealerContinues) {
    const { round } = this.nextDeal(dealerContinues);
    if (this.scores.some((s) => s < 0)) return true;
    if (round > this.lastRound + 4) return true; // the extra round is over too
    if (round > this.lastRound) return Math.max(...this.scores) >= RULES.returnPoints;
    if (round === this.lastRound && dealerContinues && record.kind !== 'abort') {
      // all-last: a dealer who wins or is ready while in first place, on 30000 or more, stops
      return this.ranking()[0] === this.dealer && this.scores[this.dealer] >= RULES.returnPoints;
    }
    return false;
  }

  nextHand(dealerContinues, nonDealerWon) {
    this.honba = nonDealerWon ? 0 : this.honba + 1;
    Object.assign(this, this.nextDeal(dealerContinues));
  }

  async endGame() {
    // endless: riichi sticks still on the table stay there; points are what each seat won or lost
    if (this.sticks && !this.endless) { this.scores[this.ranking()[0]] += this.sticks * 1000; this.sticks = 0; }
    return super.endGame();
  }

  finalPoints(s, place, start) {
    if (this.endless) return super.finalPoints(s, place, start);
    return (this.scores[s] - RULES.returnPoints) / 1000 + RULES.uma[place] + (place === 0 ? RULES.oka : 0);
  }
}

export { WIND_NAMES };
