// A roguelite run of riichi: eight antes of three blinds each (small, big, boss). In a round you
// hold a big hand of tiles and build one hand from it: discards swap tiles, groups played one at a
// time sit on the table (opening the hand) and draw replacements, and the play that finishes the
// hand scores chips × mult (js/rogue/score.js). The round is won if that reaches the blind's
// target. A kan played from the hand stays concealed, and every kan turns over another dora and
// ura dora indicator. Riichi keeps the hand closed. Won rounds pay coins to spend in the shop on charms, scrolls (which level up
// yaku), zodiac cards (used once, whenever you like), packs and vouchers.
//
// The run is a plain object, saved as JSON after every action; every random choice comes from
// its own seeded generator (run.rng), so a saved run carries on exactly where it was.
// No DOM.

import { typeOf } from '../tiles.js';
import { ALL_DORA, ANTES, ANTE_BASE, BASE, BONUSES, PIG_MAX, RABBIT_TILES, SINGLE, TIGER_CUT, ZODIAC, ZODIAC_COST, zodiacById, BLIND_MULT, BLIND_REWARD, BOSSES, CHARMS, PACKS, RARITY_WEIGHTS, SCROLLS, SCROLL_COST, TAGS, VOUCHERS, VOUCHER_COST, bossById, charmById, voucherById } from './rules.js';
import { awayFromWin, groupKind, hasGroup, hasKan, isOpen, isRedIn, onlyKans, scorePlay, splitGroups, winKans } from './score.js';

export const RUN_VERSION = 1;

// ---------------------------------------------------------------- randomness

export function rand(run) {
  run.rng = (run.rng + 0x6d2b79f5) >>> 0;
  let t = run.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const randInt = (run, n) => Math.floor(rand(run) * n);
const pickOne = (run, list) => list[randInt(run, list.length)];
function shuffle(run, a) {
  for (let i = a.length - 1; i > 0; i--) { const j = randInt(run, i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------------------------------------------------------------- a new run

export function newRun(seed = (Math.random() * 2 ** 32) >>> 0, seat = 0, single = false) {
  const run = {
    v: RUN_VERSION, seed, rng: seed >>> 0, ante: 1, blind: 0, phase: 'select',
    seat, single: !!single, money: BASE.money, charms: [], zodiac: [], lastZodiac: null, reds: [], gone: [], levels: {}, vouchers: [],
    boss: null, deadSuit: 0, voucherOffer: null, coupon: false, skipTags: [],
    shop: null, pack: null, round: null, cashout: null, endless: false, usedBosses: [],
    stats: { best: 0, bestName: null, played: 0, wins: 0, rounds: 0 },
  };
  newAnte(run);
  return run;
}

function newAnte(run) {
  newBoss(run);
  run.skipTags = [pickOne(run, TAGS), pickOne(run, TAGS)];
  const left = VOUCHERS.filter((v) => !run.vouchers.includes(v.id));
  run.voucherOffer = left.length ? pickOne(run, left).id : null;
}

// Picks a boss you haven't met yet for this ante (all of them again once they've all been).
function newBoss(run) {
  const fresh = BOSSES.filter((b) => (b.minAnte || 1) <= run.ante && !run.usedBosses.includes(b.id));
  const pool = fresh.length ? fresh : BOSSES.filter((b) => (b.minAnte || 1) <= run.ante && b.id !== run.boss);
  const boss = pickOne(run, pool);
  run.boss = boss.id;
  run.usedBosses.push(boss.id);
  run.deadSuit = randInt(run, 3);
}

// Brings a run saved by an older version up to date: scrolls it still held are read, and what
// it didn't keep track of yet is filled in.
export function upgradeRun(run) {
  if (run.zodiac) return run;
  Object.assign(run, { zodiac: [], lastZodiac: null, reds: [], gone: [] });
  for (const fam of run.scrolls || []) levelUp(run, fam);
  delete run.scrolls;
  delete run.tags;
  run.skipTags = [pickOne(run, TAGS), pickOne(run, TAGS)];
  const r = run.round;
  if (r) {
    // the tiles thrown away so far: every one that isn't anywhere else
    const here = new Set(r.hand.concat(r.wall, r.melds.flatMap((m) => m.tiles)));
    const shown = r.dora.concat(r.ura);
    r.discarded = [...Array(136).keys()].filter((id) => {
      if (here.has(id)) return false;
      const at = shown.indexOf(typeOf(id));
      if (at >= 0) shown.splice(at, 1);
      return at < 0;
    });
  }
  return run;
}

// ---------------------------------------------------------------- what the run allows now

// Hands, discards, hand size and so on, after charms, vouchers and (in a boss round) the boss.
export function limits(run, blind = run.blind) {
  const m = { ...BASE };
  const add = (mods) => { for (const k in mods || {}) m[k] += mods[k]; };
  for (const c of run.charms) add(charmById(c.id).mods);
  for (const v of run.vouchers) {
    const d = voucherById(v);
    add(d.mods);
    if (d.interestCap) m.interestCap = d.interestCap;
    if (d.rerollOff) m.reroll -= d.rerollOff;
  }
  if (blind === 2) add(bossById(run.boss).mods);
  // The Rabbit's extra tiles last for the round
  m.handSize += run.round?.extraTiles || 0;
  // single discard mode: every discard (and every discard a charm, voucher or boss adds or takes)
  // becomes SINGLE one-tile discards
  if (run.single) { m.discards *= SINGLE; m.swap = 1; }
  m.discards = Math.max(0, m.discards);
  m.handSize = Math.max(14, m.handSize);
  m.reroll = Math.max(1, m.reroll);
  return m;
}

export const discountOf = (run) => run.vouchers.reduce((s, v) => s + (voucherById(v).discount || 0), 0);
export const priceOf = (run, cost) => Math.max(1, Math.floor(cost * (1 - discountOf(run))));
export const sellPrice = (id) => Math.max(1, Math.floor(charmById(id).cost / 2));

function niceNumber(x) {
  const p = 10 ** Math.max(0, Math.floor(Math.log10(x)) - 1);
  return Math.round(x / p) * p;
}
export function anteBase(ante) {
  if (ante <= ANTES) return ANTE_BASE[ante - 1];
  return niceNumber(ANTE_BASE[ANTES - 1] * 1.6 ** (ante - ANTES));
}
export function blindTarget(run, ante = run.ante, blind = run.blind) {
  const mult = blind === 2 ? (bossById(run.boss).target ?? BLIND_MULT[2]) : BLIND_MULT[blind];
  return Math.round(anteBase(ante) * mult);
}
export const roundWind = (ante) => (ante - 1) % 4;
export const seatWind = (run) => run.seat || 0;

// Your seat wind (0 East .. 3 North) is picked before the run's first blind and then stays.
export const canPickSeat = (run) => run.phase === 'select' && run.ante === 1 && run.blind === 0 && !run.stats.rounds && !run.endless;
// The discard mode, like the seat, can change until the first blind.
export function setSingle(run, on) {
  if (!canPickSeat(run)) return false;
  run.single = !!on;
  return true;
}
export function pickSeat(run, seat) {
  if (!canPickSeat(run) || !(seat >= 0 && seat < 4)) return false;
  run.seat = seat;
  return true;
}

// ---------------------------------------------------------------- blinds

export function selectBlind(run) {
  if (run.phase !== 'select') return false;
  const lim = limits(run);
  const wall = shuffle(run, [...Array(136).keys()].filter((id) => !run.gone.includes(id)));
  const dora = wall.splice(0, lim.dora).map(typeOf);
  const ura = wall.splice(0, lim.dora).map(typeOf);
  run.round = {
    target: blindTarget(run), score: 0, discards: lim.discards,
    wall, dora, ura, hand: [], melds: [], discarded: [], riichi: false, acted: false, used: 0, fresh: [],
  };
  run.shop = null;
  draw(run);
  run.round.fresh = [];
  // The Gate calls riichi for you
  if (run.blind === 2 && bossById(run.boss).forcedRiichi) run.round.riichi = true;
  run.phase = 'round';
  checkStuck(run);
  return true;
}

// Skipping the small or big blind earns the tag shown on it.
export function skipBlind(run) {
  if (run.phase !== 'select' || run.blind === 2) return null;
  const tag = run.skipTags[run.blind];
  run.blind++;
  run.stats.skipped = (run.stats.skipped || 0) + 1;
  if (tag === 'coin') run.money += 10;
  else if (tag === 'coupon') run.coupon = true;
  else openPack(run, tag.replace('-pack', ''), 'select');
  return tag;
}

// Fills the hand back up; r.fresh holds the tiles just drawn, which the table marks.
function draw(run) {
  const r = run.round;
  const had = r.hand.length;
  const size = limits(run).handSize;
  while (r.hand.length < size && r.wall.length) r.hand.push(r.wall.shift());
  r.fresh = r.hand.slice(had);
}

// How many more dora indicators a kan could still turn over.
export const doraLeft = (run) => Math.max(0, Math.min(ALL_DORA - run.round.dora.length, Math.floor(run.round.wall.length / 2)));

// Each kan turns over one more dora indicator and the ura dora under it, up to ALL_DORA.
function kanDora(run) {
  const r = run.round;
  if (!doraLeft(run)) return;
  r.dora.push(typeOf(r.wall.pop()));
  r.ura.push(typeOf(r.wall.pop()));
}

// What score.js needs to know about the run right now.
export function scoreContext(run) {
  const r = run.round;
  const boss = run.blind === 2 ? bossById(run.boss) : null;
  return {
    charms: run.charms, levels: run.levels, wind: roundWind(run.ante), seat: seatWind(run), dora: r.dora, ura: r.ura,
    riichi: r.riichi, doubleRiichi: !!r.doubleRiichi,
    ippatsu: run.charms.some((c) => charmById(c.id).ippatsu) || sinceRiichi(run) === 1, allSeats: run.charms.some((c) => charmById(c.id).allSeats), noDora: !!boss?.noDora, boss, deadSuit: run.deadSuit,
    money: run.money, discards: r.discards, melds: r.melds, single: !!run.single, reds: run.reds,
  };
}

const inHand = (run, ids) => ids.length && new Set(ids).size === ids.length && ids.every((id) => run.round.hand.includes(id));

// What the next discard costs: The Tax charges each discard, or in single discard mode every
// fifth one (the 1st, 6th, 11th ...).
export function discardFee(run) {
  const fee = run.blind === 2 ? bossById(run.boss).discardFee || 0 : 0;
  if (!fee || !run.single) return fee;
  return (run.round.used || 0) % SINGLE === 0 ? fee : 0;
}
const canAnyDiscard = (run) => run.round.discards > 0 && run.money >= discardFee(run);

export function canDiscard(run, ids) {
  if (run.phase !== 'round' || !canAnyDiscard(run) || !inHand(run, ids)) return false;
  return ids.length <= limits(run).swap;
}

// Riichi, only while the hand is closed. It keeps the hand closed: from then on only kans can be
// played before the whole hand. Usually it can be called before your first discard or open group.
// In single discard mode it is called when you are one tile from winning (or closer), with a
// discard left to make: you win on a later draw. Called before the first discard it is Double
// Riichi, and winning after just one discard adds Ippatsu.
export function canRiichi(run) {
  const r = run.round;
  if (run.phase !== 'round' || r.riichi || isOpen(r.melds)) return false;
  return run.single ? canAnyDiscard(run) && awayFromWin(r.hand, r.melds.length) <= 0 : !r.acted;
}
export const isDoubleRiichi = (run) => run.single && !run.round.acted;
export function declareRiichi(run) {
  if (!canRiichi(run)) return false;
  const r = run.round;
  if (isDoubleRiichi(run)) r.doubleRiichi = true;
  r.riichi = true;
  if (run.single) r.riichiAt = r.used || 0;
  return true;
}
// Discards made since riichi was called in single discard mode; null when that doesn't apply.
const sinceRiichi = (run) => (run.round.riichi && run.round.riichiAt !== undefined ? run.round.used - run.round.riichiAt : null);
// Whether riichi was only just called, so a discard has to come before the winning hand.
export const owesDiscard = (run) => sinceRiichi(run) === 0;

// Whether groups may be played on their own right now (in riichi, only kans may).
export const groupsAllowed = (run) => !run.round.riichi && run.round.melds.length < 4;

// What playing `ids` would do: 'win' (finishes the hand), 'group' (one or more whole runs,
// triplets or kans set on the table), 'upgrade' (the fourth tile of a triplet on the table) or
// null (not a play you can make).
export function playKind(run, ids) {
  if (run.phase !== 'round' || !inHand(run, ids)) return null;
  const r = run.round;
  if (!owesDiscard(run) && winKans(ids, r.melds.length).length) return 'win';
  if (playGroups(run, ids)) return 'group';
  if (ids.every((id) => upgradeOf(run, id))) return 'upgrade';
  return null;
}

// The groups `ids` would go down as, or null; never more than the table has room for.
export function playGroups(run, ids) {
  const room = 4 - run.round.melds.length;
  if (groupsAllowed(run)) return splitGroups(ids, room);
  const kans = onlyKans(ids);
  return kans && kans.length <= room ? kans : null;
}

// The open triplet on the table that tile `id` would turn into a kan.
const upgradeOf = (run, id) => run.round.melds.find((m) => m.kind === 'pon' && typeOf(m.tiles[0]) === typeOf(id));

// Out of moves: no discards left, nothing finishes the hand, and no group can be played.
export function stuck(run) {
  const r = run.round;
  if (canAnyDiscard(run)) return false;
  if (awayFromWin(r.hand, r.melds.length) < 0) return false;
  if (r.hand.some((id) => upgradeOf(run, id))) return false;
  if (groupsAllowed(run)) return !hasGroup(r.hand);
  return !(r.melds.length < 4 && hasKan(r.hand));
}
// Whether a zodiac card you hold could still get you out of that: one that draws tiles or gives
// a discard, or a Monkey that would copy one.
export function canRescue(run) {
  const works = (id) => zodiacById(id).draws && !zodiacBlock(run, id, null);
  return run.zodiac.some((id) => works(id) || (id === 'monkey' && run.lastZodiac && works(run.lastZodiac)));
}
function checkStuck(run) {
  if (run.phase === 'round' && stuck(run) && !canRescue(run)) { run.phase = 'over'; run.lost = 'stuck'; }
}

export function discard(run, ids) {
  if (!canDiscard(run, ids)) return false;
  const r = run.round;
  run.money -= discardFee(run);
  r.discards--;
  r.used = (r.used || 0) + 1;
  r.acted = true;
  throwAway(run, ids);
  for (const c of run.charms) charmById(c.id).onDiscard?.(run, ids, c);
  draw(run);
  checkStuck(run);
  return true;
}
function throwAway(run, ids) {
  const r = run.round;
  r.hand = r.hand.filter((id) => !ids.includes(id));
  r.discarded.push(...ids);
}

export const canPlay = (run, ids) => !!playKind(run, ids);

// Plays the tiles. Groups go on the table and the hand refills; returns { kind: 'group', groups }
// (or kind 'upgrade' for the fourth tile of a triplet already there).
// The play that finishes the hand scores it (see score.js) and ends the round; returns the score
// with kind 'win' and outcome 'won' or 'lost'.
export function play(run, ids) {
  const kind = playKind(run, ids);
  if (!kind) return null;
  const r = run.round;
  if (kind !== 'win') {
    const groups = kind === 'group' ? playGroups(run, ids) : [];
    for (const g of groups) {
      const k = groupKind(g);
      r.melds.push({ kind: k === 'kan' ? 'ankan' : k, tiles: g });
      if (k === 'kan') kanDora(run);
    }
    if (kind === 'upgrade') for (const id of ids) {
      const m = upgradeOf(run, id);
      m.kind = 'kakan';
      m.tiles = m.tiles.concat(id);
      kanDora(run);
    }
    // a concealed kan leaves the hand closed, so riichi can still come after it
    if (isOpen(r.melds)) r.acted = true;
    r.hand = r.hand.filter((id) => !ids.includes(id));
    const hook = run.blind === 2 ? bossById(run.boss).hook || 0 : 0;
    let hooked = [];
    if (hook) {
      hooked = shuffle(run, r.hand.slice()).slice(0, hook);
      throwAway(run, hooked);
    }
    draw(run);
    checkStuck(run);
    return { kind, groups, hooked, outcome: run.phase === 'over' ? 'lost' : null };
  }
  let res = scorePlay(ids, scoreContext(run));
  // kans in the winning hand turn over their indicators before it is scored
  if (res.kans.length) {
    for (const tiles of res.kans) { r.melds.push({ kind: 'ankan', tiles }); kanDora(run); }
    const rest = ids.filter((id) => !res.kans.some((k) => k.includes(id)));
    res = { ...scorePlay(rest, scoreContext(run)), ids, kans: res.kans };
  }
  for (const g of res.grown) run.charms[g.at].n = g.n;
  r.score = res.total;
  r.hand = r.hand.filter((id) => !ids.includes(id));
  run.stats.played++;
  if (res.total > run.stats.best) { run.stats.best = res.total; run.stats.bestName = res.yaku.filter((y) => y.fam !== 'dora').map((y) => y.name); }
  let outcome;
  if (r.score >= r.target) { run.stats.wins++; winRound(run); outcome = 'won'; }
  else { run.phase = 'over'; run.lost = 'short'; outcome = 'lost'; }
  return { ...res, kind, outcome };
}

// The bonus a score earns against a target: the best of BONUSES it reaches, or null.
export const bonusFor = (score, target) => BONUSES.filter((b) => score >= target * (1 + b.over)).at(-1) || null;

function winRound(run) {
  const r = run.round;
  const lim = limits(run);
  const lines = [];
  lines.push({ k: 'blind', n: BLIND_REWARD[run.blind] });
  const bonus = bonusFor(r.score, r.target);
  if (bonus) lines.push({ k: 'bonus', n: bonus.money, count: bonus.over });
  // $1 a discard left, or in single discard mode $1 for every 5 left
  const pay = run.single ? Math.floor(r.discards / SINGLE) : r.discards;
  if (pay) lines.push({ k: run.single ? 'discardsSingle' : 'discards', n: pay, count: r.discards });
  for (const c of run.charms) {
    const m = charmById(c.id).money?.(run, c);
    if (m) lines.push({ k: 'charm', id: c.id, n: m });
  }
  const interest = Math.min(lim.interestCap, Math.floor(run.money / 5));
  if (interest) lines.push({ k: 'interest', n: interest });
  // charms that may break do so now
  const burnt = [];
  run.charms = run.charms.filter((c) => {
    const b = charmById(c.id).burn;
    if (b && randInt(run, b) === 0) { burnt.push(c.id); return false; }
    return true;
  });
  run.stats.rounds++;
  run.cashout = { lines, total: lines.reduce((s, l) => s + l.n, 0), burnt, score: r.score, target: r.target };
  run.phase = 'cashout';
}

export function cashOut(run) {
  if (run.phase !== 'cashout') return false;
  run.money += run.cashout.total;
  run.cashout = null;
  run.round = null;
  if (run.blind === 2) {
    if (run.ante === ANTES && !run.endless) {
      run.phase = 'won';
      run.stats.wonAt = run.stats.played;
      return true;
    }
    run.ante++;
    run.blind = 0;
    newAnte(run);
  } else run.blind++;
  openShop(run);
  return true;
}

// After winning ante 8: keep playing past it.
export function goEndless(run) {
  if (run.phase !== 'won') return false;
  run.endless = true;
  run.ante++;
  run.blind = 0;
  newAnte(run);
  openShop(run);
  return true;
}

// ---------------------------------------------------------------- the shop

const inMode = (run, c) => !c.mode || c.mode === (run.single ? 'single' : 'sets');

function weightedCharm(run, exclude) {
  const owned = new Set(run.charms.map((c) => c.id).concat(exclude));
  const roll = rand(run) * 100;
  let rarity = roll < RARITY_WEIGHTS[0] ? 0 : roll < RARITY_WEIGHTS[0] + RARITY_WEIGHTS[1] ? 1 : 2;
  for (; rarity >= 0; rarity--) {
    const pool = CHARMS.filter((c) => c.rarity === rarity && !owned.has(c.id) && inMode(run, c));
    if (pool.length) return pickOne(run, pool).id;
  }
  const any = CHARMS.filter((c) => !owned.has(c.id) && inMode(run, c));
  return any.length ? pickOne(run, any).id : null;
}

export const scrollPool = () => SCROLLS;

// a random zodiac card you don't hold and that isn't in `exclude`
const randomZodiac = (run, exclude = []) => pickOne(run, ZODIAC.filter((z) => !run.zodiac.includes(z.id) && !exclude.includes(z.id))).id;

function shopItems(run) {
  const items = [];
  for (let i = 0; i < 2; i++) {
    const roll = rand(run);
    if (roll < 0.6) {
      const id = weightedCharm(run, items.map((x) => x.id));
      if (id) { items.push({ kind: 'charm', id, price: priceOf(run, charmById(id).cost) }); continue; }
    }
    if (roll < 0.8) { items.push({ kind: 'zodiac', id: randomZodiac(run, items.map((x) => x.id)), price: priceOf(run, ZODIAC_COST) }); continue; }
    items.push({ kind: 'scroll', id: pickOne(run, scrollPool(run)), price: priceOf(run, SCROLL_COST) });
  }
  return items;
}

function openShop(run) {
  run.shop = {
    items: shopItems(run),
    packs: [0, 1].map(() => { const p = pickOne(run, PACKS); return { id: p.id, price: priceOf(run, p.cost) }; }),
    voucher: run.voucherOffer ? { id: run.voucherOffer, price: priceOf(run, VOUCHER_COST) } : null,
    rerolls: 0,
  };
  if (run.coupon) { for (const it of run.shop.items) it.price = 0; run.coupon = false; }
  run.phase = 'shop';
}

export const rerollCost = (run) => limits(run).reroll + run.shop.rerolls;

export function reroll(run) {
  if (run.phase !== 'shop' || run.money < rerollCost(run)) return false;
  run.money -= rerollCost(run);
  run.shop.rerolls++;
  run.shop.items = shopItems(run);
  return true;
}

export const charmRoom = (run) => run.charms.length < limits(run).slots;
export const zodiacRoom = (run) => run.zodiac.length < limits(run).consumables;

export function canBuy(run, kind, i) {
  if (run.phase !== 'shop') return false;
  const it = kind === 'voucher' ? run.shop.voucher : run.shop[kind === 'pack' ? 'packs' : 'items'][i];
  if (!it || it.sold || run.money < it.price) return false;
  if (it.kind === 'charm') return charmRoom(run);
  if (it.kind === 'zodiac') return zodiacRoom(run);
  return true;
}

export function buy(run, kind, i) {
  if (!canBuy(run, kind, i)) return false;
  const it = kind === 'voucher' ? run.shop.voucher : run.shop[kind === 'pack' ? 'packs' : 'items'][i];
  run.money -= it.price;
  it.sold = true;
  if (kind === 'voucher') {
    run.vouchers.push(it.id);
    run.voucherOffer = null;
    // a discount also covers what is still for sale here
    const d = voucherById(it.id).discount;
    if (d) for (const x of [...run.shop.items, ...run.shop.packs]) if (!x.sold && x.price) x.price = Math.max(1, Math.floor(x.price * (1 - d)));
    if (voucherById(it.id).gives === 'zodiac') run.zodiac.push(randomZodiac(run));
  }
  else if (kind === 'pack') openPack(run, it.id, 'shop');
  else if (it.kind === 'charm') run.charms.push({ id: it.id });
  else if (it.kind === 'zodiac') run.zodiac.push(it.id);
  else levelUp(run, it.id); // scrolls are read at once
  return true;
}

// when you can sell and use what you hold
const HOLDING = ['shop', 'select', 'round', 'pack'];

export function sell(run, i) {
  const c = run.charms[i];
  if (!c || !HOLDING.includes(run.phase)) return false;
  run.money += sellPrice(c.id);
  run.charms.splice(i, 1);
  return true;
}

export function moveCharm(run, from, to) {
  if (!run.charms[from] || to < 0 || to >= run.charms.length) return false;
  const [c] = run.charms.splice(from, 1);
  run.charms.splice(to, 0, c);
  return true;
}

function levelUp(run, fam) {
  run.levels[fam] = (run.levels[fam] || 1) + 1;
  for (const c of run.charms) charmById(c.id).onScroll?.(run, c);
}

// ---------------------------------------------------------------- zodiac cards

export const ZODIAC_SELL = 1;
export function sellZodiac(run, i) {
  if (!run.zodiac[i] || !HOLDING.includes(run.phase)) return false;
  run.zodiac.splice(i, 1);
  run.money += ZODIAC_SELL;
  checkStuck(run);
  return true;
}

// Why a zodiac card can't be used right now, or null when it can: 'later' (not on this screen),
// 'round' (only during a round), 'pick' (pick tiles of your hand first), 'red' (already red),
// 'noCopy' (no copy left in the wall), 'wall' (too few tiles left), 'room' (no charm slot),
// 'last' (nothing to copy yet), 'dora' (every indicator is already up), 'boss' (the boss is already here), 'fee' (can't pay The Tax) or
// 'broke' (no money to double).
// With ids null it answers for the best tiles you could pick.
export function zodiacBlock(run, id, ids = []) {
  const z = zodiacById(id), r = run.round;
  if (!HOLDING.includes(run.phase)) return 'later';
  if (z.when === 'round' && run.phase !== 'round') return 'round';
  if (z.pick && ids && !(ids.length >= z.pick[0] && ids.length <= z.pick[1] && inHand(run, ids))) return 'pick';
  switch (id) {
    case 'rat': return charmRoom(run) ? null : 'room';
    case 'ox': return run.money >= discardFee(run) ? null : 'fee';
    case 'dragon': return ids && isRedIn(ids[0], run.reds) ? 'red' : null;
    case 'snake': return r.wall.length >= r.hand.length ? null : 'wall';
    case 'rabbit': return r.wall.length >= RABBIT_TILES ? null : 'wall';
    case 'rooster': return r.dora.length >= ALL_DORA ? 'dora' : r.wall.length >= 2 * (ALL_DORA - r.dora.length) ? null : 'wall';
    case 'goat': return r.wall.length >= (ids?.length || 1) ? null : 'wall';
    case 'dog': return r.wall.some((x) => (ids || r.hand).some((y) => typeOf(x) === typeOf(y))) ? null : 'noCopy';
    case 'horse': return run.phase === 'round' && run.blind === 2 ? 'boss' : null;
    case 'monkey': return run.lastZodiac ? null : 'last';
    case 'pig': return run.money > 0 ? null : 'broke';
    default: return null;
  }
}

// Uses the card in slot i on the picked tiles `ids`. Returns { id } with what it brought: a charm
// id (Rat), a boss id (Horse), a zodiac id (Monkey) or tile ids (Dog); or null if it can't be used.
export function useZodiac(run, i, ids = []) {
  const id = run.zodiac[i];
  if (!id || zodiacBlock(run, id, ids)) return null;
  const r = run.round;
  const out = { id };
  run.zodiac.splice(i, 1);
  switch (id) {
    case 'rat': out.charm = weightedCharm(run, []); run.charms.push({ id: out.charm }); break;
    case 'ox': r.discards += run.single ? SINGLE : 1; break;
    case 'tiger': r.target = Math.round(r.target * (1 - TIGER_CUT)); break;
    case 'rabbit': r.extraTiles = (r.extraTiles || 0) + RABBIT_TILES; draw(run); break;
    case 'dragon': run.reds.push(ids[0]); break;
    case 'snake': {
      const all = r.hand.slice();
      throwAway(run, all);
      for (const c of run.charms) charmById(c.id).onDiscard?.(run, all, c);
      draw(run);
      break;
    }
    case 'horse': newBoss(run); out.boss = run.boss; break;
    case 'goat':
      run.gone.push(...ids);
      r.hand = r.hand.filter((x) => !ids.includes(x));
      draw(run);
      break;
    case 'monkey': out.zodiac = run.lastZodiac; run.zodiac.push(run.lastZodiac); break;
    case 'rooster':
      while (r.dora.length < ALL_DORA) { r.dora.push(typeOf(r.wall.shift())); r.ura.push(typeOf(r.wall.shift())); }
      break;
    case 'dog': {
      const at = r.wall.findIndex((x) => typeOf(x) === typeOf(ids[0]));
      out.tiles = r.wall.splice(at, 1);
      r.hand.push(...out.tiles);
      r.fresh = out.tiles.slice();
      break;
    }
    case 'pig': run.money += Math.min(PIG_MAX, run.money); break;
  }
  if (id !== 'monkey') run.lastZodiac = id;
  checkStuck(run);
  return out;
}

function openPack(run, kind, back) {
  const choices = [];
  for (let i = 0; i < 3; i++) {
    if (kind === 'charm') { const id = weightedCharm(run, choices); if (id) choices.push(id); }
    else {
      if (kind === 'zodiac') { choices.push(randomZodiac(run, choices)); continue; }
      const pool = scrollPool(run).filter((f) => !choices.includes(f));
      choices.push(pickOne(run, pool));
    }
  }
  run.pack = { kind, choices, back };
  run.phase = 'pack';
}

// Takes one thing from an open pack (charms and zodiac cards need a free slot; scrolls are read at once),
// or none with i = -1.
export function pickFromPack(run, i) {
  if (run.phase !== 'pack') return false;
  const p = run.pack;
  if (i >= 0) {
    const id = p.choices[i];
    if (!id) return false;
    if (p.kind === 'charm') { if (!charmRoom(run)) return false; run.charms.push({ id }); }
    else if (p.kind === 'zodiac') { if (!zodiacRoom(run)) return false; run.zodiac.push(id); }
    else levelUp(run, id);
  }
  run.phase = p.back;
  run.pack = null;
  return true;
}

export function leaveShop(run) {
  if (run.phase !== 'shop') return false;
  run.phase = 'select';
  return true;
}

// Back to the shop from the blinds: it stays as you left it until you play the next blind.
export const canReturnToShop = (run) => run.phase === 'select' && !!run.shop;
export function returnToShop(run) {
  if (!canReturnToShop(run)) return false;
  run.phase = 'shop';
  return true;
}

// ---------------------------------------------------------------- the wall

// How many of each tile type you haven't seen yet: the wall, plus the ura dora indicators while
// they're face down (so they can't be worked out from the counts). `hidden` is how many those are.
export function unseen(run) {
  const r = run.round;
  const left = new Array(34).fill(0);
  for (const id of r.wall) left[typeOf(id)]++;
  const hidden = r.riichi ? 0 : r.ura.length;
  if (hidden) for (const t of r.ura) left[t]++;
  return { left, hidden };
}
