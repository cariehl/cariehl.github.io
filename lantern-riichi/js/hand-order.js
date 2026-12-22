// Your hand's order. The hand is sorted on every redraw until you drag a tile to move it (with
// the Drag to sort setting on, the default): from then on it keeps your order (ui.order), dropping
// tiles that leave it and adding new ones on the right, until the next hand is dealt (play.js
// clears ui.order on handStart). Used by the riichi table (ui/table.js) and the American one
// (american/table.js).

// `prev` in the order of the tiles still in `ids`, then the new ones in `ids` order.
export function orderHand(ids, prev) {
  const have = new Set(ids);
  const out = (prev || []).filter((id) => have.has(id));
  const seen = new Set(out);
  for (const id of ids) if (!seen.has(id)) { out.push(id); seen.add(id); }
  return out;
}

// What the hand shows: `sorted` is the whole hand in sorted order, `drawn` the freshly drawn tile
// that sits apart on the right (or null). Once you've arranged the hand, the drawn tile stays
// apart unless you dragged it into place. With Drag to sort off the hand is always sorted.
export function arrangeHand(sorted, drawn, settings, ui) {
  if (settings.dragSort === false) ui.order = null;
  if (!ui.order) return { ids: drawn === null ? sorted : sorted.filter((x) => x !== drawn), drawn };
  if (drawn !== null && ui.order && ui.order.includes(drawn)) drawn = null;
  const ids = drawn === null ? sorted : sorted.filter((x) => x !== drawn);
  ui.order = orderHand(ids, ui.order || ids);
  return { ids: ui.order.slice(), drawn };
}

// With the Larger tiles setting the hand takes two rows, until calls leave so few tiles that one
// row of big ones holds them all. `full` is the hand counted with a drawn tile, so the row count
// changes only when you call, not each time you draw and discard.
export const fitsOneRow = (full) => full <= 8;

// Drag to rearrange the tiles in `hand` (an element whose children are .tile[data-id]). A press
// that moves more than a few pixels becomes a drag: the tile follows the finger and the others
// make room. On drop, onDrop(order, movedId) gets the new order of tile ids. A drag never
// counts as a tap: the click that follows it is swallowed.
// While a drag is on, the hand isn't redrawn (see arranging()). When enabled() says no (the
// Drag to sort setting is off), a press is left alone and stays a plain tap.
let active = false;
export const arranging = () => active;

export function dragToArrange(hand, onDrop, enabled = () => true) {
  let drag = null;
  const tiles = () => [...hand.querySelectorAll('.tile[data-id]')];
  hand.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag || !enabled()) return;
    const t = e.target.closest('.tile[data-id]');
    if (!t || !hand.contains(t)) return;
    const gap = hand.querySelector('.tile.gap');
    drag = { t, id: +t.dataset.id, gap: gap ? +gap.dataset.id : null, x: e.clientX, y: e.clientY, on: false, pid: e.pointerId };
  });
  hand.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.hypot(dx, dy) < 10) return;
      drag.on = true;
      active = true;
      // capture on the hand, not the tile: the tile moves around the DOM, which would drop it
      try { hand.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
      drag.t.classList.add('dragging');
      hand.classList.add('arranging');
    }
    e.preventDefault();
    // the tile moves within the hand; the nearest other tile says where it goes
    let best = null, bd = Infinity;
    for (const o of tiles()) {
      if (o === drag.t) continue;
      const r = o.getBoundingClientRect();
      const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
      if (d < bd) { bd = d; best = { o, r }; }
    }
    if (best) {
      const before = e.clientX < best.r.left + best.r.width / 2;
      const ref = before ? best.o : best.o.nextSibling;
      if (ref !== drag.t && drag.t.nextSibling !== ref) hand.insertBefore(drag.t, ref);
    }
    // follow the finger from wherever the tile now sits
    drag.t.style.transform = 'none';
    const r = drag.t.getBoundingClientRect();
    drag.t.style.transform = `translate(${e.clientX - (r.left + r.width / 2)}px, ${e.clientY - (r.top + r.height / 2)}px)`;
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag;
    drag = null;
    if (!d.on) return;
    active = false;
    d.t.classList.remove('dragging');
    d.t.style.transform = '';
    hand.classList.remove('arranging');
    if (e.type === 'pointerup') eatClick();
    // the drawn tile stays apart on the right unless it's the one you moved
    onDrop(tiles().map((x) => +x.dataset.id).filter((id) => id !== d.gap || d.id === d.gap), d.id);
  };
  hand.addEventListener('pointerup', end);
  hand.addEventListener('pointercancel', end);
  // (touch captures to the tile at first; that capture moving to the hand isn't the end)
  hand.addEventListener('lostpointercapture', (e) => { if (e.target === hand) end(e); });
}

// Swallow the click that follows a drag, wherever it lands.
function eatClick() {
  const eat = (e) => { e.stopPropagation(); e.preventDefault(); };
  addEventListener('click', eat, { capture: true });
  setTimeout(() => removeEventListener('click', eat, { capture: true }), 400);
}
