# cariehl.github.io

The site moved to **https://cariehl.com/**, served from the cariehl.com repo.

This repo only forwards old links: `index.html` and `404.html` load `forward.js`, which opens the same path at cariehl.com and carries the old address's saves (localStorage) along in the URL fragment. `sw.js` replaces the old offline service worker: it clears its caches and removes itself, so installed copies stop serving the old games.
