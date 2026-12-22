// The page's entry point (index.html loads this). The interface lives in js/ui/:
//   dom.js            element helpers, number formatting, switching screens
//   state.js          settings, wallet, the game in play and its seats, `ui`, the pause gate
//   tile-els.js       tiles, melds and tile rows as page elements
//   sheets.js         pop-up sheets and the yes/no pop-up
//   looks.js          cosmetics, tile style, focus mode / HUD, where the table buttons sit
//   menu.js           the main menu and starting over a saved game
//   cards.js          American cards: picking, typing in and editing your own
//   wallet-sheets.js  profile, bank and Customize shop
//   play.js           agents, the American table and focus mode, the game loop, pause menu
//   table.js          the riichi table, your hand, action buttons and waits
//   results.js        end-of-hand and end-of-game sheets
//   settings-sheet.js the Settings panel
//   data.js           Your data: backup export and import
//   history-page.js   the history page and replays
//   tour.js           the guided tours of the menu and the table (the menu's ? button)
//   online-table.js   Play with friends: online tables (js/online.js) in the page
// Here: the help panel, then boot.

import { RULES } from './game.js';
import { PERSONAS, AM_PERSONAS, CN_PERSONAS } from './bots.js';
import { CN_RULES } from './chinese/game.js';
import { FAAN_ITEMS } from './chinese/score.js';
import { FAAN_GROUPS } from './chinese/faan-guide.js';
import * as W from './wallet.js';
import { AM_RULES } from './american/game.js';
import { cardById } from './american/card.js';
import { createHelp } from './help.js';
import { $, el, fmt, show } from './ui/dom.js';
import { settings, game, pauseFor, discardStyle } from './ui/state.js';
import { typeTile } from './ui/tile-els.js';
import { openSheet, sheetHead } from './ui/sheets.js';
import { applyLooks } from './ui/looks.js';
import { renderMenu } from './ui/menu.js';
import { playMenuIntro } from './ui/menu-intro.js';
import { profileSheet } from './ui/wallet-sheets.js';
import { menuTour } from './ui/tour.js';
import { joinFromLink } from './ui/online-table.js';

// ---------------------------------------------------------------- help (js/help.js)

const HELP = createHelp({
  el, fmt, typeTile, openSheet, sheetHead, settings, RULES, W, PERSONAS, AM_PERSONAS, AM_RULES, cardById, CN_RULES, CN_PERSONAS, FAAN_GROUPS, FAAN_ITEMS,
  pauseFor: () => (game && !$('#game').hidden ? pauseFor() : null),
  tapMode: () => discardStyle(),
  // at the table, the game in play; on the menu, the game type picked there
  mode: () => (game && !$('#game').hidden ? game.mode : settings.mode),
  // the same flags the menu's Game Type buttons show
  flag: (m) => { const f = document.querySelector(`#modeSeg button[data-v="${m}"] .flag`); return f ? f.cloneNode(true) : null; },
});
$('#helpBtn').onclick = () => { if ($('#sheet').hidden) HELP.open(); };
$('#rulesBtn').onclick = () => HELP.open('rules', settings.mode);

// ---------------------------------------------------------------- boot

applyLooks();
renderMenu();
show('menu');
// the menu's entrance plays only on this first load, once it is drawn (js/ui/menu-intro.js)
playMenuIntro($('#menu'));
// first launch (or the first since names arrived): ask who's playing, then show them around the
// menu, unless they've seen that tour before. An invite link (?join=ABCD) opens the join sheet
// with its code instead of the tour.
if (!settings.playerName) profileSheet().then(() => { if (!joinFromLink() && !settings.menuTourSeen) setTimeout(menuTour, 450); });
else joinFromLink();
