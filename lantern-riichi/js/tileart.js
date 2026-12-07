// Tile faces drawn as SVG (60 x 80 face), cached as data URLs.

const INK = '#1d2433', RED = '#c0392b', GREEN = '#1f7a4d', BLUE = '#1f4e8c';
const FONT = `'Hiragino Mincho ProN','Yu Mincho','Noto Serif CJK JP','Noto Serif JP','Songti SC','SimSun','WenQuanYi Zen Hei',serif`;
// CJK glyphs (characters, winds, dragons) get an outline in their own colour, so they read
// bold even where the font has no heavy weight.
const STROKE = 1.6;
const NUMS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];

function circle(x, y, r, color) {
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>` +
    `<circle cx="${x}" cy="${y}" r="${r * 0.68}" fill="#fbf7ee"/>` +
    `<circle cx="${x}" cy="${y}" r="${r * 0.5}" fill="none" stroke="${color}" stroke-width="${r * 0.12}" stroke-dasharray="${r * 0.25} ${r * 0.18}"/>` +
    `<circle cx="${x}" cy="${y}" r="${r * 0.22}" fill="${color}"/>`;
}

const PIN = {
  1: [[30, 40, 21, RED]],
  2: [[30, 21, 12, GREEN], [30, 59, 12, BLUE]],
  3: [[15, 16, 10, BLUE], [30, 40, 10, RED], [45, 64, 10, GREEN]],
  4: [[17, 22, 11, BLUE], [43, 22, 11, GREEN], [17, 58, 11, GREEN], [43, 58, 11, BLUE]],
  5: [[16, 18, 10, BLUE], [44, 18, 10, GREEN], [30, 40, 10, RED], [16, 62, 10, GREEN], [44, 62, 10, BLUE]],
  6: [[18, 15, 9, GREEN], [42, 15, 9, GREEN], [18, 43, 9, RED], [42, 43, 9, RED], [18, 66, 9, RED], [42, 66, 9, RED]],
  7: [[13, 12, 7.5, GREEN], [30, 20, 7.5, GREEN], [47, 28, 7.5, GREEN], [18, 48, 8, RED], [42, 48, 8, RED], [18, 67, 8, RED], [42, 67, 8, RED]],
  8: [[18, 11, 7.6, BLUE], [42, 11, 7.6, BLUE], [18, 30.5, 7.6, BLUE], [42, 30.5, 7.6, BLUE], [18, 50, 7.6, BLUE], [42, 50, 7.6, BLUE], [18, 69.5, 7.6, BLUE], [42, 69.5, 7.6, BLUE]],
  9: [[13, 15, 7.6, BLUE], [30, 15, 7.6, BLUE], [47, 15, 7.6, BLUE], [13, 40, 7.6, RED], [30, 40, 7.6, RED], [47, 40, 7.6, RED], [13, 65, 7.6, GREEN], [30, 65, 7.6, GREEN], [47, 65, 7.6, GREEN]],
};

function stick(x, y, color, h = 22, w = 7) {
  const x0 = x - w / 2, y0 = y - h / 2;
  return `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="${w / 2}" fill="${color}"/>` +
    `<rect x="${x0 - 0.8}" y="${y - 1.2}" width="${w + 1.6}" height="2.4" rx="1" fill="${color}"/>` +
    `<line x1="${x}" y1="${y0 + 3}" x2="${x}" y2="${y0 + h - 3}" stroke="#fbf7ee" stroke-width="1.2" opacity=".55"/>`;
}

const SOU = {
  2: [[30, 21, GREEN], [30, 59, BLUE]],
  3: [[30, 21, BLUE], [18, 59, GREEN], [42, 59, GREEN]],
  4: [[18, 21, BLUE], [42, 21, GREEN], [18, 59, GREEN], [42, 59, BLUE]],
  5: [[16, 19, GREEN], [44, 19, BLUE], [30, 40, RED], [16, 61, BLUE], [44, 61, GREEN]],
  6: [[14, 21, GREEN], [30, 21, GREEN], [46, 21, GREEN], [14, 59, BLUE], [30, 59, BLUE], [46, 59, BLUE]],
  7: [[30, 13, RED], [14, 40, GREEN], [30, 40, GREEN], [46, 40, GREEN], [14, 66, BLUE], [30, 66, BLUE], [46, 66, BLUE]],
  8: [[10, 21, GREEN], [23, 21, GREEN], [37, 21, GREEN], [50, 21, GREEN], [10, 59, BLUE], [23, 59, BLUE], [37, 59, BLUE], [50, 59, BLUE]],
  9: [[14, 14, GREEN], [30, 14, RED], [46, 14, BLUE], [14, 40, GREEN], [30, 40, RED], [46, 40, BLUE], [14, 66, GREEN], [30, 66, RED], [46, 66, BLUE]],
};

function souOne() {
  // a sparrow perched on a bamboo stalk
  return `<rect x="27" y="10" width="6" height="62" rx="3" fill="${GREEN}"/>` +
    `<rect x="25.5" y="30" width="9" height="2.6" rx="1" fill="${GREEN}"/><rect x="25.5" y="52" width="9" height="2.6" rx="1" fill="${GREEN}"/>` +
    `<path d="M33 31 q12 -8 18 -20 q-4 14 -16 22z" fill="${GREEN}"/>` +
    `<ellipse cx="21" cy="40" rx="10" ry="7.5" fill="${RED}"/><circle cx="14" cy="34" r="5.5" fill="${RED}"/>` +
    `<path d="M9 34 l-5 1.5 l5 1.5z" fill="#d79a1e"/><circle cx="13" cy="33" r="1.3" fill="#fbf7ee"/>` +
    `<path d="M28 42 l9 6 l-10 0z" fill="${BLUE}"/><path d="M17 41 q5 5 10 0" fill="none" stroke="#fbf7ee" stroke-width="1.4"/>`;
}

// American mahjong's extra tiles: a flower (type 34) and a joker (type 35).
const PINK = '#c2416b';
function flowerArt(cx, cy, r) {
  let petals = '';
  for (let k = 0; k < 5; k++) {
    const a = (k * 72 - 90) * Math.PI / 180;
    petals += `<ellipse cx="${(cx + Math.cos(a) * r * 0.55).toFixed(1)}" cy="${(cy + Math.sin(a) * r * 0.55).toFixed(1)}" rx="${(r * 0.42).toFixed(1)}" ry="${(r * 0.3).toFixed(1)}" transform="rotate(${k * 72} ${(cx + Math.cos(a) * r * 0.55).toFixed(1)} ${(cy + Math.sin(a) * r * 0.55).toFixed(1)})" fill="${PINK}"/>`;
  }
  return petals + `<circle cx="${cx}" cy="${cy}" r="${(r * 0.26).toFixed(1)}" fill="#e3a21a"/>`;
}
function flowerFace() {
  return `<path d="M30 44 q-2 14 0 28" stroke="${GREEN}" stroke-width="3" fill="none"/>` +
    `<path d="M30 60 q-12 -2 -16 -10 q10 0 16 8z" fill="${GREEN}"/><path d="M30 64 q11 -3 15 -11 q-10 1 -15 9z" fill="${GREEN}"/>` +
    flowerArt(30, 28, 22);
}
function jokerFace() {
  return `<path d="M30 8 l5.5 11.5 l12.5 1.5 l-9.2 8.6 l2.4 12.4 l-11.2 -6.1 l-11.2 6.1 l2.4 -12.4 l-9.2 -8.6 l12.5 -1.5z" fill="#e3a21a" stroke="${RED}" stroke-width="1.6"/>` +
    `<text x="30" y="62" font-size="15" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="900" letter-spacing="-0.5" fill="${RED}">JOKER</text>` +
    `<text x="30" y="75" font-size="9" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="700" fill="${BLUE}">★ ★ ★</text>`;
}

// Hong Kong bonus tiles (types 36-43): flowers (plum, orchid, chrysanthemum, bamboo) and
// seasons (spring, summer, autumn, winter). Each has its own painting, its seat number 1-4 in
// the top-left corner and its character small in the top-right.
const BONUS_CHARS = '梅蘭菊竹春夏秋冬';
const BARK = '#5b3a24', GOLD = '#e3a21a', CREAM = '#fbf7ee', LEAF = '#2e8b57', SKY = '#3a78c2';
const f1 = (n) => n.toFixed(1);
// a five-petal blossom
function blossom(cx, cy, r, petal, eye = GOLD) {
  let s = '';
  for (let k = 0; k < 5; k++) {
    const a = (k * 72 - 90) * Math.PI / 180;
    s += `<circle cx="${f1(cx + Math.cos(a) * r * 0.58)}" cy="${f1(cy + Math.sin(a) * r * 0.58)}" r="${f1(r * 0.5)}" fill="${petal}"/>`;
  }
  return s + `<circle cx="${cx}" cy="${cy}" r="${f1(r * 0.3)}" fill="${CREAM}"/><circle cx="${cx}" cy="${cy}" r="${f1(r * 0.17)}" fill="${eye}"/>`;
}
// a pointed leaf from (x, y), length len, pointing at angle deg (0 = right), width w
function leaf(x, y, len, deg, w, col) {
  return `<path d="M0 0 Q${f1(len * 0.45)} ${-w} ${len} 0 Q${f1(len * 0.45)} ${w} 0 0z" fill="${col}" transform="translate(${x} ${y}) rotate(${deg})"/>`;
}
const BONUS_ART = [
  // plum: a dark branch in blossom
  () => `<path d="M6 76 Q14 60 24 54 Q34 48 38 34 Q42 26 49 23" fill="none" stroke="${BARK}" stroke-width="4.2" stroke-linecap="round"/>` +
    `<path d="M24 54 Q34 58 46 52" fill="none" stroke="${BARK}" stroke-width="2.6" stroke-linecap="round"/><path d="M36 38 Q28 32 26 24" fill="none" stroke="${BARK}" stroke-width="2.2" stroke-linecap="round"/>` +
    blossom(40, 34, 10, '#d9486b') + blossom(46, 54, 8.5, '#d9486b') + blossom(21, 58, 8, '#e9789a') + blossom(26, 24, 6.5, '#e9789a') +
    `<circle cx="50" cy="22" r="3" fill="#d9486b"/><circle cx="12" cy="68" r="2.6" fill="#d9486b"/>`,
  // orchid: arching blades with two purple flowers
  () => {
    const pet = (cx, cy, s) => [[-90, 1], [-18, 0.85], [-162, 0.85], [40, 0.7], [140, 0.7]].map(([d, m]) =>
      `<ellipse cx="0" cy="${f1(-s * 0.55 * m)}" rx="${f1(s * 0.3)}" ry="${f1(s * 0.55 * m)}" fill="${m === 1 ? '#a24bb5' : '#8a3a9c'}" transform="translate(${cx} ${cy}) rotate(${d + 90})"/>`).join('') +
      `<ellipse cx="${cx}" cy="${f1(cy + s * 0.25)}" rx="${f1(s * 0.24)}" ry="${f1(s * 0.3)}" fill="#e3d24a"/><circle cx="${cx}" cy="${cy}" r="${f1(s * 0.12)}" fill="${RED}"/>`;
    return `<path d="M30 78 Q20 50 4 40" fill="none" stroke="${LEAF}" stroke-width="3" stroke-linecap="round"/>` +
      `<path d="M30 78 Q38 46 56 34" fill="none" stroke="${GREEN}" stroke-width="3" stroke-linecap="round"/>` +
      `<path d="M30 78 Q28 56 14 58" fill="none" stroke="${GREEN}" stroke-width="2.6" stroke-linecap="round"/>` +
      `<path d="M30 78 Q34 62 50 66" fill="none" stroke="${LEAF}" stroke-width="2.6" stroke-linecap="round"/>` +
      `<path d="M31 76 Q32 52 36 38" fill="none" stroke="${LEAF}" stroke-width="1.6"/>` +
      pet(36, 36, 16) + pet(20, 50, 11);
  },
  // chrysanthemum: a full golden bloom
  () => {
    let s = leaf(30, 68, 18, 200, 6, LEAF) + leaf(30, 62, 18, -20, 6, GREEN) +
      `<path d="M30 78 L30 50" stroke="${GREEN}" stroke-width="3"/>`;
    for (let k = 0; k < 18; k++) s += `<ellipse cx="30" cy="${f1(36 - 13)}" rx="3.4" ry="12" fill="#d9831a" transform="rotate(${k * 20} 30 36)"/>`;
    for (let k = 0; k < 14; k++) s += `<ellipse cx="30" cy="${f1(36 - 8.5)}" rx="3" ry="8.5" fill="${GOLD}" transform="rotate(${k * 25.7 + 10} 30 36)"/>`;
    for (let k = 0; k < 9; k++) s += `<ellipse cx="30" cy="${f1(36 - 4.5)}" rx="2.4" ry="4.8" fill="#f4c94a" transform="rotate(${k * 40} 30 36)"/>`;
    return s + `<circle cx="30" cy="36" r="3.4" fill="#b8641a"/>`;
  },
  // bamboo: two stalks with a spray of leaves
  () => {
    const stalk = (x, y0, y1, w, col) => {
      let s = `<rect x="${x - w / 2}" y="${y0}" width="${w}" height="${y1 - y0}" rx="1.5" fill="${col}"/>`;
      for (let y = y0 + 14; y < y1 - 4; y += 15) s += `<rect x="${x - w / 2 - 1}" y="${y}" width="${w + 2}" height="2.4" rx="1" fill="#145a37"/>`;
      return s + `<line x1="${x - w * 0.2}" y1="${y0 + 3}" x2="${x - w * 0.2}" y2="${y1 - 3}" stroke="${CREAM}" stroke-width="1" opacity=".4"/>`;
    };
    return stalk(22, 22, 79, 7, GREEN) + stalk(39, 34, 79, 5.5, LEAF) +
      leaf(22, 36, 24, -40, 4.5, LEAF) + leaf(22, 36, 22, -70, 4, GREEN) + leaf(22, 36, 20, -110, 4, LEAF) +
      leaf(39, 49, 20, -20, 4, GREEN) + leaf(39, 49, 18, 10, 3.6, LEAF) + leaf(22, 51, 18, 200, 4, GREEN) + leaf(22, 51, 16, 170, 3.4, LEAF);
  },
  // spring: a sprout opening in the warm earth, a butterfly above
  () => `<path d="M2 80 Q30 62 58 80z" fill="#8a5a34"/><path d="M8 80 Q30 68 52 80z" fill="#a46c3f"/>` +
    `<path d="M30 72 Q28 56 32 44" fill="none" stroke="${GREEN}" stroke-width="3.4" stroke-linecap="round"/>` +
    leaf(31, 48, 22, -160, 8, '#4caf50') + leaf(31, 46, 24, -15, 9, LEAF) +
    `<path d="M31 46 Q33 38 30 32" fill="none" stroke="${GREEN}" stroke-width="2.4" stroke-linecap="round"/>` +
    leaf(30, 33, 9, -80, 3.8, '#6cc04a') +
    `<g transform="translate(40 29) rotate(-12)"><ellipse cx="-5" cy="-3" rx="6" ry="4.6" fill="#e9789a" transform="rotate(-25 -5 -3)"/><ellipse cx="5" cy="-3" rx="6" ry="4.6" fill="#e9789a" transform="rotate(25 5 -3)"/>` +
    `<ellipse cx="-4" cy="4" rx="3.6" ry="3" fill="#d9486b"/><ellipse cx="4" cy="4" rx="3.6" ry="3" fill="#d9486b"/><rect x="-1" y="-6" width="2" height="13" rx="1" fill="${INK}"/></g>`,
  // summer: a blazing sun over the sea
  () => {
    let s = '';
    for (let k = 0; k < 12; k++) s += `<path d="M30 ${36 - 23} l3.4 8 h-6.8z" fill="${k % 2 ? GOLD : '#e06a1b'}" transform="rotate(${k * 30} 30 36)"/>`;
    return s + `<circle cx="30" cy="36" r="14" fill="#e06a1b"/><circle cx="30" cy="36" r="10.5" fill="${GOLD}"/>` +
      `<path d="M2 68 q7 -6 14 0 t14 0 t14 0 t14 0" fill="none" stroke="${SKY}" stroke-width="3.2" stroke-linecap="round"/>` +
      `<path d="M2 76 q7 -6 14 0 t14 0 t14 0 t14 0" fill="none" stroke="${BLUE}" stroke-width="3.2" stroke-linecap="round"/>`;
  },
  // autumn: a falling maple leaf
  () => {
    const pts = [[0, -27], [5, -14], [12, -18], [10, -6], [23, -12], [19, -2], [26, 2], [14, 7], [17, 14], [3, 11], [1, 22], [-1, 22], [-3, 11], [-17, 14], [-14, 7], [-26, 2], [-19, -2], [-23, -12], [-10, -6], [-12, -18], [-5, -14]];
    const d = 'M' + pts.map(([x, y]) => `${x} ${y}`).join(' L') + 'z';
    return `<g transform="translate(30 40) rotate(-14)"><path d="${d}" fill="#d2491c" stroke="#a3300f" stroke-width="1.4" stroke-linejoin="round"/>` +
      `<path d="M0 30 L0 -20 M0 2 L18 -8 M0 2 L-18 -8 M0 9 L12 12 M0 9 L-12 12" stroke="#f0a04a" stroke-width="1.4" fill="none" stroke-linecap="round"/>` +
      `<path d="M0 22 L1 32" stroke="#a3300f" stroke-width="2" stroke-linecap="round"/></g>` +
      `<g transform="translate(48 70) rotate(30) scale(.36)"><path d="${d}" fill="${GOLD}"/></g>`;
  },
  // winter: a snowflake
  () => {
    let arm = `<path d="M0 0 V-24 M0 -10 l-6 -6 M0 -10 l6 -6 M0 -18 l-4.5 -4.5 M0 -18 l4.5 -4.5" stroke="${SKY}" stroke-width="3" stroke-linecap="round" fill="none"/>`;
    let s = '<g transform="translate(30 42)">';
    for (let k = 0; k < 6; k++) s += `<g transform="rotate(${k * 60})">${arm}</g>`;
    s += `<polygon points="0,-5 4.3,-2.5 4.3,2.5 0,5 -4.3,2.5 -4.3,-2.5" fill="${BLUE}"/></g>`;
    return s + [[8, 72], [52, 74], [10, 30], [50, 66], [18, 78]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8" fill="${SKY}"/>`).join('');
  },
];
function bonusFace(t) {
  const k = t - 36, n = (k % 4) + 1, col = k >= 4 ? BLUE : GREEN;
  return BONUS_ART[k]() +
    `<text x="3" y="20" font-size="21" font-family="system-ui,sans-serif" font-weight="900" fill="${RED}" stroke="${CREAM}" stroke-width="3.2" paint-order="stroke" stroke-linejoin="round">${n}</text>` +
    `<text x="57" y="15" font-size="13" text-anchor="end" font-family="${FONT}" font-weight="700" fill="${col}" stroke="${CREAM}" stroke-width="2.4" paint-order="stroke" stroke-linejoin="round">${BONUS_CHARS[k]}</text>`;
}

function face(t, red) {
  let body = '';
  if (t >= 36) body = bonusFace(t);
  else if (t === 34) body = flowerFace();
  else if (t === 35) body = jokerFace();
  else if (t < 9) {
    const n = t + 1;
    body = `<text x="30" y="35" font-size="27" text-anchor="middle" font-family="${FONT}" font-weight="700" fill="${red ? RED : INK}" stroke="${red ? RED : INK}" stroke-width="${STROKE}" stroke-linejoin="round">${NUMS[n - 1]}</text>` +
      `<text x="30" y="70" font-size="29" text-anchor="middle" font-family="${FONT}" font-weight="700" fill="${RED}" stroke="${RED}" stroke-width="${STROKE}" stroke-linejoin="round">萬</text>`;
  } else if (t < 18) {
    const n = t - 8;
    body = PIN[n].map(([x, y, r, col]) => circle(x, y, r, red ? RED : col)).join('');
  } else if (t < 27) {
    const n = t - 17;
    body = n === 1 ? souOne() : SOU[n].map(([x, y, col]) => stick(x, y, red ? RED : col)).join('');
  } else if (t < 31) {
    body = `<text x="30" y="55" font-size="40" text-anchor="middle" font-family="${FONT}" font-weight="700" fill="${INK}" stroke="${INK}" stroke-width="${STROKE}" stroke-linejoin="round">${'東南西北'[t - 27]}</text>`;
  } else if (t === 31) {
    body = `<rect x="11" y="13" width="38" height="54" rx="3" fill="none" stroke="${BLUE}" stroke-width="3.2"/><rect x="16" y="18" width="28" height="44" rx="2" fill="none" stroke="${BLUE}" stroke-width="1.2"/>`;
  } else {
    const col = t === 32 ? GREEN : RED;
    body = `<text x="30" y="56" font-size="42" text-anchor="middle" font-family="${FONT}" font-weight="700" fill="${col}" stroke="${col}" stroke-width="${STROKE}" stroke-linejoin="round">${t === 32 ? '發' : '中'}</text>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 80">${body}</svg>`;
}

// "Clear" style: the suit symbol in the top-left, a big black number (or letter) in the bottom-right;
// red fives get a red number.
const NUM_FONT = `system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif`;
function clearFace(t, red) {
  let suit = '', mark = '', markColor = INK, size = 41;
  if (t >= 36) {
    const k = t - 36;
    suit = `<g transform="scale(.68)">${BONUS_ART[k]()}</g>`;
    mark = String((k % 4) + 1); markColor = RED;
  } else if (t === 34) {
    suit = flowerArt(20, 20, 17);
    mark = 'F'; markColor = PINK;
  } else if (t === 35) {
    suit = `<path d="M20 3 l4.6 9.6 l10.4 1.3 l-7.7 7.2 l2 10.3 l-9.3 -5.1 l-9.3 5.1 l2 -10.3 l-7.7 -7.2 l10.4 -1.3z" fill="#e3a21a" stroke="${RED}" stroke-width="1.4"/>`;
    mark = 'J'; markColor = RED;
  } else if (t < 27) {
    const s = Math.floor(t / 9), n = (t % 9) + 1;
    mark = String(n);
    markColor = red ? RED : INK;
    if (s === 0) suit = `<text x="3" y="37" font-size="36" font-family="${FONT}" font-weight="700" fill="${red ? RED : INK}" stroke="${red ? RED : INK}" stroke-width="${STROKE}" stroke-linejoin="round">萬</text>`;
    else if (s === 1) suit = circle(21, 21, 17, red ? RED : BLUE);
    else suit = stick(12, 22, red ? RED : GREEN, 36, 9) + stick(27, 22, red ? RED : GREEN, 36, 9);
  } else if (t < 31) {
    suit = `<text x="3" y="36" font-size="34" font-family="${FONT}" font-weight="700" fill="${INK}" stroke="${INK}" stroke-width="${STROKE}" stroke-linejoin="round">${'東南西北'[t - 27]}</text>`;
    mark = 'ESWN'[t - 27];
  } else if (t === 31) {
    suit = `<rect x="5" y="5" width="28" height="34" rx="2" fill="none" stroke="${BLUE}" stroke-width="3.4"/>`;
    mark = 'Wh'; size = 30;
  } else {
    const col = t === 32 ? GREEN : RED;
    suit = `<text x="3" y="36" font-size="34" font-family="${FONT}" font-weight="700" fill="${col}" stroke="${col}" stroke-width="${STROKE}" stroke-linejoin="round">${t === 32 ? '發' : '中'}</text>`;
    mark = t === 32 ? 'G' : 'R';
  }
  const num = `<text x="57" y="77" font-size="${size}" text-anchor="end" font-family="${NUM_FONT}" font-weight="800" fill="${markColor}">${mark}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 80">${suit}${num}</svg>`;
}

let style = 'classic';
export function setTileStyle(s) { style = s === 'clear' ? 'clear' : 'classic'; }

const cache = new Map();
export function faceUrl(t, red = false, s = style) {
  const key = `${s}${t * 2 + (red ? 1 : 0)}`;
  let u = cache.get(key);
  if (!u) {
    u = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(s === 'clear' ? clearFace(t, red) : face(t, red))}")`;
    cache.set(key, u);
  }
  return u;
}
