// Redraw without rebuilding. The table's render functions still build their markup from scratch
// each turn, but into a detached copy; morph() then changes the live element only where the
// copy differs. Elements that didn't change stay the same nodes, so a scroll position, the
// focused button, a hover or a finger already down on a tile all survive the redraw.
//
//   morph(live, (box) => { box.appendChild(...) })   build into an empty copy of `live`
//   const box = draft(live); ...; commit(box)          the same, for code that builds in steps
//   morphHTML(live, html)                              for markup written as a string
//   setText(live, text)                                textContent, written only when it changed
//
// Children are matched by a key (data-key, else data-id: a tile's id) wherever they are among
// their siblings, so a tile keeps its node while the hand around it changes. Children without
// a key are matched in order, by tag and class. Event handlers set as properties (onclick and
// the like) are copied onto the kept node; ones added with addEventListener are not, so
// anything that rebuilds through here sets its handlers as properties.

const HANDLERS = ['onclick', 'onpointerdown', 'onpointerup', 'onpointerenter', 'onpointerleave', 'oninput', 'onchange', 'onkeydown', 'onscroll'];
// how far ahead to look for an unkeyed match before building a new node
const LOOKAHEAD = 6;

const origin = new WeakMap();

export function draft(live) {
  const box = live.cloneNode(false);
  origin.set(box, live);
  return box;
}

export function commit(box) {
  const live = origin.get(box);
  origin.delete(box);
  morphNode(live, box);
  return live;
}

export function morph(live, fill) {
  const box = draft(live);
  fill(box);
  return commit(box);
}

export function morphHTML(live, html) {
  const box = draft(live);
  box.innerHTML = html;
  return commit(box);
}

export function setText(live, text) {
  text = String(text);
  if (live.textContent !== text) live.textContent = text;
}

const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute('data-key') ?? n.getAttribute('data-id') : null);

// Can `old` be kept and updated to look like `neu`?
function same(old, neu) {
  if (old.nodeType !== neu.nodeType) return false;
  if (old.nodeType !== 1) return true;
  if (old.tagName !== neu.tagName || keyOf(old) !== keyOf(neu)) return false;
  // a focused button that now says something else becomes a new button, so Enter can't
  // press an action you never looked at
  if (old === document.activeElement && old.textContent !== neu.textContent) return false;
  // keyed nodes (tiles) keep their node while their classes change; others must match
  return keyOf(old) !== null || old.getAttribute('class') === neu.getAttribute('class');
}

function morphNode(old, neu) {
  if (old.nodeType !== 1) {
    if (old.nodeValue !== neu.nodeValue) old.nodeValue = neu.nodeValue;
    return;
  }
  for (const a of [...old.attributes]) if (!neu.hasAttribute(a.name)) old.removeAttribute(a.name);
  for (const a of neu.attributes) if (old.getAttribute(a.name) !== a.value) old.setAttribute(a.name, a.value);
  for (const h of HANDLERS) if (old[h] !== neu[h]) old[h] = neu[h];
  if ('value' in neu && (old.tagName === 'INPUT' || old.tagName === 'TEXTAREA' || old.tagName === 'SELECT')) {
    if (old !== document.activeElement && old.value !== neu.value) old.value = neu.value;
    if (old.checked !== neu.checked) old.checked = neu.checked;
  }
  morphChildren(old, neu);
}

function morphChildren(old, neu) {
  const list = [...neu.childNodes];
  // how many of each key the new children want (a key can repeat: three of a tile type)
  const wanted = new Map();
  for (const n of list) { const k = keyOf(n); if (k !== null) wanted.set(k, (wanted.get(k) || 0) + 1); }
  // old keyed nodes that may be kept, in page order, at most as many as wanted
  const keyed = new Map(), pending = new Set();
  for (let c = old.firstChild; c; c = c.nextSibling) {
    const k = keyOf(c);
    if (k === null || !wanted.has(k)) continue;
    const q = keyed.get(k) || [];
    if (q.length < wanted.get(k)) { q.push(c); pending.add(c); keyed.set(k, q); }
  }
  const drop = (c) => { const next = c.nextSibling; old.removeChild(c); return next; };
  // everything before `at` is already in place
  let at = old.firstChild;
  for (const n of list) {
    // a keyed node that nothing will take is gone; drop it rather than step around it
    while (at && keyOf(at) !== null && !pending.has(at)) at = drop(at);
    const k = keyOf(n);
    let m = null;
    if (k !== null) {
      const o = keyed.get(k)?.shift();
      if (o) { pending.delete(o); if (same(o, n)) m = o; }
    } else {
      let c = at;
      for (let i = 0; c && i < LOOKAHEAD && keyOf(c) === null; i++, c = c.nextSibling) {
        if (same(c, n)) { m = c; break; }
      }
      // the unkeyed nodes skipped on the way are gone
      if (m) while (at !== m) at = drop(at);
    }
    if (m) morphNode(m, n);
    const node = m || n;
    if (node === at) at = at.nextSibling;
    else old.insertBefore(node, at);
  }
  while (at) at = drop(at);
}
