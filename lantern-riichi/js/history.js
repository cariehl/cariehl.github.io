// Game history, kept in this browser's localStorage.

const KEY = 'lantern-riichi.history.v1';
const MAX = 200;
// Hand replays (a few KB a game) are kept for the newest REPLAY_GAMES games and for every
// starred game; older unstarred games lose theirs. Starred games are never trimmed away.
export const REPLAY_GAMES = 25;

export function loadHistory() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

const noReplays = (g) => { const { replays, ...rest } = g; return rest; };

// What gets stored: at most MAX games plus any older starred ones, replays trimmed as above.
export function trimHistory(list) {
  return list
    .filter((g, i) => i < MAX || g.starred)
    .map((g, i) => (i >= REPLAY_GAMES && !g.starred && g.replays ? noReplays(g) : g));
}

function saveHistory(list) {
  list = trimHistory(list);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // full: drop unstarred replays, then hand details of older unstarred games, and try again
    const slim = list.map((g, i) => (g.starred ? g : i > 20 ? { ...noReplays(g), hands: [] } : i > 5 ? noReplays(g) : g));
    try { localStorage.setItem(KEY, JSON.stringify(slim)); } catch { /* give up */ }
  }
}

// Star or unstar a game. Returns the game as stored.
export function setStarred(id, on) {
  const list = loadHistory();
  const g = list.find((x) => x.id === id);
  if (!g) return null;
  if (on) g.starred = true; else delete g.starred;
  saveHistory(list);
  return loadHistory().find((x) => x.id === id) || null;
}

// Would unstarring this game delete its replays?
export function losesReplays(id) {
  const list = loadHistory();
  const i = list.findIndex((x) => x.id === id);
  return i >= REPLAY_GAMES && !!(list[i].replays && list[i].replays.some(Boolean));
}

export function addGame(record) {
  const list = loadHistory();
  list.unshift(record);
  saveHistory(list);
}

export function deleteGame(id) {
  saveHistory(loadHistory().filter((g) => g.id !== id));
}

// Delete every game, or only the ones `which` picks.
export function clearHistory(which = null) {
  if (which) { saveHistory(loadHistory().filter((g) => !which(g))); return; }
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

// Riichi records predate the mode field.
export const modeOf = (g) => (g.mode === 'american' ? 'american' : 'riichi');

// Build the stored record from a finished game. seats[0] is the human.
// replays: one per hand of game.result.log, from js/replay.js's recorder (null where missing).
export function makeRecord(game, seats, replays = null) {
  const r = game.result;
  return {
    id: `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`,
    date: new Date().toISOString(),
    length: game.length,
    ...(game.mode === 'american' ? { mode: 'american', cardId: game.cardId } : {}),
    seats,
    firstDealer: r.firstDealer,
    final: r.final,
    hands: r.log,
    ...(replays && replays.some(Boolean) ? { replays: r.log.map((_, i) => replays[i] || null) } : {}),
  };
}

export function stats(list) {
  const s = { games: list.length, coins: 0, place: [0, 0, 0, 0], points: 0, hands: 0, wins: 0, dealIns: 0, riichi: 0, open: 0, winPoints: 0, best: null, vs: {} };
  for (const g of list) {
    const me = g.final.find((f) => f.seat === 0);
    if (!me) continue;
    s.place[me.place - 1]++;
    s.points += me.points;
    if (g.money) s.coins += g.money.profit;
    for (const h of g.hands || []) {
      s.hands++;
      if (h.riichi && h.riichi.includes(0)) s.riichi++;
      if (h.open && h.open.includes(0)) s.open++;
      for (const w of h.wins || []) {
        if (w.seat === 0) {
          s.wins++;
          s.winPoints += w.points;
          if (w.jokerless) s.jokerless = (s.jokerless || 0) + 1;
          const better = g.mode === 'american' ? !s.best || w.points > s.best.points : !s.best || w.han > s.best.han || (w.yakuman && !s.best.yakuman);
          if (better) s.best = { ...w, date: g.date };
        }
        if (w.from === 0) s.dealIns++;
      }
    }
    for (const f of g.final) {
      if (f.seat === 0) continue;
      const seat = g.seats[f.seat];
      if (!seat || !seat.persona) continue;
      const v = (s.vs[seat.persona] ||= { games: 0, theirPlace: 0, beat: 0 });
      v.games++;
      v.theirPlace += f.place;
      if (me.place < f.place) v.beat++;
    }
  }
  return s;
}
