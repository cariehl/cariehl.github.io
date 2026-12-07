// Hong Kong mahjong tiles: 144 of them. Ids 0..135 are the usual suited tiles, winds and
// dragons (type = id >> 2, as in ../tiles.js; there are no red fives here). Ids 152..159
// are the eight bonus tiles, one of each: 152-155 the flowers (plum, orchid, chrysanthemum,
// bamboo) and 156-159 the seasons (spring, summer, autumn, winter). Their types are 36..43.
// (American flowers and jokers use ids 136..151, so a tile id alone says what it is.)
//
// Each bonus tile carries a number from 1 to 4, which belongs to a seat: 1 East, 2 South,
// 3 West, 4 North.

import { tileLongName, tileName } from '../tiles.js';

export const BONUS_IDS = [152, 153, 154, 155, 156, 157, 158, 159];
export const TILE_IDS = Array.from({ length: 136 }, (_, i) => i).concat(BONUS_IDS);
export const TILE_COUNT = TILE_IDS.length; // 144

export const isBonus = (id) => id >= 152;
export const cnType = (id) => (id >= 152 ? 36 + (id - 152) : id >> 2);
export const isBonusType = (t) => t >= 36 && t <= 43;
// 0 for flowers, 1 for seasons
export const bonusSet = (t) => (t - 36) >> 2;
// the seat wind (0 East .. 3 North) a bonus tile belongs to
export const bonusSeat = (t) => (t - 36) & 3;

export const BONUS_NAMES = ['Plum', 'Orchid', 'Chrysanthemum', 'Bamboo', 'Spring', 'Summer', 'Autumn', 'Winter'];
export const BONUS_CHARS = ['梅', '蘭', '菊', '竹', '春', '夏', '秋', '冬'];

export function cnTileLongName(t) {
  if (isBonusType(t)) return `${BONUS_NAMES[t - 36]} (${bonusSet(t) ? 'season' : 'flower'} ${bonusSeat(t) + 1})`;
  return tileLongName(t);
}
export function cnTileName(t) {
  if (isBonusType(t)) return `${bonusSet(t) ? 'S' : 'F'}${bonusSeat(t) + 1}`;
  return tileName(t);
}

// Bonus tiles first, then by type.
export function cnSort(ids) {
  return ids.slice().sort((a, b) => a - b);
}
