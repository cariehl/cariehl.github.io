// Every piece of text the game shows comes from here. The text itself lives in the files in
// text/ (see text/README.md), which tools/build-text.js turns into js/text-data.js.
//
//   txt('menu.noDebt')                     the text with that key
//   txt('menu.owe', { coins: '🪙 200' })    fills in {coins}
//
// In a text, {name} is replaced by vars.name, {name: words} calls vars.name('words'), and
// {n|one|other} (or {n|zero|one|other}) picks a form by the number vars.n, with # in the form
// standing for the number.

import TEXT from './text-data.js';

const SLOT = /\{(\w+)(?::\s?([^{}]*)|((?:\|[^{}|]*)+))?\}/g;

export function txt(key, vars) {
  const s = TEXT[key];
  if (s === undefined) {
    if (typeof console !== 'undefined') console.error(`No text for "${key}"`);
    return key;
  }
  if (!vars) return s;
  return s.replace(SLOT, (all, name, arg, forms) => {
    if (!(name in vars)) return all;
    const v = vars[name];
    if (forms !== undefined) {
      const f = forms.slice(1).split('|');
      const n = Number(v);
      return (f.length === 3 ? f[n === 0 ? 0 : n === 1 ? 1 : 2] : f[n === 1 ? 0 : f.length - 1]).replace(/#/g, String(v));
    }
    if (arg !== undefined) return typeof v === 'function' ? v(arg) : all;
    return String(v);
  });
}

// Whether a key has text (for optional texts).
export const hasTxt = (key) => key in TEXT;

// A text of several paragraphs as HTML: blank lines split it, and each part becomes a <p>
// unless it starts with a block of HTML, like a <div>. Parts left empty (a value filled in
// as '') are dropped.
export const BLOCK = /^<(p|div|ul|ol|table|h\d)[\s>]/;
export const paras = (text) => text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  .map((p) => (BLOCK.test(p) ? p : `<p>${p}</p>`)).join('');
