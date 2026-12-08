// Backups of everything the game keeps in this browser, so saves survive the browser
// clearing site data (Safari does after 7 days without a visit) or a move to another
// device or to the Home Screen app (which on iPhone has its own storage).
// No DOM here; ui/data.js does the downloading and file picking.

// Every localStorage key the game writes. A new key needs adding here to be backed up.
export const KEYS = [
  'lantern-riichi.settings.v1',
  'lantern-riichi.wallet.v1',
  'lantern-riichi.history.v1',
  'lantern-riichi.save.v1',
  'lantern-riichi.cards.v1',
  'lantern-riichi.amcard.v1',
];
// When you last exported. Not itself backed up.
export const META_KEY = 'lantern-riichi.backup.v1';
export const FORMAT = 'lantern-mahjong-backup';
export const VERSION = 1;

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
  try { return { lastExport: null, ...JSON.parse(store.getItem(META_KEY) || '{}') }; } catch { return { lastExport: null }; }
}

export function saveMeta(meta, store = getStore()) {
  try { store.setItem(META_KEY, JSON.stringify(meta)); } catch { /* storage unavailable */ }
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

// Every key this game owns starts with this. The live site shares its origin with other pages
// on cariehl.github.io, so deleting goes by prefix rather than clearing the whole origin.
export const PREFIX = 'lantern-riichi.';

// Remove every key the game owns from a Storage (localStorage or sessionStorage), including
// ones a future version adds. Returns the keys removed.
export function wipeStore(store) {
  if (!store) return [];
  const mine = [];
  try {
    for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && k.startsWith(PREFIX)) mine.push(k); }
    for (const k of mine) store.removeItem(k);
  } catch { /* storage unavailable */ }
  return mine;
}

// Delete everything this game keeps in the browser: saved data in localStorage and
// sessionStorage, the offline copy of the game in Cache Storage, any IndexedDB databases and
// the service worker that serves this page. The caller reloads afterwards, which fetches a
// fresh copy of the game. Storage goes last so nothing writes it back while the rest finishes.
export async function deleteEverything(g = globalThis) {
  const quiet = (p) => Promise.resolve().then(p).catch(() => {});
  await quiet(async () => {
    const sw = g.navigator && g.navigator.serviceWorker;
    if (!sw || !sw.getRegistrations) return;
    const here = g.location ? g.location.href : '';
    // only the workers that serve this page, not other pages on the same site
    for (const r of await sw.getRegistrations()) if (!here || here.startsWith(r.scope)) await quiet(() => r.unregister());
  });
  await quiet(async () => {
    if (!g.caches) return;
    for (const k of await g.caches.keys()) await quiet(() => g.caches.delete(k));
  });
  await quiet(async () => {
    if (!g.indexedDB || !g.indexedDB.databases) return;
    for (const d of await g.indexedDB.databases()) if (d.name) g.indexedDB.deleteDatabase(d.name);
  });
  let local = null, session = null;
  try { local = g.localStorage; } catch { /* blocked */ }
  try { session = g.sessionStorage; } catch { /* blocked */ }
  wipeStore(local);
  wipeStore(session);
}
