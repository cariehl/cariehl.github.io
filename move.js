// Carries saves over when the site moves from cariehl.github.io to cariehl.com.
//
// Each web address keeps its own saves (localStorage), so games played at the old
// address would start fresh at the new one. Once GitHub Pages serves the custom
// domain it redirects every old URL there, but a browser that has the old site's
// service worker still opens the old front page from its cache. That cached page
// runs this script: it notices the old address now redirects, packs up everything
// in localStorage, and opens the new address with the saves in the URL fragment
// (which never reaches a server). The new address unpacks them here, keeping any
// value it already has, and sets games that were saved for offline play to be
// saved again (offline.js re-saves a game whose version doesn't match).
//
// Loaded from index.html's <head>, before any other script reads localStorage.

(() => {
  const OLD = 'cariehl.github.io';
  const NEW = 'cariehl.com';
  const KEY = '#carry=';

  const toBase64 = text => {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const fromBase64 = b64 => {
    const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
  };

  // ---- new address: unpack ------------------------------------------------
  if (location.hash.startsWith(KEY)) {
    try {
      const items = JSON.parse(fromBase64(location.hash.slice(KEY.length)));
      for (const [k, v] of Object.entries(items)) {
        if (typeof v !== 'string' || localStorage.getItem(k) !== null) continue;
        if (k === 'offline.saved') {
          // The new address has none of these files cached yet: mark each one stale.
          const saved = JSON.parse(v) || {};
          for (const slug of Object.keys(saved)) saved[slug] = 'moved';
          localStorage.setItem(k, JSON.stringify(saved));
        } else {
          localStorage.setItem(k, v);
        }
      }
    } catch (e) {
      console.warn('Could not bring saves over from the old address:', e);
    }
    history.replaceState(null, '', location.pathname + location.search);
    return;
  }

  // ---- old address: pack up once it redirects -------------------------------
  if (location.hostname !== OLD || !navigator.onLine) return;
  (async () => {
    // A same-origin file that comes back opaque, or from another host, was redirected away.
    const res = await fetch(`manifest.webmanifest?move=${Date.now()}`, { mode: 'no-cors', cache: 'no-store' });
    const moved = res.type === 'opaque' || (res.redirected && new URL(res.url).hostname !== OLD);
    if (!moved) return;

    const items = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      items[k] = localStorage.getItem(k);
    }
    let target = `https://${NEW}${location.pathname}`;
    const packed = toBase64(JSON.stringify(items));
    // Browsers cap URL length (about 2 MB in Chrome); past that, move without the saves.
    if (Object.keys(items).length && packed.length < 1_500_000) target += KEY + packed;

    // This address is done: stop its service worker from serving the old page again.
    try {
      for (const reg of await navigator.serviceWorker.getRegistrations()) await reg.unregister();
      for (const key of await caches.keys()) await caches.delete(key);
    } catch (e) { /* the redirect still works without this */ }
    location.replace(target);
  })().catch(() => { /* offline or blocked: try again next visit */ });
})();
