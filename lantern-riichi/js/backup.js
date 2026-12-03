// Backups of everything the game keeps in this browser, so saves survive the browser
// clearing site data (Safari does after 7 days without a visit) or a move to another
// device or to the Home Screen app (which on iPhone has its own storage).
// No DOM here; ui.js does the downloading and file picking.

// Every localStorage key the game writes. A new key needs adding here to be backed up.
export const KEYS = [
  'lantern-riichi.settings.v1',
  'lantern-riichi.wallet.v1',
  'lantern-riichi.history.v1',
  'lantern-riichi.save.v1',
  'lantern-riichi.cards.v1',
  'lantern-riichi.amcard.v1',
];
// When you last exported and when the menu reminder was put off. Not itself backed up.
export const META_KEY = 'lantern-riichi.backup.v1';
export const FORMAT = 'lantern-mahjong-backup';
export const VERSION = 1;
const DAY = 864e5;
export const NUDGE_EVERY = 14 * DAY; // remind again this long after an export or a "Later"
export const NUDGE_MIN_GAMES = 3; // no reminder until there is something worth keeping

function getStore() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

export function makeBackup(store = getStore(), now = new Date()) {
  const data = {};
  for (const k of KEYS) {
    let raw = null;
    try { raw = store.getItem(k); } catch { /* unavailable */ }
    if (raw === null) continue;
    try { data[k] = JSON.parse(raw); } catch { /* unreadable: leave it out */ }
  }
  return { format: FORMAT, version: VERSION, exported: now.toISOString(), data };
}

export const backupFileName = (now = new Date()) => `lantern-mahjong-backup-${now.toISOString().slice(0, 10)}.json`;

// Counts to show before restoring (or after exporting).
export function summarize(data) {
  const h = data['lantern-riichi.history.v1'];
  const w = data['lantern-riichi.wallet.v1'];
  const c = data['lantern-riichi.cards.v1'];
  return {
    games: Array.isArray(h) ? h.length : 0,
    coins: w && typeof w.coins === 'number' ? w.coins : null,
    cards: Array.isArray(c) ? c.length : 0,
    inProgress: !!data['lantern-riichi.save.v1'],
  };
}

// Check a backup file's text. Returns { backup, summary } or { error } in words for the player.
export function readBackup(text) {
  let b;
  try { b = JSON.parse(text); } catch { return { error: 'That file isn’t a Lantern Mahjong backup (it isn’t JSON).' }; }
  if (!b || typeof b !== 'object' || b.format !== FORMAT) return { error: 'That file isn’t a Lantern Mahjong backup.' };
  if (typeof b.version !== 'number' || b.version > VERSION) return { error: 'That backup was made by a newer version of the game. Reload the page to update, then try again.' };
  if (!b.data || typeof b.data !== 'object' || Array.isArray(b.data)) return { error: 'That backup has no saved data in it.' };
  const data = {};
  for (const k of KEYS) if (k in b.data && b.data[k] !== null) data[k] = b.data[k];
  if (!Object.keys(data).length) return { error: 'That backup has no saved data in it.' };
  const h = data['lantern-riichi.history.v1'];
  const w = data['lantern-riichi.wallet.v1'];
  if (h !== undefined && !Array.isArray(h)) return { error: 'That backup’s game history is damaged.' };
  if (w !== undefined && (typeof w !== 'object' || Array.isArray(w) || typeof w.coins !== 'number')) return { error: 'That backup’s wallet is damaged.' };
  return { backup: { ...b, data }, summary: summarize(data) };
}

// Replace everything saved with the backup's contents. Keys the backup doesn't have are
// cleared, so the result is exactly what was exported. Returns false if storage refused.
export function restoreBackup(backup, store = getStore()) {
  const before = {};
  try {
    for (const k of KEYS) before[k] = store.getItem(k);
    for (const k of KEYS) {
      if (k in backup.data) store.setItem(k, JSON.stringify(backup.data[k]));
      else store.removeItem(k);
    }
    return true;
  } catch {
    // put back what was there rather than leave half a restore
    try { for (const k of KEYS) { if (before[k] === null || before[k] === undefined) store.removeItem(k); else store.setItem(k, before[k]); } } catch { /* nothing more to do */ }
    return false;
  }
}

export function loadMeta(store = getStore()) {
  try { return { lastExport: null, snoozed: null, ...JSON.parse(store.getItem(META_KEY) || '{}') }; } catch { return { lastExport: null, snoozed: null }; }
}

export function saveMeta(meta, store = getStore()) {
  try { store.setItem(META_KEY, JSON.stringify(meta)); } catch { /* storage unavailable */ }
}

// Should the menu remind you to back up? Not while the browser has promised to keep the
// data, not before there are a few games, and not within NUDGE_EVERY of an export or a "Later".
export function shouldNudge({ meta, games, persisted, now = Date.now() }) {
  if (persisted || games < NUDGE_MIN_GAMES) return false;
  const last = Math.max(meta.lastExport ? Date.parse(meta.lastExport) : 0, meta.snoozed ? Date.parse(meta.snoozed) : 0);
  return now - last >= NUDGE_EVERY;
}

// Ask the browser to keep this site's data (navigator.storage.persist). Chrome and Safari
// decide quietly; Firefox asks the player once. Resolves to whether data is now kept.
export async function requestPersist(nav = globalThis.navigator) {
  const s = nav && nav.storage;
  if (!s || !s.persist) return false;
  try {
    if (s.persisted && await s.persisted()) return true;
    return await s.persist();
  } catch { return false; }
}

export async function isPersisted(nav = globalThis.navigator) {
  const s = nav && nav.storage;
  if (!s || !s.persisted) return false;
  try { return await s.persisted(); } catch { return false; }
}
