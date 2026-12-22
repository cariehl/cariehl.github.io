// Browser-to-browser links for online tables, with no game server.
//
// Two pages find each other through a signalling server that only passes along the few
// messages it takes to set up a WebRTC data channel; after that the game goes directly
// between the browsers. By default this uses the free public PeerJS server (0.peerjs.com),
// speaking its small protocol directly (OPEN, OFFER, ANSWER, CANDIDATE, EXPIRE, HEARTBEAT), so
// the page needs no library. That server hangs up on any message that isn't shaped just as its
// own library sends it, so the payloads below (and tools/signal.js, which checks them the same
// way) must keep to that shape. Another server running the `peer` package can
// be used instead with ?signal=wss://host:port/path on the page's address (the tests use a
// local one).
//
// openPeer(id) -> Peer: { id, onconnection(link), connect(dst) -> Promise<Link>, close() }
// Link: { peer, send(obj), onmessage(obj), onclose(), close(), open }
// Messages are plain objects sent as JSON. connect() rejects with Error('no-peer') when
// nobody has that id, and openPeer() with Error('id-taken') when the id is in use.

const DEFAULT_SIGNAL = 'wss://0.peerjs.com:443/';
// STUN tells each browser its public address. The TURN servers pass the (encrypted) messages along
// when two networks won't let the browsers reach each other directly; these are the free ones
// PeerJS offers with its server, with the public sign-in its library ships with.
const ICE = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
];

function signalUrl() {
  try {
    const q = new URLSearchParams(location.search).get('signal');
    if (q) return q.endsWith('/') ? q : `${q}/`;
  } catch { /* not in a page */ }
  return DEFAULT_SIGNAL;
}
const iceServers = () => {
  try { if (new URLSearchParams(location.search).get('stun') === '0') return []; } catch { /* not in a page */ }
  return ICE;
};

const rand = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => (b % 36).toString(36)).join('');

export function openPeer(id) {
  const token = rand(12);
  const links = new Map(); // connection id -> { pc, link, pending candidates }
  let ws = null, beat = null, closed = false, retry = 0, again = null;
  const peer = { id, onconnection: null, ondisconnect: null, onreconnect: null, connect, close };

  const send = (type, dst, cid, payload) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type, dst, payload: { ...payload, type: 'data', connectionId: cid } })); };

  function socket(first) {
    return new Promise((resolve, reject) => {
      const url = `${signalUrl().replace(/^http/, 'ws')}peerjs?key=peerjs&id=${encodeURIComponent(id)}&token=${token}&version=1.5.5`;
      const s = new WebSocket(url);
      ws = s;
      let opened = false;
      s.onmessage = (e) => {
        let m;
        try { m = JSON.parse(e.data); } catch { return; }
        if (m.type === 'OPEN') {
          opened = true; retry = 0;
          clearInterval(beat);
          beat = setInterval(() => { if (s.readyState === 1) s.send(JSON.stringify({ type: 'HEARTBEAT' })); }, 20000);
          if (!first && peer.onreconnect) peer.onreconnect();
          resolve(peer);
        } else if (m.type === 'ID-TAKEN') { closed = true; s.close(); reject(new Error('id-taken')); }
        else if (m.type === 'ERROR') { if (!opened) { closed = true; s.close(); reject(new Error('signal-error')); } }
        else onSignal(m);
      };
      s.onerror = () => { if (!opened && first) { closed = true; reject(new Error('no-signal')); } };
      s.onclose = () => {
        clearInterval(beat);
        if (closed) return;
        if (!opened && first) { reject(new Error('no-signal')); return; }
        // the signalling line dropped (a phone slept, the network changed): links already open
        // carry on without it; keep trying so new friends can still join
        if (peer.ondisconnect) peer.ondisconnect();
        again = setTimeout(reconnect, Math.min(30000, 1000 * 2 ** retry++));
      };
    });
  }

  const reconnect = () => { clearTimeout(again); again = null; if (!closed) socket(false).catch(() => {}); };
  // Back from the background (the host went to send the code to a friend, say): the phone has
  // often cut the signalling line by then, so open it again now rather than at the next retry.
  const onVisible = () => {
    if (closed || document.visibilityState !== 'visible') return;
    if (again) { retry = 0; reconnect(); }
  };
  document.addEventListener('visibilitychange', onVisible);

  function makeLink(cid, remote, pc) {
    const link = { peer: remote, open: false, onmessage: null, onclose: null, send: () => {}, close: () => {} };
    let dc = null, ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      link.open = false;
      links.delete(cid);
      try { pc.close(); } catch { /* already closed */ }
      if (link.onclose) link.onclose();
    };
    link.attach = (channel) => {
      dc = channel;
      dc.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (link.onmessage) link.onmessage(m); };
      dc.onclose = end;
    };
    link.send = (m) => { if (dc && dc.readyState === 'open') { try { dc.send(JSON.stringify(m)); } catch { end(); } } };
    link.close = end; // the other side sees its data channel close
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') end(); };
    pc.onicecandidate = (e) => { if (e.candidate) send('CANDIDATE', remote, cid, { candidate: e.candidate.toJSON() }); };
    link.end = end;
    return link;
  }

  async function onSignal(m) {
    const p = m.payload || {};
    if (m.type === 'EXPIRE') {
      // a message to an id nobody holds
      for (const [, x] of links) if (x.link.peer === m.src && x.waiting) x.waiting(new Error('no-peer'));
      return;
    }
    const cid = p.connectionId;
    if (!cid) return;
    if (m.type === 'OFFER') {
      if (links.has(cid)) return;
      const pc = new RTCPeerConnection({ iceServers: iceServers() });
      const link = makeLink(cid, m.src, pc);
      const entry = { pc, link, cands: [] };
      links.set(cid, entry);
      pc.ondatachannel = (e) => {
        link.attach(e.channel);
        const ready = () => { link.open = true; if (peer.onconnection) peer.onconnection(link); };
        if (e.channel.readyState === 'open') ready(); else e.channel.onopen = ready;
      };
      try {
        await pc.setRemoteDescription(p.sdp);
        for (const c of entry.cands.splice(0)) await pc.addIceCandidate(c).catch(() => {});
        entry.remoteSet = true;
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        send('ANSWER', m.src, cid, { sdp: pc.localDescription.toJSON() });
      } catch { link.end(); }
      return;
    }
    const entry = links.get(cid);
    if (!entry) return;
    if (m.type === 'ANSWER') {
      try {
        await entry.pc.setRemoteDescription(p.sdp);
        entry.remoteSet = true;
        for (const c of entry.cands.splice(0)) await entry.pc.addIceCandidate(c).catch(() => {});
      } catch { entry.link.end(); }
    } else if (m.type === 'CANDIDATE') {
      if (entry.remoteSet) entry.pc.addIceCandidate(p.candidate).catch(() => {});
      else entry.cands.push(p.candidate);
    } else if (m.type === 'LEAVE') entry.link.end();
  }

  function connect(dst, timeout = 20000) {
    return new Promise((resolve, reject) => {
      const cid = `dc_${rand(10)}`;
      const pc = new RTCPeerConnection({ iceServers: iceServers() });
      const link = makeLink(cid, dst, pc);
      const entry = { pc, link, cands: [] };
      let settled = false;
      const fail = (err) => { if (settled) return; settled = true; clearTimeout(timer); link.onclose = null; link.end(); reject(err); };
      entry.waiting = fail;
      links.set(cid, entry);
      const timer = setTimeout(() => fail(new Error('timeout')), timeout);
      const dc = pc.createDataChannel('game', { ordered: true });
      link.attach(dc);
      dc.onopen = () => {
        if (settled) return;
        settled = true; clearTimeout(timer); entry.waiting = null;
        link.open = true;
        resolve(link);
      };
      link.onclose = () => fail(new Error('closed'));
      pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => send('OFFER', dst, cid, { sdp: pc.localDescription.toJSON(), label: cid, reliable: true, serialization: 'json' })).catch(fail);
    });
  }

  function close() {
    closed = true;
    clearInterval(beat);
    clearTimeout(again);
    document.removeEventListener('visibilitychange', onVisible);
    for (const [, x] of [...links]) x.link.close();
    try { ws && ws.close(); } catch { /* already closed */ }
  }

  return socket(true);
}
