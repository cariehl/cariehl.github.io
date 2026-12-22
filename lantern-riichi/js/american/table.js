// The American mahjong table in the page: agents for you and the bots, the table and hand,
// the hint strip, the card sheet, result sheets, history rows and the rules text.
// ui/play.js creates it and passes in what this needs (see createAmericanTable's argument).

import { amType, amCounts, amSort, isJoker, JOKER } from './tiles.js';
import { arrangeHand, arranging, fitsOneRow } from '../hand-order.js';
import { parseGroups, missing, exposuresFit, compileCard, strengthScores } from './hands.js';
import { amBotTurn, amBotReaction, amBotPass, amBotVote, amBotCourtesy, closestTargets } from './bots.js';
import { morph, morphHTML, draft, commit, setText } from '../morph.js';
import { cardById } from './card.js';
import { loadRecord, saveRecord, noteHand, noteGame, backfill, summary } from './record.js';
import { loadHistory } from '../history.js';
import { txt } from '../text.js';

const DIR_NAME = { 1: txt('table.dir.right'), 2: txt('table.dir.across'), 3: txt('table.dir.left') };
const SET_NAME = { 3: txt('am.set.pung'), 4: txt('am.set.kong'), 5: txt('am.set.quint'), 6: txt('am.set.sextet') };
const STAGE_NAME = { first: txt('am.stage.first'), second: txt('am.stage.second'), courtesy: txt('am.stage.courtesy') };
const exps = (p) => p.exposures.map((e) => ({ t: e.t, n: e.n }));

export function createAmericanTable(d) {
  const { $, el, btn, sleep, fmt, signed, tileEl, openSheet, sheetHead, callout, settings, saveSettings, ui } = d;
  // An arrow pointing from you at the seat a pass goes to (1 right, 2 across, 3 left), named for screen readers.
  function passArrow(dir) {
    const a = el('span', 'pass-arrow d' + dir, '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h14M12 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>');
    a.setAttribute('role', 'img');
    a.setAttribute('aria-label', txt('am.passDir', { dir: DIR_NAME[dir] }));
    return a;
  }
  const amTile = (id, opts = {}) => tileEl(id, { ...opts, am: true });
  const typeId = (t) => (t === 34 ? 136 : t === 35 ? 144 : t * 4 + 1);
  const typeTile = (t, opts) => amTile(typeId(t), opts);
  // the scores the table shows: held at their pre-payout values while the round summary is up
  const shown = (g) => (ui.held ? ui.held.scores : g.scores);

  // ---------------------------------------------------------------- agents

  // Only offer the calls that could matter: you hold two of the tile, or the exposure fits
  // one of the hands you are closest to. (A pair of jokers could call almost anything.)
  function usefulCalls(g, seat, tile, calls) {
    const p = g.h.players[seat];
    const ex = exps(p), c = amCounts(p.hand), t = amType(tile);
    let best = 99;
    const ms = g.cc.targets.map((tg) => { const m = missing(tg, c, ex); if (m >= 0 && m < best) best = m; return m; });
    return calls.filter((call) => call.naturals >= 2 || g.cc.targets.some((tg, i) => ms[i] >= 0 && ms[i] <= best + 1 && exposuresFit(tg, ex.concat({ t, n: call.n }))));
  }

  const human = {
    decideCharleston(g, seat, { count, dir, stage, blind = false }) {
      return new Promise((resolve) => {
        ui.pass = { count, dir, stage, blind, sel: [], resolve: (ids) => { ui.pass = null; resolve(ids); d.render(); } };
        d.render();
      });
    },
    decideVote() {
      return new Promise((resolve) => { ui.vote = { resolve: (v) => { ui.vote = null; resolve(v); d.render(); } }; d.render(); });
    },
    decideCourtesy() {
      return new Promise((resolve) => { ui.courtesy = { resolve: (v) => { ui.courtesy = null; resolve(v); d.render(); } }; d.render(); });
    },
    decideTurn(g, seat, opts) {
      if (opts.canWin && settings.autoWin) return { type: 'mahjong' };
      return new Promise((resolve) => {
        ui.turn = { opts, resolve: (a) => { ui.turn = null; ui.selected = null; ui.swapPick = false; resolve(a); } };
        d.render();
      });
    },
    decideReaction(g, seat, tile, from, opts) {
      if (opts.mahjong && settings.autoWin) return { type: 'mahjong' };
      const calls = settings.noCalls ? [] : usefulCalls(g, seat, tile, opts.calls);
      if (!opts.mahjong && !calls.length) return { type: 'pass' };
      return new Promise((resolve) => {
        ui.react = { tile, from, opts: { ...opts, calls }, resolve: (a) => { ui.react = null; d.render(); resolve(a); } };
        d.render();
      });
    },
  };

  function botAgent(persona) {
    return {
      decideCharleston: (g, seat, o) => amBotPass(g, seat, o.count, persona, o.blind),
      decideVote: (g, seat) => amBotVote(g, seat, persona),
      decideCourtesy: (g, seat) => amBotCourtesy(g, seat, persona),
      async decideTurn(g, seat, opts) {
        await sleep(d.speed());
        await d.waitUnpaused();
        return amBotTurn(g, seat, opts, persona);
      },
      // a call (or mahjong) takes as long as a turn would; passing stays instant
      async decideReaction(g, seat, tile, from, opts) {
        const a = amBotReaction(g, seat, tile, from, opts, persona);
        if (a && a.type !== 'pass') {
          await sleep(d.speed());
          await d.waitUnpaused();
        }
        return a;
      },
    };
  }
  const game = () => d.game();

  // your card over time (record.js), filled from saved games the first time
  let record = null;
  function getRecord() {
    if (!record) {
      record = loadRecord();
      if (backfill(record, loadHistory())) saveRecord(record);
    }
    return record;
  }

  // ---------------------------------------------------------------- events

  async function onEvent(type, ev, g) {
    switch (type) {
      case 'handStart':
        ui.reveal = false;
        ui.lastDiscard = null;
        ui.fresh = null;
        render();
        await callout(g.handName(), null, 1000);
        break;
      case 'charleston': {
        const from = (4 - ev.dir) % 4; // the seat whose tiles reach me
        // after a blind pass the tiles you keep may come from further round the table
        ui.fresh = new Set(ev.got ? ev.got[0] : ev.passed[from]);
        render();
        if (ev.counts[0]) await sleep(350);
        break;
      }
      case 'vote':
        render();
        await callout(ev.second ? txt('am.callout.second') : txt('am.callout.over'), null, 800);
        break;
      case 'courtesy':
        if (ev.counts[0]) await callout(txt('am.callout.courtesy', { n: ev.counts[0] }), null, 700);
        break;
      case 'playStart':
        render();
        break;
      case 'draw':
        ui.lastDiscard = null;
        render();
        break;
      case 'discard':
        ui.lastDiscard = ev.seat;
        ui.fresh = null;
        render(true);
        break;
      case 'call':
        ui.lastDiscard = null;
        render();
        await callout(SET_NAME[ev.exposure.n] || txt('am.callout.call'), ev.seat, 650);
        break;
      case 'swap':
        render();
        await callout(txt('am.callout.swap'), ev.seat, 650);
        break;
      case 'handEnd':
        ui.reveal = true;
        render();
        {
          const r = getRecord();
          const noted = noteHand(r, g.cardId, ev, undefined, `${g.seed}:${ev.handNo}`);
          if (ev.last) noteGame(r, g.cardId);
          saveRecord(r);
          if (ev.kind === 'mahjong') await callout(txt('am.mahjong'), ev.wins[0].seat, 900);
          else await sleep(600);
          await handSheet(ev, noted);
        }
        break;
    }
  }

  // ---------------------------------------------------------------- the table

  function exposureEl(e) {
    const box = el('div', 'meld');
    e.tiles.forEach((id) => box.appendChild(amTile(id, { side: id === e.called })));
    return box;
  }

  function turnSeat(H) {
    const s = H.players.findIndex((p) => p.hand.length + p.exposures.reduce((a, e) => a + e.n, 0) === 14);
    return s < 0 || H.phase !== 'play' ? null : s;
  }

  function render(fresh = false) {
    const g = game();
    if (!g || !g.h) return;
    const H = g.h, seats = d.seats();
    // each part is built afresh and morphed onto the page (js/morph.js): only what changed is touched
    setText($('#roundName'), g.endless ? txt('rounds.amHand', { n: g.handNo + 1 }) : txt('am.handOf', { n: g.handNo + 1, total: g.totalHands }));
    setText($('#roundSub'), H.charleston ? `${STAGE_NAME[H.charleston.stage]}` : H.phase === 'charleston' ? txt('am.charleston') : txt('am.dealt', { name: seats[g.dealer].name }));
    setText($('#wallLeft'), H.wall.length);
    setText($('#centerRound'), H.charleston ? txt('am.passDir', { dir: DIR_NAME[H.charleston.dir] }) : H.phase === 'charleston' ? txt('am.charleston') : txt('rounds.amHand', { n: g.handNo + 1 }));
    setText($('#centerWall'), H.charleston ? STAGE_NAME[H.charleston.stage] : txt('table.wallCount', { n: H.wall.length }));
    setText($('#centerCount'), H.phase === 'play' ? txt('am.dealt', { name: seats[g.dealer].name }) : '');
    setText($('.bar-dora small'), g.card.name);
    morph($('#doraRow'), (dr) => dr.appendChild(btn(txt('table.card'), 'ghost small card-btn', () => cardSheet())));

    const ts = turnSeat(H);
    for (let s = 0; s < 4; s++) {
      const p = H.players[s];
      const layer = $(`.layer[data-rel="${s}"]`);
      morph($('.river', layer), (river) => p.discards.forEach((x, i) => {
        const cls = (x.called ? 'called' : '') + (ui.lastDiscard === s && i === p.discards.length - 1 ? ' last' + (fresh ? ' fresh' : '') : '');
        river.appendChild(amTile(x.id, { cls }));
      }));
      $('.stick', layer).classList.remove('on');
      morph($('.melds', layer), (melds) => { for (const e of p.exposures.slice().reverse()) melds.appendChild(exposureEl(e)); });
      const w = g.seatWind(s);
      const info = $('.seatinfo', layer);
      // seat winds don't matter in American mahjong, so only the dealer (East) is marked
      morphHTML(info, `${w === 0 ? `<span class="dealer-tag">${txt('am.dealer')}</span>` : ''}<b>${signed(shown(g)[s])}</b>`);
      info.classList.toggle('turn', ts === s);
      const plate = $(`.plate[data-rel="${s}"]`);
      if (plate) {
        const st = seats[s];
        morphHTML(plate, `<span class="av" style="--c:${st.color}">${st.emoji}</span><span class="who"><b>${String(st.tag || st.name).replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`)}</b><small>${[w === 0 ? txt('am.dealer') : '', p.exposures.length ? txt('am.exposed', { n: p.exposures.length }) : ''].filter(Boolean).join(' · ') || '&nbsp;'}</small>${s ? `<small>${st.style}</small>` : ''}</span><span class="dir">${txt(`table.dir.${['you', 'right', 'across', 'left'][s]}`)}</span>`);
        plate.classList.toggle('turn', ts === s);
      }
    }
    renderHand();
    renderActions();
    renderHint();
    $('#dock').classList.toggle('acting', !!$('#actions').childElementCount);
    // the hint strip sits above the buttons, however many rows they wrap to
    $('#dock').style.setProperty('--actions-h', `${$('#actions').offsetHeight}px`);
    d.updateMatches();
    d.renderFocus();
  }

  function renderHand() {
    if (arranging()) return;
    const H = game().h, p = H.players[0];
    const hand = draft($('#hand'));
    hand.classList.toggle('mine', !!(ui.turn || ui.pass));
    hand.classList.toggle('one-row', fitsOneRow(14 - p.exposures.reduce((n, e) => n + e.n, 0)));
    let ids = amSort(p.hand);
    let drawn = null;
    const ld = H.lastDraw;
    if (ui.turn && ld && ld.seat === 0 && p.hand.includes(ld.tile) && ui.turn.opts.drawn === ld.tile) {
      drawn = ld.tile;
    }
    ({ ids, drawn } = arrangeHand(ids, drawn, settings, ui));
    const allowed = ui.turn ? new Set(ui.turn.opts.discards) : ui.pass ? new Set(p.hand.filter((id) => !isJoker(id))) : null;
    // focus mode with a hand pinned: mark the tiles that hand has no use for
    const spare = spareTiles(p);
    // the discard hint in American is tile strength: one number per tile type, from the whole hand
    const strength = d.hintShown() && !ui.reveal ? strengthScores(game().cc, amCounts(p.hand), exps(p)) : null;
    // while you're choosing tiles to give up (a discard or a Charleston pass), the weakest ones you
    // may give are the best to let go, so they turn green like the best discards in riichi
    const weakest = strength && allowed ? Math.min(...[...allowed].map((id) => strength[amType(id)])) : null;
    if (ui.hover !== null && (!allowed || !allowed.has(ui.hover))) ui.hover = null;
    const add = (id, gap) => {
      const dim = allowed && !allowed.has(id);
      const sel = ui.pass ? ui.pass.sel.includes(id) : ui.selected === id;
      const hl = (ui.fresh && ui.fresh.has(id)) || (ui.react && amType(id) === amType(ui.react.tile));
      let sp = false;
      if (spare && spare[amType(id)] > 0) { spare[amType(id)]--; sp = true; }
      const e = amTile(id, { cls: (dim ? 'dim' : '') + (gap ? ' gap' : '') + (sel ? ' sel' : '') + (hl ? ' hl' : '') + (sp ? ' spare' : '') });
      if (strength) {
        const s = strength[amType(id)];
        e.appendChild(el('b', 'str' + (!dim && s === weakest ? ' best' : s ? '' : ' zero'), String(s)));
      }
      e.onclick = () => onTileTap(id);
      e.onpointerenter = (ev) => { if (ev.pointerType === 'mouse' && ui.turn) { ui.hover = id; d.updateMatches(); renderHint(); d.renderFocus(); } };
      e.onpointerleave = () => { if (ui.hover === id) { ui.hover = null; d.updateMatches(); renderHint(); d.renderFocus(); } };
      hand.appendChild(e);
    };
    ids.forEach((id) => add(id, false));
    if (drawn !== null) add(drawn, true);
    commit(hand);
  }

  function onTileTap(id) {
    if (ui.pass) {
      if (isJoker(id)) return;
      const sel = ui.pass.sel;
      const i = sel.indexOf(id);
      if (i >= 0) sel.splice(i, 1);
      else { sel.push(id); if (sel.length > ui.pass.count) sel.shift(); }
      render();
      return;
    }
    const t = ui.turn;
    if (!t || !t.opts.discards.includes(id)) return;
    const style = d.discardStyle();
    if (style === 'one' || (style === 'two' && ui.selected === id)) { discard(id); return; }
    // two taps: lift, tap again; button: a tap lifts the tile (or drops it), Discard confirms
    ui.selected = style === 'button' && ui.selected === id ? null : id;
    render();
  }

  function discard(id) {
    const t = ui.turn;
    if (!t || !t.opts.discards.includes(id)) return;
    ui.hover = null;
    t.resolve({ type: 'discard', tile: id });
    render();
  }

  function setBtn(types, label, fn, cls = '') {
    const b = el('button', 'btn chi-opt ' + cls);
    if (label) b.appendChild(el('span', '', label + '&nbsp;'));
    for (const t of types) b.appendChild(typeTile(t));
    b.onclick = fn;
    return b;
  }

  // The pass, shown rather than told: a slot for each tile you give, filled as you pick (tap one
  // to put it back), and an arrow pointing at the player who gets them. On a blind pass the
  // empty slots are face-down tiles, since those go without being looked at.
  function passSlots({ count, dir, sel, blind }) {
    const box = el('span', 'note pass-slots');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', txt('am.pass.note', { count, dir: DIR_NAME[dir] }));
    for (let i = 0; i < count; i++) {
      if (i < sel.length) {
        const t = amTile(sel[i]);
        t.removeAttribute('data-id');
        t.classList.add('slot-tile');
        const id = sel[i];
        t.onclick = () => { if (!ui.pass) return; ui.pass.sel = ui.pass.sel.filter((x) => x !== id); render(); };
        box.appendChild(t);
      } else if (blind) box.appendChild(amTile(null, { back: true, cls: 'slot-blind' }));
      else box.appendChild(el('span', 'slot'));
    }
    box.appendChild(passArrow(dir));
    return box;
  }

  function renderActions() { morph($('#actions'), fillActions); }
  function fillActions(box) {
    const g = game();
    if (ui.pass) {
      const { count, dir, sel, blind } = ui.pass;
      const blinds = count - sel.length;
      box.appendChild(passSlots(ui.pass));
      box.appendChild(btn(txt('am.pass.suggest'), 'pass', () => {
        ui.pass.sel = amBotPass(g, 0, count, d.helperPersona(), blind);
        render();
      }));
      if (blind) {
        // the button shows what goes: your picked tiles, plus a face-down tile for each blind one
        const b = el('button', 'btn blind-pass');
        b.appendChild(el('span', '', blinds === count ? txt('am.pass.all') : txt('am.pass.some', { n: sel.length })));
        if (blinds) {
          if (blinds < count) b.appendChild(el('span', '', '+'));
          const backs = el('span', 'blind-backs');
          for (let i = 0; i < blinds; i++) backs.appendChild(amTile(null, { back: true }));
          b.appendChild(backs);
          b.appendChild(el('span', 'blind-word', txt('am.pass.blind')));
        }
        b.onclick = () => ui.pass.resolve(sel.slice());
        box.appendChild(b);
        return;
      }
      // the slots above already count the picks, so the button just says Pass
      const b = btn(txt('am.pass.all'), '', () => ui.pass.resolve(sel.slice()));
      b.disabled = sel.length !== count;
      if (b.disabled) b.style.opacity = 0.5;
      box.appendChild(b);
      return;
    }
    if (ui.vote) {
      box.appendChild(el('span', 'note', txt('am.vote.ask')));
      box.appendChild(btn(txt('am.vote.yes'), '', () => ui.vote.resolve(true)));
      box.appendChild(btn(txt('am.vote.no'), 'pass', () => ui.vote.resolve(false)));
      return;
    }
    if (ui.courtesy) {
      box.appendChild(el('span', 'note', txt('am.courtesy.ask')));
      for (const n of [0, 1, 2, 3]) box.appendChild(btn(String(n), 'num' + (n ? '' : ' pass'), () => ui.courtesy.resolve(n)));
      return;
    }
    if (ui.turn) {
      const o = ui.turn.opts;
      if (ui.swapPick) {
        for (const s of o.swaps) {
          const who = s.owner === 0 ? txt('am.swap.yours') : d.seats()[s.owner].name;
          box.appendChild(setBtn([s.t, 35], txt('am.swap.from', { who }), () => ui.turn.resolve({ type: 'swap', owner: s.owner, idx: s.idx })));
        }
        box.appendChild(btn(txt('common.back'), 'pass', () => { ui.swapPick = false; render(); }));
        return;
      }
      if (o.canWin) box.appendChild(btn(txt('am.mahjong'), 'ron', () => ui.turn.resolve({ type: 'mahjong' })));
      if (o.swaps.length) box.appendChild(btn(txt('am.swap.button'), '', () => {
        if (o.swaps.length === 1) ui.turn.resolve({ type: 'swap', owner: o.swaps[0].owner, idx: o.swaps[0].idx });
        else { ui.swapPick = true; render(); }
      }));
      if (d.discardStyle() === 'button') {
        const id = o.discards.includes(ui.selected) ? ui.selected : null;
        const b = id === null ? btn(txt('table.discard'), 'discard-btn', () => {}) : setBtn([amType(id)], txt('table.discard'), () => discard(id), 'discard-btn');
        b.disabled = id === null;
        if (b.disabled) b.style.opacity = 0.5;
        box.appendChild(b);
      }
      return;
    }
    if (ui.react) {
      const { opts, tile } = ui.react;
      const t = amType(tile);
      if (opts.mahjong) box.appendChild(btn(txt('am.mahjong'), 'ron', () => ui.react.resolve({ type: 'mahjong' })));
      for (const call of opts.calls) {
        const types = [...call.combo.map(amType), t];
        box.appendChild(setBtn(types, SET_NAME[call.n], () => ui.react.resolve({ type: 'call', n: call.n })));
      }
      box.appendChild(btn(txt('table.skip'), 'pass', () => ui.react.resolve({ type: 'pass' })));
    }
  }

  // Which of your tiles a target uses: real tiles go to pairs and singles first, then sets;
  // jokers fill what's left of sets. fill[i] has one entry per tile of unit i: 'x' exposed,
  // 'n' a real tile you hold, 'j' a joker, null still missing. rest: counts left over.
  function assign(tg, c, exposures) {
    const rest = c ? c.slice() : null;
    const expLeft = exposures.map((e) => `${e.t}:${e.n}`);
    const fill = tg.units.map((u) => {
      const k = `${u.t}:${u.n}`;
      if (u.n >= 3 && expLeft.includes(k)) { expLeft.splice(expLeft.indexOf(k), 1); return new Array(u.n).fill('x'); }
      return new Array(u.n).fill(null);
    });
    if (rest) {
      for (const pass of [0, 1]) tg.units.forEach((u, i) => {
        if ((u.n >= 3) !== (pass === 1)) return;
        fill[i] = fill[i].map((f) => (f === null && rest[u.t] > 0 ? (rest[u.t]--, 'n') : f));
      });
      tg.units.forEach((u, i) => {
        if (u.n >= 3) fill[i] = fill[i].map((f) => (f === null && rest[JOKER] > 0 ? (rest[JOKER]--, 'j') : f));
      });
    }
    return { fill, rest };
  }

  // Your closest hand on the card, drawn as tiles: the ones you hold, jokers standing in,
  // and the ones still missing dimmed.
  function targetRow(tg, c, exposures, cls = 'tg-row') {
    const row = el('div', 'tiles ' + cls);
    const { fill } = assign(tg, c, exposures);
    let lastG = -1, flower = 0;
    tg.units.forEach((u, i) => {
      if (lastG >= 0 && u.g !== lastG) row.appendChild(el('span', 'tg-gap'));
      lastG = u.g;
      for (const f of fill[i]) {
        if (f === 'j') { row.appendChild(typeTile(JOKER)); continue; }
        const look = c && f === null ? 'dim missing' : f === 'x' ? 'exposed' : '';
        // flowers take turns through the eight paintings, as a real hand of them would
        row.appendChild(u.t === 34 ? amTile(136 + (flower++ % 8), { cls: look }) : typeTile(u.t, { cls: look }));
      }
    });
    return row;
  }

  function renderHint() { morph($('#waits'), fillHint); }
  function fillHint(box) {
    box.hidden = true;
    box.classList.remove('am-hint');
    const g = game();
    if (!settings.showWaits || !g || !g.h || ui.reveal || settings.focus) return;
    const p = g.h.players[0];
    let hand = p.hand.slice();
    const pick = ui.pass ? null : ui.selected ?? ui.hover;
    if (pick !== null && pick !== undefined && hand.includes(pick)) hand.splice(hand.indexOf(pick), 1);
    if (ui.pass) hand = hand.filter((id) => !ui.pass.sel.includes(id));
    const c = amCounts(hand);
    const ex = exps(p);
    const [best] = closestTargets(g.cc, c, ex, 1);
    if (!best) {
      box.appendChild(el('span', 'furiten', txt('am.noFit')));
      box.hidden = false;
      return;
    }
    box.classList.add('am-hint');
    const need = best.m;
    const full = hand.length + ex.reduce((s, e) => s + e.n, 0) === 14;
    box.appendChild(el('span', '', txt(pick !== null && pick !== undefined ? 'am.hint.after' : 'am.hint.line', { status: need === 0 && full ? txt('am.mahjong') : txt('am.away', { n: need }), section: best.tg.hand.section })));
    box.appendChild(targetRow(best.tg, c, ex));
    box.hidden = false;
  }


  // ---------------------------------------------------------------- focus mode

  // The tiles you're judging: your hand, less the tile you've lifted to discard or picked to pass.
  function judgedHand(p) {
    let hand = p.hand.slice();
    const pick = ui.pass ? null : ui.selected ?? ui.hover;
    const picked = pick !== null && pick !== undefined && hand.includes(pick);
    if (picked) hand.splice(hand.indexOf(pick), 1);
    if (ui.pass) hand = hand.filter((id) => !ui.pass.sel.includes(id));
    return { hand, picked: picked || !!(ui.pass && ui.pass.sel.length) };
  }

  function pinnedBest(p) {
    const g = game();
    if (ui.amPin === null || ui.amPin === undefined || !g || !g.h) return null;
    const c = amCounts(p.hand), ex = exps(p);
    return closestTargets(g.cc, c, ex, 0).find((x) => x.tg.hand.index === ui.amPin) || null;
  }

  // Counts of tile types the pinned hand doesn't use, or null.
  function spareTiles(p) {
    if (!settings.focus || ui.reveal) return null;
    const b = pinnedBest(p);
    if (!b) return null;
    return assign(b.tg, amCounts(p.hand), exps(p)).rest;
  }

  // The Hands tab: every hand on the card, closest first, drawn in the suits you're nearest to.
  // Tap one to pin it: it stays on top and the tiles it doesn't use are marked in your hand.
  function focusHands(box) {
    const g = game();
    const p = g.h.players[0];
    const { hand, picked } = judgedHand(p);
    const c = amCounts(hand), ex = exps(p);
    const full = hand.length + ex.reduce((s, e) => s + e.n, 0) === 14;
    const list = closestTargets(g.cc, c, ex, 0);
    const blocked = g.cc.hands.filter((h) => !list.some((x) => x.tg.hand === h));
    const sum = summary(getRecord(), g.cc);
    const head = el('div', 'fx-note');
    const line = txt(blocked.length ? 'am.hands.possibleBlocked' : 'am.hands.possible', { n: list.length, blocked: blocked.length });
    head.innerHTML = `${picked ? txt(ui.pass ? 'am.hands.afterPass' : 'am.hands.afterDiscard', { line }) : line} <span class="muted">${txt('am.hands.tapToPin')}</span>`;
    box.appendChild(head);
    const pin = list.find((x) => x.tg.hand.index === ui.amPin);
    if (ui.amPin !== null && ui.amPin !== undefined && !pin) ui.amPin = null;
    const order = pin ? [pin, ...list.filter((x) => x !== pin)] : list;
    for (const x of order) box.appendChild(focusRow(x.tg.hand, x, c, ex, full, sum));
    for (const h of blocked) box.appendChild(focusRow(h, null, c, ex, full, sum));
  }

  function focusRow(hand, best, c, ex, full, sum) {
    const pinned = best && ui.amPin === hand.index;
    const row = el('button', 'fx-hand' + (pinned ? ' pinned' : '') + (best ? '' : ' blocked'));
    const m = best ? best.m : null;
    const away = el('span', 'fx-away' + (m === null ? ' no' : m === 0 && full ? ' win' : m <= 2 ? ' near' : m <= 5 ? ' mid' : ''));
    away.innerHTML = m === null ? '–' : m === 0 && full ? '✓' : `${m}<small>${txt('am.awaySmall')}</small>`;
    row.appendChild(away);
    const tg = best ? best.tg : game().cc.targets.find((x) => x.hand === hand);
    row.appendChild(targetRow(tg, best ? c : null, best ? ex : [], 'tg-row fx-tiles'));
    const mine = sum.hands[hand.text];
    const meta = el('span', 'fx-meta');
    meta.innerHTML = `${pinned ? '<span class="pin">📌</span>' : ''}<b>${hand.section}</b> <span class="v">${xc(hand)} ${hand.value}</span>${mine && mine.wins ? ` <span class="made-tag">✓${mine.wins}</span>` : ''}${hand.note ? `<small>${hand.note}</small>` : ''}${best ? '' : `<small class="neg">${txt('am.noFitHand')}</small>`}`;
    row.appendChild(meta);
    if (best) row.onclick = () => { ui.amPin = pinned ? null : hand.index; render(); };
    return row;
  }

  // Tile groups for the Tiles tab: each suit with its dragon, then winds, flowers and jokers.
  const TILE_ROWS = [
    [txt('tiles.am.craks'), [0, 1, 2, 3, 4, 5, 6, 7, 8, 33]],
    [txt('tiles.am.bams'), [18, 19, 20, 21, 22, 23, 24, 25, 26, 32]],
    [txt('tiles.am.dots'), [9, 10, 11, 12, 13, 14, 15, 16, 17, 31]],
    [txt('am.rows.winds'), [27, 28, 29, 30]],
    [txt('am.rows.others'), [34, 35]],
  ];
  // How many of each type you can't see: 4 of most, 8 flowers, 8 jokers, less your hand,
  // every discard and every exposed tile.
  function unseen() {
    const H = game().h;
    const left = new Array(36).fill(4);
    left[34] = 8; left[35] = 8;
    const p0 = H.players[0];
    for (const id of p0.hand) left[amType(id)]--;
    for (const p of H.players) {
      for (const x of p.discards) if (!x.called) left[amType(x.id)]--;
      for (const e of p.exposures) for (const id of e.tiles) left[amType(id)]--;
    }
    return left.map((x) => Math.max(0, x));
  }

  function focusInfo() {
    const g = game();
    return {
      rows: TILE_ROWS,
      unseen: unseen(),
      wall: g.h.wall.length,
      typeTile,
      tile: amTile,
      exposures: (s) => g.h.players[s].exposures.map(exposureEl),
      discards: (s) => g.h.players[s].discards,
      seatLine: (s) => {
        const p = g.h.players[s], w = g.seatWind(s);
        return [w === 0 ? txt('am.dealer') : '', signed(shown(g)[s]), p.exposures.length ? txt('am.exposed', { n: p.exposures.length }) : ''].filter(Boolean).join(' · ');
      },
    };
  }

  // ---------------------------------------------------------------- the card

  function handText(hand) {
    const span = el('span', 'card-text');
    hand.text.split(/\s+or\s+/i).forEach((alt, i) => {
      if (i) span.appendChild(el('span', 'or', txt('am.or')));
      for (const grp of parseGroups(alt)) span.appendChild(el('span', grp.suit ? `s${grp.suit}` : 'sn', grp.symbols.join('')));
    });
    return span;
  }

  // back: where the ← arrow goes (the Cards list); without it the sheet just closes.
  function cardSheet(cardId, back = null) {
    const g = game();
    const card = g && g.h ? g.card : cardById(cardId || settings.amCard);
    const cc = compileCard(card);
    let pause = null;
    if (g && g.h && d.pauseFor) pause = d.pauseFor();
    return openSheet((box, done) => {
      const close = () => { done(); if (pause) pause(); };
      sheetHead(box, card.name, { back: back && (() => { done(); back(); }), close, info: cardInfo() });
      const sum = summary(getRecord(), cc);
      box.appendChild(progressEl(sum));
      // the tile previews can be hidden, to read the card as a plain list
      const tgl = el('label', 'toggle card-tgl', `<span>${txt('am.card.previews')}</span>`);
      const cb = el('input');
      cb.type = 'checkbox';
      cb.checked = settings.cardPreviews !== false;
      box.classList.toggle('no-previews', !cb.checked);
      cb.onchange = () => { settings.cardPreviews = cb.checked; saveSettings(); box.classList.toggle('no-previews', !cb.checked); };
      tgl.appendChild(cb);
      box.appendChild(tgl);
      let c = null, ex = [];
      let best = new Map();
      if (g && g.h) {
        const p = g.h.players[0];
        c = amCounts(p.hand);
        ex = exps(p);
        for (const x of closestTargets(cc, c, ex, 0)) best.set(x.tg.hand.index, x);
      }
      let section = '';
      for (const hand of cc.hands) {
        if (hand.section !== section) { section = hand.section; box.appendChild(el('h3', 'shop-h', section)); }
        const row = el('div', 'card-hand');
        const top = el('div', 'card-top');
        top.appendChild(handText(hand));
        const b = best.get(hand.index);
        const mine = sum.hands[hand.text];
        if (mine && mine.wins) row.classList.add('made');
        top.appendChild(el('span', 'card-val', `${b ? `<em class="${b.m <= 3 ? 'pos' : ''}">${txt('am.away', { n: b.m })}</em> · ` : g && g.h ? `<em class="neg">${txt('am.card.blocked')}</em> · ` : ''}${xc(hand)} ${hand.value}`));
        row.appendChild(top);
        if (hand.note) row.appendChild(el('small', '', hand.note));
        const tg = b ? b.tg : cc.targets.find((x) => x.hand === hand);
        row.appendChild(targetRow(tg, b ? c : null, b ? ex : [], 'tg-row card-tiles'));
        if (mine && mine.wins) row.appendChild(el('p', 'made-note', txt('am.card.made', { n: mine.wins })));
        box.appendChild(row);
      }
    });
  }

  // X or C, in the colours the card's ⓘ panel explains them in.
  const xc = (hand) => (hand.concealed ? '<span class="mk-c">C</span>' : '<span class="mk-x">X</span>');

  // How to read a card: the ⓘ panel in the card's title bar. One example hand, drawn the way
  // the card draws hands, and each part of it explained in the same colour.
  function cardInfo() {
    const part = (cls) => (t) => `<span class="card-text ci-part"><span class="${cls}">${t}</span></span>`;
    const v = { sa: part('sa'), sb: part('sb'), sc: part('sc'), sn: part('sn'), x: xc({ concealed: false }), c: xc({ concealed: true }) };
    const items = ['colors', 'flowers', 'soap', 'dragons', 'jokers', 'value'].map((k) => `<li>${txt(`am.info.${k}`, v)}</li>`).join('');
    return `<div class="ci-hand">${handText({ text: txt('am.info.example') }).outerHTML}<span class="card-val">${v.x} 25</span></div>
      <ul class="ci-list">${items}</ul>`;
  }

  // Made hands out of the whole card, with a bar per section.
  function progressEl(sum) {
    const box = el('div', 'card-progress');
    box.appendChild(el('p', 'sub', txt(sum.made ? 'am.progress.made' : sum.played ? 'am.progress.noneYet' : 'am.progress.none', sum)));
    const grid = el('div', 'sec-grid');
    for (const s of sum.sections) {
      const it = el('div', 'sec' + (s.made === s.total ? ' full' : ''));
      it.appendChild(el('span', 'nm', s.name));
      it.appendChild(el('span', 'ct', `${s.made}/${s.total}`));
      const bar = el('span', 'bar');
      bar.appendChild(el('i')).style.width = `${(100 * s.made) / s.total}%`;
      it.appendChild(bar);
      grid.appendChild(it);
    }
    box.appendChild(grid);
    return box;
  }

  // For the history page: your progress on the current card, with a button to open it.
  function cardProgressEl() {
    const card = cardById(settings.amCard);
    const box = el('div', 'game-row card-progress-row');
    box.appendChild(el('div', 'card-top', `<b>${card.name}</b>`));
    box.appendChild(progressEl(summary(getRecord(), compileCard(card))));
    const b = btn(txt('am.card.open'), 'ghost small', () => cardSheet(card.id));
    box.appendChild(b);
    return box;
  }

  // ---------------------------------------------------------------- result sheets

  function winHandRow(w, cls = 'res-hand') {
    const row = el('div', cls);
    for (const id of amSort(w.hand)) row.appendChild(amTile(id));
    if (w.tile !== null && w.tile !== undefined) { row.appendChild(el('span', 'gap')); row.appendChild(amTile(w.tile, { cls: 'hl' })); }
    for (const e of w.exposures || []) row.appendChild(exposureEl(e));
    return row;
  }

  function handSheet(rec, noted) {
    const seats = d.seats();
    const names = seats.map((s) => s.name);
    return openSheet((card, done) => {
      if (rec.kind === 'mahjong') {
        const w = rec.wins[0];
        card.appendChild(el('h2', '', txt(w.seat === 0 ? 'am.res.win.you' : 'am.res.win', { who: names[w.seat] })));
        card.appendChild(el('p', 'sub', w.from === null ? txt('am.res.subSelf', { n: rec.handNo + 1 }) : txt('am.res.subDiscard', { n: rec.handNo + 1, from: names[w.from] })));
        const head = el('div', 'card-top');
        head.appendChild(handText({ text: w.altText || w.handText }));
        head.appendChild(el('span', 'card-val', `${w.section} · ${w.concealed ? 'C' : 'X'} ${w.base}`));
        card.appendChild(head);
        card.appendChild(winHandRow(w));
        if (noted) card.appendChild(el('p', 'sub card-note', noted.firstTime ? txt('am.res.firstTime') : txt('am.res.madeAgain', { n: noted.entry.wins })));
        const ul = el('ul', 'yaku');
        ul.appendChild(el('li', '', `<span>${txt('am.res.value')}</span><span>${w.base}</span>`));
        if (w.jokerless) ul.appendChild(el('li', '', `<span>${txt('am.res.jokerless')}</span><span>×2</span>`));
        ul.appendChild(el('li', '', w.from === null ? `<span>${txt('am.res.selfPays', { who: names[w.seat] })}</span><span>3 × ${2 * w.value}</span>` : `<span>${txt(w.from === 0 ? 'am.res.discardPays.you' : 'am.res.discardPays', { who: names[w.from] })}</span><span>${2 * w.value} + ${w.value} + ${w.value}</span>`));
        card.appendChild(ul);
        card.appendChild(el('div', 'total', `<span>${txt(w.seat === 0 ? 'am.res.collects.you' : 'am.res.collects', { who: names[w.seat] })}</span><span>${fmt(w.points)}</span>`));
      } else {
        card.appendChild(el('h2', '', txt('results.wallGame')));
        card.appendChild(el('p', 'sub', txt('am.res.wallNote')));
      }
      card.appendChild(d.deltasEl(rec.deltas, rec.scores));
      const btns = el('div', 'sheet-btns');
      d.addCashOut(card, btns, rec, done); // endless games
      btns.appendChild(btn(rec.last ? txt('results.seeResults') : txt('results.nextHand'), 'big', () => done()));
      card.appendChild(btns);
    });
  }

  // one hand in a saved game's detail
  function historyItem(h, names) {
    const li = el('li');
    let title = txt('results.wallGame'), right = '';
    const w = h.wins && h.wins[0];
    if (w) {
      title = w.from === null ? txt('am.hist.self', { who: names[w.seat] }) : txt('am.hist.discard', { who: names[w.seat], from: names[w.from] });
      right = fmt(w.points);
    }
    const my = h.deltas[0];
    li.appendChild(el('div', 'hl-head', `<span><b>${txt('rounds.amHand', { n: h.handNo + 1 })}</b> ${title}</span><span class="${my > 0 ? 'pos' : my < 0 ? 'neg' : 'meta'}">${signed(my)}</span>`));
    if (w) {
      li.appendChild(el('div', 'yk', `<b>${right}</b> · ${txt(w.jokerless ? 'am.hist.lineJokerless' : 'am.hist.line', { section: w.section, hand: w.handText, base: w.base })}`));
      li.appendChild(winHandRow(w));
    }
    return li;
  }

  return { human, botAgent, onEvent, render, exposureEl, cardSheet, cardProgressEl, historyItem, winHandRow, handText, focusHands, focusInfo };
}
