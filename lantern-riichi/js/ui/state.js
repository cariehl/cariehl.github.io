// What the interface keeps between moments: settings and the wallet (saved in localStorage),
// the game in play and its seats, the `ui` object of in-progress choices, and the pause gate
// that holds the bots while a sheet is open.

import * as W from '../wallet.js';
import { AM_RULES } from '../american/game.js';
import { AM_PERSONAS, CN_PERSONAS, PERSONAS, SECRET_PERSONA } from '../bots.js';
import { CN_RULES } from '../chinese/game.js';
import { txt } from '../text.js';

// ---------------------------------------------------------------- settings & saves

const SETTINGS_KEY = 'lantern-riichi.settings.v1';
export const SAVE_KEY = 'lantern-riichi.save.v1';
export const settings = Object.assign(
  { mode: 'chinese', amCard: 'lantern-2026', cardPreviews: true, opponents: ['mashi', 'fuku', 'kame'], cnOpponents: ['ping', 'bao', 'koi'], length: 'south', stake: 'low', autoWin: false, noCalls: false, showWaits: true, tileStyle: 'classic', redTint: true, doraTint: true, speed: 'normal', riichiAutoDiscard: true, focus: false, dragSort: true, largeTiles: false, hintBtn: true, focusBtn: true, focusLayout: 'split', focusSort: 'likely', hudTab: 'table', discardHint: 'focus', rogueHints: false, rogueSingle: false, rogueDoubleTap: false },
  readJSON(SETTINGS_KEY) || {},
);
export function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }
export function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } }
// older saves kept corner labels as their own switch
if (settings.tileLabels && settings.tileStyle !== 'clear') settings.tileStyle = 'labels';
delete settings.tileLabels;
// focus mode always has the hand at the bottom now
delete settings.focusLow;
// Tournament mode was removed: the basic game already pays by result, Endless is the cash game
delete settings.tournament;
// Discard hints was a checkbox (on = always) before it had Never / Focus mode / Always
if (settings.discardHint === true) settings.discardHint = 'always';
if (!['never', 'focus', 'always'].includes(settings.discardHint)) settings.discardHint = 'focus';
// The Sort button is gone: the hand stays sorted until you drag a tile (Drag to sort, on by default)
delete settings.sortBtn;
delete settings.autoSort;
// the List, Table and Dashboard focus layouts were replaced by Split and Waits
if (!['split', 'waits', 'matrix'].includes(settings.focusLayout)) settings.focusLayout = 'split';
// opponents are three seats now; older picks could leave fewer than three chosen
// riichi, American and Hong Kong each keep their own three, from their own cast
for (const [key, cast, defs] of [['opponents', PERSONAS, ['mashi', 'fuku', 'kame']], ['amOpponents', AM_PERSONAS, ['dottie', 'hazel', 'pearl']], ['cnOpponents', CN_PERSONAS, ['ping', 'bao', 'koi']]]) {
  const ids = new Set(cast.map((p) => p.id).concat(SECRET_PERSONA.id)); // Sid, the test-only bot (js/bots.js), may be seated by a test
  const list = (Array.isArray(settings[key]) ? settings[key] : []).filter((id) => ids.has(id));
  for (const d of defs) if (list.length < 3) list.push(d);
  settings[key] = list.slice(0, 3);
}
// Discarding has no Auto any more: a phone or tablet starts on two taps, a computer on one
if (!['one', 'two', 'button'].includes(settings.tapMode)) settings.tapMode = matchMedia('(pointer: coarse)').matches ? 'two' : 'one';
// American tile strength is now the discard hint in American games
delete settings.amStrength;
// ◎ is a plain on/off switch for focus mode again; discard hints have their own button
delete settings.focusPress;
// Focus mode is no longer a switch in Settings: only the ◎ button turns it on and off, so
// with that button hidden focus mode stays off rather than leaving you in it with no way out
if (settings.focusBtn === false) settings.focus = false;
export function saveSettings() { writeJSON(SETTINGS_KEY, settings); }
// Fast is what Normal used to be; each step slower is about 1.7× longer.
const SPEED = { slow: 1500, normal: 900, fast: 520 };
export const botDelay = () => SPEED[settings.speed] || SPEED.normal;

const WALLET_KEY = 'lantern-riichi.wallet.v1';
export const wallet = Object.assign(W.newWallet(), readJSON(WALLET_KEY) || {});
export function saveWallet() { writeJSON(WALLET_KEY, wallet); }

// Your icon, in the background colour you picked (or the icon's own).
export function myAvatar() {
  const c = W.cosmeticById(wallet.equipped.avatar) || W.cosmeticById('av-smile');
  return { ...c, color: settings.avatarColor || c.color };
}
export const myName = () => settings.playerName || txt('common.you');

// ---------------------------------------------------------------- the game in play

// Other modules read `game` and `seats` as live bindings; only setGame and setSeats change them.
export let game = null;
export let seats = null; // [{ name, emoji, color, persona, style }]
// While a round summary is up, the table keeps showing the scores and riichi sticks from
// before the hand was paid out (ui.held); they change once the summary is closed.
export const shownScores = (g) => (ui.held ? ui.held.scores : g.scores);
export const shownSticks = (g) => (ui.held ? ui.held.sticks : g.sticks);
export const ui = { turn: null, react: null, selected: null, hover: null, riichiMode: false, reveal: false, kanPick: false, peek: null, order: null };
export function setGame(g) { game = g; }
export function setSeats(s) { seats = s; }

export const isAm = () => settings.mode === 'american';
// A game's mode: 'riichi' (older riichi games and saves have none), 'american' or 'chinese'.
export const modeName = (m) => (m === 'american' || m === 'chinese' ? m : 'riichi');
// the opponents for the chosen game type, and that type's cast
export const OPP_KEY = { riichi: 'opponents', american: 'amOpponents', chinese: 'cnOpponents' };
export const oppKey = () => OPP_KEY[modeName(settings.mode)];
export const myOpps = () => settings[oppKey()];
export const CASTS = { riichi: PERSONAS, american: AM_PERSONAS, chinese: CN_PERSONAS };
export const cast = () => CASTS[modeName(settings.mode)];
// each persona's description for a mode: blurb (riichi), amBlurb, cnBlurb
export const blurbOf = (p, mode = settings.mode) => ({ american: p.amBlurb, chinese: p.cnBlurb })[modeName(mode)] || p.blurb;

// Endless games (js/wallet.js): a point is 1,000 table points in riichi, AM_RULES.pointsPer in
// American and CN_RULES.pointsPer in Hong Kong. Takes the game's mode (true still means American).
export const PER_POINT = (mode) => (mode === true || mode === 'american' ? AM_RULES.pointsPer : mode === 'chinese' ? CN_RULES.pointsPer : 1000);
export const cashValue = (g) => W.cashOutValue(g.stake, g.scores[0] / PER_POINT(g.mode));

// How a tap discards (the Discarding setting): 'one' tap, 'two' taps (lift, then tap again),
// or 'button' (lift, then press Discard).
export function discardStyle() {
  return ['one', 'two', 'button'].includes(settings.tapMode) ? settings.tapMode : 'two';
}

// Corner labels and Clear tiles read in letters, so the seat winds do too.
export const latinWinds = () => settings.tileStyle === 'labels' || settings.tileStyle === 'clear';

// the pause menu holds the bots until it closes
let pauseGate = null;
export const waitUnpaused = () => pauseGate?.promise;
// hold the bots while a sheet (the card, the help) is open over the table; returns the release,
// or null when something else already holds them
export function pauseFor() {
  return pauseGate ? null : holdBots();
}
// hold the bots unconditionally (the pause menu); returns the release
export function holdBots() {
  let release;
  pauseGate = { promise: new Promise((r) => { release = r; }) };
  return () => { pauseGate = null; release(); };
}
