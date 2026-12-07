// The faan list for the help panel's Faan tab in Hong Kong games (js/help.js), with an example
// hand for the ones a hand shape shows. tests/chinese.test.js scores every example with
// js/chinese/score.js, so an example can't drift from what the table pays.
//
// key: the item's key in score.js (its name and Chinese name come from there). ex: the example
// as groups of tiles in the usual notation (z = honors 1-7: East, South, West, North, White,
// Green, Red; f = bonus tiles 1-8). win: the tile it won on. The examples are scored for the
// South seat in the East round. opts: extra scoreHand options (selfDrawn, flowers as f groups).

export const FAAN_GROUPS = [
  {
    title: '1 faan',
    list: [
      { key: 'selfDrawn', desc: 'Win on a tile you drew yourself.' },
      { key: 'concealed', desc: 'Win without calling any tiles from other players. A kong you declare from your own hand keeps your hand concealed.' },
      { key: 'noFlowers', desc: 'Win without having drawn a single flower or season.' },
      { key: 'seatFlower', desc: 'Each flower or season with your seat’s number on it: 1 for East, 2 for South, 3 for West and 4 for North. You can have two of these, one flower and one season.', ex: '234m 567p 234s 88s 567s', win: '5s', flowers: '26f', show: '2f 6f' },
      { key: 'dragon', desc: 'A pung or kong of any dragon. Each one counts separately.', ex: '777z 123m 456p 789s 22p', win: '2p' },
      { key: 'seatWind', desc: 'A pung or kong of your own seat’s wind.', ex: '222z 123m 456p 789s 22p', win: '2p' },
      { key: 'roundWind', desc: 'A pung or kong of the round’s wind. If your seat wind is also the round wind, the pung counts for both.', ex: '111z 123m 456p 789s 22p', win: '2p' },
      { key: 'allChows', desc: 'Four chows and a pair.', ex: '234m 567p 234s 88s 567s', win: '5s' },
      { key: 'mixedTerminals', desc: 'Every tile is a 1, a 9 or an honor, with at least one of each kind. It always comes with All Pungs.', ex: '111m 999p 111s 555z 99s', win: '1s' },
      { key: 'lastTile', desc: 'Win on the very last tile of the wall, drawn yourself. Winning on the last discard counts the same, and is called Last Discard (河底撈魚).' },
      { key: 'replacement', desc: 'Win on the tile you draw to replace a flower or a kong.' },
      { key: 'robbing', desc: 'Win on the tile another player adds to their pung to make a kong.' },
    ],
  },
  {
    title: '2 faan',
    list: [
      { key: 'flowerSet', desc: 'All four flowers: plum, orchid, chrysanthemum and bamboo. All four seasons count the same, as Full Set of Seasons.' },
    ],
  },
  {
    title: '3 faan',
    list: [
      { key: 'allPungs', desc: 'Four pungs or kongs and a pair, with no chows.', ex: '222m 777p 333s 666s 99p', win: '6s' },
      { key: 'halfFlush', desc: 'Tiles from just one suit, plus honors.', ex: '123m 456m 777m 666z 11z', win: '1z' },
    ],
  },
  {
    title: 'More than 3 faan',
    list: [
      { key: 'smallDragons', desc: 'Pungs of two dragons and a pair of the third. It counts in place of the two dragon pungs.', ex: '555z 666z 77z 123m 456p', win: '6p' },
      { key: 'smallWinds', desc: 'Pungs of three winds and a pair of the fourth. It counts in place of any seat or round wind pung.', ex: '111z 222z 333z 44z 345m', win: '5m' },
      { key: 'fullFlush', desc: 'Every tile from one suit, with no honors.', ex: '123p 345p 567p 789p 99p', win: '9p' },
      { key: 'bigDragons', desc: 'Pungs or kongs of all three dragons. It counts in place of the dragon pungs.', ex: '555z 666z 777z 234s 88m', win: '8m' },
    ],
  },
  {
    title: 'Limit hands',
    note: 'A limit hand is worth the most a hand can score, 10 faan, whatever else it holds.',
    list: [
      { key: 'thirteenOrphans', desc: 'One of every 1, 9, wind and dragon, plus a second copy of any of them.', ex: '19m 19p 19s 1234567z 1m', win: '1m' },
      { key: 'nineGates', desc: 'In one suit with no calls: 1-1-1, 2 to 8, 9-9-9, plus any tile of that suit.', ex: '111s 2345678s 999s 5s', win: '5s' },
      { key: 'allHonors', desc: 'Only winds and dragons.', ex: '111z 222z 555z 777z 33z', win: '3z' },
      { key: 'allTerminals', desc: 'Only 1s and 9s.', ex: '111m 999m 111p 999s 11s', win: '1s' },
      { key: 'fourConcealed', desc: 'Four pungs you made yourself, without calling. If a discard completes one, it doesn’t count, so you need to win on the pair or draw the tile yourself.', ex: '222m 444p 666s 888s 33z', win: '3z' },
      { key: 'fourKongs', desc: 'Four kongs, made any way.' },
      { key: 'bigWinds', desc: 'Pungs or kongs of all four winds.', ex: '111z 222z 333z 444z 55m', win: '5m' },
      { key: 'heavenly', desc: 'The dealer wins on the tiles dealt, before discarding anything.' },
      { key: 'earthly', desc: 'Win on your very first draw, before anyone has called a tile.' },
      { key: 'eightFlowers', desc: 'Collect all eight flowers and seasons, and win.' },
    ],
  },
];
