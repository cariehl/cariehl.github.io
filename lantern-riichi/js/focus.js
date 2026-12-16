// Focus mode: the table's rivers and seats make way for a big hand row and a panel about your
// hand: how close you are to each hand on the card (American) or, for riichi, one of
// focus-riichi.js's layouts (Split, Waits or Matrix), picked in the panel's tab row or in Settings.
// Wide screens (the HUD) also get a side panel with the unseen tiles and the table: each
// opponent's exposures and discards, and a log of what just happened.
// ui/play.js and american/table.js supply the mode-specific parts through `d`.

import { createRiichiLayouts, LAYOUTS } from './focus-riichi.js';
import { dangerReport } from './bots.js';
import { morph } from './morph.js';
import { txt } from './text.js';


export function createFocus(d) {
  const { $, el, settings, ui } = d;
  const RL = createRiichiLayouts(d);
  let log = [];

  // ------------------------------------------------------------ the log

  function reset() { log = []; }
  function note(text) {
    log.push(text);
    if (log.length > 80) log.shift();
  }
  function amend(text) {
    if (log.length) log[log.length - 1] += text;
  }

  // ------------------------------------------------------------ rendering

  function render() {
    const box = $('#focus');
    const g = d.game();
    const cn = !!g && g.mode === 'chinese'; // no focus mode or discard hints in Hong Kong games yet
    const on = !!settings.focus && !!g && !!g.h && !cn;
    const hud = on && document.body.classList.contains('hud');
    box.hidden = !on || hud;
    $('#hudL').hidden = $('#hudR').hidden = !hud;
    // the Waits layout writes on your hand tiles; clear that before any redraw
    for (const e of document.querySelectorAll('#hand .rx-kp, #hand .rx-dgs')) e.remove();
    // Discard hints (a setting): the same numbers on your tiles at the table or in any layout
    const shown = hintShown();
    // lit while a tap on it is showing the hints for this turn
    const hb = $('#hintBtn');
    hb.classList.toggle('on', shown && ui.peek === true);
    hb.setAttribute('aria-pressed', String(shown && ui.peek === true));
    const hint = () => { if (shown && g && g.mode !== 'american' && !cn) RL.hints(); };
    if (!on) return hint();
    const layout = LAYOUTS.some(([k]) => k === settings.focusLayout) ? settings.focusLayout : 'split';
    if (hud) { renderHud(g, layout); return hint(); }
    // Phones show only the hand panel; in riichi its tab row picks the layout (American has
    // just the one view, so the row stays empty and hides).
    tabsRow($('.fx-tabs', box), g.mode === 'american' ? [] : LAYOUTS, layout, (k) => { settings.focusLayout = k; });
    renderLast($('.fx-last', box), g);
    // a riichi layout stays as it is while its new numbers load (up to RL's HOLD ms)
    if (g.mode === 'american' || !RL.holding()) fill($('.fx-body', box), 'hands', g, layout);
    hint();
  }

  // Discard hints on your tiles (riichi: the discard numbers; American: tile strength): the setting, or a tap on the hint button showing them until your next discard (ui.peek).
  function hintShown() {
    const g = d.game();
    if (!g || !g.h || g.mode === 'chinese') return false;
    if (ui.peek !== null && ui.peek !== undefined) return ui.peek;
    const on = !!settings.focus;
    return settings.discardHint === 'always' || (on && settings.discardHint === 'focus');
  }

  function tabsRow(live, list, on, pick) {
    morph(live, (tabs) => {
      for (const [k, label] of list) {
        const b = el('button', k === on ? 'on' : '', label);
        b.onclick = () => { pick(k); d.saveSettings(); render(); for (const x of document.querySelectorAll('#focus .fx-body, .hud-side .fx-body')) x.scrollTop = 0; };
        tabs.appendChild(b);
      }
    });
  }

  // one panel: the hands (American) or a riichi layout, the unseen tiles, or the table
  // Built afresh and morphed onto the page (js/morph.js), so the panel and anything scrolled
  // inside it keep their place; a different tab or layout starts at the top.
  function fill(live, tab, g, layout) {
    const key = tab + (tab === 'hands' ? layout : '');
    const same = live.dataset.tab === key;
    morph(live, (body) => {
      body.dataset.tab = key;
      body.className = 'fx-body' + (tab === 'hands' && g.mode !== 'american' ? ` fxl-${layout}` : '');
      if (tab === 'hands') {
        if (g.mode === 'american') d.amHands(body);
        else RL[layout](body);
      }
      else if (tab === 'tiles') tilesTab(body, d.info());
      else tableTab(body, d.info());
    });
    if (!same) live.scrollTop = 0;
  }

  // Wide desktop screens keep the table in the middle: your hand on the left (with the riichi
  // layouts as tabs), the table and the unseen tiles on the right.
  function renderHud(g, layout) {
    const L = $('#hudL'), R = $('#hudR');
    const lt = $('.fx-tabs', L);
    if (g.mode === 'american') morph(lt, (x) => x.appendChild(el('button', 'on', txt('focus.tab.hands'))));
    else tabsRow(lt, LAYOUTS, layout, (k) => { settings.focusLayout = k; });
    if (g.mode === 'american' || !RL.holding()) fill($('.fx-body', L), 'hands', g, layout);
    const rtab = settings.hudTab === 'tiles' ? 'tiles' : 'table';
    tabsRow($('.fx-tabs', R), [['table', txt('focus.tab.table')], ['tiles', txt('focus.tab.tiles')]], rtab, (k) => { settings.hudTab = k; });
    fill($('.fx-body', R), rtab, g, layout);
  }

  // The last discard, big, with who threw it: the tile you'd be calling. (The tiles left in
  // the wall are in the top bar, so this row leaves them out and makes room for the table buttons.)
  function renderLast(live, g) { morph(live, (box) => fillLast(box, g)); }
  function fillLast(box, g) {
    const s = ui.lastDiscard;
    const H = g.h;
    if (s === null || s === undefined || !H.players[s].discards.length) return;
    const x = H.players[s].discards[H.players[s].discards.length - 1];
    const info = d.info();
    box.appendChild(el('span', 'fx-from', ui.react ? `<b>${txt('focus.call')}</b><small>${d.seats()[s].name}</small>` : `${d.seats()[s].name}<small>${txt('focus.discarded')}</small>`));
    box.appendChild(info.tile(x.id, { cls: 'fx-big' }));
  }

  // ------------------------------------------------------------ Tiles tab

  function tilesTab(box, info) {
    box.appendChild(el('div', 'fx-note', txt('focus.tilesNote', { n: info.wall })));
    const grid = el('div', 'fx-grid');
    for (const [name, types] of info.rows) {
      const row = el('div', 'fx-trow');
      row.appendChild(el('span', 'fx-rname', name));
      const tiles = el('div', 'fx-tcells');
      for (const t of types) {
        const n = info.unseen[t];
        const cell = el('span', 'fx-cell' + (n === 0 ? ' gone' : n === 1 ? ' last' : ''));
        cell.appendChild(info.typeTile(t));
        cell.appendChild(el('b', '', String(n)));
        tiles.appendChild(cell);
      }
      row.appendChild(tiles);
      grid.appendChild(row);
    }
    box.appendChild(grid);
  }

  // ------------------------------------------------------------ Table tab

  function tableTab(box, info) {
    const seats = d.seats();
    if (d.game().mode !== 'american') standings(box, seats);
    for (const s of [3, 2, 1]) {
      const st = seats[s];
      const row = el('div', 'fx-opp');
      row.appendChild(el('div', 'fx-who', `<span class="av" style="--c:${st.color}">${st.emoji}</span><span><b>${st.name}</b><small>${txt('focus.whereLine', { dir: ['', txt('table.dir.right'), txt('table.dir.across'), txt('table.dir.left')][s], line: info.seatLine(s) })}</small></span>`));
      const ex = el('div', 'fx-exp');
      const melds = info.exposures(s);
      if (melds.length) melds.forEach((m) => ex.appendChild(m));
      else ex.appendChild(el('span', 'muted', txt('focus.noExposures')));
      row.appendChild(ex);
      const dis = el('div', 'tiles fx-dis');
      info.discards(s).forEach((x, i, all) => dis.appendChild(info.tile(x.id, { cls: (x.called ? 'called' : '') + (i === all.length - 1 && ui.lastDiscard === s ? ' last' : '') })));
      row.appendChild(dis);
      box.appendChild(row);
    }
    if (log.length) {
      box.appendChild(el('h3', 'fx-h', txt('focus.whatHappened')));
      const ul = el('ul', 'fx-log');
      for (const line of log.slice(-14).reverse()) ul.appendChild(el('li', '', line));
      box.appendChild(ul);
    }
  }

  // Riichi: places, scores and the gap to you, and how close each opponent looks to winning
  // (the bots' own read: riichi, calls, discards), as a share of 100.
  function standings(box, seats) {
    const g = d.game(), H = g.h, scores = ui.held ? ui.held.scores : g.scores;
    const { threats } = dangerReport(g, 0);
    const t = el('table', 'fx-stand');
    t.innerHTML = `<thead><tr><th></th><th>${txt('focus.col.player')}</th><th class="num">${txt('focus.col.score')}</th><th class="num">${txt('focus.col.gap')}</th><th class="num">${txt('focus.col.calls')}</th><th>${txt('focus.col.threat')}</th></tr></thead>`;
    const tb = el('tbody');
    const order = [0, 1, 2, 3].sort((a, b) => scores[b] - scores[a] || a - b);
    order.forEach((s, i) => {
      const p = H.players[s], st = seats[s];
      const gap = scores[s] - scores[0];
      const calls = p.melds.filter((m) => m.kind !== 'ankan').length;
      const x = Math.min(99, Math.round((threats[s] || 0) * 100));
      const col = x >= 60 ? 'var(--bad)' : x >= 30 ? 'var(--accent)' : 'var(--good)';
      const tr = el('tr', (s === 0 ? 'me' : '') + (x >= 60 ? ' hot' : ''));
      tr.innerHTML = `<td class="pl">${i + 1}</td><td><span class="av" style="--c:${st.color}">${st.emoji}</span> ${st.name}${p.riichi ? ` <span class="riichi-tag">${txt('table.riichiTag')}</span>` : ''}${g.seatWind(s) === 0 ? ` <small class="muted">${txt('focus.dealer')}</small>` : ''}</td>`
        + `<td class="num">${scores[s].toLocaleString('en-US')}</td><td class="num muted">${s === 0 ? '' : (gap > 0 ? '+' : '') + gap.toLocaleString('en-US')}</td><td class="num">${s === 0 ? '' : calls}</td>`
        + `<td class="th">${s === 0 ? '' : x ? `<span class="fx-thw"><span class="fx-tbar"><i style="width:${x}%;background:${col}"></i></span>${x}</span>` : '<span class="muted">–</span>'}</td>`;
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    box.appendChild(t);
  }

  return { render, reset, note, amend, hintShown };
}
