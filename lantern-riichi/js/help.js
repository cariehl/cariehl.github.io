// The help panel, titled Game Rules & Info: the ? button at the table and the (i) beside the
// menu's Game Type heading open it. A row of game types picks Riichi, American or Hong Kong, and
// under it three sections, Rules, Yaku (Hands in American, Faan in Hong Kong) and Interface. It
// opens on the game type in play (or picked on the menu). The Yaku tab's list and example hands live in yaku-guide.js.
// ui.js (the entry point) passes `d`: page helpers, the rule and wallet numbers, and the bots.

import { YAKU_GROUPS, groupTypes } from './yaku-guide.js';
import { txt, hasTxt, BLOCK } from './text.js';
import { yakuName } from './yaku-names.js';

export function createHelp(d) {
  const { el, fmt } = d;
  let lastTab = 'rules';

  // A row of tiles in the text: <span data-tiles="234m 55p" data-win="5p">, filled in by tilesIn().
  const T = (tiles, win = '') => `<span class="help-tiles" data-tiles="${tiles}" data-win="${win}"></span>`;
  function tilesIn(box) {
    for (const span of box.querySelectorAll('.help-tiles[data-tiles]')) {
      const win = span.dataset.win ? groupTypes(span.dataset.win)[0] : null;
      const groups = span.dataset.tiles.split(' ').map((g) => { const e = el('span', 'help-grp'); span.appendChild(e); return [e, groupTypes(g)]; });
      // the winning tile: the last tile of its kind in the hand
      let mark = null;
      for (const [e, ts] of groups) ts.forEach((t, i) => { if (t === win) mark = [e, i]; });
      for (const [e, ts] of groups) ts.forEach((t, i) => { const tile = d.typeTile(t, { dora: false }); if (mark && mark[0] === e && mark[1] === i) tile.classList.add('help-win'); e.appendChild(tile); });
      span.removeAttribute('data-tiles');
    }
  }
  const rows = (list, head = null, cls = '') => `<table class="help-table ${cls}">${head ? `<thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>` : ''}<tbody>${list.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

  // One section of a tab, from text/help.md: its heading (the key plus .title, if there is
  // one) and its text, laid out by block(). vars fill in the section's own values.
  const sec = (key, vars = {}) => `${hasTxt(`${key}.title`) ? `<h3>${txt(`${key}.title`)}</h3>` : ''}${block(txt(key, { ...shared(), ...vars }))}`;
  // Blank lines split a text into blocks: lines starting with "- " make a list, lines starting
  // with "|" a table (a |---| line under the first row makes it the headings, and a
  // <!-- wide --> line above gives the first column more room), a block already in HTML stays
  // (or a row of tiles) stays as it is, and anything else is a paragraph.
  function block(text) {
    return text.split(/\n\s*\n/).map((chunk) => {
      const lines = chunk.trim().split('\n').map((l) => l.trim());
      const wide = /^<!--\s*wide\s*-->$/.test(lines[0]);
      if (wide) lines.shift();
      if (lines.every((l) => l.startsWith('|'))) {
        const cells = (l) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        const head = lines.length > 1 && /^\|[\s|:-]+\|$/.test(lines[1]) ? cells(lines.splice(0, 2)[0]) : null;
        return rows(lines.map(cells), head, wide ? 'defs' : '');
      }
      if (lines.every((l) => l.startsWith('- '))) return `<ul>${lines.map((l) => `<li>${l.slice(2)}</li>`).join('')}</ul>`;
      return BLOCK.test(lines[0]) || lines[0].startsWith('<span class="help-tiles"') ? lines.join('\n') : `<p>${lines.join('\n')}</p>`;
    }).join('\n');
  }
  // Values every section can use: rows of tiles, the button pictures and shared sentences.
  const shared = () => ({
    tiles: (s) => { const [tiles, win = ''] = s.split('/').map((x) => x.trim()); return T(tiles, win); },
    exitIcon: EXIT_ICON, hintIcon: HINT_ICON,
    tap: txt(`help.common.tap.${d.tapMode()}`),
    sort: d.settings.dragSort === false ? txt('help.common.sortOff') : txt('help.common.sortOn'),
    helpBtn: txt('help.common.helpBtn'), pauseBtn: txt('help.common.pauseBtn'), exitBtn: txt('help.common.exitBtn'),
    hintBtn: txt('help.common.hintBtn'), focusBtn: txt('help.common.focusBtn'), btnSettings: txt('help.common.btnSettings'),
    hintsWhen: txt('help.common.hintsWhen'), widePanel: txt('help.common.widePanel'),
  });
  const S = (n) => `<b class="help-n">${n}</b>`;

  // ------------------------------------------------------------ riichi

  function riichiRules() {
    const R = d.RULES;
    const umaTable = rows(R.uma.map((u, i) => [txt(`common.place${i + 1}`), `<b class="${u > 0 ? 'pos' : 'neg'}">${u > 0 ? '+' : '−'}${Math.abs(u)}</b>`]), [txt('help.riichi.place'), txt('help.riichi.bonus')]);
    return [
      sec('help.riichi.overview'), sec('help.riichi.goal'), sec('help.riichi.tiles'), sec('help.riichi.winning'), sec('help.riichi.calling'),
      sec('help.riichi.riichi'), sec('help.riichi.dora'), sec('help.riichi.furiten'), sec('help.riichi.scoring'),
      sec('help.riichi.rounds', { start: S(fmt(R.startPoints)), target: S(fmt(R.returnPoints)) }),
      sec('help.riichi.results', { returnPoints: fmt(R.returnPoints), oka: S(R.oka), umaTable }),
      sec('help.riichi.rare'), coinsHtml(), botsHtml(d.PERSONAS, 'blurb'),
    ].join('\n');
  }

  function riichiYaku() {
    const valueTag = (v, cls = '') => `<b class="help-han ${cls}">${typeof v === 'number' ? txt('yaku.han', { han: v }) : v === 'Double' ? txt('help.riichi.doubleYakuman') : yakuName(v)}</b>`;
    const noCalls = `<b class="help-closed">${txt('help.riichi.noCalls')}</b>`;
    let html = `<p>${txt('help.riichi.yakuIntro')}</p>
    <div class="help-key"><span>${txt('help.riichi.key.closed', { tag: valueTag(2) })}</span><span>${txt('help.riichi.key.open', { tag: valueTag(1, 'open') })}</span><span>${txt('help.riichi.key.needsClosed', { tag: noCalls })}</span></div>`;
    for (const g of YAKU_GROUPS) {
      html += `<h3>${g.title}</h3>`;
      if (g.note) html += `<p>${g.note}</p>`;
      html += '<ul class="help-yaku">';
      for (const y of g.list) {
        const tags = [valueTag(y.han)];
        if (y.open === null) tags.push(noCalls);
        else if (y.open !== y.han) tags.push(valueTag(y.open, 'open'));
        html += `<li><div class="hy-head"><b>${y.name}</b><span>${tags.join('')}</span></div><p>${y.desc}</p>${y.ex ? T(y.ex, y.win) : ''}</li>`;
      }
      html += '</ul>';
    }
    return html;
  }

  const riichiInterface = () => ['buttons', 'turn', 'hints', 'focus', 'values'].map((k) => sec(`help.riichi.${k}`)).join('\n');

  // ------------------------------------------------------------ American

  function amRules() {
    const A = d.AM_RULES;
    return [
      sec('help.am.overview'), sec('help.am.goal'), sec('help.am.tiles'), sec('help.am.charleston'), sec('help.am.play'),
      sec('help.am.paying', { east: A.hands.east, south: A.hands.south, pointsPer: A.pointsPer }),
      coinsHtml(), botsHtml(d.AM_PERSONAS, 'amBlurb'),
    ].join('\n');
  }

  const amHands = () => [sec('help.am.handsIntro', { card: d.cardById(d.settings.amCard).name }), sec('help.am.reading'), sec('help.am.sections')].join('\n');
  const amInterface = () => ['buttons', 'turn', 'hints', 'focus'].map((k) => sec(`help.am.${k}`)).join('\n');

  // ------------------------------------------------------------ Hong Kong

  function cnRules() {
    const C = d.CN_RULES;
    const baseTable = rows(C.base.map((b, f) => [f, b]).filter(([f]) => f >= C.minFaan).map(([f, b]) => [txt('results.cn.faan', { n: f }), fmt(b)]), [txt('help.hk.faanCol'), txt('help.hk.baseCol')]);
    const v = { min: C.minFaan, minBold: S(C.minFaan), max: C.maxFaan };
    return [
      sec('help.hk.overview', v), sec('help.hk.goal', v), sec('help.hk.tiles'), sec('help.hk.flowers'), sec('help.hk.calling'),
      sec('help.hk.paying', { ...v, baseTable }), sec('help.hk.rounds', { pointsPer: C.pointsPer }), sec('help.hk.differs'),
      coinsHtml(), botsHtml(d.CN_PERSONAS, 'cnBlurb'),
    ].join('\n');
  }

  function cnFaan() {
    const tag = (f) => `<b class="help-han">${f === 'limit' ? txt('results.cn.limit') : txt('results.cn.faan', { n: f })}</b>`;
    let html = `<p>${txt('help.hk.faanIntro', { min: d.CN_RULES.minFaan })}</p>`;
    for (const g of d.FAAN_GROUPS) {
      html += `<h3>${g.title}</h3>`;
      if (g.note) html += `<p>${g.note}</p>`;
      html += '<ul class="help-yaku">';
      for (const y of g.list) {
        const [name, cn, f] = d.FAAN_ITEMS[y.key];
        const ex = y.ex ? T(y.ex + (y.show ? ` ${y.show}` : ''), y.win) : '';
        html += `<li><div class="hy-head"><b>${name} <span class="help-cn">${cn}</span></b><span>${tag(f)}</span></div><p>${y.desc}</p>${ex}</li>`;
      }
      html += '</ul>';
    }
    return html;
  }

  const cnInterface = () => ['buttons', 'turn', 'table'].map((k) => sec(`help.hk.${k}`, { min: d.CN_RULES.minFaan })).join('\n');

  // ------------------------------------------------------------ shared

  const EXIT_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h5v16h-5"/><path d="M15 12H4"/><path d="M8 8l-4 4 4 4"/></svg>';
  const HINT_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/></svg>';

  function coinsHtml() {
    const L = d.W.LOAN;
    return sec('help.common.coins', { start: fmt(d.W.START_COINS), loan: fmt(L.amount), payBack: fmt(Math.round(L.amount * (1 + L.interest))) });
  }
  const botsHtml = (list, key) => `<h3>${txt('help.common.bots')}</h3>${rows(list.map((p) => [`<span class="help-av">${p.emoji}</span>`, `<b>${p.name}</b><small>${p[key]}</small>`]))}`;

  const TABS = {
    riichi: [['rules', txt('help.tab.rules'), riichiRules], ['yaku', txt('help.tab.yaku'), riichiYaku], ['ui', txt('help.tab.ui'), riichiInterface]],
    american: [['rules', txt('help.tab.rules'), amRules], ['yaku', txt('help.tab.hands'), amHands], ['ui', txt('help.tab.ui'), amInterface]],
    chinese: [['rules', txt('help.tab.rules'), cnRules], ['yaku', txt('help.tab.faan'), cnFaan], ['ui', txt('help.tab.ui'), cnInterface]],
  };
  const MODES = [['chinese', txt('common.chinese')], ['riichi', txt('common.riichi')], ['american', txt('common.american')]];

  // The panel shows one game type at a time. It opens on the game type in play (or picked on
  // the menu), and the game-type row at the top switches between all three without changing
  // what the menu has picked. The row under it switches between that game type's sections.
  function open(tab = lastTab, start = d.mode()) {
    let mode = TABS[start] ? start : 'chinese';
    const release = d.pauseFor();
    return d.openSheet((card, done) => {
      card.classList.add('help-card');
      const close = () => { card.classList.remove('help-card'); if (release) release(); done(); };
      const head = d.sheetHead(card, txt('help.title'), { close });
      const modes = el('div', 'seg help-modes');
      modes.setAttribute('role', 'tablist');
      modes.setAttribute('aria-label', txt('help.modesAria'));
      const tabs = el('div', 'seg help-tabs');
      tabs.setAttribute('role', 'tablist');
      const body = el('div', 'help-body');
      const show = (k) => {
        const [key, , build] = TABS[mode].find((x) => x[0] === k) || TABS[mode][0];
        lastTab = key;
        for (const b of tabs.children) { b.classList.toggle('on', b.dataset.k === key); b.setAttribute('aria-selected', b.dataset.k === key); }
        body.innerHTML = build();
        tilesIn(body);
        card.scrollTop = 0;
      };
      // the section names differ by game type (Yaku, Hands, Faan), so the row is rebuilt
      const pick = (m) => {
        mode = m;
        for (const b of modes.children) { b.classList.toggle('on', b.dataset.v === m); b.setAttribute('aria-selected', b.dataset.v === m); }
        tabs.innerHTML = '';
        for (const [k, label] of TABS[mode]) {
          const b = el('button', '', label);
          b.dataset.k = k;
          b.setAttribute('role', 'tab');
          b.onclick = () => show(k);
          tabs.appendChild(b);
        }
        show(lastTab);
      };
      for (const [m, label] of MODES) {
        const b = el('button');
        b.dataset.v = m;
        b.setAttribute('role', 'tab');
        const flag = d.flag && d.flag(m);
        if (flag) b.appendChild(flag);
        b.appendChild(document.createTextNode(label));
        b.onclick = () => pick(m);
        modes.appendChild(b);
      }
      head.appendChild(modes);
      head.appendChild(tabs);
      card.appendChild(body);
      lastTab = tab;
      pick(mode);
    });
  }

  return { open };
}
