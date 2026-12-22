// Online tables: play with friends on their own devices, with no game server.
//
// One player hosts. Their page opens a link under a four-letter join code (js/net/link.js) and
// runs the real game, exactly as in a game against bots. Friends join with the code; each
// friend's seat gets a remote agent that sends the decision over the link and waits for the
// answer, and every table event goes to each friend as their seat may see it (js/net/view.js).
// A friend's page draws a stand-in game rebuilt from what the host sends, and answers the
// host's questions with the usual human agent. Bots fill the empty seats, and a bot plays for
// a friend whose connection drops until they join again with the same code.
//
// Messages, host to friend:
//   lobby  { code, mode, length, seats }         who sits where, before a game
//   start  { mode, length, seats, card, view }   a game starts (or, after a reconnect, carries on)
//   ev     { n, type, d, view, ack }             a table event; ack: answer { t: 'ack', n } once shown
//   ask    { id, method, args, view }            a decision; answer { t: 'ans', id, a }
//   closed { why }                               the host closed the table
//   ping                                         every few seconds, so a dead link is noticed
// Friend to host: hello { v, token, name, emoji, color }, ans, ack, bye, ping.

import { openPeer } from './net/link.js';
import { viewFor, eventFor, optsFor, answerFrom, mirrorGame } from './net/view.js';
import { hasTxt, txt } from './text.js';

export const PROTOCOL = 2; // goes up when pages of different versions can't play together
const PREFIX = 'lantern-mahjong-v1-';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O, which look like 1 and 0
// a short-lived seat token, so a friend whose page reloads gets their seat back; deliberately
// left out of backups (js/backup.js), so it doesn't use the lantern-riichi. prefix
const JOIN_KEY = 'lantern-mahjong.rejoin.v1';
const PING_MS = 4000;
const DEAD_MS = 15000;

export const normCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
export const randomCode = (rnd = Math.random) => Array.from({ length: 4 }, () => LETTERS[Math.floor(rnd() * LETTERS.length)]).join('');
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => (b % 36).toString(36)).join('');
const turn = (s, k) => (s - k + 4) % 4;
// Names and faces come from other people's pages: keep them short and free of markup.
const cleanText = (x, n, dflt) => String(x || '').replace(/[<>&"'`]/g, '').trim().slice(0, n) || dflt;
const FRIEND = txt('online.friend');
// Everything else from the host is drawn by the same code as your own games, partly as HTML.
export const cleanMessage = (x) => (typeof x === 'string' ? x.replace(/[<>]/g, '') : Array.isArray(x) ? x.map(cleanMessage)
  : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, cleanMessage(v)])) : x);
const cleanColor = (c) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : '#4a6fa5');
export const cleanSeat = (s) => ({ ...s, name: cleanText(s.name, 20, FRIEND), emoji: cleanText(s.emoji, 8, '🙂'), color: cleanColor(s.color), tag: s.tag === undefined ? undefined : cleanText(s.tag, 20, FRIEND), style: cleanText(s.style, 30, '') });

export function createOnline(d) {
  const { $, el, btn, openSheet, sheetHead, settings, saveSettings } = d;

  let host = null; // this page hosts a table
  let guest = null; // this page sits at someone else's table

  // The screen stays on while you host or sit at an online table: a phone that locks would drop
  // out of the game (and end it, on the host's). The browser lets go of the lock whenever the
  // page is hidden, so ask for it again when it comes back.
  let awake = null;
  async function keepAwake() {
    const want = () => !!(host || guest) && document.visibilityState === 'visible';
    try {
      if (want() && !(awake && !awake.released)) awake = await navigator.wakeLock.request('screen');
      if (!host && !guest && awake) { const w = awake; awake = null; await w.release(); }
    } catch { /* not supported, or the battery is low */ }
  }
  document.addEventListener('visibilitychange', () => keepAwake());

  // ------------------------------------------------------------------ shared bits

  const errText = (e) => {
    const key = `online.error.${e && e.message ? e.message : e}`;
    return txt(hasTxt(key) ? key : 'online.error.other');
  };

  const avHTML = (s) => `<span class="av" style="--c:${s.color}">${s.emoji}</span>`;
  const lengthNames = (mode) => (mode === 'american' ? [['east', 'short'], ['south', 'long']] : [['east', 'east'], ['south', 'half']]);

  function seatRows(seats, me) {
    const box = el('div', 'ol-seats');
    const where = ['', txt('online.seat.right'), txt('online.seat.across'), txt('online.seat.left')];
    seats.forEach((s, i) => {
      const row = el('div', 'ol-seat' + (s.kind === 'bot' ? ' bot' : ''));
      const note = i === 0 ? txt(s.kind === 'host' ? 'online.seat.hosting' : 'online.seat.you')
        : txt(`online.seat.${s.kind === 'friend' ? (s.away ? 'away' : 'joined') : s.kind}`);
      row.innerHTML = `${avHTML(s)}<span class="who"><b></b><small>${note}</small></span><span class="dir">${i ? where[i] : ''}</span>`;
      row.querySelector('b').textContent = i === 0 ? me : s.name;
      box.appendChild(row);
    });
    return box;
  }

  // ------------------------------------------------------------------ hosting

  function lobbySeats() {
    const opp = settings[{ american: 'amOpponents', chinese: 'cnOpponents' }[host.mode] || 'opponents'];
    return host.players.map((p, i) => {
      if (i === 0) return { kind: 'host', name: p.name, emoji: p.emoji, color: p.color };
      if (p) return { kind: 'friend', name: p.name, emoji: p.emoji, color: p.color, away: !p.connected };
      const b = d.personaById(opp[i - 1]);
      return { kind: 'bot', name: b.name, emoji: b.emoji, color: b.color, style: b.style, persona: b.id };
    });
  }
  const seatsFor = (k) => { const s = lobbySeats(); return [0, 1, 2, 3].map((i) => s[(i + k) % 4]); };
  const friends = () => host.players.map((p, k) => (k && p && p.connected ? k : 0)).filter(Boolean);
  const sendTo = (k, m) => { const p = host.players[k]; if (p && p.link) p.link.send(m); };

  function sendLobby() {
    if (!host) return;
    for (const k of friends()) sendTo(k, { t: 'lobby', code: host.code, mode: host.mode, length: host.length, seats: seatsFor(k) });
    if (host.renderLobby) host.renderLobby();
  }

  async function startHosting() {
    const av = d.myAvatar();
    host = {
      code: null, peer: null, game: null, mode: ['american', 'chinese'].includes(settings.mode) ? settings.mode : 'riichi',
      length: settings.onlineLength === 'east' ? 'east' : 'south',
      players: [{ name: d.myName(), emoji: av.emoji, color: av.color, connected: true }, null, null, null],
      asks: new Map(), askId: 0, evN: 0, acks: new Map(), renderLobby: null,
    };
    const me = host;
    for (let tries = 0; ; tries++) {
      const code = randomCode();
      try {
        me.peer = await openPeer(PREFIX + code);
        me.code = code;
        break;
      } catch (e) {
        if (e.message !== 'id-taken' || tries > 6) { if (host === me) host = null; throw e; }
      }
    }
    if (host !== me) { me.peer.close(); return null; }
    me.peer.onconnection = (link) => welcome(me, link);
    me.pinger = setInterval(() => pingAll(me), PING_MS);
    keepAwake();
    return me;
  }

  // This page was asleep between two checks (a phone locked, the browser in the background), so
  // silence from the others says nothing about their connection yet.
  function slept(me, now) {
    const gap = now - (me.checked || now);
    me.checked = now;
    return gap > 2 * PING_MS;
  }

  function pingAll(me) {
    const now = Date.now();
    if (slept(me, now)) for (const p of me.players) if (p) p.seen = now;
    me.players.forEach((p, k) => {
      if (!k || !p || !p.link) return;
      if (now - p.seen > DEAD_MS) { p.link.close(); dropped(me, k, p.link); return; }
      p.link.send({ t: 'ping' });
    });
  }

  function welcome(me, link) {
    let seat = -1;
    const hello = setTimeout(() => link.close(), 10000);
    link.onmessage = (m) => {
      if (seat < 0) {
        if (m.t !== 'hello') return;
        clearTimeout(hello);
        if (m.v !== PROTOCOL) { link.send({ t: 'refused', why: 'version' }); setTimeout(() => link.close(), 500); return; }
        // the same friend coming back (after a reload or a dropped line) gets their seat back
        let k = me.players.findIndex((p, i) => i && p && p.token === m.token);
        if (k < 0) {
          if (me.game) { link.send({ t: 'refused', why: 'started' }); setTimeout(() => link.close(), 500); return; }
          k = me.players.findIndex((p, i) => i && !p);
          if (k < 0) { link.send({ t: 'refused', why: 'full' }); setTimeout(() => link.close(), 500); return; }
          me.players[k] = { token: m.token };
        }
        const p = me.players[k];
        if (p.link && p.link !== link) p.link.close();
        Object.assign(p, { name: cleanText(m.name, 20, FRIEND), emoji: cleanText(m.emoji, 8, '🙂'), color: cleanColor(m.color), link, connected: true, seen: Date.now() });
        seat = k;
        if (me.game) {
          sendStart(me, k);
          d.notice(txt('online.back', { name: p.name }));
        }
        sendLobby();
        return;
      }
      const p = me.players[seat];
      if (!p || p.link !== link) return;
      p.seen = Date.now();
      if (m.t === 'ans') {
        const a = me.asks.get(m.id);
        if (a && a.seat === seat) { me.asks.delete(m.id); a.resolve(answerFrom(m.a, seat)); }
      } else if (m.t === 'ack') {
        const w = me.acks.get(m.n);
        if (w) { w.left.delete(seat); if (!w.left.size) w.done(); else w.update(); }
      } else if (m.t === 'bye') {
        link.close();
        dropped(me, seat, link, true);
      }
    };
    link.onclose = () => { if (seat > 0) dropped(me, seat, link); };
  }

  // A friend's line dropped (or they left). In the lobby the seat opens up again; during a game
  // a bot answers for them until they come back.
  function dropped(me, k, link, left = false) {
    const p = me.players[k];
    if (!p || p.link !== link) return;
    p.link = null;
    p.connected = false;
    if (!me.game) { me.players[k] = null; sendLobby(); return; }
    if (p.wasAway !== true) d.notice(txt(left ? 'online.left' : 'online.dropped', { name: p.name }));
    p.wasAway = true;
    for (const [id, a] of [...me.asks]) if (a.seat === k) { me.asks.delete(id); a.resolve(a.fallback()); }
    for (const [, w] of me.acks) if (w.left.delete(k) && !w.left.size) w.done();
    sendLobby();
  }

  function sendStart(me, k) {
    const g = me.game;
    me.players[k].wasAway = false;
    sendTo(k, { t: 'start', mode: g.mode || 'riichi', length: g.length, seats: tableSeatsFor(me, k), card: g.mode === 'american' ? g.card : null, view: viewFor(g, k) });
    // anything they were asked before the line dropped was answered by a bot, so nothing is pending
  }

  // The names, faces and styles for the table, turned for seat k.
  function tableSeatsFor(me, k) {
    const s = me.tableSeats;
    return [0, 1, 2, 3].map((i) => {
      const x = s[(i + k) % 4];
      return { name: x.name, tag: x.tag, emoji: x.emoji, color: x.color, persona: x.persona, style: x.style };
    });
  }

  // What ui.js needs to run a hosted game: an agent for each friend's seat and the event hook.
  function hostedTable() {
    const me = host;
    return {
      role: 'host',
      id: rid(), // names this game to the friends' pages (js/net/view.js)
      mode: me.mode,
      length: me.length,
      friends: me.players.map((p, k) => (k && p ? { name: p.name, emoji: p.emoji, color: p.color } : null)),
      // ui.js passes in the seats it built and the bot that stands in for each friend
      begin(g, tableSeats) {
        me.game = g;
        me.tableSeats = tableSeats.map((s, i) => (i === 0 ? { ...s, name: me.players[0].name, tag: undefined } : s));
        me.asks.clear();
        me.acks.clear();
        for (const k of friends()) sendStart(me, k);
      },
      agent(k, standIn) {
        const ask = (method, g, args, raw) => {
          const p = me.players[k];
          const fallback = () => standIn[method](g, k, ...raw);
          if (!p || !p.connected || me.game !== g) return fallback();
          return new Promise((resolve) => {
            const id = ++me.askId;
            me.asks.set(id, { seat: k, resolve, fallback });
            sendTo(k, { t: 'ask', id, method, args, view: viewFor(g, k) });
          });
        };
        return {
          decideTurn: (g, s, opts) => ask('decideTurn', g, [optsFor(opts, k)], [opts]),
          decideReaction: (g, s, tile, from, opts) => ask('decideReaction', g, [tile, turn(from, k), optsFor(opts, k)], [tile, from, opts]),
          decideCharleston: (g, s, o) => ask('decideCharleston', g, [o], [o]),
          decideVote: (g) => ask('decideVote', g, [], []),
          decideCourtesy: (g) => ask('decideCourtesy', g, [], []),
        };
      },
      // every table event goes to each friend first; the end of a hand waits for everyone
      async event(type, ev, g, local) {
        if (me.game !== g) return local();
        const n = ++me.evN;
        const ack = type === 'handEnd';
        const waitFor = new Set();
        for (const k of friends()) {
          sendTo(k, { t: 'ev', n, type, d: eventFor(type, ev, k), view: viewFor(g, k), ack });
          if (ack) waitFor.add(k);
        }
        let wait = null;
        if (ack && waitFor.size) {
          wait = new Promise((done) => me.acks.set(n, { left: waitFor, done, update: () => {} }));
        }
        await local();
        if (wait) {
          const w = me.acks.get(n);
          if (w && w.left.size) {
            const say = () => d.waiting(txt('online.waitingFor', { names: d.andList([...w.left].map((k) => me.players[k].name)) }));
            w.update = say;
            say();
            await wait;
            d.waiting(null);
          }
          me.acks.delete(n);
        }
      },
      // the host's game is over (finished or left); the table stays open for another game
      finish() { me.game = null; me.asks.clear(); },
      leave() { closeHost('left'); },
      // after a game the lobby opens again with the same friends
      again: () => hostSheet(),
    };
  }

  function closeHost(why = 'left') {
    const me = host;
    if (!me) return;
    host = null;
    for (const k of [1, 2, 3]) if (me.players[k] && me.players[k].link) me.players[k].link.send({ t: 'closed', why });
    clearInterval(me.pinger);
    keepAwake();
    setTimeout(() => me.peer && me.peer.close(), 300);
  }

  function shareLink(code) {
    const u = new URL(location.href);
    u.search = '';
    u.hash = '';
    u.searchParams.set('join', code);
    const sig = new URLSearchParams(location.search).get('signal');
    if (sig) u.searchParams.set('signal', sig);
    return u.toString();
  }

  function hostSheet() {
    let failed = null, closed = false;
    return openSheet(async (card, done) => {
      const close = async () => {
        if (host && friends().length && !await d.ask({ title: txt('online.closeTitle'), body: txt('online.closeBody'), ok: txt('online.closeOk'), cancel: txt('online.stay'), danger: true })) return;
        if (host) host.renderLobby = null;
        closed = true;
        closeHost('left');
        done();
        d.renderMenu();
      };
      if (!host) {
        sheetHead(card, txt('online.host'), { close });
        card.appendChild(el('p', 'sub ol-status', txt('online.opening')));
        try {
          if (!await startHosting()) return; // closed before the code came
        } catch (e) {
          if (!closed) { failed = e; done(); }
          return;
        }
      }
      const me = host;
      me.renderLobby = () => { if (host === me) lobbyCard(me, card, done, close); };
      me.renderLobby();
    }).then(() => (failed ? messageSheet(txt('online.openFailed'), errText(failed)) : null));
  }

  function lobbyCard(me, card, done, close) {
    card.innerHTML = '';
    sheetHead(card, txt('online.host'), { close });
    card.appendChild(el('p', 'sub', txt('online.shareCode')));
    const code = el('div', 'join-code');
    code.setAttribute('aria-label', txt('online.codeAria', { code: me.code.split('').join(' ') }));
    for (const ch of me.code) code.appendChild(el('span', '', ch));
    card.appendChild(code);
    const share = el('div', 'sheet-btns ol-share');
    const shareB = btn(txt('online.share'), 'ghost', async () => {
      const url = shareLink(me.code);
      try {
        if (navigator.share) await navigator.share({ title: document.title, text: txt('online.shareText', { code: me.code }), url });
        else { await navigator.clipboard.writeText(url); shareB.textContent = txt('online.copied'); }
      } catch { /* the share sheet was closed */ }
    });
    share.appendChild(shareB);
    card.appendChild(share);

    card.appendChild(el('h3', 'ol-h', txt('online.game')));
    const mode = el('div', 'seg tour-modes');
    for (const v of ['chinese', 'riichi', 'american']) {
      const b = el('button', v === me.mode ? 'on' : '');
      const flag = document.querySelector(`#modeSeg button[data-v="${v}"] .flag`);
      if (flag) b.appendChild(flag.cloneNode(true));
      b.append(txt(`common.${v}`));
      b.dataset.v = v;
      b.onclick = () => { me.mode = v; settings.mode = v; saveSettings(); sendLobby(); };
      mode.appendChild(b);
    }
    card.appendChild(mode);
    const len = el('div', 'seg ol-len');
    for (const [v, name] of lengthNames(me.mode)) {
      const b = el('button', v === me.length ? 'on' : '', `${txt(`menu.len.${name}`)}<small>${txt(`menu.len.${name}.sub`)}</small>`);
      b.onclick = () => { me.length = v; settings.onlineLength = v; saveSettings(); sendLobby(); };
      len.appendChild(b);
    }
    card.appendChild(len);

    card.appendChild(el('h3', 'ol-h', txt('online.seats')));
    card.appendChild(seatRows(lobbySeats(), me.players[0].name));
    card.appendChild(el('p', 'sub', `${txt('online.free')} ${txt('online.keepOpen')}`));
    const go = el('div', 'sheet-btns');
    go.appendChild(btn(txt(friends().length ? 'online.start' : 'online.startAlone'), 'big', () => {
      me.renderLobby = null;
      done();
      d.startHosted(hostedTable());
    }));
    card.appendChild(go);
  }

  // ------------------------------------------------------------------ joining

  function myToken(code) {
    const saved = d.readJSON(JOIN_KEY);
    if (saved && saved.code === code && Date.now() - saved.at < 12 * 3600e3) return saved.token;
    const token = rid();
    d.writeJSON(JOIN_KEY, { code, token, at: Date.now() });
    return token;
  }

  async function join(code, onLobby) {
    const token = myToken(code);
    const peer = await openPeer(`${PREFIX}g-${rid()}`);
    const me = { code, token, peer, link: null, queue: [], running: false, game: null, gen: 0, cancel: null, lobby: null, onLobby, seen: Date.now(), closed: false };
    guest = me;
    try {
      await connectGuest(me);
    } catch (e) {
      if (guest === me) guest = null;
      peer.close();
      throw e;
    }
    me.pinger = setInterval(() => {
      if (me.closed) return;
      if (slept(me, Date.now())) me.seen = Date.now();
      if (me.link) me.link.send({ t: 'ping' });
      if (Date.now() - me.seen > DEAD_MS && me.link) { me.link.close(); }
    }, PING_MS);
    keepAwake();
    return me;
  }

  function connectGuest(me) {
    return new Promise((resolve, reject) => {
      me.peer.connect(PREFIX + me.code).then((link) => {
        me.link = link;
        me.seen = Date.now();
        let first = true;
        link.onmessage = (m) => {
          me.seen = Date.now();
          if (m.t === 'refused') { me.closed = true; link.close(); reject(new Error(m.why)); return; }
          if (first && (m.t === 'lobby' || m.t === 'start')) { first = false; resolve(me); }
          onGuestMessage(me, cleanMessage(m));
        };
        link.onclose = () => { if (first) reject(new Error('closed')); else lost(me); };
        const av = d.myAvatar();
        link.send({ t: 'hello', v: PROTOCOL, token: me.token, name: d.myName(), emoji: av.emoji, color: av.color });
      }, reject);
    });
  }

  // The line to the host dropped: try again for a while, then give up.
  async function lost(me) {
    if (me.closed || guest !== me) return;
    me.link = null;
    d.waiting(txt('online.reconnecting'));
    for (let i = 0; i < 20 && !me.closed && guest === me; i++) {
      await new Promise((r) => setTimeout(r, Math.min(8000, 1000 * (i + 1))));
      if (me.closed || guest !== me) return;
      try {
        await connectGuest(me);
        d.waiting(null);
        return;
      } catch (e) {
        if (['started', 'full', 'version'].includes(e.message)) break;
      }
    }
    if (guest === me) endGuest(txt('online.lost'));
  }

  function onGuestMessage(me, m) {
    if (m.t === 'ping') return;
    if (m.t === 'lobby') { m.seats = m.seats.map(cleanSeat); me.lobby = m; if (me.onLobby) me.onLobby(m); return; }
    if (m.t === 'closed') { endGuest(txt('online.hostClosed')); return; }
    if (m.t === 'start') {
      // a new game, or the same one again after a reconnect: whatever was waiting is dropped
      me.gen++;
      me.queue.length = 0;
      if (me.cancel) me.cancel();
      d.waiting(null);
      me.onLobby = null;
      const g = mirrorGame(m.view);
      g.online = { role: 'guest', leave: () => leaveGuest() };
      g.recorder = { event() {}, replays: [] };
      if (m.mode === 'american') d.useCard(g, m.card);
      me.game = g;
      const seats = m.seats.map(cleanSeat).map((s, i) => (i === 0 ? { ...s, name: txt('common.you'), tag: d.myName(), persona: null, style: txt('common.you') } : s));
      d.enterGuest(g, seats);
      return;
    }
    if (m.t === 'ev' || m.t === 'ask') {
      me.queue.push(m);
      if (!me.running) pump(me);
    }
  }

  async function pump(me) {
    me.running = true;
    const gen = me.gen;
    while (me.queue.length && gen === me.gen && guest === me) {
      const m = me.queue.shift();
      const g = me.game;
      if (me.waitingNext) { me.waitingNext = false; d.waiting(null); }
      if (!g || !d.isCurrent(g)) break;
      mirrorGame(m.view, g);
      if (g.mode === 'american' && g.localCardId) g.cardId = g.localCardId;
      try {
        if (m.t === 'ev') {
          if (m.type === 'gameEnd') g.result = m.d;
          await d.onEvent(m.type, m.d, g);
          if (m.ack && gen === me.gen && me.link) {
            me.link.send({ t: 'ack', n: m.n });
            if (!me.queue.length && !m.d.last) { me.waitingNext = true; d.waiting(txt('online.waitingOthers')); }
          }
        } else {
          const human = d.humanFor(g);
          const CANCELLED = {};
          const cancelled = new Promise((r) => { me.cancel = () => r(CANCELLED); });
          const a = await Promise.race([Promise.resolve(human[m.method](g, 0, ...m.args)), cancelled]);
          me.cancel = null;
          if (a === CANCELLED) { d.resetTable(); break; }
          if (gen === me.gen && me.link) me.link.send({ t: 'ans', id: m.id, a });
        }
      } catch (e) {
        if (e && e.message === 'quit') break;
        console.error(e);
      }
    }
    me.running = false;
    if (me.queue.length && gen !== me.gen && guest === me) pump(me);
  }

  function leaveGuest() {
    const me = guest;
    if (!me) return;
    guest = null;
    me.closed = true;
    clearInterval(me.pinger);
    if (me.cancel) me.cancel();
    if (me.link) me.link.send({ t: 'bye' });
    keepAwake();
    // the join token stays, so the same code gets this seat back while the game is on
    setTimeout(() => me.peer.close(), 300);
    d.waiting(null);
  }

  function endGuest(text) {
    const me = guest;
    if (!me) return;
    const atTable = me.game && d.isCurrent(me.game) && !me.game.over;
    leaveGuest();
    if (atTable || !me.game) { d.leaveToMenu(); messageSheet(txt('online.over'), text); }
    else d.notice(text);
  }

  function joinSheet(prefill = '') {
    return openSheet((card, done) => {
      let busy = false;
      const close = () => { if (guest && !guest.game) leaveGuest(); done(); d.renderMenu(); };
      const askCode = () => {
        card.innerHTML = '';
        sheetHead(card, txt('online.join'), { back: () => { done(); playSheet(); }, close });
        card.appendChild(el('p', 'sub', txt('online.typeCode')));
        const input = el('input', 'code-input');
        Object.assign(input, { type: 'text', maxLength: 4, autocomplete: 'off', spellcheck: false, value: normCode(prefill), placeholder: 'ABCD' });
        input.setAttribute('autocapitalize', 'characters');
        input.setAttribute('aria-label', txt('online.codeLabel'));
        card.appendChild(input);
        const status = el('p', 'sub ol-status');
        card.appendChild(status);
        const row = el('div', 'sheet-btns');
        const go = btn(txt('online.joinGo'), 'big', async () => {
          const code = normCode(input.value);
          if (code.length !== 4 || busy) { status.textContent = txt('online.needFour'); return; }
          busy = true;
          go.disabled = true;
          status.textContent = txt('online.looking');
          try {
            await join(code, (lobby) => showLobby(lobby));
            if (guest && guest.lobby) showLobby(guest.lobby);
          } catch (e) {
            status.textContent = errText(e);
            go.disabled = false;
          }
          busy = false;
        });
        row.appendChild(go);
        card.appendChild(row);
        input.oninput = () => { const v = normCode(input.value); if (v !== input.value) input.value = v; status.textContent = ''; };
        input.onkeydown = (e) => { if (e.key === 'Enter') go.click(); };
        setTimeout(() => input.focus(), 50);
      };
      const showLobby = (lobby) => {
        if (!guest) return;
        card.innerHTML = '';
        const host0 = lobby.seats.find((s) => s.kind === 'host');
        const name = host0 ? host0.name : txt('online.hostName');
        sheetHead(card, txt('online.table', { name }), { close });
        const mode = ['american', 'chinese'].includes(lobby.mode) ? lobby.mode : 'riichi';
        const [, len] = lengthNames(mode).find((x) => x[0] === lobby.length) || lengthNames(mode)[1];
        card.appendChild(el('p', 'sub', txt(`online.waiting.${mode}`, { name, length: txt(`online.length.${len}`) })));
        card.appendChild(seatRows(lobby.seats, d.myName()));
        const row = el('div', 'sheet-btns');
        row.appendChild(btn(txt('online.leaveLobby'), 'ghost', close));
        card.appendChild(row);
        // the start message moves us to the table, which closes this sheet
        guest.onLobby = (l) => showLobby(l);
      };
      askCode();
      if (normCode(prefill).length === 4) setTimeout(() => $('.code-input', card) && card.querySelector('.btn.big').click(), 60);
    });
  }

  function playSheet() {
    return openSheet((card, done) => {
      sheetHead(card, txt('online.friends'), { close: () => done() });
      card.appendChild(el('p', 'sub', txt('online.intro')));
      const row = el('div', 'ol-choice');
      row.appendChild(btn(`${txt('online.host')}<small>${txt('online.host.sub')}</small>`, 'big', () => { done(); hostSheet(); }));
      row.appendChild(btn(`${txt('online.join')}<small>${txt('online.join.sub')}</small>`, 'big ghost', () => { done(); joinSheet(); }));
      card.appendChild(row);
      card.appendChild(el('p', 'sub', txt('online.keepOpen')));
    });
  }

  function messageSheet(title, text) {
    return openSheet((card, done) => {
      sheetHead(card, title, { close: () => done() });
      card.appendChild(el('p', 'sub', text));
      const row = el('div', 'sheet-btns');
      row.appendChild(btn(txt('common.ok'), 'big', () => done()));
      card.appendChild(row);
    });
  }

  return {
    playSheet,
    joinSheet,
  };
}
