// The yaku list for the help panel's Yaku tab (js/help.js), with an example hand for the ones
// a hand shape shows. tests/help.test.js scores every example with score.js, so an example
// can't drift from what the table actually pays.
//
// han: the value with a closed hand. open: the value with calls, or null when the yaku needs
// a closed hand. ex: the example as groups of tiles in the usual notation (345s = 3-4-5 of
// bamboo, z = honors 1-7: East, South, West, North, White, Green, Red). win: the tile the hand
// won on (the last of its kind in ex is marked). expect: the name score.js gives it, when that
// isn't `id`. opts: extra scoreWin options for the example (tsumo).
// id: the yaku's name in score.js, which also finds its name and description in text/yaku.md.
// A few entries stand for several yaku and have ids of their own.

import { txt } from './text.js';
import { yakuKey, yakuName } from './yaku-names.js';

export const YAKU_GROUPS = [
  {
    title: txt('yaku.g1'),
    list: [
      { id: 'Riichi', han: 1, open: null,  },
      { id: 'Ippatsu', han: 1, open: null,  },
      { id: 'Fully Concealed Hand', han: 1, open: null,  },
      { id: 'Pinfu', han: 1, open: null, ex: '234m 567p 234s 88s 567s', win: '5s' },
      { id: 'Pure Double Sequence', han: 1, open: null, ex: '345s 345s 123m 789p 66m', win: '6m' },
      { id: 'All Simples', han: 1, open: 1, ex: '234m 456p 678s 333s 55p', win: '5p' },
      { id: 'Dragon, Seat Wind or Round Wind', han: 1, open: 1, ex: '777z 123m 456p 789s 22p', win: '2p', expect: 'Red Dragon' },
      { id: 'Under the Sea or River', han: 1, open: 1,  },
      { id: 'After a Kan', han: 1, open: 1,  },
      { id: 'Robbing a Kan', han: 1, open: 1,  },
    ],
  },
  {
    title: txt('yaku.g2'),
    list: [
      { id: 'Double Riichi', han: 2, open: null,  },
      { id: 'Seven Pairs', han: 2, open: null, ex: '11m 44m 77p 99p 22s 55s 66z', win: '6z' },
      { id: 'Mixed Triple Sequence', han: 2, open: 1, ex: '345m 345p 345s 789m 11p', win: '1p' },
      { id: 'Pure Straight', han: 2, open: 1, ex: '123p 456p 789p 234s 55m', win: '5m' },
      { id: 'Half Outside Hand', han: 2, open: 1, ex: '123m 789p 999s 333z 11s', win: '1s' },
      { id: 'All Triplets', han: 2, open: 2, ex: '222m 555p 888s 77z 444m', win: '4m' },
      { id: 'Three Concealed Triplets', han: 2, open: 2, ex: '222m 555p 888s 345s 77z', win: '3s' },
      { id: 'Triple Triplets', han: 2, open: 2, ex: '333m 333p 333s 567m 99p', win: '9p' },
      { id: 'Three Kans', han: 2, open: 2,  },
      { id: 'Little Three Dragons', han: 2, open: 2, ex: '555z 666z 77z 234m 678p', win: '8p' },
      { id: 'All Terminals and Honors', han: 2, open: 2, ex: '111m 999p 111s 33z 999s', win: '9s' },
    ],
  },
  {
    title: txt('yaku.g3'),
    list: [
      { id: 'Half Flush', han: 3, open: 2, ex: '123p 345p 777p 666z 44z', win: '4z' },
      { id: 'Terminals in All Sets', han: 3, open: 2, ex: '123m 789m 123p 999s 11s', win: '1s' },
      { id: 'Twice Pure Double Sequence', han: 3, open: null, ex: '234m 234m 678p 678p 55s', win: '5s' },
      { id: 'Full Flush', han: 6, open: 5, ex: '123m 345m 666m 789m 22m', win: '2m' },
    ],
  },
  {
    title: txt('yaku.g4'),
    note: txt('yaku.g4.note'),
    list: [
      { id: 'Thirteen Orphans', han: 'Yakuman', open: null, ex: '19m 19p 19s 1234567z 7z', win: '7z' },
      { id: 'Four Concealed Triplets', han: 'Yakuman', open: null, ex: '222m 444p 666s 99s 888m', win: '8m', opts: { tsumo: true } },
      { id: 'Big Three Dragons', han: 'Yakuman', open: 'Yakuman', ex: '555z 666z 777z 234m 99p', win: '9p' },
      { id: 'Little Four Winds', han: 'Yakuman', open: 'Yakuman', ex: '111z 222z 333z 44z 567m', win: '7m' },
      { id: 'Big Four Winds', han: 'Double', open: 'Double', ex: '111z 222z 333z 444z 55m', win: '5m' },
      { id: 'All Honors', han: 'Yakuman', open: 'Yakuman', ex: '111z 333z 555z 777z 44z', win: '4z' },
      { id: 'All Green', han: 'Yakuman', open: 'Yakuman', ex: '234s 234s 666s 888s 66z', win: '6z' },
      { id: 'All Terminals', han: 'Yakuman', open: 'Yakuman', ex: '111m 999m 111p 99s 999p', win: '9p' },
      { id: 'Nine Gates', han: 'Yakuman', open: null, ex: '1112345678999m 5m', win: '5m', expect: 'Nine Gates' },
      { id: 'Four Kans', han: 'Yakuman', open: 'Yakuman',  },
      { id: 'Blessing of Heaven or Earth', han: 'Yakuman', open: null,  },
    ],
  },
];

for (const g of YAKU_GROUPS) {
  for (const y of g.list) {
    y.name = yakuName(y.id);
    y.desc = txt(`yaku.${yakuKey(y.id)}.desc`);
  }
}

// '345s' → tile types (0-8 characters, 9-17 dots, 18-26 bamboo, 27-33 honors)
// f: the Hong Kong bonus tiles, 1-4 the flowers and 5-8 the seasons (types 36-43).
export function groupTypes(group) {
  const base = { m: 0, p: 9, s: 18, z: 27, f: 36 }[group.slice(-1)];
  return [...group.slice(0, -1)].map((ch) => base + (+ch || 5) - 1);
}
