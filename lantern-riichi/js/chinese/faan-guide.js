// The faan list for the help panel's Faan tab in Hong Kong games (js/help.js), with an example
// hand for the ones a hand shape shows. tests/chinese.test.js scores every example with
// js/chinese/score.js, so an example can't drift from what the table pays.
//
// key: the item's key in score.js (its name and Chinese name come from there). ex: the example
// as groups of tiles in the usual notation (z = honors 1-7: East, South, West, North, White,
// Green, Red; f = bonus tiles 1-8). win: the tile it won on. The examples are scored for the
// South seat in the East round. opts: extra scoreHand options (selfDrawn, flowers as f groups).

import { txt } from '../text.js';

export const FAAN_GROUPS = [
  {
    title: txt('faan.g1'),
    list: [
      { key: 'selfDrawn' },
      { key: 'concealed' },
      { key: 'noFlowers' },
      { key: 'seatFlower', ex: '234m 567p 234s 88s 567s', win: '5s', flowers: '26f', show: '2f 6f' },
      { key: 'dragon', ex: '777z 123m 456p 789s 22p', win: '2p' },
      { key: 'seatWind', ex: '222z 123m 456p 789s 22p', win: '2p' },
      { key: 'roundWind', ex: '111z 123m 456p 789s 22p', win: '2p' },
      { key: 'allChows', ex: '234m 567p 234s 88s 567s', win: '5s' },
      { key: 'mixedTerminals', ex: '111m 999p 111s 555z 99s', win: '1s' },
      { key: 'lastTile' },
      { key: 'replacement' },
      { key: 'robbing' },
    ],
  },
  {
    title: txt('faan.g2'),
    list: [
      { key: 'flowerSet' },
    ],
  },
  {
    title: txt('faan.g3'),
    list: [
      { key: 'allPungs', ex: '222m 777p 333s 666s 99p', win: '6s' },
      { key: 'halfFlush', ex: '123m 456m 777m 666z 11z', win: '1z' },
    ],
  },
  {
    title: txt('faan.g4'),
    list: [
      { key: 'smallDragons', ex: '555z 666z 77z 123m 456p', win: '6p' },
      { key: 'smallWinds', ex: '111z 222z 333z 44z 345m', win: '5m' },
      { key: 'fullFlush', ex: '123p 345p 567p 789p 99p', win: '9p' },
      { key: 'bigDragons', ex: '555z 666z 777z 234s 88m', win: '8m' },
    ],
  },
  {
    title: txt('faan.g5'),
    note: txt('faan.g5.note'),
    list: [
      { key: 'thirteenOrphans', ex: '19m 19p 19s 1234567z 1m', win: '1m' },
      { key: 'nineGates', ex: '111s 2345678s 999s 5s', win: '5s' },
      { key: 'allHonors', ex: '111z 222z 555z 777z 33z', win: '3z' },
      { key: 'allTerminals', ex: '111m 999m 111p 999s 11s', win: '1s' },
      { key: 'fourConcealed', ex: '222m 444p 666s 888s 33z', win: '3z' },
      { key: 'fourKongs' },
      { key: 'bigWinds', ex: '111z 222z 333z 444z 55m', win: '5m' },
      { key: 'heavenly' },
      { key: 'earthly' },
      { key: 'eightFlowers' },
    ],
  },
];

// each item's description, from text/faan.md
for (const g of FAAN_GROUPS) for (const y of g.list) y.desc = txt(`faan.${y.key}.desc`);
