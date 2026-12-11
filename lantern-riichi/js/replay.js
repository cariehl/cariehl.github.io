// Hand replays: a recorder that writes down every draw, discard, call and pass of a hand as
// it happens, in a compact string, and a reader that turns that string back into the table
// as it stood after each step. No DOM here, so it is tested under Node.
//
// One replay per hand: { mode, start: { hands, dora, scores, sticks, dealer, round, honba, handNo }, ev }
// hands are the dealt tiles (encoded), ev the moves in order. A tile id is one character,
// 0xC0 + id, so a hand costs a few hundred characters of localStorage.
//
// Moves in ev (s = seat digit, T = a tile, n = a count digit):
//   d s T       draw                      D s T     draw from the dead wall (after a kan)
//   x s T       discard                   X s T     discard declaring riichi
//   r s         riichi stick paid         i T       new dora indicator
//   c s f k n T… called tile T            call from seat f: k = p (pon) c (chi) m (kan) a (American exposure);
//                                         n tiles in the set, the called one last
//   k s a 4 T…  closed kan                k s k 1 T kan added to a pon
//   p d n T… ×4 Charleston pass in direction d (1 right, 2 across, 3 left): each seat's count and tiles
//   b d n T… ×4 m T… ×4  a pass with blind passes: the tiles each seat gave from its hand, then
//                        the tiles each seat kept (they may come from further round the table)
//   w s o i n T… joker swap: seat s swapped into exposure i of seat o, which now holds these n tiles
//   f s n T… m T… Hong Kong bonus tiles: seat s set n flowers aside and drew m replacements

const OFF = 0xc0;
export const enc = (id) => String.fromCharCode(OFF + id);
export const dec = (ch) => ch.charCodeAt(0) - OFF;
const encAll = (ids) => ids.map(enc).join('');
const decAll = (s) => Array.from(s, dec);

const CALL_KIND = { pon: 'p', chi: 'c', minkan: 'm' };
const KIND_CALL = { p: 'pon', c: 'chi', m: 'minkan' };

// Feed it every engine event. replays[i] is the replay of the game's log[i] (null for hands
// it did not see, such as hands played before a saved game was resumed).
export function createRecorder(previous = []) {
  const replays = previous.slice();
  let cur = null;
  let idx = 0;
  const push = (s) => { if (cur) cur.ev += s; };
  return {
    replays,
    event(type, d, g) {
      const am = g.mode === 'american';
      switch (type) {
        case 'handStart': {
          idx = g.log.length;
          const H = g.h;
          cur = {
            mode: am ? 'american' : g.mode === 'chinese' ? 'chinese' : 'riichi',
            start: {
              hands: H.players.map((p) => encAll(p.hand)),
              dora: am ? '' : encAll(H.doraInd.slice(0, H.doraShown)),
              scores: g.scores.slice(),
              sticks: am ? 0 : g.sticks,
              dealer: g.dealer,
              round: am ? null : g.round,
              honba: am ? 0 : g.honba,
              handNo: g.handNo,
            },
            ev: '',
          };
          break;
        }
        case 'draw': push(`${d.rinshan ? 'D' : 'd'}${d.seat}${enc(d.tile)}`); break;
        case 'discard': push(`${d.riichi ? 'X' : 'x'}${d.seat}${enc(d.tile)}`); break;
        case 'riichi': push(`r${d.seat}`); break;
        case 'dora': push(`i${enc(d.indicator)}`); break;
        case 'call': {
          if (am) {
            const e = d.exposure;
            const rest = e.tiles.filter((id) => id !== e.called);
            push(`c${d.seat}${d.from}a${e.tiles.length}${encAll(rest)}${enc(e.called)}`);
          } else {
            const m = d.meld;
            const rest = m.tiles.filter((id) => id !== m.called);
            push(`c${d.seat}${d.from}${CALL_KIND[d.type]}${m.tiles.length}${encAll(rest)}${enc(m.called)}`);
          }
          break;
        }
        case 'kan':
          if (d.kind === 'ankan') push(`k${d.seat}a${d.meld.tiles.length}${encAll(d.meld.tiles)}`);
          else push(`k${d.seat}k1${enc(d.meld.added)}`);
          break;
        case 'charleston': {
          const list = (all) => all.map((ids) => `${ids.length}${encAll(ids)}`).join('');
          push(d.got ? `b${d.dir}${list(d.passed)}${list(d.got)}` : `p${d.dir}${list(d.passed)}`);
          break;
        }
        case 'flower':
          push(`f${d.seat}${d.tiles.length}${encAll(d.tiles)}${d.replaced.length}${encAll(d.replaced)}`);
          break;
        case 'swap': {
          const tiles = g.h.players[d.owner].exposures[d.idx].tiles;
          push(`w${d.seat}${d.owner}${d.idx}${tiles.length}${encAll(tiles)}`);
          break;
        }
        case 'handEnd':
          if (cur) replays[idx] = cur;
          cur = null;
          break;
      }
    },
  };
}

// Split ev into moves.
export function parseMoves(ev) {
  const out = [];
  let i = 0;
  const num = () => +ev[i++];
  const tile = () => dec(ev[i++]);
  const tiles = (n) => { const t = []; for (let k = 0; k < n; k++) t.push(tile()); return t; };
  while (i < ev.length) {
    const c = ev[i++];
    if (c === 'd' || c === 'D') out.push({ type: 'draw', seat: num(), tile: tile(), rinshan: c === 'D' });
    else if (c === 'x' || c === 'X') out.push({ type: 'discard', seat: num(), tile: tile(), riichi: c === 'X' });
    else if (c === 'r') out.push({ type: 'riichi', seat: num() });
    else if (c === 'i') out.push({ type: 'dora', tile: tile() });
    else if (c === 'c') {
      const seat = num(), from = num(), k = ev[i++], n = num();
      const rest = tiles(n - 1), called = tile();
      out.push({ type: 'call', seat, from, kind: k === 'a' ? 'exposure' : KIND_CALL[k], rest, called });
    } else if (c === 'k') {
      const seat = num(), k = ev[i++], n = num();
      out.push({ type: 'kan', seat, kind: k === 'a' ? 'ankan' : 'kakan', tiles: tiles(n) });
    } else if (c === 'p') {
      const dir = num();
      const passed = [0, 1, 2, 3].map(() => tiles(num()));
      out.push({ type: 'pass', dir, passed });
    } else if (c === 'b') {
      const dir = num();
      const passed = [0, 1, 2, 3].map(() => tiles(num()));
      const got = [0, 1, 2, 3].map(() => tiles(num()));
      out.push({ type: 'pass', dir, passed, got });
    } else if (c === 'w') {
      const seat = num(), owner = num(), idx = num(), n = num();
      out.push({ type: 'swap', seat, owner, idx, tiles: tiles(n) });
    } else if (c === 'f') {
      const seat = num(), flowers = tiles(num()), replaced = tiles(num());
      out.push({ type: 'flower', seat, flowers, replaced });
    } else throw new Error(`bad replay move "${c}" at ${i - 1}`);
  }
  return out;
}

const typeOf = (id) => id >> 2; // riichi tile type; American ids are told apart by the page
const amT = (id) => (id < 136 ? id >> 2 : id < 144 ? 34 : 35);
const take = (arr, id) => { const k = arr.indexOf(id); if (k >= 0) arr.splice(k, 1); };

// The table before any move, then after each step. A step is one move, except that a dora
// reveal or a riichi stick joins the move before it. Each state:
//   { hands, melds, discards, flowers, dora, wall, scores, sticks, riichi, drawn, turn, phase, move }
// move is what just happened (null at the start); melds hold riichi melds or American exposures.
export function replayStates(rep) {
  const am = rep.mode === 'american';
  const s0 = rep.start;
  let st = {
    hands: s0.hands.map(decAll),
    melds: [[], [], [], []],
    discards: [[], [], [], []],
    flowers: [[], [], [], []],
    dora: decAll(s0.dora || ''),
    wall: am ? 152 - 53 : rep.mode === 'chinese' ? 144 - 53 : 136 - 14 - 52,
    scores: s0.scores.slice(),
    sticks: s0.sticks || 0,
    riichi: [false, false, false, false],
    drawn: [null, null, null, null],
    turn: s0.dealer,
    phase: am ? 'charleston' : 'play',
    passes: 0,
    move: null,
  };
  const states = [st];
  for (const m of parseMoves(rep.ev)) {
    const joins = m.type === 'dora' || m.type === 'riichi';
    const n = structuredClone(joins ? st : { ...st, drawn: [null, null, null, null] });
    if (joins) {
      if (m.type === 'dora') n.dora.push(m.tile);
      else { n.riichi[m.seat] = true; n.scores[m.seat] -= 1000; n.sticks++; }
      states[states.length - 1] = n;
      st = n;
      continue;
    }
    switch (m.type) {
      case 'draw':
        if (am && n.phase === 'charleston') n.phase = 'play';
        n.hands[m.seat].push(m.tile);
        n.drawn = [null, null, null, null];
        n.drawn[m.seat] = m.tile;
        n.wall--;
        n.turn = m.seat;
        break;
      case 'discard': {
        if (am && n.phase === 'charleston') n.phase = 'play';
        take(n.hands[m.seat], m.tile);
        const tsumogiri = st.drawn[m.seat] === m.tile;
        n.discards[m.seat].push({ id: m.tile, riichi: m.riichi, tsumogiri, called: false });
        n.turn = m.seat;
        break;
      }
      case 'call': {
        for (const id of m.rest) take(n.hands[m.seat], id);
        const river = n.discards[m.from];
        if (river.length) river[river.length - 1].called = true;
        const tiles = [...m.rest, m.called];
        if (am) n.melds[m.seat].push({ t: amT(m.called), n: tiles.length, tiles, called: m.called, from: m.from });
        else n.melds[m.seat].push({ kind: m.kind, tiles: tiles.slice().sort((a, b) => a - b), called: m.called, from: m.from, rel: (m.from - m.seat + 4) % 4 });
        n.turn = m.seat;
        break;
      }
      case 'kan':
        if (m.kind === 'ankan') {
          for (const id of m.tiles) take(n.hands[m.seat], id);
          n.melds[m.seat].push({ kind: 'ankan', tiles: m.tiles.slice(), from: m.seat, rel: 0 });
        } else {
          const id = m.tiles[0];
          take(n.hands[m.seat], id);
          const pon = n.melds[m.seat].find((x) => x.kind === 'pon' && typeOf(x.tiles[0]) === typeOf(id));
          if (pon) { pon.kind = 'kakan'; pon.added = id; pon.tiles = pon.tiles.concat(id).sort((a, b) => a - b); }
        }
        n.turn = m.seat;
        break;
      case 'flower':
        for (const id of m.flowers) take(n.hands[m.seat], id);
        n.flowers[m.seat].push(...m.flowers);
        n.hands[m.seat].push(...m.replaced);
        n.wall -= m.replaced.length;
        if (m.replaced.length === 1) { n.drawn = [null, null, null, null]; n.drawn[m.seat] = m.replaced[0]; }
        n.turn = m.seat;
        break;
      case 'pass':
        for (let s = 0; s < 4; s++) for (const id of m.passed[s]) take(n.hands[s], id);
        if (m.got) for (let s = 0; s < 4; s++) n.hands[s].push(...m.got[s]);
        else for (let s = 0; s < 4; s++) n.hands[(s + m.dir) % 4].push(...m.passed[s]);
        n.passes++;
        break;
      case 'swap': {
        const e = n.melds[m.owner][m.idx];
        if (e) {
          const before = e.tiles.slice();
          const natural = m.tiles.find((id) => !before.includes(id));
          const joker = before.find((id) => !m.tiles.includes(id));
          e.tiles = m.tiles.slice();
          const hand = n.hands[m.seat];
          const k = hand.indexOf(natural);
          if (k >= 0 && joker !== undefined) hand[k] = joker;
        }
        n.turn = m.seat;
        break;
      }
    }
    n.move = m;
    states.push(n);
    st = n;
  }
  return states;
}
