// The riichi table: rivers, melds, seat plates, your hand, the action buttons and the waits
// strip, and the table buttons (hint, Sort, ◎).

import { roundName } from '../game.js';
import { arrangeHand, arranging, dragToArrange, fitsOneRow } from '../hand-order.js';
import { commit, draft, morph, morphHTML, setText } from '../morph.js';
import { scoreWin } from '../score.js';
import { shanten, waitsOf } from '../shanten.js';
import { WIND_KANJI, WIND_NAMES, counts, doraTypesOf, typeOf } from '../tiles.js';
import { $, btn, el, esc, fmt } from './dom.js';
import { placeDora, setFocus, syncTableBtns } from './looks.js';
import { AM, FOCUS } from './play.js';
import { discardStyle, game, latinWinds, saveSettings, seats, settings, shownScores, shownSticks, ui } from './state.js';
import { flowersEl, meldEl, setDoraTypes, tType, tileEl, typeTile } from './tile-els.js';
import { cnShanten, cnWaits, CN_RULES } from '../chinese/game.js';
import { txt } from '../text.js';

// Opponents' cards are hidden at the table; tapping its centre shows them for 10 seconds.
let oppsTimer = null;
function showOpps(on) {
  clearTimeout(oppsTimer);
  document.body.classList.toggle('show-opps', on);
  if (on) oppsTimer = setTimeout(() => showOpps(false), 10000);
}
$('#center').addEventListener('click', () => showOpps(!document.body.classList.contains('show-opps')));
$('#center').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#center').click(); } });
$('#opps').addEventListener('click', () => showOpps(false));
$('#cardFab').onclick = () => AM.cardSheet();

// Your hand stays sorted until you drag a tile to a new place (when the Drag to sort setting is
// on); then it keeps your order until the next hand.
dragToArrange($('#hand'), (order) => {
  if (!game || !game.h) return;
  ui.order = order;
  render();
}, () => settings.dragSort !== false);
// Discard hints: a tap shows them on your tiles until your next discard, and another tap hides them.
$('#hintBtn').onclick = () => {
  if (!game || !game.h) return;
  ui.peek = ui.peek ? null : true;
  render();
};
// ◎: a tap turns focus mode on, and another tap turns it off.
$('#focusBtn').onclick = () => setFocus(!settings.focus);

export function render(fresh = false) {
  if (!game || !game.h) return;
  syncTableBtns();
  if (game.mode === 'american') return AM.render(fresh);
  const g = game, H = g.h;
  const cn = g.mode === 'chinese';
  // Each part is built afresh and morphed onto the page (js/morph.js): only what changed is touched.
  // Hong Kong has no dora, honba or riichi sticks: the counter shows how long the dealer has kept the deal.
  // In riichi the counters are drawn as the sticks themselves: a 100-point honba stick (eight dots)
  // and a 1,000-point riichi stick (one red dot), each with its count.
  const counter = cn ? esc(g.repeat ? txt('table.dealerRepeat', { nth: ordinal(g.repeat + 1) }) : '') : sticksHTML(g.honba, shownSticks(g));
  setText($('.bar-dora small'), txt('table.dora'));
  setText($('#roundName'), roundName(g.round));
  morphHTML($('#roundSub'), counter);
  setText($('#wallLeft'), H.wall.length);
  setText($('#centerRound'), roundName(g.round));
  setText($('#centerWall'), txt('table.wallCount', { n: H.wall.length }));
  morphHTML($('#centerCount'), counter);
  setDoraTypes(doraTypesOf(H.doraInd.slice(0, H.doraShown)));
  if (!cn) {
    for (const row of [$('#doraRow'), $('#tableDoraRow')]) {
      morph(row, (dr) => { for (let i = 0; i < 5; i++) dr.appendChild(i < H.doraShown ? tileEl(H.doraInd[i], { dora: false }) : tileEl(null, { back: true })); });
    }
    placeDora($('#hand'), $('#hand').getBoundingClientRect());
  }

  const turnSeat = currentTurnSeat();
  for (let s = 0; s < 4; s++) {
    const p = H.players[s];
    const layer = $(`.layer[data-rel="${s}"]`);
    morph($('.river', layer), (river) => p.discards.forEach((d, i) => {
      const side = i === p.riichiIndex;
      const cls = (d.called ? 'called' : '') + (ui.lastDiscard === s && i === p.discards.length - 1 ? ' last' + (fresh ? ' fresh' : '') : '');
      river.appendChild(tileEl(d.id, { side, cls }));
    }));
    $('.stick', layer).classList.toggle('on', p.riichi);
    morph($('.melds', layer), (melds) => {
      for (const m of p.melds.slice().reverse()) melds.appendChild(meldEl(m));
      if (p.flowers && p.flowers.length) melds.appendChild(flowersEl(p.flowers));
    });
    const info = $('.seatinfo', layer);
    const wind = g.seatWind(s);
    morphHTML(info, `<span class="wind${wind === 0 ? ' dealer' : ''}${latinWinds() ? ' am' : ''}">${latinWinds() ? 'ESWN'[wind] : WIND_KANJI[wind]}</span><b>${fmt(shownScores(g)[s])}</b>`);
    info.classList.toggle('turn', turnSeat === s);
    const plate = $(`.plate[data-rel="${s}"]`);
    if (plate) {
      const st = seats[s];
      morphHTML(plate, `<span class="av" style="--c:${st.color}">${st.emoji}</span><span class="who"><b>${esc(st.tag || st.name)}</b><small>${p.riichi ? `<span class="riichi-tag">${txt('table.riichiTag')}</span>` : ''}${wind === 0 ? txt('table.plateDealer', { wind: WIND_NAMES[wind] }) : WIND_NAMES[wind]}</small>${s ? `<small>${st.style}</small>` : ''}</span><span class="dir">${[txt('table.dir.you'), txt('table.dir.right'), txt('table.dir.across'), txt('table.dir.left')][s]}</span>`);
      plate.classList.toggle('turn', turnSeat === s);
    }
  }
  renderHand();
  renderActions();
  renderWaits();
  $('#dock').classList.toggle('acting', !!$('#actions').childElementCount);
  updateMatches();
  FOCUS.render();
}

// The honba and riichi counters as sticks, for the table's centre and the focus bar.
export function sticksHTML(honba, sticks) {
  const n = (k) => `<span class="sk-n">${txt('table.stickCount', { n: k })}</span>`;
  return `<span class="sticks" role="img" aria-label="${esc(txt('table.counter', { honba, sticks }))}"><i class="sk s100"></i>${n(honba)}<i class="sk s1000"></i>${n(sticks)}</span>`;
}

// Highlight tiles on the table (discards and open melds) that match the tile picked in hand.
export function updateMatches() {
  const pick = ui.selected ?? ui.hover;
  const t = pick === null || pick === undefined ? -1 : tType(pick);
  for (const e of document.querySelectorAll('#table .tile[data-id]')) e.classList.toggle('match', tType(+e.dataset.id) === t);
}

function currentTurnSeat() {
  const s = game.h.players.findIndex((p) => p.hand.length % 3 === 2);
  return s < 0 ? null : s;
}

function renderHand() {
  if (arranging()) return;
  const H = game.h, p = H.players[0];
  const hand = draft($('#hand'));
  hand.classList.toggle('mine', !!ui.turn);
  hand.classList.toggle('one-row', fitsOneRow(14 - 3 * p.melds.length));
  const t = ui.turn;
  let ids = p.hand.slice().sort((a, b) => a - b);
  let drawn = null;
  // the freshly drawn tile sits apart on the right, also while riichi discards it automatically
  const ld = H.lastDraw;
  if (p.hand.length % 3 === 2 && ld && ld.seat === 0 && p.hand.includes(ld.tile)) {
    drawn = ld.tile;
  }
  ({ ids, drawn } = arrangeHand(ids, drawn, settings, ui));
  const allowed = t ? new Set(ui.riichiMode ? t.opts.riichi : t.opts.discards) : null;
  const ready = t && settings.showWaits && !p.riichi ? readyDiscards(p) : null;
  if (ui.hover !== null && (!t || !allowed.has(ui.hover))) ui.hover = null;
  const add = (id, gap) => {
    const dim = t && !allowed.has(id);
    const r = !dim && ready ? ready.get(typeOf(id)) : undefined;
    const e = tileEl(id, { cls: (dim ? 'dim' : '') + (gap ? ' gap' : '') + (ui.selected === id ? ' sel' : '') + (r !== undefined ? ' ready' + (r ? ' noyaku' : '') : '') + (ui.react && typeOf(id) === typeOf(ui.react.tile) ? ' hl' : '') });
    e.onclick = () => onTileTap(id);
    // mouse: hovering previews the waits and matching table tiles, since one click discards
    e.onpointerenter = (ev) => { if (ev.pointerType === 'mouse') { ui.hover = id; updateMatches(); renderWaits(); FOCUS.render(); } };
    e.onpointerleave = () => { if (ui.hover === id) { ui.hover = null; updateMatches(); renderWaits(); FOCUS.render(); } };
    hand.appendChild(e);
  };
  ids.forEach((id) => add(id, false));
  if (drawn !== null) add(drawn, true);
  commit(hand);
}

// Tile types in a 14-tile hand whose discard leaves the hand ready (tenpai), mapped to true when
// that ready hand could never win: for lack of a yaku in riichi, or short of the minimum faan in
// Hong Kong.
function readyDiscards(p) {
  const out = new Map();
  if (p.hand.length % 3 !== 2) return out;
  const cn = game.mode === 'chinese';
  const c = counts(p.hand);
  for (let t = 0; t < 34; t++) {
    if (!c[t]) continue;
    c[t]--;
    if ((cn ? cnShanten : shanten)(c, p.melds.length) === 0) {
      const rest = p.hand.slice();
      rest.splice(rest.findIndex((id) => typeOf(id) === t), 1);
      if (cn) out.set(t, !cnWaitFaan(rest, p).any.size);
      else {
        const y = waitYaku(rest, p);
        out.set(t, !y.closed && !y.riichi && y.waits.every((w) => !y.any.has(w)));
      }
    }
    c[t]++;
  }
  return out;
}

// For a ready 13-tile hand: which waits win with a yaku by ron, and by ron or tsumo.
// Situational yaku (last tile, after a kan) are left out, since they can't be planned on.
function waitYaku(hand, p) {
  const waits = waitsOf(counts(hand), p.melds.length);
  const closed = p.melds.every((m) => m.kind === 'ankan');
  const ron = new Set(), any = new Set();
  const flags = game.winFlags(0, {});
  for (const w of waits) {
    const tile = w * 4 + 3; // never a red five, so the yaku check ignores red dora
    if (p.riichi || scoreWin({ hand: hand.concat(tile), winTile: tile, tsumo: false, ...flags })) { ron.add(w); any.add(w); }
    else if (scoreWin({ hand: hand.concat(tile), winTile: tile, tsumo: true, ...flags })) any.add(w);
  }
  return { waits, closed, riichi: p.riichi, ron, any };
}

const ordinal = (n) => txt(n % 10 === 1 && n % 100 !== 11 ? 'common.nth.st' : n % 10 === 2 && n % 100 !== 12 ? 'common.nth.nd' : n % 10 === 3 && n % 100 !== 13 ? 'common.nth.rd' : 'common.nth.th', { n });

// Hong Kong: for a ready 13-tile hand, the waits and the best faan each makes, by a discard and
// self-drawn. Situational faan (last tile, replacement tiles) are left out.
function cnWaitFaan(hand, p) {
  const waits = cnWaits(counts(hand), p.melds.length);
  const ron = new Map(), any = new Set();
  for (const w of waits) {
    const tile = w * 4 + 3;
    const r1 = game.score(0, hand.concat(tile), tile, false);
    const r2 = game.score(0, hand.concat(tile), tile, true);
    if (r1) ron.set(w, r1.faan);
    if (r1 && r1.faan >= CN_RULES.minFaan) any.add(w);
    if (r2 && r2.faan >= CN_RULES.minFaan) any.add(w);
  }
  return { waits, ron, any };
}

function onTileTap(id) {
  const t = ui.turn;
  if (!t) return;
  const allowed = ui.riichiMode ? t.opts.riichi : t.opts.discards;
  if (!allowed.includes(id)) return;
  const style = discardStyle();
  if (style === 'button') { ui.selected = ui.selected === id ? null : id; render(); return; }
  if (style === 'one' || ui.selected === id) { discardTile(id); return; }
  ui.selected = id;
  render();
}

// A tap anywhere off the raised tile lowers it. Taps on a control (another tile, a button, a
// Discards row) are left to that control, so it can raise a different tile or act on this one.
function tapsControl(n) {
  for (; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    if (n.onclick || n.matches('button, a, input, select, textarea, label, summary, [role="button"]')) return true;
  }
  return false;
}
addEventListener('click', (e) => {
  if (ui.selected === null || ui.selected === undefined || tapsControl(e.target)) return;
  ui.selected = null;
  render();
});

function discardTile(id) {
  const t = ui.turn;
  if (!t) return;
  ui.hover = null;
  t.resolve({ type: 'discard', tile: id, riichi: ui.riichiMode });
  render();
}

function renderActions() { morph($('#actions'), fillActions); }
function fillActions(box) {
  // Hong Kong calls go by their Hong Kong names, and a win is Mahjong either way
  const cn = game.mode === 'chinese';
  const N = cn ? { tsumo: txt('table.cn.mahjong'), ron: txt('table.cn.mahjong'), kan: txt('table.cn.kong'), pon: txt('table.cn.pung'), chi: txt('table.cn.chow') } : { tsumo: txt('table.tsumo'), ron: txt('table.ron'), kan: txt('table.kan'), pon: txt('table.pon'), chi: txt('table.chi') };
  if (ui.turn) {
    const o = ui.turn.opts;
    if (ui.kanPick) {
      for (const t of o.ankan) box.appendChild(chiLikeBtn([t, t, t, t], () => ui.turn.resolve({ type: 'ankan', t })));
      for (const t of o.kakan) box.appendChild(chiLikeBtn([t, t, t, t], () => ui.turn.resolve({ type: 'kakan', t })));
      box.appendChild(btn(txt('table.back'), 'pass', () => { ui.kanPick = false; render(); }));
      return;
    }
    if (o.canTsumo) box.appendChild(btn(N.tsumo, 'ron', () => ui.turn.resolve({ type: 'tsumo' })));
    if (o.riichi.length && !ui.riichiMode) box.appendChild(btn(txt('table.riichi'), '', () => { ui.riichiMode = true; ui.selected = null; render(); }));
    if (ui.riichiMode) {
      box.appendChild(el('span', 'note', txt('table.riichiPick')));
      box.appendChild(btn(txt('table.cancel'), 'pass', () => { ui.riichiMode = false; render(); }));
    }
    const kans = o.ankan.length + o.kakan.length;
    if (kans && !ui.riichiMode) box.appendChild(btn(N.kan, '', () => {
      if (kans === 1) ui.turn.resolve(o.ankan.length ? { type: 'ankan', t: o.ankan[0] } : { type: 'kakan', t: o.kakan[0] });
      else { ui.kanPick = true; render(); }
    }));
    if (o.kyuushu) box.appendChild(btn(txt('table.kyuushu'), 'pass', () => ui.turn.resolve({ type: 'kyuushu' })));
    if (game.h.players[0].riichi && (o.canTsumo || o.ankan.length)) box.appendChild(btn(txt('table.discard'), 'pass', () => ui.turn.resolve({ type: 'discard', tile: o.drawn })));
    else if (discardStyle() === 'button') {
      const allowed = ui.riichiMode ? o.riichi : o.discards;
      const id = allowed.includes(ui.selected) ? ui.selected : null;
      const b = id === null ? btn(txt('table.discard'), 'discard-btn') : chiLikeBtn([typeOf(id)], () => discardTile(id), txt('table.discard'));
      b.classList.add('discard-btn');
      b.disabled = id === null;
      if (b.disabled) b.style.opacity = 0.5;
      box.appendChild(b);
    }
  } else if (ui.react) {
    const { opts, tile } = ui.react;
    if (opts.ron) box.appendChild(btn(N.ron, 'ron', () => ui.react.resolve({ type: 'ron' })));
    if (opts.minkan) box.appendChild(btn(N.kan, '', () => ui.react.resolve({ type: 'minkan' })));
    // With a red five and a plain five in hand, each way of calling gets its own button
    // showing the meld's tiles, so you choose which five goes in and which stays in hand.
    const pons = opts.pons || (opts.pon ? [opts.pon] : []);
    if (pons.length === 1) box.appendChild(btn(N.pon, '', () => ui.react.resolve({ type: 'pon', combo: pons[0] })));
    else for (const combo of pons) box.appendChild(meldBtn([...combo, tile], () => ui.react.resolve({ type: 'pon', combo }), N.pon));
    // Hong Kong has no red fives, so its chow buttons show tile types as before.
    const t = typeOf(tile);
    for (const combo of opts.chi) {
      box.appendChild(cn ? chiLikeBtn([...combo.map(typeOf), t].sort((a, b) => a - b), () => ui.react.resolve({ type: 'chi', combo }), N.chi)
        : meldBtn([...combo, tile], () => ui.react.resolve({ type: 'chi', combo }), N.chi));
    }
    box.appendChild(btn(txt('table.skip'), 'pass', () => ui.react.resolve({ type: 'pass' })));
  }
}

// A call button showing the actual tiles (red fives included) in order.
function meldBtn(ids, fn, label) {
  const b = el('button', 'btn chi-opt');
  b.appendChild(el('span', '', label + '&nbsp;'));
  for (const id of ids.slice().sort((a, b) => a - b)) b.appendChild(tileEl(id));
  b.onclick = fn;
  return b;
}

function chiLikeBtn(types, fn, label = '') {
  const b = el('button', 'btn chi-opt');
  if (label) b.appendChild(el('span', '', label + '&nbsp;'));
  for (const t of types) b.appendChild(typeTile(t));
  b.onclick = fn;
  return b;
}

function renderWaits() { morph($('#waits'), fillWaits); }
function fillWaits(box) {
  box.hidden = true;
  if (!settings.showWaits || !game || !game.h) return;
  const H = game.h, p = H.players[0];
  let hand = p.hand.slice();
  let label = txt('table.waitingOn'), preview = false;
  // in riichi the drawn tile goes straight back out, so the waits stay up while it's drawn,
  // unless it wins (then the turn looks as it always does, with Tsumo to press)
  const ld = H.lastDraw;
  const riichiDraw = p.riichi && game.mode !== 'chinese' && hand.length % 3 === 2 && ld && ld.seat === 0 && hand.includes(ld.tile);
  if (riichiDraw && !(ui.turn ? ui.turn.opts.canTsumo : waitsOf(counts(hand.filter((id) => id !== ld.tile)), p.melds.length).includes(typeOf(ld.tile)))) {
    hand.splice(hand.indexOf(ld.tile), 1);
  } else if (hand.length % 3 === 2) {
    const pick = ui.selected ?? ui.hover;
    if (pick === null || !ui.turn || !hand.includes(pick)) return;
    hand.splice(hand.indexOf(pick), 1);
    label = txt('table.discardToWait');
    preview = true;
  }
  const c = counts(hand);
  if (game.mode === 'chinese') return cnFillWaits(box, hand, label, p);
  if (shanten(c, p.melds.length) !== 0) return;
  const waits = waitsOf(c, p.melds.length);
  if (!waits.length) return;
  const rem = visibleRemaining(0, hand);
  const y = waitYaku(hand, p);
  addWaitTiles(box, label, waits, y.any, rem);
  const furiten = p.discards.some((d) => waits.includes(typeOf(d.id))) || (!preview && (p.furitenTemp || p.furitenRiichi));
  if (furiten) box.appendChild(el('span', 'furiten', txt('table.furiten')));
  const noRon = waits.filter((w) => !y.ron.has(w)).length;
  if (noRon && !y.riichi) {
    let msg;
    if (y.closed) msg = noRon === waits.length ? txt('table.noYaku.closedAll') : txt('table.noYaku.closedSome');
    else if (waits.every((w) => !y.any.has(w))) msg = txt('table.noYaku.none');
    else msg = noRon === waits.length && y.any.size ? txt('table.noYaku.tsumoOnly') : txt('table.noYaku.crossed');
    box.appendChild(el('span', 'furiten', msg));
  }
  box.hidden = false;
}

// The waits strip in Hong Kong: each wait with how many are left, crossed out when it can't
// make the minimum faan, and the faan a discard win would score.
function cnFillWaits(box, hand, label, p) {
  if (cnShanten(counts(hand), p.melds.length) !== 0) return;
  const y = cnWaitFaan(hand, p);
  if (!y.waits.length) return;
  const rem = visibleRemaining(0, hand);
  const min = CN_RULES.minFaan;
  addWaitTiles(box, label, y.waits, y.any, rem);
  const short = y.waits.filter((w) => !y.any.has(w)).length;
  const selfOnly = y.waits.filter((w) => y.any.has(w) && (y.ron.get(w) || 0) < min).length;
  if (short === y.waits.length) box.appendChild(el('span', 'furiten', txt('table.cn.short', { min })));
  else if (short) box.appendChild(el('span', 'furiten', txt('table.cn.crossed', { min })));
  if (selfOnly) box.appendChild(el('span', 'furiten', selfOnly === y.waits.length - short ? txt('table.cn.selfOnly') : txt('table.cn.selfSome', { min })));
  box.hidden = false;
}

// The start of the waits strip: its label, then each wait with how many are left, crossed out
// when it can't win (`winnable` holds the ones that can).
function addWaitTiles(box, label, waits, winnable, rem) {
  box.appendChild(el('span', '', label));
  for (const w of waits) {
    const it = el('span', 'w' + (winnable.has(w) ? '' : ' noyaku'));
    it.appendChild(typeTile(w));
    it.appendChild(el('span', 'n', txt('table.left', { n: rem[w] })));
    box.appendChild(it);
  }
}

export function visibleRemaining(seat, hand) {
  const H = game.h;
  const rem = new Array(34).fill(4);
  for (const id of hand) rem[typeOf(id)]--;
  for (const p of H.players) {
    for (const d of p.discards) if (!d.called) rem[typeOf(d.id)]--;
    for (const m of p.melds) for (const id of m.tiles) rem[typeOf(id)]--;
  }
  for (const id of H.doraInd.slice(0, H.doraShown)) rem[typeOf(id)]--;
  return rem.map((x) => Math.max(0, x));
}
