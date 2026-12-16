// The site moved to https://cariehl.com/. This replaces the old service worker,
// which served the old games from its cache: it clears those caches, removes
// itself and reloads open pages, which then load forward.js and move to cariehl.com.

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) await caches.delete(key);
    await self.registration.unregister();
    for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
  })());
});
