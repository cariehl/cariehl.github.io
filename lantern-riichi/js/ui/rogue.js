// The riichi roguelite (js/rogue/): its own screen with the blind picker, the round (your big
// hand, the score count-up), cashing out, the shop, packs, zodiac cards, what's left in the wall and the end of a run. The run is saved
// after every action, so leaving and coming back carries on where you were.

import * as R from '../rogue/run.js';
import { BLIND_REWARD, BONUSES, FAMILIES, ICONS, PIG_MAX, RABBIT_TILES, TIGER_CUT, charmById, zodiacById } from '../rogue/rules.js';
import { awayFromWin, doraTypesOf, groupKind, isOpen, isRedIn, scorePlay, winsInside } from '../rogue/score.js';
import { WIND_NAMES } from '../tiles.js';
import { yakuName } from '../yaku-names.js';
import { hasTxt, txt, paras } from '../text.js';
import { $, btn, el, fmt, show, sleep } from './dom.js';
import { setCnTiles, setDoraTypes, setExtraReds, tileEl, tilesRow, typeTile } from './tile-els.js';
import { ask, openSheet, sheetHead } from './sheets.js';
import { readJSON, settings, writeJSON } from './state.js';
import { settingToggles } from './settings-sheet.js';

export const RUN_KEY = 'lantern-riichi.rogue.v1';
export const STATS_KEY = 'lantern-riichi.roguestats.v1';

let run = null;
let sel = [];
let busy = false;
// out of moves: the last hand stays on screen until you tap Game over
let review = false;
// the last tile tapped and when, for double-tap to discard
let lastTap = {};
let fast = false;
let onExit = () => {};

const money = (n) => txt('rogue.money', { n: fmt(n) });
const famName = (id) => txt(`rogue.fam.${id}`);
const charmName = (id) => txt(`rogue.charm.${id}.name`);
const zodiacName = (id) => txt(`rogue.zodiac.${id}.name`);

// In single discard mode a text with a .single version uses it (charms, bosses and vouchers
// that work on discards).
const modeKey = (key) => (run?.single && hasTxt(key + '.single') ? key + '.single' : key);

// What a charm does, with its running count filled in.
function charmText(c) {
  const n = c.n || 0;
  return txt(modeKey(`rogue.charm.${c.id}.text`), { n, x: fmt(1 + n / 10) });
}
const bossText = (id) => txt(modeKey(`rogue.boss.${id}.text`), { suit: txt(`rogue.suit.${run.deadSuit}`) });
const zodiacText = (id) => txt(modeKey(`rogue.zodiac.${id}.text`), { tiles: RABBIT_TILES, percent: TIGER_CUT * 100, max: money(PIG_MAX) });
const voucherText = (id) => txt(modeKey(`rogue.voucher.${id}.text`));
const blindName = (b) => (b === 2 ? txt(`rogue.boss.${run.boss}.name`) : txt(`rogue.blind.${b}`));

export const savedRun = () => { const r = readJSON(RUN_KEY); return r && r.v === R.RUN_VERSION && !['over', 'won'].includes(r.phase) ? R.upgradeRun(r) : null; };
const save = () => writeJSON(RUN_KEY, run);
export const rogueStats = () => Object.assign({ runs: 0, bestAnte: 0, bestHand: 0, wins: 0 }, readJSON(STATS_KEY) || {});

// Opens the roguelite: the saved run, or a new one. exit() runs when you leave for the menu.
export function openRogue({ exit, fresh = false } = {}) {
  onExit = exit || onExit;
  run = (!fresh && savedRun()) || R.newRun(undefined, 0, settings.rogueSingle);
  let first = false;
  if (fresh || !savedRun()) { const s = rogueStats(); s.runs++; first = s.runs === 1; writeJSON(STATS_KEY, s); }
  sel = [];
  busy = false;
  review = false;
  save();
  show('rogue');
  render();
  // the very first run starts with how to play
  if (first) howToSheet();
}

function leave() {
  if (busy) return;
  save();
  setCnTiles(false);
  setExtraReds([]);
  onExit();
}

// ---------------------------------------------------------------- the frame every view shares

function render() {
  const root = $('#rogue');
  setExtraReds(run.reds);
  root.innerHTML = '';
  // The Fog hides dora and red fives; everywhere else red fives are drawn red
  setCnTiles(!!run.round && R.scoreContext(run).noDora);
  const looking = review && run.phase === 'over' && run.round;
  root.className = 'screen rgp-' + (looking ? 'review' : run.phase);
  root.appendChild(topBar());
  if (looking || !['over', 'won'].includes(run.phase)) root.appendChild(charmRow());
  const body = el('div', 'rg-body');
  root.appendChild(body);
  if (looking) { roundView(body); return; }
  ({ select: blindsView, round: roundView, cashout: (b) => b.appendChild(cashoutPanel()), shop: shopView, pack: packView, over: endView, won: endView })[run.phase](body);
}

function topBar() {
  const bar = el('header', 'rg-bar');
  const back = el('button', 'icon-btn', '←');
  back.setAttribute('aria-label', txt('rogue.exit'));
  back.onclick = leave;
  bar.appendChild(back);
  const mid = el('div', 'rg-ante');
  mid.innerHTML = `<b>${txt('rogue.ante', { n: run.ante, of: 8 })}</b><small>${txt('rogue.wind', { wind: WIND_NAMES[R.roundWind(run.ante)], seat: WIND_NAMES[R.seatWind(run)] })}</small>`;
  bar.appendChild(mid);
  bar.appendChild(el('b', 'rg-money', money(run.money)));
  const info = el('button', 'icon-btn rg-info-btn', 'i');
  info.setAttribute('aria-label', txt('rogue.runInfo'));
  info.onclick = () => runInfoSheet();
  bar.appendChild(info);
  const gear = el('button', 'icon-btn', '⚙');
  gear.setAttribute('aria-label', txt('menu.settings'));
  gear.onclick = () => { if (!busy) openSheet((card, done) => { sheetHead(card, txt('menu.settings'), { close: () => { done(); if (R.setSingle(run, settings.rogueSingle)) save(); render(); } }); settingToggles(card, 'rogue'); }); };
  bar.appendChild(gear);
  const help = el('button', 'icon-btn', '?');
  help.setAttribute('aria-label', txt('rogue.howTo'));
  help.onclick = () => howToSheet();
  bar.appendChild(help);
  return bar;
}

// A charm as a small card: its picture, name, and a coloured edge for its rarity.
function charmCard(id, extra = '') {
  const d = charmById(id);
  const c = el('div', `rg-card r${d.rarity} ${extra}`);
  c.innerHTML = `<span class="rg-icon">${ICONS[id]}</span><b>${charmName(id)}</b>`;
  return c;
}

function charmRow() {
  const lim = R.limits(run);
  const row = el('div', 'rg-charms');
  const slots = el('div', 'rg-slots');
  slots.style.setProperty('--n', lim.slots);
  run.charms.forEach((c, i) => {
    const b = charmCard(c.id);
    b.dataset.at = i;
    b.setAttribute('role', 'button');
    b.tabIndex = 0;
    if (c.n) b.appendChild(el('small', 'rg-count', c.id === 'stargazer' ? `×${fmt(1 + c.n / 10)}` : `+${fmt(c.n)}`));
    b.onclick = () => charmSheet(i);
    slots.appendChild(b);
  });
  for (let i = run.charms.length; i < lim.slots; i++) slots.appendChild(el('div', 'rg-card empty'));
  row.appendChild(slots);
  const held = el('div', 'rg-held');
  for (let i = 0; i < Math.max(lim.consumables, run.zodiac.length); i++) {
    const id = run.zodiac[i];
    if (!id) { held.appendChild(el('div', 'rg-card zodiac empty')); continue; }
    const b = zodiacCard(id);
    b.setAttribute('role', 'button');
    b.tabIndex = 0;
    b.onclick = () => zodiacSheet(i);
    held.appendChild(b);
  }
  row.appendChild(held);
  return row;
}

function charmSheet(i) {
  if (busy) return;
  const c = run.charms[i];
  openSheet((card, done) => {
    sheetHead(card, charmName(c.id), { close: done });
    const top = el('div', 'rg-detail');
    top.appendChild(charmCard(c.id, 'big'));
    const t = el('div');
    t.appendChild(el('p', 'rg-rarity r' + charmById(c.id).rarity, txt(`rogue.rarity.${charmById(c.id).rarity}`)));
    t.appendChild(el('p', '', charmText(c)));
    top.appendChild(t);
    card.appendChild(top);
    const btns = el('div', 'sheet-btns');
    const move = (to) => { R.moveCharm(run, i, to); save(); done(); render(); };
    if (run.charms.length > 1) {
      const l = btn('←', 'ghost', () => move(i - 1)); l.disabled = i === 0; l.setAttribute('aria-label', txt('rogue.moveLeft'));
      const r = btn('→', 'ghost', () => move(i + 1)); r.disabled = i === run.charms.length - 1; r.setAttribute('aria-label', txt('rogue.moveRight'));
      btns.appendChild(l); btns.appendChild(r);
    }
    btns.appendChild(btn(txt('rogue.sell', { money: money(R.sellPrice(c.id)) }), 'danger', async () => {
      if (!await ask({ title: txt('rogue.sellTitle', { name: charmName(c.id) }), body: txt('rogue.sellBody', { money: money(R.sellPrice(c.id)) }), ok: txt('rogue.sellOk'), danger: true })) return;
      R.sell(run, i); save(); done(); render();
    }));
    card.appendChild(btns);
    if (run.charms.length > 1) card.appendChild(el('p', 'sub rg-note', txt('rogue.orderNote')));
  });
}

const zodiacCard = (id, extra = '') => el('div', `rg-card zodiac ${extra}`, `<span class="rg-icon">${ICONS[id]}</span><b>${zodiacName(id)}</b>`);
const scrollCard = (id) => el('div', 'rg-card scroll', `<span class="rg-icon">📜</span><b>${famName(id)}</b>`);

// One of your zodiac cards: what it does, the tiles you picked for it, and Use and Sell.
function zodiacSheet(i) {
  if (busy) return;
  const id = run.zodiac[i];
  const z = zodiacById(id);
  openSheet((card, done) => {
    sheetHead(card, zodiacName(id), { close: done });
    const top = el('div', 'rg-detail');
    top.appendChild(zodiacCard(id, 'big'));
    const t = el('div');
    t.appendChild(el('p', '', zodiacText(id)));
    if (id === 'monkey' && run.lastZodiac) t.appendChild(el('p', 'rg-lvl', txt('rogue.monkeyNow', { name: zodiacName(run.lastZodiac) })));
    top.appendChild(t);
    card.appendChild(top);
    const picked = z.pick ? sel : [];
    const why = R.zodiacBlock(run, id, picked);
    if (z.pick && !why) {
      const row = tilesRow(picked.slice().sort((a, b) => a - b));
      row.classList.add('rg-picked');
      card.appendChild(row);
    }
    // the reason in words, or for tile cards how many to pick
    if (why) card.appendChild(el('p', 'rg-why', why === 'pick' ? txt('rogue.why.pick', { n: z.pick[1] }) : txt(`rogue.why.${why}`)));
    const btns = el('div', 'sheet-btns');
    btns.appendChild(btn(txt('rogue.sell', { money: money(R.ZODIAC_SELL) }), 'ghost', () => { R.sellZodiac(run, i); done(); afterHeld(); }));
    const use = btn(txt('rogue.use'), '', () => {
      const out = R.useZodiac(run, i, picked);
      if (!out) return;
      done();
      if (z.pick) sel = [];
      afterHeld();
      zodiacShown(out);
    });
    use.disabled = !!why;
    btns.appendChild(use);
    card.appendChild(btns);
  });
}

// After using or selling a held card: the run may have ended if that was the last way out.
function afterHeld() {
  if (run.phase === 'over') { afterMove(); return; }
  save();
  render();
}

// Shows what a card brought: The Rat's charm and The Horse's new boss in a sheet, The Dog's tile
// and The Dragon's red one in your hand.
function zodiacShown(out) {
  if (out.tiles) for (const id of out.tiles) $(`#rgHand [data-id="${id}"]`)?.classList.add('pulse');
  if (!out.charm && !out.boss) return;
  openSheet((card, done) => {
    sheetHead(card, out.charm ? charmName(out.charm) : txt(`rogue.boss.${out.boss}.name`), { close: done });
    const box = el('div', 'rg-detail');
    if (out.charm) box.appendChild(charmCard(out.charm, 'big'));
    box.appendChild(el('p', '', out.charm ? charmText({ id: out.charm }) : bossText(out.boss)));
    card.appendChild(box);
    const b = el('div', 'sheet-btns');
    b.appendChild(btn(txt('common.ok'), '', done));
    card.appendChild(b);
  });
}

// What a scroll does, with the level it takes the group to.
function scrollText(id) {
  const fam = FAMILIES.find((x) => x.id === id);
  const lvl = run.levels[id] || 1;
  return `${txt('rogue.scrollText', { name: famName(id), chips: chipsTag(`+${fam.chips}`), mult: multTag(`+${fam.mult}`) })} <b class="rg-lvl">${txt('rogue.levelNow', { from: lvl, to: lvl + 1 })}</b>`;
}

const chipsTag = (s) => `<span class="rg-chips-t">${s}</span>`;
const multTag = (s) => `<span class="rg-mult-t">${s}</span>`;

// ---------------------------------------------------------------- choosing a blind

function blindsView(body) {
  if (R.canPickSeat(run)) body.appendChild(seatPicker());
  const row = el('div', 'rg-blinds');
  for (let b = 0; b < 3; b++) {
    const now = b === run.blind, past = b < run.blind;
    const card = el('div', 'rg-blind' + (now ? ' now' : '') + (past ? ' past' : '') + (b === 2 ? ' boss' : ''));
    card.appendChild(el('b', 'rg-bname', blindName(b)));
    card.appendChild(el('div', 'rg-bchip', b === 2 ? '👹' : b === 1 ? '🔶' : '🔷'));
    card.appendChild(el('div', 'rg-btarget', `<small>${txt('rogue.scoreAtLeast')}</small><b>${fmt(R.blindTarget(run, run.ante, b))}</b>`));
    card.appendChild(el('div', 'rg-breward', txt('rogue.reward', { money: money(BLIND_REWARD[b]) })));
    if (b === 2) card.appendChild(el('p', 'rg-bosstext', bossText(run.boss)));
    if (now) {
      card.appendChild(btn(txt('rogue.play'), '', () => { R.selectBlind(run); afterMove(); }));
    } else if (past) card.appendChild(el('div', 'rg-done', txt('rogue.done')));
    else card.appendChild(el('div', 'rg-later', txt('rogue.upNext')));
    if (b < 2 && !past) card.appendChild(skipBox(b, now));
    row.appendChild(card);
  }
  body.appendChild(row);
  if (R.canReturnToShop(run)) {
    const back = btn(txt('rogue.backToShop'), 'ghost rg-toshop', () => { R.returnToShop(run); save(); render(); });
    body.appendChild(back);
  }
  if (run.coupon) body.appendChild(el('div', 'rg-coupon', `<span>${ICONS.coupon}</span> ${txt('rogue.tag.coupon.text')}`));
}

// Before the first blind: which seat you sit in. Each choice shows its wind tile.
function seatPicker() {
  const box = el('div', 'rg-seat');
  box.appendChild(el('b', '', txt('rogue.seatTitle')));
  const seg = el('div', 'seg rg-seats');
  for (let w = 0; w < 4; w++) {
    const b = el('button', w === R.seatWind(run) ? 'on' : '');
    b.type = 'button';
    b.setAttribute('aria-pressed', String(w === R.seatWind(run)));
    b.appendChild(typeTile(27 + w, { dora: false, red: false }));
    b.appendChild(el('span', '', WIND_NAMES[w]));
    b.onclick = () => { if (R.pickSeat(run, w)) { save(); render(); } };
    seg.appendChild(b);
  }
  box.appendChild(seg);
  box.appendChild(el('small', 'rg-note2', txt('rogue.seatNote', { wind: WIND_NAMES[R.seatWind(run)] })));
  return box;
}

// The tag you get for skipping a small or big blind, with the Skip button on the one you're at.
function skipBox(b, now) {
  const tag = run.skipTags[b];
  const box = el('div', 'rg-skip');
  if (now) box.appendChild(btn(txt('rogue.skip'), 'ghost small', () => { R.skipBlind(run); save(); render(); }));
  else box.appendChild(el('small', '', txt('rogue.skipFor')));
  box.appendChild(el('div', 'rg-tag', `<span>${ICONS[tag]}</span><b>${txt(`rogue.tag.${tag}.name`)}</b>`));
  box.appendChild(el('small', 'rg-tagtext', txt(`rogue.tag.${tag}.text`)));
  return box;
}

// ---------------------------------------------------------------- the round

function roundView(body) {
  const r = run.round;
  // what this blind needs, and what your hand scored
  const head = el('div', 'rg-round');
  const pct = Math.min(100, (r.score / r.target) * 100);
  head.innerHTML = `<div class="rg-rname"><b>${blindName(run.blind)}</b>${run.blind === 2 ? `<small>${bossText(run.boss)}</small>` : ''}</div>`
    + `<div class="rg-goal"><span><small>${txt('rogue.roundScore')}</small><b id="rgScore">${fmt(r.score)}</b></span><span class="rg-of"><small>${txt('rogue.target')}</small><b>${fmt(r.target)}</b></span></div>`
    + `<div class="rg-bar-track"><i id="rgFill" style="width:${pct}%"></i></div>`;
  head.appendChild(bonusRow(r.target, r.score));
  body.appendChild(head);
  // discards, dora, wall
  const stats = el('div', 'rg-stats');
  stats.innerHTML = `<span class="rg-stat discards"><b>${r.discards}</b><small>${txt('rogue.discards', { n: r.discards })}</small></span>`;
  stats.appendChild(doraStat());
  const wall = el('button', 'rg-stat wall', `<b>${r.wall.length}</b><small>${txt('rogue.wall')}</small>`);
  wall.type = 'button';
  wall.setAttribute('aria-label', txt('rogue.wallOpen', { n: r.wall.length }));
  wall.onclick = () => wallSheet();
  stats.appendChild(wall);
  body.appendChild(stats);
  // the scoring box: what the picked tiles make, chips × mult
  const box = el('div', 'rg-scorebox');
  box.innerHTML = `<div class="rg-hname" id="rgHname"></div><div class="rg-cm"><span class="rg-chips" id="rgChips">0</span><i>×</i><span class="rg-mult" id="rgMult">0</span></div><div class="rg-stage tiles" id="rgStage"></div><div class="rg-yaku" id="rgYaku"></div>`;
  body.appendChild(box);
  body.appendChild(meldsRow());
  // your hand
  const away = el('div', 'rg-away', '');
  away.id = 'rgAway';
  body.appendChild(away);
  const hand = el('div', 'rg-hand tiles');
  hand.id = 'rgHand';
  body.appendChild(hand);
  const acts = el('div', 'rg-acts');
  acts.id = 'rgActs';
  body.appendChild(acts);
  drawHand();
}

// The dora indicators, and under them the ura dora indicators once riichi has turned them over.
// Also sets which tiles are drawn as dora.
function doraStat() {
  const r = run.round;
  const ctx = R.scoreContext(run);
  setDoraTypes(doraTypesOf(ctx));
  const box = el('span', 'rg-stat dora' + (r.riichi ? ' both' : ''));
  const line = (types, label) => {
    const l = el('span', 'rg-dora');
    const dt = el('div', 'tiles' + (ctx.noDora ? ' off' : ''));
    for (const t of types) dt.appendChild(typeTile(t, { dora: false, red: false }));
    l.appendChild(dt);
    l.appendChild(el('small', '', label));
    box.appendChild(l);
  };
  line(r.dora, txt('rogue.doraIndicator', { n: r.dora.length }));
  if (r.riichi) line(r.ura, txt('rogue.uraIndicator', { n: r.ura.length }));
  return box;
}

// The scores that earn bonus money, lit once your hand reaches them.
function bonusRow(target, score) {
  const row = el('div', 'rg-bonus');
  row.appendChild(el('small', '', txt('rogue.bonus')));
  for (const b of BONUSES) {
    const at = target * (1 + b.over);
    const p = el('span', 'rg-bonus-at' + (score >= at ? ' on' : ''), `${fmt(at)} <b>+${money(b.money)}</b>`);
    p.dataset.at = at;
    row.appendChild(p);
  }
  return row;
}

// Every kind of tile with how many are left to draw, and the tiles thrown away this round.
function wallSheet() {
  if (busy) return;
  const r = run.round;
  const { left, hidden } = R.unseen(run);
  openSheet((card, done) => {
    sheetHead(card, txt('rogue.wallTitle'), { close: done });
    const grid = el('div', 'rg-wall');
    for (let t = 0; t < 34; t++) {
      const cell = el('div', 'rg-wcell' + (left[t] ? '' : ' none'));
      cell.appendChild(typeTile(t, { red: false }));
      cell.appendChild(el('b', '', String(left[t])));
      grid.appendChild(cell);
    }
    card.appendChild(grid);
    if (hidden) card.appendChild(el('p', 'rg-note2 rg-wnote', txt('rogue.wallHidden', { n: hidden })));
    const reds = r.wall.filter((id) => isRedIn(id, run.reds)).sort((a, b) => a - b);
    if (reds.length) {
      card.appendChild(el('h3', 'rg-sub', txt('rogue.wallReds')));
      card.appendChild(tilesRow(reds)).classList.add('rg-thrown');
    }
    card.appendChild(el('h3', 'rg-sub', txt('rogue.thrown', { n: r.discarded.length })));
    if (r.discarded.length) card.appendChild(tilesRow(r.discarded.slice().sort((a, b) => a - b)));
    else card.appendChild(el('p', 'sub', txt('rogue.thrownNone')));
    card.lastChild.classList.add('rg-thrown');
  });
}

// Whether the hand is closed, open or in riichi, with the groups on the table in four slots.
// A concealed kan shows its outer tiles face down.
function meldsRow() {
  const r = run.round;
  const state = r.riichi ? 'riichi' : isOpen(r.melds) ? 'open' : 'closed';
  const row = el('div', 'rg-melds ' + state);
  row.appendChild(el('div', 'rg-hstate', `<b>${txt(r.doubleRiichi ? 'rogue.riichiDouble' : `rogue.state.${state}`)}</b><small>${txt(`rogue.state.${state}.note`)}</small>`));
  const slots = el('div', 'rg-mslots');
  if (r.riichi) slots.appendChild(el('div', 'rg-stick', '<i></i>'));
  if (!r.riichi || r.melds.length) for (let i = 0; i < 4; i++) {
    const m = r.melds[i];
    const slot = el('div', 'rg-mslot' + (m ? '' : ' empty') + (m?.tiles.length === 4 ? ' kan' : ''));
    if (m) {
      const hidden = m.kind === 'ankan';
      // a red five goes in the middle, where it shows
      const ids = m.tiles.slice().sort((a, b) => (hidden ? isRedIn(b, run.reds) - isRedIn(a, run.reds) : 0) || a - b);
      if (hidden) ids.unshift(ids.pop());
      ids.forEach((id, k) => slot.appendChild(tileEl(id, { back: hidden && (k === 0 || k === 3) })));
    }
    slots.appendChild(slot);
  }
  row.appendChild(slots);
  return row;
}

function drawHand() {
  const r = run.round;
  const hand = $('#rgHand');
  if (!hand) return;
  hand.innerHTML = '';
  sel = sel.filter((id) => r.hand.includes(id));
  for (const id of r.hand.slice().sort((a, b) => a - b)) {
    const t = tileEl(id, { cls: (sel.includes(id) ? 'sel' : '') + (r.fresh?.includes(id) ? ' new' : '') });
    t.setAttribute('role', 'button');
    t.setAttribute('aria-pressed', String(sel.includes(id)));
    t.onclick = () => {
      if (busy || run.phase !== 'round') return;
      // with double-tap to discard on, a second tap on the same tile right away discards it alone
      const now = Date.now();
      if (settings.rogueDoubleTap && lastTap.id === id && now - lastTap.t < 400) {
        lastTap = {};
        const before = sel;
        sel = [id];
        if (R.canDiscard(run, sel)) { doDiscard(); return; }
        sel = before.includes(id) ? before : before.concat(id);
        drawHand();
        return;
      }
      lastTap = { id, t: now };
      sel = sel.includes(id) ? sel.filter((x) => x !== id) : sel.concat(id);
      drawHand();
    };
    hand.appendChild(t);
  }
  hand.style.setProperty('--cols', Math.ceil(r.hand.length / 2));
  drawPreview();
  drawActions();
}

const GROUP_NAME = { chi: 'rogue.group.run', pon: 'rogue.group.triplet', kan: 'rogue.group.quad' };
const GROUP_SHORT = { chi: 'rogue.group.run.short', pon: 'rogue.group.triplet.short', kan: 'rogue.group.quad.short' };

function drawPreview() {
  const r = run.round;
  const name = $('#rgHname'), chips = $('#rgChips'), mult = $('#rgMult'), yk = $('#rgYaku');
  if (!name || busy) return;
  $('#rgStage').innerHTML = '';
  // how far the hand is from a win: only with the hints setting on
  const away = awayFromWin(r.hand, r.melds.length);
  $('#rgAway').hidden = !settings.rogueHints;
  $('#rgAway').innerHTML = away < 0 ? txt('rogue.awayWin') : txt('rogue.away', { n: away + 1 });
  $('#rgAway').classList.toggle('win', away < 0);
  const cm = $('.rg-cm');
  if (run.phase === 'over') {
    cm.hidden = true;
    name.textContent = txt('rogue.outOfMoves');
    yk.innerHTML = `<p class="rg-note2">${txt('rogue.outOfMovesNote')}</p>`;
    return;
  }
  cm.hidden = false;
  yk.innerHTML = '';
  if (R.stuck(run)) {
    // nothing left but a zodiac card
    cm.hidden = true;
    name.textContent = txt('rogue.outOfMoves');
    yk.innerHTML = `<p class="rg-note2">${txt('rogue.rescueNote')}</p>`;
    return;
  }
  if (!sel.length) {
    name.textContent = txt('rogue.pickTiles');
    chips.textContent = '0'; mult.textContent = '0';
    return;
  }
  const kind = R.playKind(run, sel);
  if (kind === 'win') {
    // the same reading the play will score, charms and all, shown before tiles and charms add theirs
    const p = scorePlay(sel, R.scoreContext(run));
    name.textContent = handName(p);
    chips.textContent = fmt(p.base.chips);
    mult.textContent = fmt(p.base.mult);
    yk.innerHTML = p.yaku.map((y) => yakuChip(y)).join('') + (p.kans.length && R.doraLeft(run) ? `<p class="rg-note2">${txt('rogue.kanWinNote', { n: Math.min(p.kans.length, R.doraLeft(run)) })}</p>` : '');
    return;
  }
  cm.hidden = true;
  const kanNote = () => txt(R.doraLeft(run) ? 'rogue.kanNote' : 'rogue.kanNoteFull');
  const note = (s) => { yk.innerHTML = `<p class="rg-note2">${s}</p>`; };
  if (kind === 'upgrade') { name.textContent = txt('rogue.upgrade'); note(kanNote()); return; }
  if (kind === 'group') {
    const gs = R.playGroups(run, sel);
    name.textContent = gs.length === 1 ? txt(GROUP_NAME[groupKind(gs[0])]) : txt('rogue.groupsN', { n: gs.length, list: gs.map((g) => txt(GROUP_SHORT[groupKind(g)])).join(', ') });
    note(gs.every((g) => g.length === 4) ? kanNote() : isOpen(r.melds) ? txt('rogue.groupNoteOpen') : txt('rogue.groupNote'));
    return;
  }
  name.textContent = txt('rogue.notAPlay');
  const n = 14 - 3 * r.melds.length;
  note(R.owesDiscard(run) ? txt('rogue.notAPlay.owes') : r.riichi ? txt('rogue.notAPlay.riichi', { n }) : txt('rogue.notAPlay.hint', { n }));
}

function handName(p) {
  const kind = p.open ? txt('rogue.openHand') : txt('rogue.closedHand');
  return p.limit && p.han >= 5 ? txt('rogue.winLimit', { kind, limit: yakuName(p.limit) }) : kind;
}
const yakuChip = (y) => `<span class="rg-y">${yakuName(y.name)} <b>${y.han}</b>${y.lvl > 1 ? `<small>${txt('rogue.lvl', { n: y.lvl })}</small>` : ''}</span>`;

function drawActions() {
  const r = run.round;
  const acts = $('#rgActs');
  if (!acts) return;
  acts.innerHTML = '';
  if (run.phase === 'over') {
    acts.appendChild(btn(txt('rogue.gameOver'), 'danger solid rg-gameover', () => { review = false; render(); }));
    return;
  }
  const lim = R.limits(run);
  const wins = settings.rogueHints ? winsInside(r.hand, r.melds.length, run.reds) : [];
  const find = btn(txt('rogue.findWin'), 'ghost small rg-find', () => {
    if (busy) return;
    const ctx = R.scoreContext(run);
    const best = wins.map((ids) => scorePlay(ids, ctx)).filter(Boolean).sort((a, b) => b.total - a.total)[0];
    if (best) sel = best.ids.slice();
    drawHand();
  });
  find.hidden = !wins.length;
  const riichiName = txt(R.isDoubleRiichi(run) ? 'rogue.riichiDouble' : 'rogue.riichi');
  const riichi = btn(riichiName, 'small rg-riichi', async () => {
    if (busy || !R.canRiichi(run)) return;
    if (!await ask({ title: txt('rogue.riichiTitle', { riichi: riichiName }), body: txt(R.isDoubleRiichi(run) ? 'rogue.riichiBody.double' : run.single ? 'rogue.riichiBody.single' : 'rogue.riichiBody'), ok: riichiName })) return;
    R.declareRiichi(run); save(); render();
  });
  riichi.hidden = !R.canRiichi(run);
  const kind = R.playKind(run, sel);
  const playB = btn(kind === 'win' ? txt('rogue.playHand') : kind === 'upgrade' ? txt('rogue.addKan') : kind === 'group' ? txt('rogue.playGroup', { n: R.playGroups(run, sel).length }) : txt('rogue.play'), 'rg-play', () => doPlay());
  if (kind === 'group' && !isOpen(r.melds) && R.playGroups(run, sel).some((g) => g.length === 3)) playB.appendChild(el('small', '', txt('rogue.opensHand')));
  playB.disabled = busy || !kind;
  const fee = R.discardFee(run);
  const disB = btn(sel.length > lim.swap ? (lim.swap === 1 ? txt('rogue.discardOne') : txt('rogue.discardMax', { n: lim.swap })) : sel.length ? txt('rogue.discardN', { n: sel.length }) : txt('rogue.discard'), 'rg-discard', () => doDiscard());
  disB.disabled = busy || !R.canDiscard(run, sel);
  if (fee) disB.appendChild(el('small', '', txt('rogue.discardFee', { money: money(fee) })));
  const clear = btn(txt('rogue.clear'), 'ghost small', () => { sel = []; drawHand(); });
  clear.hidden = !sel.length;
  const side = el('div', 'rg-acts-side');
  side.appendChild(riichi);
  side.appendChild(find);
  side.appendChild(clear);
  acts.appendChild(disB);
  acts.appendChild(side);
  acts.appendChild(playB);
}

function afterMove() {
  sel = [];
  save();
  if (run.phase === 'over') { endRun(); review = run.lost === 'stuck'; }
  render();
}

function doDiscard() {
  if (busy || !R.discard(run, sel)) return;
  afterMove();
}

async function doPlay() {
  if (busy || !R.canPlay(run, sel)) return;
  // tiles count in hand order, so the count-up runs left to right
  const ids = sel.slice().sort((a, b) => a - b);
  if (R.playKind(run, ids) !== 'win') { R.play(run, ids); afterMove(); return; }
  busy = true;
  fast = false;
  const res = R.play(run, ids);
  save();
  sel = [];
  // kans in the hand have just turned over more indicators
  if (res.kans.length) $('.rg-stat.dora').replaceWith(doraStat());
  await countUp(res);
  busy = false;
  if (res.outcome === 'lost') endRun();
  render();
  if (run.cashout?.burnt.length) burntNote(run.cashout.burnt);
}

// Plays the score out step by step: the tiles, the yaku, every charm that adds something.
// A tap anywhere skips to the end.
async function countUp(res) {
  const stage = $('#rgStage'), chips = $('#rgChips'), mult = $('#rgMult'), name = $('#rgHname'), yk = $('#rgYaku');
  const hand = $('#rgHand');
  for (const id of res.ids) hand.querySelector(`[data-id="${id}"]`)?.classList.add('gone');
  for (const b of document.querySelectorAll('#rgActs button')) b.disabled = true;
  const skip = () => { fast = true; };
  $('#rogue').addEventListener('pointerdown', skip);
  const wait = (ms) => (fast ? Promise.resolve() : sleep(ms));
  stage.innerHTML = '';
  stage.style.setProperty('--n', Math.max(15, res.scored.length + 1));
  $('.rg-cm').hidden = false;
  const tiles = new Map();
  for (const id of res.scored) {
    const t = tileEl(id);
    tiles.set(id, t);
    stage.appendChild(t);
  }
  name.textContent = handName(res);
  yk.innerHTML = '';
  const show = (s) => { chips.textContent = fmt(Math.floor(s.tc)); mult.textContent = fmt(s.tm); };
  const bump = (node, text, cls) => {
    if (!node || fast) return;
    const b = el('span', 'rg-bump ' + cls, text);
    node.appendChild(b);
    node.classList.remove('pulse'); void node.offsetWidth; node.classList.add('pulse');
    setTimeout(() => b.remove(), 700);
  };
  await wait(250);
  for (const s of res.steps) {
    show(s);
    if (s.k === 'yaku') { yk.insertAdjacentHTML('beforeend', yakuChip({ name: s.name, han: s.han, lvl: s.lvl })); await wait(260); }
    else if (s.k === 'tile') { bump(tiles.get(s.id), `+${s.add}`, 'c'); await wait(110); }
    else if (s.k === 'dead') { tiles.get(s.id)?.classList.add('dim'); await wait(60); }
    else if (s.k === 'charm') {
      const card = document.querySelector(`.rg-charms .rg-card[data-at="${s.at}"]`);
      const text = s.xmult ? `×${fmt(s.xmult)}` : s.mult ? `+${fmt(s.mult)}` : `+${fmt(s.chips)}`;
      bump(card, text, s.chips && !s.mult && !s.xmult ? 'c' : 'm');
      if (s.id !== undefined) bump(tiles.get(s.id), text, s.chips && !s.mult && !s.xmult ? 'c' : 'm');
      await wait(s.id !== undefined ? 160 : 320);
    } else await wait(220);
  }
  name.innerHTML = `${handName(res)} <b class="rg-total">= ${fmt(res.total)}</b>`;
  await wait(500);
  const sc = $('#rgScore'), fill = $('#rgFill');
  const target = run.round?.target || run.cashout?.target || res.total;
  const n = fast ? 1 : 14;
  for (let i = 1; i <= n; i++) {
    const v = Math.round((res.total * i) / n);
    if (sc) sc.textContent = fmt(v);
    if (fill) fill.style.width = Math.min(100, (v / target) * 100) + '%';
    for (const p of document.querySelectorAll('.rg-bonus-at')) p.classList.toggle('on', v >= +p.dataset.at);
    await wait(30);
  }
  await wait(fast ? 0 : 600);
  $('#rogue').removeEventListener('pointerdown', skip);
}

function burntNote(ids) {
  openSheet((card, done) => {
    sheetHead(card, txt('rogue.burntTitle'), { close: done });
    for (const id of ids) card.appendChild(el('p', '', txt('rogue.burnt', { name: charmName(id) })));
    const b = el('div', 'sheet-btns');
    b.appendChild(btn(txt('common.ok'), '', done));
    card.appendChild(b);
  });
}

// ---------------------------------------------------------------- cashing out

function cashoutPanel() {
  const co = run.cashout;
  const p = el('div', 'rg-panel rg-cashout');
  p.appendChild(el('h2', '', txt('rogue.cleared', { name: blindName(run.blind) })));
  p.appendChild(el('p', 'sub', txt('rogue.clearedScore', { score: fmt(co.score), target: fmt(co.target) })));
  const list = el('div', 'rg-lines');
  for (const l of co.lines) {
    const label = l.k === 'charm' ? charmName(l.id) : txt(`rogue.pay.${l.k}`, { n: l.count || 0 });
    list.appendChild(el('div', 'rg-line', `<span>${label}</span><b>${money(l.n)}</b>`));
  }
  p.appendChild(list);
  p.appendChild(bonusRow(co.target, co.score));
  p.appendChild(btn(txt('rogue.cashOut', { money: money(co.total) }), 'big', () => { R.cashOut(run); save(); if (run.phase === 'won') endRun(); render(); }));
  return p;
}

// ---------------------------------------------------------------- the shop

function shopView(body) {
  const shop = run.shop;
  const box = el('div', 'rg-shop');
  box.appendChild(el('h2', 'rg-h', txt('rogue.shop')));
  const items = el('div', 'rg-items');
  shop.items.forEach((it, i) => items.appendChild(offer(it, 'item', i)));
  box.appendChild(items);
  const lower = el('div', 'rg-items low');
  shop.packs.forEach((it, i) => lower.appendChild(offer({ ...it, kind: 'pack' }, 'pack', i)));
  if (shop.voucher) lower.appendChild(offer({ ...shop.voucher, kind: 'voucher' }, 'voucher', 0));
  box.appendChild(lower);
  const btns = el('div', 'rg-shop-btns');
  const rr = btn(txt('rogue.reroll', { money: money(R.rerollCost(run)) }), 'ghost', () => { if (R.reroll(run)) { save(); render(); } });
  rr.disabled = run.money < R.rerollCost(run);
  btns.appendChild(rr);
  btns.appendChild(btn(txt('rogue.nextRound'), '', () => { R.leaveShop(run); save(); render(); }));
  box.appendChild(btns);
  body.appendChild(box);
}

// One thing for sale: its card, what it does, its price and a Buy button.
function offer(it, kind, i) {
  const o = el('div', 'rg-offer' + (it.sold ? ' sold' : ''));
  let card, name, text;
  if (it.kind === 'charm') { card = charmCard(it.id); name = charmName(it.id); text = charmText({ id: it.id }); }
  else if (it.kind === 'zodiac') { card = zodiacCard(it.id); name = zodiacName(it.id); text = zodiacText(it.id); }
  else if (it.kind === 'scroll') {
    card = scrollCard(it.id);
    name = txt('rogue.scrollOf', { name: famName(it.id) });
    // once read, the level it reached
    text = it.sold ? `<b class="rg-lvl">${txt('rogue.levelIs', { n: run.levels[it.id] || 1 })}</b>` : scrollText(it.id);
  } else if (kind === 'pack') {
    card = el('div', 'rg-card pack', `<span class="rg-icon">${ICONS[it.id]}</span><b>${txt(`rogue.pack.${it.id}.name`)}</b>`);
    name = txt(`rogue.pack.${it.id}.name`); text = txt(`rogue.pack.${it.id}.text`);
  } else {
    card = el('div', 'rg-card voucher', `<span class="rg-icon">${ICONS[it.id]}</span><b>${txt(`rogue.voucher.${it.id}.name`)}</b>`);
    name = txt(`rogue.voucher.${it.id}.name`); text = voucherText(it.id);
  }
  o.appendChild(el('span', 'rg-price', it.sold ? txt(it.kind === 'scroll' ? 'rogue.readDone' : 'rogue.sold') : it.price ? money(it.price) : txt('rogue.free')));
  o.appendChild(card);
  const info = el('div', 'rg-otext');
  info.appendChild(el('b', '', name));
  info.appendChild(el('p', '', text));
  if (kind === 'voucher') info.appendChild(el('small', 'rg-tagline', txt('rogue.voucherNote')));
  o.appendChild(info);
  if (!it.sold) {
    const b = btn(kind === 'pack' ? txt('rogue.open') : it.kind === 'scroll' ? txt('rogue.read') : txt('rogue.buy'), 'small', () => { if (R.buy(run, kind, i)) { save(); render(); } });
    b.disabled = !R.canBuy(run, kind, i);
    if (b.disabled && run.money >= it.price) o.appendChild(el('small', 'rg-full', it.kind === 'charm' ? txt('rogue.noRoom') : txt('rogue.noZodiacRoom')));
    o.appendChild(b);
  }
  return o;
}

// ---------------------------------------------------------------- packs

function packView(body) {
  const p = run.pack;
  const box = el('div', 'rg-shop rg-pack');
  box.appendChild(el('h2', 'rg-h', txt(`rogue.pack.${p.kind}.name`)));
  box.appendChild(el('p', 'sub', txt(`rogue.pickFrom.${p.kind}`)));
  const items = el('div', 'rg-items');
  p.choices.forEach((id, i) => {
    const o = el('div', 'rg-offer');
    let card, name, text;
    if (p.kind === 'charm') { card = charmCard(id); name = charmName(id); text = charmText({ id }); }
    else if (p.kind === 'zodiac') { card = zodiacCard(id); name = zodiacName(id); text = zodiacText(id); }
    else { card = scrollCard(id); name = txt('rogue.scrollOf', { name: famName(id) }); text = scrollText(id); }
    o.appendChild(card);
    const info = el('div', 'rg-otext');
    info.appendChild(el('b', '', name));
    info.appendChild(el('p', '', text));
    o.appendChild(info);
    const b = btn(p.kind === 'scroll' ? txt('rogue.read') : txt('rogue.take'), 'small', () => { if (R.pickFromPack(run, i)) { save(); render(); } });
    b.disabled = (p.kind === 'charm' && !R.charmRoom(run)) || (p.kind === 'zodiac' && !R.zodiacRoom(run));
    if (b.disabled) o.appendChild(el('small', 'rg-full', txt(p.kind === 'charm' ? 'rogue.noRoom' : 'rogue.noZodiacRoom')));
    o.appendChild(b);
    items.appendChild(o);
  });
  box.appendChild(items);
  const btns = el('div', 'rg-shop-btns');
  btns.appendChild(btn(txt('rogue.skipPack'), 'ghost', () => { R.pickFromPack(run, -1); save(); render(); }));
  box.appendChild(btns);
  body.appendChild(box);
}

// ---------------------------------------------------------------- the end of a run

function endRun() {
  const s = rogueStats();
  const cleared = run.phase === 'won' ? 8 : run.ante - 1;
  s.bestAnte = Math.max(s.bestAnte, cleared);
  s.bestHand = Math.max(s.bestHand, run.stats.best);
  if (run.phase === 'won' && !run.endless) s.wins++;
  writeJSON(STATS_KEY, s);
}

function endView(body) {
  const won = run.phase === 'won';
  const p = el('div', 'rg-panel rg-end' + (won ? ' won' : ''));
  p.appendChild(el('div', 'rg-end-icon', won ? '🏆' : '🏮'));
  p.appendChild(el('h2', '', won ? txt('rogue.wonTitle') : txt('rogue.overTitle')));
  const lost = run.lost === 'stuck' ? 'rogue.overStuck' : 'rogue.overShort';
  p.appendChild(el('p', 'sub', won ? txt('rogue.wonText') : txt(lost, { ante: run.ante, blind: blindName(run.blind), score: fmt(run.round?.score || 0), target: fmt(run.round?.target || 0) })));
  const s = rogueStats();
  const rows = [
    [txt('rogue.stat.best'), fmt(run.stats.best)],
    [txt('rogue.stat.played'), fmt(run.stats.played)],
    [txt('rogue.stat.wins'), fmt(run.stats.wins)],
    [txt('rogue.stat.bestEver'), fmt(s.bestHand)],
    [txt('rogue.stat.bestAnte'), fmt(s.bestAnte)],
  ];
  p.appendChild(el('div', 'rg-lines', rows.map(([a, b]) => `<div class="rg-line"><span>${a}</span><b>${b}</b></div>`).join('')));
  if (run.stats.bestName?.length) p.appendChild(el('p', 'sub', txt('rogue.bestWas', { list: run.stats.bestName.map(yakuName).join(', ') })));
  const btns = el('div', 'sheet-btns');
  if (won) btns.appendChild(btn(txt('rogue.endless'), 'ghost', () => { R.goEndless(run); save(); render(); }));
  btns.appendChild(btn(txt('rogue.newRun'), '', () => openRogue({ fresh: true })));
  btns.appendChild(btn(txt('rogue.toMenu'), 'ghost', () => { try { localStorage.removeItem(RUN_KEY); } catch { /* ignore */ } setExtraReds([]); onExit(); }));
  p.appendChild(btns);
  body.appendChild(p);
}

// ---------------------------------------------------------------- run info and how to play

function runInfoSheet() {
  if (busy) return;
  openSheet((card, done) => {
    sheetHead(card, txt('rogue.runInfo'), { close: done });
    card.appendChild(el('h3', 'rg-sub', txt('rogue.levels')));
    card.appendChild(el('p', 'sub', txt('rogue.levelsIntro')));
    const t = el('table', 'rg-levels');
    t.innerHTML = `<thead><tr><th>${txt('rogue.col.yaku')}</th><th>${txt('rogue.col.level')}</th><th>${txt('rogue.col.bonus')}</th></tr></thead>`;
    const tb = el('tbody');
    for (const f of FAMILIES) {
      const lvl = run.levels[f.id] || 1;
      tb.appendChild(el('tr', lvl > 1 ? 'up' : '', `<td>${f.id === 'dora' ? txt('rogue.levels.dora') : famName(f.id)}</td><td>${lvl}</td><td>${lvl > 1 ? `${chipsTag(`+${(lvl - 1) * f.chips}`)} ${multTag(`+${(lvl - 1) * f.mult}`)}` : '–'}</td>`));
    }
    t.appendChild(tb);
    card.appendChild(t);
    card.appendChild(el('h3', 'rg-sub', txt('rogue.vouchers')));
    if (!run.vouchers.length) card.appendChild(el('p', 'sub', txt('rogue.noVouchers')));
    for (const v of run.vouchers) card.appendChild(el('p', '', `${ICONS[v]} <b>${txt(`rogue.voucher.${v}.name`)}</b>: ${voucherText(v)}`));
    card.appendChild(el('h3', 'rg-sub', txt('rogue.thisBoss')));
    card.appendChild(el('p', '', `<b>${txt(`rogue.boss.${run.boss}.name`)}</b>: ${bossText(run.boss)}`));
  });
}

function howToSheet() {
  if (busy) return;
  openSheet((card, done) => {
    sheetHead(card, txt('rogue.howTo'), { close: done });
    const box = el('div', 'rg-howto', paras(txt('rogue.howToText', { chips: chipsTag(txt('rogue.chips')), mult: multTag(txt('rogue.mult')) })));
    card.appendChild(box);
  });
}

