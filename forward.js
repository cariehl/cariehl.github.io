// The site moved to https://cariehl.com/ (github.com/cariehl/cariehl.com).
//
// Every page of this address now opens this script: index.html for the front
// page and 404.html for everything else. Saves live in localStorage, which belongs
// to one web address, so this packs this address's localStorage into the URL
// fragment (which never reaches a server) and opens the same path at cariehl.com,
// whose move.js unpacks it.

(() => {
  const NEW = 'https://cariehl.com';
  const KEY = '#carry=';

  const toBase64 = text => {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };

  let target = NEW + location.pathname + location.search;
  try {
    const items = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      items[k] = localStorage.getItem(k);
    }
    const packed = toBase64(JSON.stringify(items));
    // Browsers cap URL length (about 2 MB in Chrome); past that, move without the saves.
    if (Object.keys(items).length && packed.length < 1_500_000) target += KEY + packed;
  } catch (e) { /* storage blocked: move without the saves */ }

  location.replace(target);
})();
