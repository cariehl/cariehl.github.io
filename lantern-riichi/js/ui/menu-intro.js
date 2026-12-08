// The main menu's entrance, played once per page load. The menu's rows start hidden (#menu.intro
// in the HTML) so nothing shows half-drawn while the scripts, fonts and emoji load. Once the menu
// has been drawn and those are ready, or a short wait runs out, the rows come in by section with
// the timings in css/style.css (#menu.playing). Afterwards the class is taken off, so rows shown
// later (the Endless slider, coming back from a game) just appear.

const CAP_MS = 900; // the longest we hold the menu back for slow fonts
const LAST_MS = 1300 + 1400; // the last section's delay plus the lanterns' fade, which ends last

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const loaded = () => document.readyState === 'complete' ? null : new Promise((r) => addEventListener('load', r, { once: true }));

export async function playMenuIntro(menu) {
  if (!menu.classList.contains('intro')) return;
  await Promise.race([Promise.all([document.fonts?.ready, loaded()]), wait(CAP_MS)]);
  // two frames, so the finished menu has been laid out before the first section starts
  await frame(); await frame();
  menu.classList.replace('intro', 'playing');
  await wait(LAST_MS);
  menu.classList.remove('playing');
}
