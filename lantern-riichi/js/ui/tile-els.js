// Tiles and melds as page elements, and rows of them for result sheets and history.

import { amTileLongName, amTileName, amType } from '../american/tiles.js';
import { BONUS_NAMES, cnTileLongName, cnTileName, cnType } from '../chinese/tiles.js';
import { faceUrl } from '../tileart.js';
import { isRed, tileLongName, tileName, typeOf } from '../tiles.js';
import { el } from './dom.js';
import { txt } from '../text.js';

// Dora tile types of the hand on the table, for the gold shading. Hands from another game (history,
// replays) pass their own set as tileEl's `dora` instead.
let doraTypes = new Set();
export function setDoraTypes(s) { doraTypes = s; }

// Tiles a roguelite run has turned red (ids). They're drawn like red fives, with a red corner so
// tiles that have no red version of their own (like the red dragon) show it too.
let extraReds = new Set();
export function setExtraReds(ids) { extraReds = new Set(ids); }

// Hong Kong tiles have no red fives: while a Hong Kong game (or its history) is on screen,
// tiles draw every five plain. `cn` asks for that on one tile.
let cnTiles = false;
export function setCnTiles(on) { cnTiles = !!on; }

// Ids 136-151 are American flowers and jokers, 152-159 Hong Kong flowers and seasons;
// `am` also turns off red fives and dora shading. `dora`: true shades by the hand on the table,
// a Set of tile types shades those, false shades nothing.
export const tType = (id) => (id >= 152 ? cnType(id) : id >= 136 ? amType(id) : typeOf(id));
export function tileEl(id, { back = false, side = false, cls = '', dora = true, red: showRed = true, am = false, cn = false } = {}) {
  const face = !back && id !== null && id !== undefined;
  const made = face && showRed && !am && !cn && !cnTiles && extraReds.has(id);
  const red = made || (face && showRed && !am && !cn && !cnTiles && isRed(id));
  const isDora = face && !am && dora && (dora === true ? doraTypes : dora).has(typeOf(id));
  const e = el('div', 'tile' + (back ? ' back' : '') + (side ? ' side' : '') + (red ? ' red' : '') + (made ? ' made-red' : '') + (isDora ? ' dora' : '') + (cls ? ' ' + cls : ''));
  if (face) {
    const t = tType(id);
    const f = el('i');
    // American flowers (ids 136-143) each show one of the eight flower and season paintings
    const v = t === 34 ? id - 136 : 0;
    f.style.backgroundImage = faceUrl(t, red, undefined, v);
    e.appendChild(f);
    e.dataset.id = id;
    e.title = am ? (t === 34 ? txt('tiles.am.flowerTitle', { name: amTileLongName(t), painting: BONUS_NAMES[v].toLowerCase() }) : amTileLongName(t)) : t >= 36 ? cnTileLongName(t) : red ? txt('tiles.redTitle', { name: tileLongName(t) }) : tileLongName(t);
    const sfx = am ? [txt('tiles.am.sfx.c'), txt('tiles.am.sfx.d'), txt('tiles.am.sfx.b')] : [txt('tiles.short.m'), txt('tiles.short.p'), txt('tiles.short.s')];
    const lbl = el('b', 'lbl s' + (t < 27 ? Math.floor(t / 9) : 3), t < 27 ? `${t % 9 + 1}<i class="sfx">${sfx[Math.floor(t / 9)]}</i>` : am ? amTileName(t) : t >= 36 ? cnTileName(t) : tileName(t));
    e.appendChild(lbl);
  }
  return e;
}
// types 36-43 are the Hong Kong flowers and seasons, ids 152-159
export const typeTile = (t, opts) => tileEl(t >= 36 ? t + 116 : t * 4 + 1, opts);

// rel: 0 = taken from me (closed), 1 = from the player to the right, 2 = across, 3 = left
// dora: as in tileEl
export function meldEl(m, { dora = true } = {}) {
  const box = el('div', 'meld');
  const tiles = m.tiles.slice().sort((a, b) => a - b);
  if (m.kind === 'ankan') {
    tiles.forEach((id, i) => box.appendChild(tileEl(id, { back: i === 0 || i === 3, dora })));
    return box;
  }
  let rest = tiles.filter((id) => id !== m.called && id !== m.added);
  const called = m.called ?? tiles[0];
  const sidePos = m.rel === 3 ? 0 : m.rel === 2 ? 1 : 2; // left, middle, right
  const order = rest.slice();
  if (m.kind === 'minkan') order.splice(m.rel === 2 ? 1 : sidePos === 2 ? 3 : 0, 0, called);
  else order.splice(Math.min(sidePos, order.length), 0, called);
  for (const id of order) {
    if (id === called) {
      if (m.kind === 'kakan') {
        const st = el('div', 'stack');
        st.appendChild(tileEl(m.added, { side: true, dora }));
        st.appendChild(tileEl(called, { side: true, dora }));
        box.appendChild(st);
      } else box.appendChild(tileEl(id, { side: true, dora }));
    } else box.appendChild(tileEl(id, { dora }));
  }
  return box;
}

export function handRow(hand, melds, winTile, { dora = true } = {}) {
  const row = el('div', 'res-hand');
  for (const id of hand.slice().sort((a, b) => a - b)) row.appendChild(tileEl(id, { dora }));
  if (winTile !== undefined && winTile !== null) { row.appendChild(el('span', 'gap')); row.appendChild(tileEl(winTile, { cls: 'hl', dora })); }
  for (const m of melds || []) row.appendChild(meldEl(m, { dora }));
  return row;
}

// Hong Kong flowers and seasons set aside beside a hand, as one group.
export function flowersEl(ids, cls = '') {
  const box = el('div', 'meld flowers' + (cls ? ' ' + cls : ''));
  for (const id of ids.slice().sort((a, b) => a - b)) box.appendChild(tileEl(id));
  return box;
}

export function tilesRow(ids, opts) {
  const r = el('div', 'tiles');
  for (const id of ids) r.appendChild(tileEl(id, opts));
  return r;
}
