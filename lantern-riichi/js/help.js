// The help panel, titled Game Rules & Info: the ? button at the table and the (i) beside the
// menu's Game Type heading open it. A row of game types picks Riichi, American or Hong Kong, and
// under it three sections, Rules, Yaku (Hands in American, Faan in Hong Kong) and Interface. It
// opens on the game type in play (or picked on the menu). The Yaku tab's list and example hands live in yaku-guide.js.
// ui.js (the entry point) passes `d`: page helpers, the rule and wallet numbers, and the bots.

import { YAKU_GROUPS, groupTypes } from './yaku-guide.js';

export function createHelp(d) {
  const { el, fmt } = d;
  let lastTab = 'rules';

  // A row of tiles in the text: <span data-tiles="234m 55p" data-win="5p">, filled in by tilesIn().
  const T = (tiles, win = '') => `<span class="help-tiles" data-tiles="${tiles}" data-win="${win}"></span>`;
  function tilesIn(box) {
    for (const span of box.querySelectorAll('.help-tiles[data-tiles]')) {
      const win = span.dataset.win ? groupTypes(span.dataset.win)[0] : null;
      const groups = span.dataset.tiles.split(' ').map((g) => { const e = el('span', 'help-grp'); span.appendChild(e); return [e, groupTypes(g)]; });
      // the winning tile: the last tile of its kind in the hand
      let mark = null;
      for (const [e, ts] of groups) ts.forEach((t, i) => { if (t === win) mark = [e, i]; });
      for (const [e, ts] of groups) ts.forEach((t, i) => { const tile = d.typeTile(t, { dora: false }); if (mark && mark[0] === e && mark[1] === i) tile.classList.add('help-win'); e.appendChild(tile); });
      span.removeAttribute('data-tiles');
    }
  }
  const rows = (list, head = null, cls = '') => `<table class="help-table ${cls}">${head ? `<thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>` : ''}<tbody>${list.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

  // ------------------------------------------------------------ riichi

  function riichiRules() {
    const R = d.RULES;
    const S = (n) => `<b class="help-n">${n}</b>`;
    return `
    <h3>The goal</h3>
    <p>Each player holds 13 tiles. On your turn you draw a tile and then discard one. You win when the tile you draw, or a tile someone else discards, completes your hand.</p>
    <p>A complete hand is almost always four <b>sets</b> and a <b>pair</b>. A set is either a run of three numbers in the same suit, or three of the same tile, called a triplet.</p>
    ${T('234m 678p 555s 777z 99p', '9p')}
    <p class="help-cap">Four sets and a pair. The highlighted tile is the one this hand won on.</p>
    <p>A complete hand also needs at least one <b>yaku</b>, which is a scoring pattern like “only tiles from 2 to 8”. The Yaku tab lists them all. A hand with no yaku can’t win, however complete it looks.</p>

    <h3>The tiles</h3>
    <p>There are 136 tiles, four copies of each of these.</p>
    ${rows([
      [`<b>Characters</b><small>1 to 9</small>`, T('1m 5m 9m')],
      [`<b>Dots</b><small>1 to 9</small>`, T('1p 5p 9p')],
      [`<b>Bamboo</b><small>1 to 9</small>`, T('1s 5s 9s')],
      [`<b>Winds</b><small>East, South, West and North</small>`, T('1234z')],
      [`<b>Dragons</b><small>White, Green and Red</small>`, T('567z')],
    ])}
    <p>The 1s and 9s are called <b>terminals</b>, and winds and dragons are <b>honors</b>. One of the four 5s in each suit is red, and each red five you hold adds 1 han to a winning hand.</p>

    <h3>Winning</h3>
    ${rows([
      [`<b class="help-tag">Ron</b>`, 'You win on a tile another player discarded. That player pays the whole value of your hand.'],
      [`<b class="help-tag">Tsumo</b>`, 'You win on a tile you drew yourself. All three other players pay a share.'],
    ])}
    <p>If nobody wins before the wall runs out, the hand is a draw. Players whose hands were one tile from winning collect 3,000 points between them from the players who weren’t.</p>

    <h3>Calling tiles</h3>
    <p>You can take another player’s discard to finish a set. The set goes face up beside your hand, and then you discard.</p>
    ${rows([
      [`<b class="help-tag">Pon</b>`, 'Take a discard from anyone to make a triplet with a pair you hold.'],
      [`<b class="help-tag">Chi</b>`, 'Take a discard from the player on your left to finish a run.'],
      [`<b class="help-tag">Kan</b>`, 'Make a set of all four copies of a tile, from a discard, from your own hand, or by adding a fourth tile to a pon. You draw a replacement tile, and a new dora indicator is turned over.'],
    ])}
    <p>Calling opens your hand. Some yaku need a closed hand, others are worth less once you call, and you can no longer declare riichi. After a call you can’t discard the tile you just took, or the tile at the other end of a run you called.</p>

    <h3>Riichi</h3>
    <p>When your hand is closed and one tile away from winning, you can declare riichi as you discard. It costs a 1,000-point stick, and the next player to win takes the stick. Riichi is a yaku, so it lets a hand with no other yaku win, and it lets you count ura dora when you win. From then on you can’t change your hand, so you discard every tile you draw unless it wins.</p>

    <h3>Dora</h3>
    <p>The tile shown at the top of the screen is the <b>dora indicator</b>. The dora is the next tile after it, so a 3 of dots makes the 4 of dots the dora. After a 9 comes the 1 of the same suit. Winds go East, South, West, North and back to East, and dragons go White, Green, Red and back to White.</p>
    ${T('3p 4p', '4p')}
    <p class="help-cap">The indicator on the left makes the highlighted tile the dora.</p>
    <p>Every dora in your winning hand adds 1 han, but dora on their own aren’t a yaku. When someone wins after declaring riichi, the tile under each indicator is turned over too, and those <b>ura dora</b> count the same way.</p>

    <h3>Furiten</h3>
    <p>You can’t win by ron on any of your waits if one of those tiles is already in your own discards. The same goes for a winning tile you let pass since your last discard, and in riichi a winning tile you let pass keeps you in furiten for the rest of the hand. You can always still win by drawing the tile yourself.</p>

    <h3>Scoring</h3>
    <p>A hand’s value comes mostly from its <b>han</b>, which add up from its yaku and dora. Small extra points called <b>fu</b> come from how the hand is built and how it won, and they only matter below 5 han. The dealer is paid half as much again as anyone else.</p>
    ${rows([
      ['1 to 4 han', 'Depends on the fu', 'Up to 7,700'],
      ['5 han', 'Mangan', '8,000'],
      ['6 or 7 han', 'Haneman', '12,000'],
      ['8 to 10 han', 'Baiman', '16,000'],
      ['11 or 12 han', 'Sanbaiman', '24,000'],
      ['13 han or a yakuman', 'Yakuman', '32,000'],
    ], ['Hand', 'Name', 'Ron for a non-dealer'])}

    <h3>Rounds and the dealer</h3>
    <p>Everyone starts with ${S(fmt(R.startPoints))} points. The East seat deals, and the deal moves to the right after each hand. A dealer who wins, or who is one tile from winning when the wall runs out, deals again, and a <b>honba</b> counter is added. Each honba adds 300 points to the next win.</p>
    <p>A <b>half game</b> plays the East round and then the South round, so everyone deals at least twice. An <b>East round</b> game plays only the East round. If nobody has ${S(fmt(R.returnPoints))} points when the last round ends, play goes on into the next round until someone does. The game also ends as soon as anyone drops below zero, and a dealer who is in first place in the very last hand can end the game by winning or by being one tile from winning.</p>

    <h3>Final results</h3>
    <p>Your final result is your score minus ${fmt(R.returnPoints)}, divided by 1,000, plus a bonus for your place. First place also gets ${S(R.oka)} more, and any riichi sticks still on the table.</p>
    ${rows(R.uma.map((u, i) => [['1st', '2nd', '3rd', '4th'][i], `<b class="${u > 0 ? 'pos' : 'neg'}">${u > 0 ? '+' : '−'}${Math.abs(u)}</b>`]), ['Place', 'Bonus'])}

    <h3>Less common rules</h3>
    <ul>
      <li>Two players can win on the same discard, and both are paid. If three players could win on it, the hand is a draw instead.</li>
      <li>A hand ends in a draw if someone has nine different terminals and honors on their first draw and chooses to stop, if all four players discard the same wind on their first turns, if all four declare riichi, or if four kans are made by different players.</li>
      <li>If every one of your discards was a terminal or honor and none was called, you’re paid as if you won a mangan when the wall runs out.</li>
      <li>If you discard the tile that completes someone’s Big Three Dragons or Big Four Winds, or let them call it, you pay for that hand.</li>
    </ul>
    ${coinsHtml()}
    ${botsHtml(d.PERSONAS, 'blurb')}`;
  }

  function riichiYaku() {
    const valueTag = (v, cls = '') => `<b class="help-han ${cls}">${typeof v === 'number' ? `${v} han` : v === 'Double' ? 'Double yakuman' : v}</b>`;
    let html = `<p>A hand needs at least one yaku to win. Yaku add up, so a hand can have several. Some need a hand with no calls, and some are worth less after you call.</p>
    <div class="help-key"><span>${valueTag(2)} with no calls</span><span>${valueTag(1, 'open')} after calling</span><span><b class="help-closed">No calls</b> needs a closed hand</span></div>`;
    for (const g of YAKU_GROUPS) {
      html += `<h3>${g.title}</h3>`;
      if (g.note) html += `<p>${g.note}</p>`;
      html += '<ul class="help-yaku">';
      for (const y of g.list) {
        const tags = [valueTag(y.han)];
        if (y.open === null) tags.push('<b class="help-closed">No calls</b>');
        else if (y.open !== y.han) tags.push(valueTag(y.open, 'open'));
        html += `<li><div class="hy-head"><b>${y.name}</b><span>${tags.join('')}</span></div><p>${y.desc}</p>${y.ex ? T(y.ex, y.win) : ''}</li>`;
      }
      html += '</ul>';
    }
    return html;
  }

  function riichiInterface() {
    const kp = (n, cls = '') => `<b class="rx-kp ${cls}">${n}</b>`;
    return `
    <h3>Buttons</h3>
    ${rows([
      ['<span class="help-ico">?</span>', 'Opens this help.'],
      ['<span class="help-ico">⚙</span>', 'Pauses the game and opens the settings. You can also leave the table from here.'],
      [`<span class="help-ico">${EXIT_ICON}</span>`, 'Leaves the table. Your game is saved, and play picks up again from the start of this hand.'],
      [`<span class="help-ico">${HINT_ICON}</span>`, HINT_BTN_TEXT],
      ['<span class="help-ico">◎</span>', FOCUS_TEXT],
    ])}
    <p>${BTN_SETTINGS_TEXT}</p>

    <h3>Your turn</h3>
    <p>${tapText()} When you can call a tile, declare riichi or win, buttons for it appear above your hand. Press <b>Skip</b> to let a tile go by.</p>
    <p>${SORT_TEXT()}</p>
    <p>After you declare riichi, each tile you draw that doesn’t win is discarded for you, at the same pace as the bots. You can turn this off in Settings, under Auto-discard in riichi, and discard each tile yourself.</p>
    <p>Once your hand is one tile from winning, the tiles you’re waiting on show above your hand, with how many of each are still unseen. A crossed-out wait has no yaku, so it can’t win. While you’re choosing a discard, lift a tile to see what you would be waiting on without it.</p>

    <h3>Discard hints</h3>
    <p>With discard hints on, each of your tiles gets a mark showing what happens if you discard it.</p>
    ${rows([
      [kp(12, 'best'), 'The best discards are green. The number is how many ready hands you can still reach after discarding that tile, or how many tiles would help when no ready hand is in reach yet.'],
      [kp(7), 'The same count for a tile that isn’t one of the best discards.'],
      [kp('↑', 'back'), 'Discarding this tile takes you a step further from a ready hand.'],
      ['<i class="rx-ks"></i>', 'Once another player is close to winning, a bar under each tile shows how dangerous it is to discard, from green for safe to red for risky.'],
    ])}
    <p>You can choose when the hints show in Settings, under Show discard hint. Set it to Focus mode and they show whenever focus mode is on, or set it to Always to keep them on at the table too.</p>

    <h3>Focus mode</h3>
    <p>Focus mode swaps the table for a large view of your hand and a panel of numbers about it. The tabs at the top of the panel lay those numbers out as Split, Waits or Matrix, and the layout you pick stays for next time.</p>
    <p>On a wide screen the table stays in the middle, and a second panel beside it has two more tabs.</p>
    ${rows([
      ['<b>Tiles</b>', 'How many of each tile you haven’t seen yet, in your hand, the discards or anyone’s calls.'],
      ['<b>Table</b>', 'Each player’s score, how close each opponent looks to winning, their calls and discards, and what just happened.'],
    ], null, 'defs')}
    <p>These are the parts of the hand panel.</p>
    ${rows([
      ['<b>Shanten</b>', 'How many tiles you are from a ready hand. 0 means you’re ready, waiting for one tile to win. It’s also shown for each kind of hand: the standard shape, Seven Pairs and Thirteen Orphans.'],
      ['<b>Tiles that help</b>', 'Every tile that would bring you closer, with how many are left.'],
      ['<b>Discards</b>', 'Each tile you could discard, how many ready hands stay in reach without it, and how dangerous it is.'],
      ['<b>Target hand</b>', 'A ready hand you could reach, its value and what it waits on. Use the arrows to see others, and sort them by most likely or most valuable.'],
      ['<b>Target wait</b>', 'In the Waits layout, one tile or pair of tiles you could win on, how many are left, and the tiles that lead there.'],
      ['<b>All waits in reach</b>', 'Every wait you could reach, with how many are left, how many tiles lead to it, and its best value.'],
    ], null, 'defs')}
    <p>Lift a tile and the panel shows your hand as it would be after discarding it.</p>
    <p>These marks can appear in the panel.</p>
    ${rows([
      ['<span class="rx-rq-all">Needs riichi</span>', 'None of the ready hands in reach has a yaku of its own, so you’ll need to keep your hand closed and declare riichi to win.'],
      ['<span class="rx-f">F</span>', 'You’re in furiten on that wait, so you can only win on it by drawing it yourself.'],
      ['<span class="rx-f some">F</span>', 'You’re in furiten on that wait in some of the hands that lead there.'],
      ['<span class="rx-pinned">★</span>', 'The hand you pinned. Press ★ on a target hand to keep it in view, and the numbers then count toward it.'],
      ['<span class="rx-call">P</span> <span class="rx-call">C</span>', 'You could call pon or chi on that tile toward the hand.'],
      ['<b class="neg">No yaku</b>', 'Winning that way wouldn’t score, so you’d need riichi or a tsumo win.'],
    ])}
    <h3>Hand values</h3>
    <p>A winning hand’s value is shown as a badge like <span class="sbadge">3 han 40 fu</span> in focus mode, your game history and replays. From 5 han the fu no longer matter, so the badge shows the han and the hand’s limit, like <span class="sbadge lim"><span class="sb-v">6 han</span><span class="sb-l">Haneman</span></span>. Tap a badge, or point at it with a mouse, to see the yaku and dora that make up the hand.</p>`;
  }

  // ------------------------------------------------------------ American

  function amRules() {
    const A = d.AM_RULES;
    return `
    <h3>The goal</h3>
    <p>Each player holds 13 tiles. On your turn you draw a tile and then discard one. You win by making one of the hands printed on the card, exactly as written, and calling <b>Mahjong</b>.</p>
    <h3>The tiles</h3>
    <p>There are 152 tiles: four of each tile in three suits from 1 to 9, four of each wind and dragon, eight flowers and eight jokers.</p>
    ${rows([
      ['<b>Suits</b>', 'Craks, Bams and Dots, from 1 to 9.'],
      ['<b>Winds</b>', 'North, East, West and South.'],
      ['<b>Dragons</b>', 'Red goes with Craks, Green with Bams, and White with Dots. The White dragon is called Soap, and it also stands for the zero in year hands like 2026.'],
      ['<b>Flowers</b>', 'All eight count as the same tile.'],
      ['<b>Jokers</b>', 'They can stand in for any tile in a group of three or more, but never in a pair or a single tile.'],
    ], null, 'defs')}
    <h3>The Charleston</h3>
    <p>Before play starts, everyone passes three tiles to the right, then three across, then three to the left. If all four players agree, a second Charleston passes left, across and then right. Last comes an optional courtesy pass with the player across, of up to three tiles. You both pass as many as the smaller offer. Jokers can never be passed.</p>
    <p>The last pass of each Charleston (the first one to the left, and the second Charleston’s pass to the right) can be a <b class="blind-word">blind</b> pass. If you don’t want to give up three tiles from your hand, you can pass fewer and make up the rest with tiles being passed to you, sent straight on without looking at them.</p>
    <h3>Play</h3>
    <ul>
      <li>East starts with 14 tiles and discards first, and play moves to the right.</li>
      <li>Anyone can call a discard to finish a group of three, four, five or six of the same tile, using jokers if they like. The group goes face up, and the caller then discards. Pairs and single tiles can only be called to win.</li>
      <li>If two players want the same discard, the one next in turn gets it, but a call to win always comes first.</li>
      <li>On your turn you can swap a real tile from your hand for a joker in anyone’s face-up group, if the joker stands for that tile.</li>
      <li>A discarded joker can’t be called.</li>
      <li>If the wall runs out, it’s a wall game and nobody pays.</li>
    </ul>
    <h3>Paying</h3>
    <p>Each hand on the card shows its value. If you win on a discard, the player who discarded it pays double and the other two pay the value. If you draw the winning tile yourself, all three pay double. A hand with no jokers in it is doubled again, except a singles and pairs hand, which can’t use jokers anyway.</p>
    <p>A short game is ${A.hands.east} hands, so everyone deals once, and a long game is ${A.hands.south}. Your final points for coins and history are your score divided by ${A.pointsPer}.</p>
    ${coinsHtml()}
    ${botsHtml(d.AM_PERSONAS, 'amBlurb')}`;
  }

  function amHands() {
    const card = d.cardById(d.settings.amCard);
    return `
    <p>American mahjong has no yaku. Instead, you win by making one of the hands on the card exactly as it’s written. This table plays the <b>${card.name}</b>.</p>
    <p>The real card changes every year and belongs to the National Mah Jongg League, which sells it. Its hands are copyrighted, so the cards here are original ones in the same style.</p>
    <h3>Reading the card</h3>
    ${rows([
      ['<b>Colors</b>', 'Groups printed in the same color must be in the same suit, and groups in different colors must be in different suits. You choose which suits.'],
      ['<b>D</b>', 'The dragon that goes with that group’s suit: Red for Craks, Green for Bams, and Soap for Dots.'],
      ['<b>F</b>', 'A flower.'],
      ['<b>0</b>', 'Soap, standing in for a zero.'],
      ['<b class="help-tag">X</b>', 'An exposed hand. You can call tiles from other players to build it.'],
      ['<b class="help-tag">C</b>', 'A concealed hand. You can only call the tile that wins it.'],
      ['<b>Value</b>', 'What the hand is worth, before any doubling.'],
    ], null, 'defs')}
    <h3>Sections of the card</h3>
    <p>Hands are grouped by theme: the year, 2468, any like numbers, quints, consecutive runs, 13579, winds and dragons, 369, and singles and pairs.</p>
    <p>Press <b>Card</b> during a game to see every hand and how far you are from each one.</p>`;
  }

  function amInterface() {
    return `
    <h3>Buttons</h3>
    ${rows([
      ['<span class="help-ico">?</span>', 'Opens this help.'],
      ['<span class="help-ico">⚙</span>', 'Pauses the game and opens the settings. You can also leave the table from here.'],
      [`<span class="help-ico">${EXIT_ICON}</span>`, 'Leaves the table. Your game is saved, and play picks up again from the start of this hand.'],
      ['<span class="help-ico help-word">Card</span>', 'Shows every hand on the card and how many tiles you are from each one.'],
      [`<span class="help-ico">${HINT_ICON}</span>`, HINT_BTN_TEXT],
      ['<span class="help-ico">◎</span>', FOCUS_TEXT],
    ])}
    <p>${BTN_SETTINGS_TEXT}</p>
    <h3>Your turn</h3>
    <p>${tapText()} During the Charleston, pick the tiles to pass and press <b>Pass</b>. On a <b class="blind-word">blind</b> pass you can pick fewer than three, and the <b>Pass</b> button shows a face-down tile for each one that will go blind. When you can call a tile, swap for a joker or call Mahjong, buttons for it appear above your hand. Press <b>Skip</b> to let a tile go by.</p>
    <p>${SORT_TEXT()}</p>
    <p>With Show waits on, the hand on the card you’re closest to shows above your tiles, with how many tiles away you are.</p>
    <h3>Discard hints</h3>
    <p>With discard hints on, each of your tiles shows its strength, a number from 0 to 99 for how much the hands on your card want it. Hands you’re close to count the most. Your most useful tile is 99, and a 0 means no hand on your card can use it, so low numbers are the safest to let go. When it’s your turn to discard or pass, the weakest tiles you can give up are green.</p>
    <p>You can choose when the hints show in Settings, under Show discard hint. Set it to Focus mode and they show whenever focus mode is on, or set it to Always to keep them on at the table too.</p>
    <h3>Focus mode</h3>
    <p>Focus mode swaps the table for a large view of your hand and a list of every hand on the card that’s still possible, closest first, with how many tiles away you are. Tap a hand to pin it to the top.</p>
    <p>On a wide screen the table stays in the middle, and a second panel beside it has two more tabs.</p>
    ${rows([
      ['<b>Tiles</b>', 'How many of each tile you haven’t seen yet.'],
      ['<b>Table</b>', 'Each opponent’s exposures and discards, and what just happened.'],
    ], null, 'defs')}
    ${rows([
      ['<span class="fx-away near">2<small>away</small></span>', 'Two tiles or fewer from this hand.'],
      ['<span class="fx-away mid">4<small>away</small></span>', 'Three to five tiles away.'],
      ['<span class="fx-away">8<small>away</small></span>', 'Further off.'],
      ['<span class="fx-away no">–</span>', 'Your exposures rule this hand out.'],
    ])}`;
  }

  // ------------------------------------------------------------ Hong Kong

  function cnRules() {
    const C = d.CN_RULES;
    const S = (n) => `<b class="help-n">${n}</b>`;
    return `
    <p>Hong Kong mahjong is the most widely played style of Chinese mahjong. This table plays it with flowers and a ${C.minFaan}-faan minimum.</p>
    <h3>The goal</h3>
    <p>Each player holds 13 tiles. On your turn you draw a tile and then discard one. You win when the tile you draw, or a tile someone else discards, completes your hand.</p>
    <p>A complete hand is four <b>sets</b> and a <b>pair</b>. A set is a <b>chow</b>, which is a run of three numbers in the same suit, or a <b>pung</b>, which is three of the same tile. Four of the same tile make a <b>kong</b>, which counts as a pung.</p>
    ${T('234m 678p 555s 777z 99p', '9p')}
    <p class="help-cap">Four sets and a pair. The highlighted tile is the one this hand won on.</p>
    <p>A complete hand also needs at least ${S(C.minFaan)} <b>faan</b> to win. Faan come from the way the hand is built, the flowers you hold and how you win. The Faan tab lists them all.</p>

    <h3>The tiles</h3>
    <p>There are 144 tiles: four copies of each of these, plus eight bonus tiles.</p>
    ${rows([
      [`<b>Characters</b><small>1 to 9</small>`, T('1m 5m 9m')],
      [`<b>Dots</b><small>1 to 9</small>`, T('1p 5p 9p')],
      [`<b>Bamboo</b><small>1 to 9</small>`, T('1s 5s 9s')],
      [`<b>Winds</b><small>East, South, West and North</small>`, T('1234z')],
      [`<b>Dragons</b><small>White, Green and Red</small>`, T('567z')],
      [`<b>Flowers</b><small>Plum, orchid, chrysanthemum and bamboo</small>`, T('1234f')],
      [`<b>Seasons</b><small>Spring, summer, autumn and winter</small>`, T('5678f')],
    ])}

    <h3>Flowers and seasons</h3>
    <p>When you draw a flower or a season, it goes face up beside your hand and you draw a replacement tile from the back of the wall. Flowers in your starting hand are replaced the same way before play begins. They never count as part of your hand, but they can add faan when you win.</p>
    <p>Each flower and season carries a number from 1 to 4. A tile whose number matches your seat (1 for East, 2 for South, 3 for West and 4 for North) is your <b>seat flower</b>, and it adds 1 faan. A win with no flowers at all also adds 1 faan.</p>

    <h3>Calling tiles</h3>
    <p>You can take another player’s discard to finish a set. The set goes face up beside your hand, and then you discard.</p>
    ${rows([
      [`<b class="help-tag">Chow</b><small>上 or 吃</small>`, 'Take a discard from the player on your left to finish a run.'],
      [`<b class="help-tag">Pung</b><small>碰</small>`, 'Take a discard from anyone to make a pung with a pair you hold.'],
      [`<b class="help-tag">Kong</b><small>槓</small>`, 'Make a set of all four copies of a tile, from a discard, from your own hand, or by adding a fourth tile to a pung you called. You then draw a replacement tile from the back of the wall.'],
      [`<b class="help-tag">Mahjong</b><small>食糊</small>`, 'Win on a discard from anyone, or on a tile you drew yourself.'],
    ])}
    <p>A call to win comes before a pung or a kong, and those come before a chow. If two players could win on the same discard, the player next in turn after the discarder takes it.</p>

    <h3>Paying</h3>
    <p>The faan of a winning hand set its base points. Faan above ${C.maxFaan} don’t count, and a limit hand is worth ${C.maxFaan} outright.</p>
    ${rows(C.base.map((b, f) => [f, b]).filter(([f]) => f >= C.minFaan).map(([f, b]) => [`${f} faan`, fmt(b)]), ['Faan', 'Base points'])}
    <p>If you win on a discard, the player who discarded it pays double the base and the other two pay the base. If you draw the winning tile yourself, all three pay double.</p>

    <h3>Rounds and the dealer</h3>
    <p>Everyone starts on 0 points. East deals first, and the deal stays with a dealer who wins, or when the wall runs out before anyone wins. Otherwise it moves to the right. An <b>East round</b> game ends once everyone has dealt, and a <b>half game</b> plays the South round after it.</p>
    <p>Your final points for coins and history are your score divided by ${C.pointsPer}.</p>

    <h3>How it differs from riichi</h3>
    <ul>
      <li>There is no riichi, no dora and no furiten. You can win on any discard that completes your hand, even a tile you discarded earlier.</li>
      <li>Seven pairs isn’t a winning hand. Thirteen orphans is the only hand that isn’t four sets and a pair.</li>
      <li>You can discard any tile after a call, including the one you just took.</li>
    </ul>
    ${coinsHtml()}
    ${botsHtml(d.CN_PERSONAS, 'cnBlurb')}`;
  }

  function cnFaan() {
    const tag = (f) => `<b class="help-han">${f === 'limit' ? 'Limit' : `${f} faan`}</b>`;
    let html = `<p>A hand needs at least ${d.CN_RULES.minFaan} faan to win. Faan add up, so a hand often has several. A complete hand with fewer than ${d.CN_RULES.minFaan} can’t be declared.</p>`;
    for (const g of d.FAAN_GROUPS) {
      html += `<h3>${g.title}</h3>`;
      if (g.note) html += `<p>${g.note}</p>`;
      html += '<ul class="help-yaku">';
      for (const y of g.list) {
        const [name, cn, f] = d.FAAN_ITEMS[y.key];
        const ex = y.ex ? T(y.ex + (y.show ? ` ${y.show}` : ''), y.win) : '';
        html += `<li><div class="hy-head"><b>${name} <span class="help-cn">${cn}</span></b><span>${tag(f)}</span></div><p>${y.desc}</p>${ex}</li>`;
      }
      html += '</ul>';
    }
    return html;
  }

  function cnInterface() {
    const min = d.CN_RULES.minFaan;
    return `
    <h3>Buttons</h3>
    ${rows([
      ['<span class="help-ico">?</span>', 'Opens this help.'],
      ['<span class="help-ico">⚙</span>', 'Pauses the game and opens the settings. You can also leave the table from here.'],
      [`<span class="help-ico">${EXIT_ICON}</span>`, 'Leaves the table. Your game is saved, and play picks up again from the start of this hand.'],
    ])}
    <p>Focus mode and discard hints aren’t available in Hong Kong games yet, so their buttons stay hidden at this table.</p>

    <h3>Your turn</h3>
    <p>${tapText()} When you can call a tile or win, buttons for it appear above your hand: <b>Chow</b>, <b>Pung</b>, <b>Kong</b> and <b>Mahjong</b>. Press <b>Skip</b> to let a tile go by. A Mahjong button only appears when your hand reaches ${min} faan.</p>
    <p>${SORT_TEXT()}</p>
    <p>Flowers and seasons you draw move beside your sets on their own, and a replacement tile takes their place in your hand. Everyone’s flowers show beside their sets on the table.</p>
    <p>Once your hand is one tile from winning, the tiles you’re waiting on show above your hand, with how many of each are still unseen. A crossed-out wait can’t reach ${min} faan, so it can’t win. Some waits only reach ${min} faan with the extra faan for drawing the tile yourself, and the strip says so. While you’re choosing a discard, lift a tile to see what you would be waiting on without it.</p>

    <h3>At the table</h3>
    ${rows([
      ['<b>Wind</b>', 'Each player’s seat wind shows beside their score. The dealer’s is highlighted.'],
      ['<b>Centre</b>', 'The round, the tiles left in the wall, and how many hands in a row the dealer has kept the deal. Tap it to see who sits where.'],
    ], null, 'defs')}`;
  }

  // ------------------------------------------------------------ shared

  const EXIT_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h5v16h-5"/><path d="M15 12H4"/><path d="M8 8l-4 4 4 4"/></svg>';
  const HINT_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/></svg>';
  const HINT_BTN_TEXT = 'Shows discard hints on your tiles until you discard. Tap it again to hide them. It hides itself when the hints are already on.';
  // Your hand is sorted for you; with Drag to sort on you can rearrange it for the rest of the hand.
  const SORT_TEXT = () => d.settings.dragSort === false
    ? 'Your hand always stays sorted. To arrange it yourself, turn on Drag to sort in Settings.'
    : 'Your hand starts each deal sorted. Drag a tile to put it where you like, and your order stays until the next hand.';
  const FOCUS_TEXT = 'Turns focus mode on, and a second tap turns it off.';
  const BTN_SETTINGS_TEXT = 'At the table these two buttons sit together beside your hand, and in focus mode they move to the end of the row of tabs. You can hide any of them in Settings, under General. Hiding the ◎ button also turns focus mode off.';
  const tapText = () => ({
    one: 'Tap a tile to discard it.',
    two: 'Tap a tile to lift it, then tap it again to discard it.',
    button: 'Tap a tile to lift it, then press Discard.',
  })[d.tapMode()] + ' You can change this in Settings, under Discarding.';

  function coinsHtml() {
    const L = d.W.LOAN;
    return `
    <h3>Coins and stakes</h3>
    <p>You start with ${fmt(d.W.START_COINS)} coins. Every table except the Friendly one has a buy-in. When the game ends, you get the buy-in back plus your final result times the table’s rate, but never less than zero.</p>
    <p>If you run out of coins, the bank lends you ${fmt(L.amount)} at a time, and you pay back ${fmt(Math.round(L.amount * (1 + L.interest)))}. Half of whatever you win goes to the bank until the loan is paid off. You can spend coins in the shop on tile backs, table felt, tile faces and avatars.</p>
    <p>An <b>endless</b> game has no last hand. You choose how many coins to bring, up to everything in your wallet, and they become your starting points at the table’s rate. Each bot starts with the same number of points as you, and their points can go below zero. Play goes on until you run out of points, or until you press <b>Cash out</b> after a hand, which turns your points back into coins at the same rate. If you leave an endless game and start a new one from the menu, the old one is cashed out first.</p>`;
  }
  const botsHtml = (list, key) => `<h3>The bots</h3>${rows(list.map((p) => [`<span class="help-av">${p.emoji}</span>`, `<b>${p.name}</b><small>${p[key]}</small>`]))}`;

  const TABS = {
    riichi: [['rules', 'Rules', riichiRules], ['yaku', 'Yaku', riichiYaku], ['ui', 'Interface', riichiInterface]],
    american: [['rules', 'Rules', amRules], ['yaku', 'Hands', amHands], ['ui', 'Interface', amInterface]],
    chinese: [['rules', 'Rules', cnRules], ['yaku', 'Faan', cnFaan], ['ui', 'Interface', cnInterface]],
  };
  const MODES = [['riichi', 'Riichi'], ['american', 'American'], ['chinese', 'Hong Kong']];

  // The panel shows one game type at a time. It opens on the game type in play (or picked on
  // the menu), and the game-type row at the top switches between all three without changing
  // what the menu has picked. The row under it switches between that game type's sections.
  function open(tab = lastTab, start = d.mode()) {
    let mode = TABS[start] ? start : 'riichi';
    const release = d.pauseFor();
    return d.openSheet((card, done) => {
      card.classList.add('help-card');
      const close = () => { card.classList.remove('help-card'); if (release) release(); done(); };
      const head = d.sheetHead(card, 'Game Rules & Info', { close });
      const modes = el('div', 'seg help-modes');
      modes.setAttribute('role', 'tablist');
      modes.setAttribute('aria-label', 'Game type');
      const tabs = el('div', 'seg help-tabs');
      tabs.setAttribute('role', 'tablist');
      const body = el('div', 'help-body');
      const show = (k) => {
        const [key, , build] = TABS[mode].find((x) => x[0] === k) || TABS[mode][0];
        lastTab = key;
        for (const b of tabs.children) { b.classList.toggle('on', b.dataset.k === key); b.setAttribute('aria-selected', b.dataset.k === key); }
        body.innerHTML = build();
        tilesIn(body);
        card.scrollTop = 0;
      };
      // the section names differ by game type (Yaku, Hands, Faan), so the row is rebuilt
      const pick = (m) => {
        mode = m;
        for (const b of modes.children) { b.classList.toggle('on', b.dataset.v === m); b.setAttribute('aria-selected', b.dataset.v === m); }
        tabs.innerHTML = '';
        for (const [k, label] of TABS[mode]) {
          const b = el('button', '', label);
          b.dataset.k = k;
          b.setAttribute('role', 'tab');
          b.onclick = () => show(k);
          tabs.appendChild(b);
        }
        show(lastTab);
      };
      for (const [m, label] of MODES) {
        const b = el('button');
        b.dataset.v = m;
        b.setAttribute('role', 'tab');
        const flag = d.flag && d.flag(m);
        if (flag) b.appendChild(flag);
        b.appendChild(document.createTextNode(label));
        b.onclick = () => pick(m);
        modes.appendChild(b);
      }
      head.appendChild(modes);
      head.appendChild(tabs);
      card.appendChild(body);
      lastTab = tab;
      pick(mode);
    });
  }

  return { open };
}
