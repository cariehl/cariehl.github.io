// The roguelite's pieces: yaku families (levelled up by scrolls), charms, zodiac cards, vouchers,
// boss blinds, skip tags, and the numbers a run is built on. No DOM. Their names and descriptions are in
// text/rogue.md (rogue.charm.<id>.name and .text, and so on).
//
// Each charm can have:
//   tile(ctx, t)   once for every scored tile, in hand order: returns { chips, mult, xmult } or nothing
//   again(ctx, t)  how many extra times a scored tile counts (each time runs the tile hooks again)
//   hand(ctx)      once after the tiles: returns { chips, mult, xmult } or nothing
//   grow(ctx, c)   before the hand is scored, to change the charm's own count (c.n)
//   mods           passive changes to the run: handSize, hands, discards, swap, dora, slots
//   money(run, c)  coins it pays at the end of a won round
//   onDiscard(run, ids, c), onScroll(run, c), burn (a 1 in `burn` chance to break at round end)
//   allSeats       every wind counts as your seat wind
//   ippatsu        a riichi hand always gets Ippatsu
//   mode           'sets' or 'single': only offered in that discard mode
// ctx is described in js/rogue/score.js.

import { isDragon, isHonor, isTerminal, isWind, numOf, suitOf } from '../tiles.js';

// Single discard mode trades each discard of up to `swap` tiles for this many one-tile discards.
export const SINGLE = 5;
export const BASE = { discards: 4, handSize: 20, swap: 5, slots: 5, consumables: 2, dora: 1, money: 4, interestCap: 5, reroll: 5 };
export const ANTES = 8;
// the first blind's target in each ante; the small blind needs this, the big blind 1.5×, the boss 2×
export const ANTE_BASE = [240, 640, 1400, 3200, 6400, 12000, 20000, 32000];
export const BLIND_MULT = [1, 1.5, 2];
export const BLIND_REWARD = [3, 4, 5];
// extra money for beating a target by 1, 2 or 4 times over; only the best one reached pays
export const BONUSES = [{ over: 1, money: 2 }, { over: 2, money: 4 }, { over: 4, money: 6 }];

// a scored tile's chips: more toward the ends (1 and 9 give 9, 2 and 8 give 8, down to 5 for a 5),
// or 10 for winds and dragons
export const tileChips = (t) => (isHonor(t) ? 10 : Math.max(numOf(t), 10 - numOf(t)));

// Yaku families: each scroll levels one up. Above level 1, every yaku of the family in a played
// hand adds `chips` and `mult` again for each extra level.
export const FAMILIES = [
  { id: 'tsumo', chips: 10, mult: 1, yaku: ['Fully Concealed Hand'] },
  { id: 'pinfu', chips: 15, mult: 1, yaku: ['Pinfu'] },
  { id: 'tanyao', chips: 15, mult: 1, yaku: ['All Simples'] },
  { id: 'peiko', chips: 20, mult: 1, yaku: ['Pure Double Sequence', 'Twice Pure Double Sequence'] },
  { id: 'yakuhai', chips: 15, mult: 1, yaku: ['White Dragon', 'Green Dragon', 'Red Dragon', 'Seat Wind', 'Round Wind'] },
  { id: 'chiitoi', chips: 20, mult: 2, yaku: ['Seven Pairs'] },
  { id: 'sanshoku', chips: 25, mult: 2, yaku: ['Mixed Triple Sequence', 'Triple Triplets'] },
  { id: 'ittsu', chips: 25, mult: 2, yaku: ['Pure Straight'] },
  { id: 'toitoi', chips: 25, mult: 2, yaku: ['All Triplets', 'Three Concealed Triplets', 'Three Kans'] },
  { id: 'chanta', chips: 25, mult: 2, yaku: ['Half Outside Hand', 'Terminals in All Sets', 'All Terminals and Honors'] },
  { id: 'honitsu', chips: 30, mult: 2, yaku: ['Half Flush'] },
  { id: 'chinitsu', chips: 35, mult: 3, yaku: ['Full Flush'] },
  { id: 'shousangen', chips: 30, mult: 2, yaku: ['Little Three Dragons'] },
  { id: 'riichi', chips: 15, mult: 1, yaku: ['Riichi', 'Double Riichi', 'Ippatsu'] },
  { id: 'dora', chips: 10, mult: 1, yaku: ['Dora', 'Red Five', 'Ura Dora'] },
  { id: 'yakuman', chips: 50, mult: 5, yaku: [] },
];
const FAMILY_OF = new Map(FAMILIES.flatMap((f) => f.yaku.map((y) => [y, f.id])));
export const familyOf = (yakuName, yakuman) => (yakuman ? 'yakuman' : FAMILY_OF.get(yakuName) || 'tsumo');
// families a scroll can level
export const SCROLLS = FAMILIES.map((f) => f.id);

const has = (ctx, ...names) => names.some((n) => ctx.names.has(n));
const count = (tiles, f) => tiles.filter(f).length;

// Zodiac cards: held in their own slots and used once. `when` is 'round' for the ones that only
// work during a round. `pick` is the fewest and most tiles of your hand to pick first. `draws`
// marks the ones that can get you out of a hand with no moves left. What each one does is in
// useZodiac (js/rogue/run.js).
export const ZODIAC = [
  { id: 'rat' },
  { id: 'ox', when: 'round', draws: true },
  { id: 'tiger', when: 'round' },
  { id: 'rabbit', when: 'round', draws: true },
  { id: 'dragon', when: 'round', pick: [1, 1] },
  { id: 'snake', when: 'round', draws: true },
  { id: 'horse' },
  { id: 'goat', when: 'round', pick: [1, 3], draws: true },
  { id: 'monkey' },
  { id: 'rooster', when: 'round' },
  { id: 'dog', when: 'round', pick: [1, 1], draws: true },
  { id: 'pig' },
];
export const zodiacById = (id) => ZODIAC.find((z) => z.id === id);
export const ZODIAC_COST = 3;
export const RABBIT_TILES = 2;
export const TIGER_CUT = 0.2;
export const PIG_MAX = 10;
// The Rooster turns up every dora indicator, as many as a riichi table can ever show
export const ALL_DORA = 5;

// A round scores one hand of 14 tiles or more, usually around 130 chips and 4 to 6 mult before
// charms, so a flat chips charm needs about 100 chips to match a common mult charm.
export const CHARMS = [
  // ---- common
  { id: 'lucky-cat', rarity: 0, cost: 4, hand: () => ({ mult: 4 }) },
  { id: 'abacus', rarity: 0, cost: 4, hand: () => ({ chips: 100 }) },
  { id: 'bamboo', rarity: 0, cost: 5, tile: (ctx, t) => (t < 27 && suitOf(t) === 2 ? { mult: 1 } : null) },
  { id: 'circles', rarity: 0, cost: 5, tile: (ctx, t) => (t < 27 && suitOf(t) === 1 ? { mult: 1 } : null) },
  { id: 'characters', rarity: 0, cost: 5, tile: (ctx, t) => (t < 27 && suitOf(t) === 0 ? { mult: 1 } : null) },
  { id: 'vane', rarity: 0, cost: 5, tile: (ctx, t) => (isWind(t) ? { chips: 40 } : null) },
  { id: 'pearl', rarity: 0, cost: 5, tile: (ctx, t) => (isDragon(t) ? { mult: 2 } : null) },
  { id: 'gate', rarity: 0, cost: 4, tile: (ctx, t) => (isTerminal(t) ? { chips: 25 } : null) },
  { id: 'odd', rarity: 0, cost: 4, tile: (ctx, t) => (t < 27 && numOf(t) % 2 === 1 ? { chips: 15 } : null) },
  { id: 'even', rarity: 0, cost: 4, tile: (ctx, t) => (t < 27 && numOf(t) % 2 === 0 ? { mult: 1 } : null) },
  { id: 'rice', rarity: 0, cost: 5, hand: (ctx) => (has(ctx, 'All Simples') ? { mult: 8 } : null) },
  { id: 'calm', rarity: 0, cost: 5, hand: (ctx) => (has(ctx, 'Pinfu') ? { mult: 8 } : null) },
  { id: 'twins', rarity: 0, cost: 5, hand: (ctx) => (has(ctx, 'Seven Pairs') ? { mult: 15 } : null) },
  { id: 'stone', rarity: 0, cost: 5, hand: (ctx) => (ctx.trips > 0 ? { chips: 120 } : null) },
  { id: 'ladder', rarity: 0, cost: 4, hand: (ctx) => (ctx.seqs > 0 ? { chips: 30 * ctx.seqs } : null) },
  { id: 'purse', rarity: 0, cost: 5, money: () => 3 },
  { id: 'hermit', rarity: 0, cost: 5, hand: (ctx) => (ctx.discards === 0 ? { mult: 15 } : null) },
  { id: 'flags', rarity: 0, cost: 5, hand: (ctx) => (ctx.discards > 0 ? { chips: (ctx.single ? 40 / SINGLE : 40) * ctx.discards } : null) },
  { id: 'paper', rarity: 0, cost: 5, hand: () => ({ mult: 15 }), burn: 6 },
  // ---- uncommon
  { id: 'gold-leaf', rarity: 1, cost: 6, tile: (ctx, t, id) => (ctx.isDora(t, id) ? { mult: 3 } : null) },
  { id: 'stick', rarity: 1, cost: 7, ippatsu: true },
  { id: 'indicator', rarity: 1, cost: 6, mods: { dora: 1 } },
  { id: 'pockets', rarity: 1, cost: 6, mods: { handSize: 1 } },
  { id: 'sweep', rarity: 1, cost: 6, mods: { swap: 2 }, mode: 'sets' },
  // single discard mode's stand-in for Wide Sweep: discarding builds mult
  { id: 'bucket', rarity: 1, cost: 6, mode: 'single', onDiscard: (run, ids, c) => { c.t = (c.t || 0) + ids.length; c.n = Math.floor(c.t / SINGLE); }, hand: (ctx, c) => (c.n ? { mult: c.n } : null) },
  { id: 'extra-wall', rarity: 1, cost: 6, mods: { discards: 1 } },
  { id: 'tide', rarity: 1, cost: 6, onDiscard: (run, ids, c) => { c.n = (c.n || 0) + 5 * ids.length; }, hand: (ctx, c) => (c.n ? { chips: c.n } : null) },
  { id: 'chain', rarity: 1, cost: 7, grow: (ctx, c) => { if (ctx.win) c.n = (c.n || 0) + 2; }, hand: (ctx, c) => (c.n ? { mult: c.n } : null) },
  { id: 'scholar', rarity: 1, cost: 6, hand: (ctx) => (ctx.yakuCount ? { mult: 3 * ctx.yakuCount } : null) },
  { id: 'thread', rarity: 1, cost: 7, hand: (ctx) => (has(ctx, 'Half Flush', 'Full Flush') ? { xmult: 2 } : null) },
  { id: 'bell', rarity: 1, cost: 6, again: (ctx, t) => (isHonor(t) ? 2 : 0) },
  { id: 'closed-door', rarity: 1, cost: 6, hand: (ctx) => (ctx.win && !ctx.open ? { xmult: 2 } : null) },
  { id: 'open-road', rarity: 1, cost: 6, hand: (ctx) => (ctx.open ? { mult: 12 } : null) },
  { id: 'fu', rarity: 1, cost: 6, hand: (ctx) => (ctx.fu ? { chips: 3 * ctx.fu } : null) },
  { id: 'compass', rarity: 1, cost: 6, allSeats: true },
  { id: 'lender', rarity: 1, cost: 5, hand: (ctx) => (ctx.money >= 5 ? { mult: 2 * Math.floor(ctx.money / 5) } : null) },
  { id: 'seasons', rarity: 1, cost: 6, hand: (ctx) => ([0, 1, 2].every((s) => ctx.tiles.some((t) => t < 27 && suitOf(t) === s)) && ctx.tiles.some(isHonor) ? { xmult: 3 } : null) },
  { id: 'stargazer', rarity: 1, cost: 6, onScroll: (run, c) => { c.n = (c.n || 0) + 1; }, hand: (ctx, c) => (c.n ? { xmult: 1 + c.n / 10 } : null) },
  // ---- rare
  { id: 'golden', rarity: 2, cost: 8, hand: (ctx) => (ctx.han >= 5 ? { xmult: 3 } : null) },
  { id: 'kirin', rarity: 2, cost: 8, hand: (ctx) => (ctx.yakuCount >= 3 ? { xmult: 2 } : null) },
  { id: 'mirror', rarity: 2, cost: 10, mirror: true },
  { id: 'crane', rarity: 2, cost: 9, tile: (ctx, t) => (isTerminal(t) || isHonor(t) ? { xmult: 1.2 } : null) },
];
export const charmById = (id) => CHARMS.find((c) => c.id === id);
// the picture on each card
export const ICONS = {
  'lucky-cat': '🐱', abacus: '🧮', bamboo: '🎋', circles: '🌕', characters: '🖌️', vane: '🌬️', pearl: '🔮', gate: '⛩️',
  odd: '🎲', even: '⚖️', rice: '🍚', calm: '🍵', twins: '🎎', stone: '🪨', ladder: '🪜', purse: '👛', hermit: '🏔️',
  flags: '🎏', paper: '🏮', 'gold-leaf': '✨', stick: '🥢', indicator: '🔦', pockets: '👘', sweep: '🪭', 'extra-wall': '🧱',
  tide: '🌊', bucket: '🪣', chain: '⛓️', scholar: '🎓', thread: '🧵', bell: '🔔', 'closed-door': '🚪', 'open-road': '🛤️', fu: '🀄', compass: '🌪️',
  lender: '💰', seasons: '🍂', stargazer: '🔭', golden: '🐲', kirin: '🦄', mirror: '🪞', crane: '🦢',
  broom: '🧹', tray: '🗄️', shelf: '🪑', haggler: '🏷️', reshuffle: '🔄', savings: '🏦', case: '🧭', lamp: '💡',
  coin: '🪙', 'charm-pack': '🎁', 'scroll-pack': '📜', coupon: '🎟️', charm: '🎁', scroll: '📜',
  zodiac: '🎴', 'zodiac-pack': '🎴',
  rat: '🐀', ox: '🐂', tiger: '🐅', rabbit: '🐇', dragon: '🐉', snake: '🐍', horse: '🐎', goat: '🐐', monkey: '🐒', rooster: '🐓', dog: '🐕', pig: '🐖',
};
export const RARITY_WEIGHTS = [70, 25, 5];

export const VOUCHERS = [
  { id: 'broom', mods: { discards: 1 } },
  { id: 'tray', mods: { handSize: 1 } },
  { id: 'shelf', mods: { slots: 1 } },
  { id: 'haggler', discount: 0.25 },
  { id: 'reshuffle', rerollOff: 2 },
  { id: 'savings', interestCap: 10 },
  { id: 'case', mods: { consumables: 1 }, gives: 'zodiac' },
  { id: 'lamp', mods: { dora: 1 } },
];
export const VOUCHER_COST = 10;
export const voucherById = (id) => VOUCHERS.find((v) => v.id === id);

// Boss blinds. `target` replaces the boss's 2× when it has one; forcedRiichi starts the round in riichi.
export const BOSSES = [
  { id: 'wall', target: 4, minAnte: 2 },
  { id: 'hush', honorChips: 0 },
  { id: 'drought', mods: { discards: -2 }, minAnte: 2 },
  { id: 'gate', forcedRiichi: true, minAnte: 2 },
  { id: 'fog', noDora: true },
  { id: 'flint', halveBase: true },
  { id: 'river', deadSuit: true },
  { id: 'pinch', mods: { handSize: -2 }, minAnte: 2 },
  { id: 'hook', hook: 2 },
  { id: 'tax', discardFee: 1 },
];
export const bossById = (id) => BOSSES.find((b) => b.id === id);

// Skipping a small or big blind earns one of these.
export const TAGS = ['coin', 'charm-pack', 'scroll-pack', 'zodiac-pack', 'coupon'];

export const PACKS = [
  { id: 'charm', cost: 4, choices: 3 },
  { id: 'scroll', cost: 4, choices: 3 },
  { id: 'zodiac', cost: 4, choices: 3 },
];
export const SCROLL_COST = 3;
