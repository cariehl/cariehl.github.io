# cariehl.github.io

A collection of browser games and apps, hosted at https://cariehl.com/ (served by GitHub Pages; https://cariehl.github.io/ redirects there once the custom domain is set).

Mostly "vibe-coded", and primarily serving as tech demos/prototypes for project ideas that I want to explore and test out. Some of them are mobile-friendly.

Games are built from private source (well, as private as game source can be when it's all coded in TS/JS) and then uploaded here to serve.

## Offline play

The site installs as an app and works offline. `sw.js` is the service worker, `offline.js` adds the front page's **Play offline** panel, and `offline.json` lists each game's files. After changing any game's files, run `node tools/offline-manifest.mjs .` to regenerate `offline.json` and stamp a new `sw.js` version.

## Moving to cariehl.com

Saves live in localStorage, which belongs to one web address, so games played at cariehl.github.io don't see their saves at cariehl.com on their own. `move.js` carries them over: a browser that already has this site's service worker still opens the old front page from its cache after Pages starts redirecting, and that page notices the redirect, packs up localStorage into the new address's URL fragment and opens cariehl.com, which unpacks it (keeping anything already there) and re-saves any games that were saved for offline play. Open the site once or twice on each device after this lands and before the custom domain is turned on, so the cached front page includes `move.js`.
