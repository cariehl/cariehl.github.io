// Service worker for the games site: lets the front page and saved games run offline,
// and keeps them quick on a slow connection.
//
// How each same-origin request is answered:
//   - The front page and its files (the precached "shell"): straight from the cache,
//     then refreshed from the network in the background (stale-while-revalidate).
//     A deploy changes SHELL_VERSION, so browsers install this worker again and
//     offline.js offers a reload once the new front page is in place.
//   - Games saved from the "Play offline" panel: straight from the cache. offline.js
//     re-saves a whole game when its version in offline.json changes, so a saved
//     game never mixes files from two versions.
//   - Anything else: the network first. If a cached copy exists and the network takes
//     longer than NETWORK_TIMEOUT, the cached copy is served and the network answer
//     still refreshes the cache. After a timeout, cached files are served at once for
//     SLOW_FOR while the network keeps refreshing them in the background.
//   - Requests the page makes with cache: 'no-store', 'no-cache' or 'reload' (offline.js
//     saving games, reading offline.json) always try the network first, with no timeout.
//
// SHELL_VERSION is stamped by scripts/offline-manifest.mjs; a new value makes
// browsers install this worker again and refresh the precached front page.

const SHELL_VERSION = '17baf28f761b';
const SHELL = `shell-${SHELL_VERSION}`;
const SITE = 'site-v1';   // everything else: games, saved or just played
const FONTS = 'fonts-v1'; // Google Fonts, which some games use
const META = 'offline-meta';          // written by offline.js
const SAVED_KEY = 'offline-saved.json'; // { slug: version } of games saved for offline
const NETWORK_TIMEOUT = 3000;
const SLOW_FOR = 60000;

const scopePath = new URL(self.registration.scope).pathname;
let slowUntil = 0;
let savedSlugs = null; // loaded lazily from META; offline.js posts changes

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const res = await fetch('offline.json', { cache: 'no-store' });
    const { shell } = await res.json();
    const cache = await caches.open(SHELL);
    await cache.addAll(shell.files.map(f => new Request(f, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('shell-') && key !== SHELL) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  const data = event.data || {};
  if (data.type === 'saved' && data.saved && typeof data.saved === 'object') {
    savedSlugs = Object.keys(data.saved);
  }
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    event.respondWith(sameOrigin(event, req, url));
  } else if (url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(req, FONTS));
  } else if (url.hostname === 'fonts.googleapis.com') {
    event.respondWith(staleWhileRevalidate(event, req, url, FONTS));
  }
  // Anything else (game servers, other sites) goes straight to the network.
});

async function sameOrigin(event, req, url) {
  // The page asked for a fresh copy: offline.js saving a game or reading offline.json.
  if (req.cache === 'no-store' || req.cache === 'no-cache' || req.cache === 'reload') {
    return networkFirst(req, url);
  }
  const shell = await caches.open(SHELL);
  if (await shell.match(req, { ignoreSearch: true })) {
    return staleWhileRevalidate(event, req, url, SHELL);
  }
  if (await isSaved(url)) {
    const hit = await fromCache(req, url);
    if (hit) return clean(hit, req);
  }
  return networkFirst(req, url, SITE, event);
}

// From the cache at once, refreshed from the network for next time.
async function staleWhileRevalidate(event, req, url, cacheName) {
  const hit = await fromCache(req, url);
  const update = fetchAndKeep(req, cacheName);
  if (hit) {
    event.waitUntil(update.catch(() => {}));
    return clean(hit, req);
  }
  try {
    return await update;
  } catch (err) {
    if (req.mode === 'navigate') return offlinePage(url);
    throw err;
  }
}

// The network, unless it's slow or down and a cached copy exists. Without `event`
// (requests asking for a fresh copy) it waits for the network however long it takes.
async function networkFirst(req, url, cacheName = SITE, event = null) {
  const network = fetchAndKeep(req, cacheName);
  const hit = event ? await fromCache(req, url) : undefined;
  if (hit) {
    event.waitUntil(network.catch(() => {}));
    if (Date.now() < slowUntil) return clean(hit, req);
    let timer;
    const timeout = new Promise(resolve => { timer = setTimeout(resolve, NETWORK_TIMEOUT, 'timeout'); });
    const winner = await Promise.race([network.catch(() => 'failed'), timeout]);
    clearTimeout(timer);
    if (winner === 'timeout') slowUntil = Date.now() + SLOW_FOR;
    if (winner instanceof Response && (winner.ok || winner.type === 'opaque')) {
      slowUntil = 0;
      return winner;
    }
    return clean(hit, req);
  }
  try {
    return await network;
  } catch (err) {
    const late = await fromCache(req, url);
    if (late) return clean(late, req);
    if (req.mode === 'navigate') return offlinePage(url);
    throw err;
  }
}

async function cacheFirst(req, cacheName) {
  const hit = await caches.match(req);
  if (hit) return hit;
  return fetchAndKeep(req, cacheName);
}

// Fetches and stores good responses; resolves once the response is ready to read.
async function fetchAndKeep(req, cacheName) {
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') {
    const copy = res.clone();
    caches.open(cacheName).then(c => c.put(req, copy)).catch(() => {});
  }
  return res;
}

async function fromCache(req, url) {
  const hit = await caches.match(req) || await caches.match(req, { ignoreSearch: true });
  if (hit) return hit;
  // /orbs and /orbs/index.html are the same page as /orbs/.
  if (req.mode === 'navigate') {
    const path = url.pathname;
    const alt = path.endsWith('/') ? path + 'index.html'
      : path.endsWith('/index.html') ? path.slice(0, -'index.html'.length)
      : path + '/';
    return caches.match(alt);
  }
  return undefined;
}

// Safari refuses a navigation answered with a cached redirect (/orbs -> /orbs/),
// so serve a plain copy of the final page instead.
async function clean(res, req) {
  if (!res.redirected || req.mode !== 'navigate') return res;
  const body = await res.blob();
  return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

async function isSaved(url) {
  if (!savedSlugs) {
    try {
      const hit = await (await caches.open(META)).match(SAVED_KEY);
      savedSlugs = hit ? Object.keys(await hit.json()) : [];
    } catch (e) {
      savedSlugs = [];
    }
  }
  if (!url.pathname.startsWith(scopePath)) return false;
  const path = url.pathname.slice(scopePath.length);
  return savedSlugs.some(slug => path === slug || path.startsWith(`${slug}/`)
    || path.startsWith(`commentary/${slug}.`) || path.startsWith(`commentary/${slug}-`));
}

function offlinePage(url) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Offline</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0d0b16;color:#ece8f6;
font:16px/1.5 system-ui,sans-serif;text-align:center;padding:16px}a{color:#f2c96b}</style></head>
<body><main><h1>You're offline</h1><p>${escapeHtml(url.pathname)} isn't saved on this device yet.</p>
<p>Next time you're online, open the games page and save it under <b>Play offline</b>.</p>
<p><a href="/">Back to the games</a></p></main></body></html>`;
  return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
