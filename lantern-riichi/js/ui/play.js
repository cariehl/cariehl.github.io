// Playing a game: the agents for you and the bots, the American table and focus mode, the
// game loop's events, finishing a game, leaving the table and the pause menu.

import * as W from '../wallet.js';
import { AmericanGame } from '../american/game.js';
import { ChineseGame } from '../chinese/game.js';
import { cnBotReaction, cnBotTurn } from '../chinese/bots.js';
import { cnTileLongName, cnType } from '../chinese/tiles.js';
import { createAmericanTable } from '../american/table.js';
import { amTileLongName, amType } from '../american/tiles.js';
import { botReaction, botTurn, personaById } from '../bots.js';
import { createFocus } from '../focus.js';
import { Game, roundName } from '../game.js';
import { mulberry32 } from '../table-game.js';
import { addGame, makeRecord } from '../history.js';
import { createRecorder } from '../replay.js';
import { WIND_NAMES, tileLongName, typeOf } from '../tiles.js';
import { keepData } from './data.js';
import { $, btn, el, fmt, show, signed, sleep } from './dom.js';
import { renderMenu } from './menu.js';
import { addCashOut, deltasEl, endSheet, handSheet } from './results.js';
import { settingToggles } from './settings-sheet.js';
import { openSheet, sheetHead } from './sheets.js';
import { PER_POINT, SAVE_KEY, botDelay, discardStyle, game, holdBots, modeName, myAvatar, myName, myOpps, pauseFor, saveSettings, saveWallet, seats, setGame, setSeats, settings, shownScores, ui, waitUnpaused, wallet, writeJSON } from './state.js';
import { render, updateMatches, visibleRemaining } from './table.js';
import { flowersEl, meldEl, setCnTiles, tileEl, typeTile } from './tile-els.js';
import { applyLooks } from './looks.js';

// ---------------------------------------------------------------- agents

const human = {
  decideTurn(g, seat, opts) {
    const p = g.h.players[seat];
    if (opts.canTsumo && settings.autoWin) return { type: 'tsumo' };
    // in riichi the drawn tile goes out by itself, as slowly as a bot's turn
    if (p.riichi && settings.riichiAutoDiscard && !opts.canTsumo && !opts.ankan.length) return sleep(botDelay()).then(waitUnpaused).then(() => ({ type: 'discard', tile: opts.drawn }));
    return new Promise((resolve) => {
      ui.turn = { opts, resolve: (a) => { ui.turn = null; ui.selected = null; ui.riichiMode = false; ui.kanPick = false; resolve(a); } };
      render();
    });
  },
  decideReaction(g, seat, tile, from, opts) {
    if (opts.ron && settings.autoWin) return { type: 'ron' };
    if (!opts.ron && settings.noCalls) return { type: 'pass' };
    return new Promise((resolve) => {
      ui.react = { tile, from, opts, resolve: (a) => { ui.react = null; render(); resolve(a); } };
      render();
    });
  },
};

// the pause menu holds the bots until it closes

// The riichi bots, or with cn the Hong Kong ones (js/chinese/bots.js), which play the same shape.
function botAgent(persona, cn = false) {
  const turn = cn ? cnBotTurn : botTurn, react = cn ? cnBotReaction : botReaction;
  return {
    async decideTurn(g, seat, opts) {
      await sleep(botDelay());
      await waitUnpaused();
      return turn(g, seat, opts, persona);
    },
    // a call (or ron) takes as long as a turn would; passing stays instant
    async decideReaction(g, seat, tile, from, opts) {
      const a = react(g, seat, tile, from, opts, persona);
      if (a && a.type !== 'pass') {
        await sleep(botDelay());
        await waitUnpaused();
      }
      return a;
    },
  };
}

// The American table (js/american/table.js), given what it needs from this page.
export const AM = createAmericanTable({
  $, el, btn, sleep, fmt, signed, tileEl, openSheet, sheetHead, callout, settings, saveSettings, ui,
  game: () => game,
  seats: () => seats,
  speed: botDelay,
  waitUnpaused: () => waitUnpaused(),
  discardStyle: () => discardStyle(),
  render: () => render(),
  renderFocus: () => FOCUS.render(),
  hintShown: () => FOCUS.hintShown(),
  updateMatches: () => updateMatches(),
  deltasEl: (dl, sc) => deltasEl(dl, sc),
  addCashOut: (card, btns, rec, done) => addCashOut(card, btns, rec, done),
  helperPersona: () => personaById('kuma'),
  pauseFor: () => pauseFor(),
});

// Focus mode (js/focus.js): a big hand and a panel in place of the table.
export const FOCUS = createFocus({
  $, el, settings, ui, saveSettings, typeTile,
  game: () => game,
  seats: () => seats,
  render: () => render(),
  visibleRemaining: (s, h) => visibleRemaining(s, h),
  amHands: (box) => AM.focusHands(box),
  info: () => (game.mode === 'american' ? AM.focusInfo() : riichiFocusInfo()),
});

function riichiFocusInfo() {
  const g = game, H = g.h;
  return {
    rows: [['Man', [0, 1, 2, 3, 4, 5, 6, 7, 8]], ['Pin', [9, 10, 11, 12, 13, 14, 15, 16, 17]], ['Sou', [18, 19, 20, 21, 22, 23, 24, 25, 26]], ['Honors', [27, 28, 29, 30, 31, 32, 33]]],
    unseen: visibleRemaining(0, H.players[0].hand),
    wall: H.wall.length,
    typeTile,
    tile: tileEl,
    exposures: (s) => H.players[s].melds.map(meldEl).concat(H.players[s].flowers && H.players[s].flowers.length ? [flowersEl(H.players[s].flowers)] : []),
    discards: (s) => H.players[s].discards,
    seatLine: (s) => {
      const p = H.players[s], w = g.seatWind(s);
      return `${p.riichi ? '<span class="riichi-tag">Riichi</span>' : ''}${WIND_NAMES[w]}${w === 0 ? ' · dealer' : ''} · ${fmt(shownScores(g)[s])}`;
    },
  };
}

// One line in focus mode's log for each thing that happens at the table.
let lastCaller = null;
function logEvent(type, d, g) {
  const names = seats.map((s) => s.name);
  const am = g.mode === 'american', cn = g.mode === 'chinese';
  const tn = (id) => (am ? amTileLongName(amType(id)) : id >= 152 ? cnTileLongName(cnType(id)) : tileLongName(typeOf(id)));
  const tt = (t) => (am ? amTileLongName(t) : tileLongName(t));
  const say = (x) => { FOCUS.note(x); };
  switch (type) {
    case 'handStart': FOCUS.reset(); ui.peek = null; ui.order = null; lastCaller = null; say(am ? g.handName() : !cn && g.isAllLast ? `${roundName(g.round)}, All Last` : roundName(g.round)); break;
    case 'charleston': {
      say(`Everyone passed tiles to the ${{ 1: 'right', 2: 'across', 3: 'left' }[d.dir].replace('across', 'player across')}.`);
      // who passed blind, and how many
      if (d.blind) d.blind.forEach((k, s) => { if (k) say(`${s === 0 ? 'You' : names[s]} passed ${k === 1 ? '1 tile' : `${k} tiles`} blind.`); });
      break;
    }
    case 'courtesy': say(`You passed ${d.counts[0] === 1 ? '1 tile' : `${d.counts[0]} tiles`} across in the courtesy pass.`); break;
    case 'discard':
      // "Rin called 5 Bam from Kuma (pung), discarded Flower" reads as one move
      // a peek at the discard hints lasts until your discard
      if (d.seat === 0) ui.peek = null;
      if (lastCaller === d.seat) FOCUS.amend(`, discarded ${tn(d.tile)}`);
      else say(`${names[d.seat]} discarded ${tn(d.tile)}${d.riichi ? ' and declared riichi' : ''}`);
      lastCaller = null;
      break;
    case 'call': {
      lastCaller = d.seat;
      const what = am ? { 3: 'pung', 4: 'kong', 5: 'quint', 6: 'sextet' }[d.exposure.n] : (cn ? CN_CALLS : { pon: 'pon', chi: 'chi', minkan: 'kan' })[d.type];
      const t = am ? d.exposure.t : typeOf(d.meld.called ?? d.meld.tiles[0]);
      say(`${names[d.seat]} called ${what} on ${tt(t)} from ${names[d.from]}`);
      break;
    }
    case 'swap': say(`${names[d.seat]} swapped for a joker in ${d.owner === d.seat ? 'their own' : `${names[d.owner]}’s`} exposure`); break;
    case 'kan': say(`${names[d.seat]} declared a ${cn ? 'kong' : 'kan'}`); break;
    case 'flower': say(`${names[d.seat]} set aside ${d.tiles.map(tn).join(', ')}`); break;
    case 'handEnd': say(d.kind === 'mahjong' ? `${names[d.wins[0].seat]} made Mahjong!` : d.kind === 'ron' || d.kind === 'tsumo' ? `${d.wins.map((w) => names[w.seat]).join(' and ')} won by ${d.kind}.` : 'The hand ended in a draw.'); break;
  }
}

// ---------------------------------------------------------------- game flow

// demo (optional): a game type for a practice table (the table tour, js/ui/tour.js). It's a
// friendly game that costs nothing, is never saved and leaves no history; you deal first, so
// the table waits on you from the start. In American it skips the Charleston, so the table is
// already in play, as the tour's example discards suggest.
export async function startGame(save, { demo = null } = {}) {
  const opp = save ? save.opponents : myOpps().slice();
  const personas = opp.map(personaById);
  const stake = W.stakeById(save ? save.stake || 'free' : demo ? 'free' : settings.stake);
  const mode = modeName(save ? save.state.mode : demo || settings.mode);
  const american = mode === 'american', chinese = mode === 'chinese';
  const length = save ? save.state.length : demo ? 'east' : settings.length;
  const endless = length === 'endless';
  // endless: the coins you bring become your starting points, and each opponent starts with the same
  const bring = save ? save.bring || 0 : endless ? W.clampBring(wallet, stake, settings.bring ?? stake.buyIn) : 0;
  if (!save && !demo) {
    if (endless ? !W.canEndless(wallet, stake) || !W.payIn(wallet, bring) : !W.payBuyIn(wallet, stake)) { renderMenu(); return; }
    saveWallet();
  }
  const startScores = endless && !save ? W.endlessStartScores(stake, bring, PER_POINT(mode)) : null;
  const av = myAvatar();
  // seat 0 is "You" in the game's own messages; tag is the name on your card at the table
  setSeats([{ name: 'You', tag: myName(), emoji: av.emoji, color: av.color, persona: null, style: 'You' }].concat(
    // the same opponent in two seats: number the repeats so the table can tell them apart
    personas.map((p, i) => {
      const dup = personas.filter((q) => q.id === p.id).length > 1;
      const nth = personas.slice(0, i + 1).filter((q) => q.id === p.id).length;
      return { name: dup ? `${p.name} ${nth}` : p.name, emoji: p.emoji, color: p.color, persona: p.id, style: p.style };
    }),
  ));
  let seed = (Math.random() * 2 ** 31) | 0;
  // a practice table deals to you: the first number a game draws picks the first dealer
  if (demo) while (Math.floor(mulberry32(seed)() * 4) !== 0) seed++;
  const resume = save ? save.state : null;
  if (american) {
    const agents = [AM.human, ...personas.map(AM.botAgent)];
    setGame(new AmericanGame({ agents, length, seed, hooks: { event: onEvent }, resume, cardId: settings.amCard, startScores, noCharleston: !!demo }));
  } else if (chinese) {
    const agents = [human, ...personas.map((p) => botAgent(p, true))];
    setGame(new ChineseGame({ agents, length, seed, hooks: { event: onEvent }, resume, startScores }));
  } else {
    const agents = [human, ...personas.map((p) => botAgent(p))];
    setGame(new Game({ agents, length, seed, hooks: { event: onEvent }, resume, startScores }));
  }
  game.opponents = opp;
  game.demo = !!demo;
  game.stake = stake;
  game.bring = bring;
  game.recorder = createRecorder(save && save.replays ? save.replays : []);
  Object.assign(ui, { held: null, seen: null, turn: null, react: null, selected: null, riichiMode: false, reveal: false, pass: null, vote: null, courtesy: null, swapPick: false, fresh: null, amPin: null, lastDiscard: null });
  FOCUS.reset();
  document.body.classList.toggle('american', american);
  document.body.classList.toggle('chinese', chinese);
  setCnTiles(chinese);
  applyLooks();
  show('game');
  const g = game;
  try {
    await g.run();
  } catch (e) {
    if (e && e.message === 'quit') return;
    console.error(e);
    alert('Something went wrong: ' + e.message);
  }
}

// Hong Kong calls by their Hong Kong names: in the log, and called out at the table with the
// Cantonese word (上 for a chow, 碰 pung, 槓 kong).
const CN_CALLS = { pon: 'pung', chi: 'chow', minkan: 'kong' };
const CN_CALLOUTS = { pon: 'Pung 碰', chi: 'Chow 上', minkan: 'Kong 槓' };

class Quit extends Error { constructor() { super('quit'); } }

async function onEvent(type, d, g) {
  if (g !== game) throw new Quit(); // the player left this game
  await waitUnpaused();
  if (g !== game) throw new Quit();
  g.recorder.event(type, d, g);
  logEvent(type, d, g);
  // keep the table on the scores from before the payout until the round summary is closed
  if (type === 'handEnd') ui.held = { scores: ui.seen ? ui.seen.scores : g.scores.slice(), sticks: ui.seen ? ui.seen.sticks : g.sticks };
  else ui.seen = { scores: g.scores.slice(), sticks: g.sticks };
  try {
    await playEvent(type, d, g);
  } finally {
    if (type === 'handEnd' && ui.held) { ui.held = null; if (g === game) render(); }
  }
}

async function playEvent(type, d, g) {
  if (g.mode === 'american') {
    if (type === 'handStart' && !g.demo) writeJSON(SAVE_KEY, { state: g.handStartSnapshot, opponents: g.opponents, stake: g.stake.id, bring: g.bring, replays: g.recorder.replays });
    if (type === 'gameEnd') await finishGame(d, g);
    else await AM.onEvent(type, d, g);
    if (g !== game) throw new Quit();
    return;
  }
  switch (type) {
    case 'handStart':
      ui.reveal = false;
      ui.lastDiscard = null;
      if (!g.demo) writeJSON(SAVE_KEY, { state: g.handStartSnapshot, opponents: g.opponents, stake: g.stake.id, bring: g.bring, replays: g.recorder.replays });
      render();
      await callout(`${g.mode !== 'chinese' && g.isAllLast ? 'All Last' : roundName(g.round)}${g.honba ? ` · ${g.honba} honba` : ''}`, null, 1000);
      break;
    case 'flower':
      render();
      if (!d.deal) await callout(d.tiles.length > 1 ? 'Flowers 花' : 'Flower 花', d.seat, 550);
      break;
    case 'draw':
      ui.lastDiscard = null; // the discard can no longer be called
      render();
      break;
    case 'discard':
      ui.lastDiscard = d.seat;
      render(true);
      if (d.riichi) await callout('Riichi', d.seat, 750);
      break;
    case 'call':
      ui.lastDiscard = null;
      render();
      await callout((g.mode === 'chinese' ? CN_CALLOUTS : { pon: 'Pon', chi: 'Chi', minkan: 'Kan' })[d.type], d.seat, 650);
      break;
    case 'kan':
      render();
      await callout(g.mode === 'chinese' ? CN_CALLOUTS.minkan : 'Kan', d.seat, 650);
      break;
    case 'riichi':
    case 'dora':
      render();
      break;
    case 'handEnd':
      ui.reveal = true;
      render();
      if (d.kind === 'ron' || d.kind === 'tsumo') {
        for (const w of d.wins) await callout(g.mode === 'chinese' ? (d.kind === 'ron' ? 'Mahjong 食糊' : 'Self-drawn 自摸') : d.kind === 'ron' ? 'Ron' : 'Tsumo', w.seat, 800);
      } else await sleep(600);
      await handSheet(d, g);
      break;
    case 'gameEnd':
      await finishGame(d, g);
      break;
  }
  if (g !== game) throw new Quit();
}

async function finishGame(d, g) {
  if (g.demo) return; // a practice table never gets this far, but if it did it would leave no trace
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
  const me = d.final.find((f) => f.seat === 0);
  const money = g.endless ? W.settleEndless(wallet, g.stake, g.bring, g.scores[0] / PER_POINT(g.mode))
    : W.settleGame(wallet, g.stake, me.points);
  saveWallet();
  const rec = makeRecord(g, seats, g.recorder.replays);
  rec.money = money;
  addGame(rec);
  // a finished game is worth keeping: ask the browser not to clear this site's data
  keepData();
  await endSheet(d, g, money);
}

async function callout(text, seat, ms) {
  const c = $('#callout');
  c.className = seat === null || seat === undefined ? '' : `at-${seat}`;
  c.textContent = text;
  c.hidden = false;
  c.style.animation = 'none';
  void c.offsetWidth;
  c.style.animation = '';
  await sleep(ms);
  c.hidden = true;
}

// Back to the menu; the game (and its buy-in) stays, and restarts from the start of this hand.
export function leaveTable() {
  if (!$('#sheet').hidden) return;
  setGame(null); renderMenu(); show('menu');
}
$('#exitBtn').onclick = () => leaveTable();

// pause menu
$('#pauseBtn').onclick = () => {
  if (!$('#sheet').hidden) return;
  const unpause = holdBots();
  openSheet((card, done0) => {
    const done = () => { done0(); unpause(); };
    sheetHead(card, 'Paused', { close: done });
    card.appendChild(el('p', 'sub', `This is ${game.mode === 'american' ? game.handName() : roundName(game.round)}. If you leave the table, your game and buy-in are kept, and play picks up again from the start of this hand.`));
    const btns = el('div', 'sheet-btns');
    btns.appendChild(btn('Leave table', 'danger', () => { done(); leaveTable(); }));
    card.appendChild(btns);
    settingToggles(card, modeName(game.mode));
  });
};
