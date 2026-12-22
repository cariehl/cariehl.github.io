// The replay page: step through a saved hand move by move with every hand face up.
// ui/history-page.js passes in the helpers it shares (see createReplayView's argument).

import { replayStates } from './replay.js';
import { scoreBadge } from './score-badge.js';
import { txt } from './text.js';
import { doraTypesOf } from './tiles.js';

const WIND = ['east', 'south', 'west', 'north'].map((k) => txt(`tiles.short.${k}`));
const DIR = ['', txt('table.dir.right'), txt('table.dir.across'), txt('table.dir.left')];
const SPEEDS = [[1, 900], [2, 450], [4, 200]];
const PASS_NAME = { 1: txt('replay.pass.right'), 2: txt('replay.pass.across'), 3: txt('replay.pass.left') };

export function createReplayView(d) {
  const { $, el, tileEl, meldEl, exposureEl, show, roundName, tileName, signed, fmt, onBack } = d;
  let game = null, handIdx = 0, states = [], step = 0, timer = null, speed = 0;
  const body = () => $('#replayBody');

  function open(g, i) {
    game = g;
    handIdx = i;
    load();
    show('replay');
  }

  function load() {
    stop();
    const rep = game.replays[handIdx];
    states = replayStates(rep);
    step = 0;
    build();
    draw();
  }

  const am = () => game.mode === 'american';
  const cn = () => game.mode === 'chinese';
  const CN_CALL = { pon: 'log.call.pung', chi: 'log.call.chow', minkan: 'log.call.kong' };
  const names = () => game.seats.map((s) => s.name);
  const handTitle = () => {
    const rep = game.replays[handIdx];
    if (am()) return txt('rounds.amHand', { n: rep.start.handNo + 1 });
    return rep.start.honba ? txt('replay.roundHonba', { round: roundName(rep.start.round), honba: rep.start.honba }) : roundName(rep.start.round);
  };
  const tn = (id) => tileName(id, am());
  const deals = (st) => {
    const n = names();
    return txt(n[st.turn] === txt('common.you') ? 'replay.deals.you' : 'replay.deals', { who: n[st.turn] });
  };

  // The page is built once per hand; draw() fills it for the current step.
  let refs = null;
  function build() {
    const b = body();
    b.innerHTML = '';
    $('#replayTitle').textContent = txt('replay.title', { hand: handTitle() });
    // hand picker: the other recorded hands of this game
    const top = el('div', 'rp-top');
    const prev = el('button', 'icon-btn', '‹');
    prev.setAttribute('aria-label', txt('replay.prevHand'));
    const next = el('button', 'icon-btn', '›');
    next.setAttribute('aria-label', txt('replay.nextHand'));
    const has = (i) => i >= 0 && i < game.replays.length && game.replays[i];
    const find = (dir) => { for (let i = handIdx + dir; i >= 0 && i < game.replays.length; i += dir) if (has(i)) return i; return -1; };
    prev.disabled = find(-1) < 0;
    next.disabled = find(1) < 0;
    prev.onclick = () => { const i = find(-1); if (i >= 0) { handIdx = i; load(); } };
    next.onclick = () => { const i = find(1); if (i >= 0) { handIdx = i; load(); } };
    const mid = el('div', 'rp-hand');
    top.appendChild(prev);
    top.appendChild(mid);
    top.appendChild(next);
    b.appendChild(top);

    const seats = el('div', 'rp-seats');
    const panels = [0, 1, 2, 3].map((s) => {
      const st = game.seats[s];
      const p = el('section', 'rp-seat');
      p.innerHTML = `<div class="rp-who"><span class="av" style="--c:${st.color}">${st.emoji}</span><b>${st.name}</b><span class="rp-wind"></span>${s ? `<small>${DIR[s]}</small>` : ''}<span class="rp-score" data-riichi="${txt('replay.riichiTag')}"></span></div><div class="rp-tiles"><div class="rp-handrow"></div><div class="rp-melds"></div></div><div class="rp-river"></div>`;
      seats.appendChild(p);
      return p;
    });
    b.appendChild(seats);

    const cap = el('div', 'rp-caption');
    b.appendChild(cap);
    const result = el('div', 'rp-result');
    b.appendChild(result);

    const ctrl = el('div', 'rp-ctrl');
    const bar = el('input');
    bar.type = 'range';
    bar.min = 0;
    bar.max = states.length - 1;
    bar.value = 0;
    bar.setAttribute('aria-label', txt('replay.move'));
    bar.oninput = () => { stop(); step = +bar.value; draw(); };
    const row = el('div', 'rp-btns');
    const mk = (label, aria, fn, cls = '') => { const x = el('button', 'rp-b ' + cls, label); x.setAttribute('aria-label', aria); x.onclick = fn; row.appendChild(x); return x; };
    mk('⏮', txt('replay.start'), () => go(0));
    mk('‹', txt('replay.back'), () => go(step - 1), 'big');
    const play = mk('▶', txt('replay.play'), () => (timer ? stop() : start()), 'play');
    mk('›', txt('replay.forward'), () => go(step + 1), 'big');
    mk('⏭', txt('replay.end'), () => go(states.length - 1));
    const sp = mk('1×', txt('replay.speed'), () => { speed = (speed + 1) % SPEEDS.length; sp.textContent = `${SPEEDS[speed][0]}×`; if (timer) { stop(); start(); } }, 'speed');
    sp.textContent = `${SPEEDS[speed][0]}×`;
    const mine = el('div', 'rp-mine');
    const mineBtn = (label, dir) => { const x = el('button', 'btn ghost small', label); x.onclick = () => jumpMine(dir); mine.appendChild(x); };
    mineBtn(txt('replay.lastMine'), -1);
    mineBtn(txt('replay.nextMine'), 1);
    ctrl.appendChild(bar);
    ctrl.appendChild(row);
    ctrl.appendChild(mine);
    b.appendChild(ctrl);
    refs = { mid, panels, cap, result, bar, play };
  }

  function go(i) {
    stop();
    step = Math.max(0, Math.min(states.length - 1, i));
    draw();
  }

  // your discards, calls, kans and passes
  function jumpMine(dir) {
    for (let i = step + dir; i >= 0 && i < states.length; i += dir) {
      const m = states[i].move;
      if (m && (m.seat === 0 && m.type !== 'draw' || m.type === 'pass')) return go(i);
    }
    go(dir < 0 ? 0 : states.length - 1);
  }

  function start() {
    if (step >= states.length - 1) step = 0;
    refs.play.textContent = '❚❚';
    refs.play.setAttribute('aria-label', txt('replay.pause'));
    const tick = () => {
      if (step >= states.length - 1) { stop(); return; }
      step++;
      draw();
      timer = setTimeout(tick, SPEEDS[speed][1]);
    };
    timer = setTimeout(tick, 250);
  }

  function stop() {
    if (timer) clearTimeout(timer);
    timer = null;
    if (refs) { refs.play.textContent = '▶'; refs.play.setAttribute('aria-label', txt('replay.play')); }
  }

  function caption(st) {
    const m = st.move, n = names();
    if (!m) return am() || cn() ? deals(st) : txt('replay.dealsDora', { who: n[st.turn], tile: tn(st.dora[0]) });
    switch (m.type) {
      case 'draw': return txt(m.rinshan ? (cn() ? 'replay.drewBack' : 'replay.drewDead') : 'replay.drew', { who: n[m.seat], tile: tn(m.tile) });
      case 'flower': {
        const what = m.flowers.map(tn).join(', ');
        return txt('replay.flower', { who: n[m.seat], tiles: what, n: m.replaced.length });
      }
      case 'discard': return txt(m.riichi ? 'log.discardRiichi' : 'log.discard', { who: n[m.seat], tile: tn(m.tile) }) + (st.discards[m.seat].at(-1).tsumogiri ? txt('replay.justDrawn') : '');
      case 'call': {
        const what = txt(am() ? { 3: 'log.call.pung', 4: 'log.call.kong', 5: 'log.call.quint', 6: 'log.call.sextet' }[m.rest.length + 1] : cn() ? CN_CALL[m.kind] : { pon: 'log.call.pon', chi: 'log.call.chi', minkan: 'log.call.kan' }[m.kind]);
        return txt('log.call', { who: n[m.seat], what, tile: tn(m.called), from: n[m.from] });
      }
      case 'kan': return txt(cn() ? (m.kind === 'ankan' ? 'replay.cn.concealedKong' : 'replay.cn.addedKong') : m.kind === 'ankan' ? 'replay.closedKan' : 'replay.addedKan', { who: n[m.seat], tile: tn(m.tiles[0]) });
      case 'pass': {
        // blind passes only happen on the last pass of a Charleston, never the courtesy pass
        const stage = st.passes <= 3 ? txt('replay.stage.first') : st.passes <= 6 && (m.got || m.passed.every((x) => x.length === 3)) ? txt('replay.stage.second') : txt('replay.stage.courtesy');
        if (m.got) {
          const blind = m.passed.map((x, s) => (x.length < 3 ? txt('replay.blindOne', { who: n[s], n: 3 - x.length }) : null)).filter(Boolean);
          return txt('replay.passedBlind', { stage, dir: PASS_NAME[m.dir], blind: blind.join(', ') });
        }
        const counts = m.passed.map((x) => x.length);
        return counts.some((c) => c !== 3) ? txt('replay.passedCounts', { stage, dir: PASS_NAME[m.dir], counts: counts.join(', ') }) : txt('replay.passed', { stage, dir: PASS_NAME[m.dir] });
      }
      case 'swap': return m.owner === m.seat ? txt('replay.swapOwn', { who: n[m.seat] }) : txt('replay.swap', { who: n[m.seat], owner: n[m.owner] });
    }
    return '';
  }

  function draw() {
    const st = states[step];
    const m = st.move;
    const rep = game.replays[handIdx];
    const a = am();
    // the dora showing at this step; a win can turn over a kan's indicator after the last move
    const end = step === states.length - 1 && game.hands[handIdx];
    const indicators = (end && end.dora) || st.dora;
    const opts = { am: a, cn: cn(), dora: a || cn() ? false : doraTypesOf(indicators) };
    refs.mid.innerHTML = '';
    const info = el('div', 'rp-meta', `<b>${handTitle()}</b><span>${st.sticks ? txt('replay.wallSticks', { n: st.wall, sticks: st.sticks }) : txt('table.wallCount', { n: st.wall })}</span>`);
    refs.mid.appendChild(info);
    if (!a && indicators.length) {
      const dr = el('div', 'rp-dora', `<small>${txt('table.dora')}</small>`);
      for (const id of indicators) dr.appendChild(tileEl(id, { ...opts, dora: false }));
      refs.mid.appendChild(dr);
    }
    for (let s = 0; s < 4; s++) {
      const p = refs.panels[s];
      const w = (s - rep.start.dealer + 4) % 4;
      const active = m && (m.seat === s || (m.type === 'pass'));
      p.classList.toggle('on', !!m && m.seat === s);
      p.classList.toggle('riichi', st.riichi[s]);
      // American has no seat winds that matter: only the dealer is marked
      $('.rp-wind', p).textContent = a ? (w === 0 ? txt('replay.dealer') : '') : WIND[w];
      $('.rp-wind', p).hidden = a && w !== 0;
      $('.rp-wind', p).classList.toggle('dealer', w === 0);
      $('.rp-score', p).textContent = a ? signed(st.scores[s]) : fmt(st.scores[s]);
      // hand: sorted, with the tile just drawn set apart on the right
      const hr = $('.rp-handrow', p);
      hr.innerHTML = '';
      const drawn = st.drawn[s];
      const rest = st.hands[s].filter((id) => id !== drawn);
      const sorted = a ? d.amSort(rest) : rest.slice().sort((x, y) => x - y);
      const passedIn = m && m.type === 'pass' ? new Set(m.passed[(s - m.dir + 4) % 4]) : null;
      for (const id of sorted) hr.appendChild(tileEl(id, { ...opts, cls: passedIn && passedIn.has(id) ? 'hl' : '' }));
      if (drawn !== null) { hr.appendChild(el('span', 'gap')); hr.appendChild(tileEl(drawn, { ...opts, cls: 'hl' })); }
      const ml = $('.rp-melds', p);
      ml.innerHTML = '';
      st.melds[s].forEach((x, i) => {
        const e = a ? exposureEl(x) : meldEl(x, opts);
        if (m && ((m.type === 'call' || m.type === 'kan') && m.seat === s && i === st.melds[s].length - 1 || m.type === 'swap' && m.owner === s && m.idx === i)) e.classList.add('hl');
        ml.appendChild(e);
      });
      if (st.flowers && st.flowers[s].length) {
        const fl = el('div', 'meld flowers');
        for (const id of st.flowers[s]) fl.appendChild(tileEl(id, { ...opts, cls: m && m.type === 'flower' && m.seat === s && m.flowers.includes(id) ? 'hl' : '' }));
        ml.appendChild(fl);
      }
      const rv = $('.rp-river', p);
      rv.innerHTML = '';
      st.discards[s].forEach((x, i) => {
        const last = m && m.type === 'discard' && m.seat === s && i === st.discards[s].length - 1;
        rv.appendChild(tileEl(x.id, { ...opts, side: x.riichi, cls: (x.called ? 'called' : '') + (last ? ' hl' : '') + (x.tsumogiri ? ' tg' : '') }));
      });
      p.classList.toggle('acting', !!active && m.type !== 'pass');
    }
    refs.cap.innerHTML = `<span class="rp-step">${step}/${states.length - 1}</span>${caption(st)}`;
    refs.bar.value = step;
    refs.bar.max = states.length - 1;
    // the result once the last move is shown
    refs.result.innerHTML = '';
    if (step === states.length - 1) refs.result.appendChild(resultEl());
  }

  function resultEl() {
    const h = game.hands[handIdx];
    const n = names();
    const box = el('div', 'rp-res');
    if (!h) return box;
    let title = txt('replay.end.draw');
    let sub = '';
    if (h.kind === 'mahjong') {
      const w = h.wins[0];
      title = w.from === null ? txt('replay.end.mahjongSelf', { who: n[w.seat] }) : txt('replay.end.mahjong', { who: n[w.seat], from: n[w.from] });
      sub = `${w.section}: ${w.handText}${w.jokerless ? txt('history.bestJokerless') : ''}`;
    } else if ((h.kind === 'ron' || h.kind === 'tsumo') && cn()) {
      const w = h.wins[0];
      title = w.from === null ? txt('replay.end.mahjongSelf', { who: n[w.seat] }) : txt('replay.end.mahjong', { who: n[w.seat], from: n[w.from] });
      sub = `${w.limit && w.items.some((x) => x.limit) ? txt('results.cn.limitHand') : txt('results.cn.faan', { n: w.faan })}: ${w.items.map((y) => y.name).join(', ')}`;
    } else if (h.kind === 'ron' || h.kind === 'tsumo') {
      title = h.wins.map((w) => (h.kind === 'tsumo' ? txt('results.winTsumo', { who: n[w.seat] }) : txt('results.winRon', { who: n[w.seat], from: n[w.from] }))).join(' · ');
      sub = h.wins.map((w) => `${h.wins.length > 1 ? `${n[w.seat]} ` : ''}${scoreBadge(w)} ${w.points ? `<span class="rp-pts">${w.points.toLocaleString('en-US')}</span>` : ''}`).join(' ');
    } else if (h.kind === 'wall') title = txt('replay.end.wall');
    else if (h.kind === 'draw' && cn()) title = txt('replay.end.wall');
    else if (h.kind === 'draw') title = h.tenpai.length ? txt('replay.end.draw.ready', { ready: h.tenpai.map((s) => n[s]).join(', ') }) : txt('replay.end.draw.none');
    else if (h.kind === 'abort') title = txt('replay.end.abort', { reason: h.reason });
    box.appendChild(el('b', '', title));
    if (sub) box.appendChild(el('small', '', sub));
    const dl = el('div', 'rp-deltas');
    for (let s = 0; s < 4; s++) dl.appendChild(el('span', h.deltas[s] > 0 ? 'pos' : h.deltas[s] < 0 ? 'neg' : 'meta', `${n[s]} ${signed(h.deltas[s])}`));
    box.appendChild(dl);
    return box;
  }

  addEventListener('keydown', (e) => {
    if ($('#replay').hidden || !$('#sheet').hidden) return;
    if (e.key === 'ArrowLeft') go(step - 1);
    else if (e.key === 'ArrowRight') go(step + 1);
    else if (e.key === ' ') { e.preventDefault(); if (timer) stop(); else start(); }
    else if (e.key === 'Escape') { stop(); onBack(); }
  });
  $('#replayBack').onclick = () => { stop(); onBack(); };

  return { open, stop };
}
