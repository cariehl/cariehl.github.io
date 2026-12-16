// Riichi yaku and limit names as the game shows them. The scoring (js/score.js) names each
// yaku and limit in English, and those names are kept in saved games and replays and checked by
// the rules (Big Three Dragons decides who pays), so they never change; they are turned into the
// text in text/yaku.md only when shown. A name with no text there is shown as it is.

import { hasTxt, txt } from './text.js';

// 'Four Concealed Triplets (single wait)' → 'four-concealed-triplets-single-wait'
export const yakuKey = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function yakuName(name) {
  if (!name) return name;
  const key = `yaku.${yakuKey(name)}`;
  return hasTxt(key) ? txt(key) : name;
}
