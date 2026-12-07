// The yaku list for the help panel's Yaku tab (js/help.js), with an example hand for the ones
// a hand shape shows. tests/help.test.js scores every example with score.js, so an example
// can't drift from what the table actually pays.
//
// han: the value with a closed hand. open: the value with calls, or null when the yaku needs
// a closed hand. ex: the example as groups of tiles in the usual notation (345s = 3-4-5 of
// bamboo, z = honors 1-7: East, South, West, North, White, Green, Red). win: the tile the hand
// won on (the last of its kind in ex is marked). expect: the name score.js gives it, when that
// isn't `name`. opts: extra scoreWin options for the example (tsumo).

export const YAKU_GROUPS = [
  {
    title: '1 han',
    list: [
      { name: 'Riichi', han: 1, open: null, desc: 'Declare riichi when your closed hand is one tile away from winning. It costs a 1,000-point stick, and it also lets you count ura dora if you win.' },
      { name: 'Ippatsu', han: 1, open: null, desc: 'Win before your next discard after declaring riichi, as long as nobody calls a tile in the meantime.' },
      { name: 'Fully Concealed Hand', han: 1, open: null, desc: 'Win on a tile you drew yourself (tsumo) with a hand you haven’t called any tiles for.' },
      { name: 'Pinfu', han: 1, open: null, desc: 'Four runs and a pair that isn’t worth points, won on a wait that’s open at both ends, like 6-7 waiting on 5 or 8.', ex: '234m 567p 234s 88s 567s', win: '5s' },
      { name: 'Pure Double Sequence', han: 1, open: null, desc: 'The very same run twice, in the same suit.', ex: '345s 345s 123m 789p 66m', win: '6m' },
      { name: 'All Simples', han: 1, open: 1, desc: 'Only number tiles from 2 to 8, with no 1s, no 9s and no honor tiles.', ex: '234m 456p 678s 333s 55p', win: '5p' },
      { name: 'Dragon, Seat Wind or Round Wind', han: 1, open: 1, desc: 'A triplet of any dragon, of your own seat’s wind, or of the round’s wind. Each one counts separately, so a triplet of East while you sit East in the East round is worth 2 han.', ex: '777z 123m 456p 789s 22p', win: '2p', expect: 'Red Dragon' },
      { name: 'Under the Sea or River', han: 1, open: 1, desc: 'Win on the very last tile drawn from the wall, or on the discard that follows it.' },
      { name: 'After a Kan', han: 1, open: 1, desc: 'Win on the replacement tile you draw after declaring a kan.' },
      { name: 'Robbing a Kan', han: 1, open: 1, desc: 'Win by ron on the tile another player adds to their pon to make a kan.' },
    ],
  },
  {
    title: '2 han',
    list: [
      { name: 'Double Riichi', han: 2, open: null, desc: 'Declare riichi on your very first discard, before anyone has called a tile. It replaces the usual 1 han for riichi.' },
      { name: 'Seven Pairs', han: 2, open: null, desc: 'Seven different pairs instead of four sets and a pair. It’s always scored at 25 fu.', ex: '11m 44m 77p 99p 22s 55s 66z', win: '6z' },
      { name: 'Mixed Triple Sequence', han: 2, open: 1, desc: 'The same run in all three suits.', ex: '345m 345p 345s 789m 11p', win: '1p' },
      { name: 'Pure Straight', han: 2, open: 1, desc: '1-2-3, 4-5-6 and 7-8-9, all in one suit.', ex: '123p 456p 789p 234s 55m', win: '5m' },
      { name: 'Half Outside Hand', han: 2, open: 1, desc: 'Every set and the pair include a 1, a 9 or an honor tile.', ex: '123m 789p 999s 333z 11s', win: '1s' },
      { name: 'All Triplets', han: 2, open: 2, desc: 'Four triplets and a pair, with no runs at all.', ex: '222m 555p 888s 77z 444m', win: '4m' },
      { name: 'Three Concealed Triplets', han: 2, open: 2, desc: 'Three triplets you made without calling. A triplet you finish by ron counts as called.', ex: '222m 555p 888s 345s 77z', win: '3s' },
      { name: 'Triple Triplets', han: 2, open: 2, desc: 'A triplet of the same number in all three suits.', ex: '333m 333p 333s 567m 99p', win: '9p' },
      { name: 'Three Kans', han: 2, open: 2, desc: 'Three kans of any kind in your hand.' },
      { name: 'Little Three Dragons', han: 2, open: 2, desc: 'Triplets of two dragons and a pair of the third. The two dragon triplets add 1 han each on top, so the hand is worth at least 4 han.', ex: '555z 666z 77z 234m 678p', win: '8p' },
      { name: 'All Terminals and Honors', han: 2, open: 2, desc: 'Every tile is a 1, a 9 or an honor. It usually comes with All Triplets or Seven Pairs.', ex: '111m 999p 111s 33z 999s', win: '9s' },
    ],
  },
  {
    title: '3 han or more',
    list: [
      { name: 'Half Flush', han: 3, open: 2, desc: 'Tiles from only one suit, plus any honor tiles.', ex: '123p 345p 777p 666z 44z', win: '4z' },
      { name: 'Terminals in All Sets', han: 3, open: 2, desc: 'Every set and the pair include a 1 or a 9, and there are no honor tiles.', ex: '123m 789m 123p 999s 11s', win: '1s' },
      { name: 'Twice Pure Double Sequence', han: 3, open: null, desc: 'Two different runs, each one twice.', ex: '234m 234m 678p 678p 55s', win: '5s' },
      { name: 'Full Flush', han: 6, open: 5, desc: 'Every tile is from the same suit, with no honor tiles.', ex: '123m 345m 666m 789m 22m', win: '2m' },
    ],
  },
  {
    title: 'Yakuman',
    note: 'A yakuman is the biggest win in the game, worth 32,000 points (48,000 for the dealer). Any hand that reaches 13 han from ordinary yaku and dora also counts as a yakuman. The ones marked double are worth twice as much.',
    list: [
      { name: 'Thirteen Orphans', han: 'Yakuman', open: null, desc: 'One of every 1, 9 and honor tile, plus a second copy of any one of them. It’s a double yakuman if you were waiting on all thirteen.', ex: '19m 19p 19s 1234567z 7z', win: '7z' },
      { name: 'Four Concealed Triplets', han: 'Yakuman', open: null, desc: 'Four triplets made without calling. To win it by ron you must be waiting on the pair, and then it’s a double yakuman.', ex: '222m 444p 666s 99s 888m', win: '8m', opts: { tsumo: true } },
      { name: 'Big Three Dragons', han: 'Yakuman', open: 'Yakuman', desc: 'Triplets of all three dragons.', ex: '555z 666z 777z 234m 99p', win: '9p' },
      { name: 'Little Four Winds', han: 'Yakuman', open: 'Yakuman', desc: 'Triplets of three winds and a pair of the fourth.', ex: '111z 222z 333z 44z 567m', win: '7m' },
      { name: 'Big Four Winds', han: 'Double', open: 'Double', desc: 'Triplets of all four winds.', ex: '111z 222z 333z 444z 55m', win: '5m' },
      { name: 'All Honors', han: 'Yakuman', open: 'Yakuman', desc: 'Every tile is a wind or a dragon.', ex: '111z 333z 555z 777z 44z', win: '4z' },
      { name: 'All Green', han: 'Yakuman', open: 'Yakuman', desc: 'Only the green tiles: the 2, 3, 4, 6 and 8 of bamboo and the Green dragon.', ex: '234s 234s 666s 888s 66z', win: '6z' },
      { name: 'All Terminals', han: 'Yakuman', open: 'Yakuman', desc: 'Every tile is a 1 or a 9.', ex: '111m 999m 111p 99s 999p', win: '9p' },
      { name: 'Nine Gates', han: 'Yakuman', open: null, desc: '1-1-1, 2 through 8, and 9-9-9 in one suit, plus any other tile of that suit. It’s a double yakuman if you were waiting on all nine.', ex: '1112345678999m 5m', win: '5m', expect: 'Nine Gates' },
      { name: 'Four Kans', han: 'Yakuman', open: 'Yakuman', desc: 'Four kans of any kind in your hand.' },
      { name: 'Blessing of Heaven or Earth', han: 'Yakuman', open: null, desc: 'The dealer wins on the 14 tiles they were dealt, or another player wins on their very first draw before anyone has called a tile.' },
    ],
  },
];

// '345s' → tile types (0-8 characters, 9-17 dots, 18-26 bamboo, 27-33 honors)
// f: the Hong Kong bonus tiles, 1-4 the flowers and 5-8 the seasons (types 36-43).
export function groupTypes(group) {
  const base = { m: 0, p: 9, s: 18, z: 27, f: 36 }[group.slice(-1)];
  return [...group.slice(0, -1)].map((ch) => base + (+ch || 5) - 1);
}
