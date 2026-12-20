// Your profile (name, icon, colour), the bank and the Customize shop.

import * as W from '../wallet.js';
import { btn, coins, el } from './dom.js';
import { applyLooks } from './looks.js';
import { renderMenu } from './menu.js';
import { ask, openSheet, sheetHead } from './sheets.js';
import { saveSettings, saveWallet, settings, wallet } from './state.js';
import { tileEl } from './tile-els.js';
import { txt } from '../text.js';

const AV_COLORS = ['#5d7f74', '#3f8f6b', '#4a6fa5', '#2f8a8a', '#7a6bb0', '#a85d7a', '#c4553a', '#d9822b', '#c98b3f', '#8a6a4a', '#56606a', '#b23a48'];

// Your name, icon and its background. The first time (no name yet) it is a welcome that
// can't be closed without a name.
export function profileSheet() {
  const first = !settings.playerName;
  let name = settings.playerName || '';
  let icon = wallet.equipped.avatar;
  let color = settings.avatarColor || null;
  return openSheet((card, done) => {
    const save = () => {
      name = name.trim().slice(0, 16);
      if (!name) return;
      settings.playerName = name;
      settings.avatarColor = color;
      W.equip(wallet, icon);
      saveSettings();
      saveWallet();
      done();
      renderMenu();
    };
    sheetHead(card, first ? txt('profile.welcome') : txt('profile.title'), first ? {} : { close: () => { done(); renderMenu(); } });
    if (first) card.appendChild(el('p', 'sub', txt('profile.intro')));
    const top = el('div', 'profile-top');
    const prev = el('span', 'av');
    top.appendChild(prev);
    const lab = el('label', '', txt('profile.name'));
    const input = el('input');
    Object.assign(input, { type: 'text', maxLength: 16, value: name, placeholder: txt('profile.namePlaceholder'), autocomplete: 'nickname', enterKeyHint: 'done' });
    lab.appendChild(input);
    top.appendChild(lab);
    card.appendChild(top);
    card.appendChild(el('h3', 'shop-h', txt('profile.icon')));
    const grid = el('div', 'icon-grid');
    card.appendChild(grid);
    card.appendChild(el('h3', 'shop-h', txt('profile.background')));
    const sw = el('div', 'swatches');
    card.appendChild(sw);
    const btns = el('div', 'sheet-btns');
    const ok = btn(first ? txt('profile.letsPlay') : txt('profile.save'), '', save);
    btns.appendChild(ok);
    card.appendChild(btns);
    const draw = () => {
      const c = W.cosmeticById(icon) || W.cosmeticById('av-smile');
      prev.textContent = c.emoji;
      prev.style.setProperty('--c', color || c.color);
      grid.innerHTML = '';
      for (const a of W.COSMETICS.filter((x) => x.kind === 'avatar' && W.owns(wallet, x.id))) {
        const b = el('button', a.id === icon ? 'on' : '', a.emoji);
        b.setAttribute('aria-label', a.name);
        b.onclick = () => { icon = a.id; draw(); };
        grid.appendChild(b);
      }
      // the icons you don't own yet sit after yours, greyed out with their price, to show what
      // Customize has
      for (const a of W.COSMETICS.filter((x) => x.kind === 'avatar' && !W.owns(wallet, x.id))) {
        const b = el('button', 'locked', `${a.emoji}<small>${coins(a.price)}</small>`);
        b.disabled = true;
        b.setAttribute('aria-label', txt('profile.lockedAria', { name: a.name, price: coins(a.price) }));
        grid.appendChild(b);
      }
      sw.innerHTML = '';
      for (const col of AV_COLORS) {
        const b = el('button', (color || c.color) === col ? 'on' : '');
        b.style.setProperty('--c', col);
        b.setAttribute('aria-label', txt('profile.colorAria', { color: col }));
        b.onclick = () => { color = col; draw(); };
        sw.appendChild(b);
      }
      ok.disabled = !name.trim();
      ok.style.opacity = ok.disabled ? 0.5 : 1;
    };
    input.oninput = () => { name = input.value; draw(); };
    input.onkeydown = (e) => { if (e.key === 'Enter') save(); };
    draw();
    if (first) setTimeout(() => input.focus(), 300);
  });
}

export function bankSheet() {
  return openSheet((card, done) => {
    const draw = () => {
      card.innerHTML = '';
      sheetHead(card, txt('bank.title'), { close: () => { done(); renderMenu(); } });
			card.appendChild(el('p', 'sub', txt('bank.intro', { loan: coins(W.LOAN.amount), interest: Math.round(W.LOAN.interest * 100) })));
			card.appendChild(el('p', 'sub', txt('bank.limits', { max: coins(W.LOAN.maxBorrow) })))
      const grid = el('div', 'stat-grid');
      grid.appendChild(el('div', 'stat', `<b>${coins(wallet.coins)}</b><small>${txt('bank.coins')}</small>`));
      grid.appendChild(el('div', 'stat', `<b class="${wallet.debt ? 'neg' : ''}">${coins(wallet.debt)}</b><small>${txt('bank.owed')}</small>`));
      grid.appendChild(el('div', 'stat', `<b>${coins(W.LOAN.maxBorrow - W.onLoan(wallet))}</b><small>${txt('bank.left')}</small>`));
      card.appendChild(grid);
      const btns = el('div', 'sheet-btns');
      const next = W.nextLoan(wallet);
      const b1 = btn(txt('bank.borrow', { coins: coins(next || W.LOAN.amount) }), '', () => { W.borrow(wallet); saveWallet(); draw(); });
      b1.disabled = !next;
      if (b1.disabled) b1.style.opacity = 0.5;
      btns.appendChild(b1);
      const amt = Math.min(wallet.debt, wallet.coins);
      const b2 = btn(amt ? txt('bank.repayAmount', { coins: coins(amt) }) : txt('bank.repay'), 'ghost', () => { W.repay(wallet, amt); saveWallet(); draw(); });
      b2.disabled = !amt;
      if (!amt) b2.style.opacity = 0.5;
      btns.appendChild(b2);
      card.appendChild(btns);
      card.appendChild(el('h3', 'shop-h', ''));
      const bk = el('div', 'bankrupt');
      bk.appendChild(btn(txt('bank.bankrupt'), 'danger', async () => {
        const lost = wallet.owned.filter((id) => W.cosmeticById(id)?.price > 0).length;
        const ok = await ask({
          title: txt('bank.bankruptTitle'),
          body: txt('bank.bankruptBody', { debt: coins(wallet.debt), start: coins(W.START_COINS), lose: lost ? txt('bank.loseSome', { n: lost }) : txt('bank.loseAny') }),
          ok: txt('bank.bankruptOk'),
          danger: true,
        });
        if (!ok) return;
        W.goBankrupt(wallet);
        saveWallet();
        applyLooks();
        draw();
			}));
			bk.appendChild(el('p', 'sub', txt('bank.bankruptNote', { start: coins(W.START_COINS) })));
      card.appendChild(bk);
    };
    draw();
  });
}

export function shopSheet() {
  return openSheet((card, done) => {
    const draw = () => {
      const scroll = card.scrollTop;
      card.innerHTML = '';
      sheetHead(card, txt('menu.customize'), { close: () => { done(); renderMenu(); } });
      card.appendChild(el('p', 'sub', txt('shop.intro', { coins: coins(wallet.coins) })));
      for (const [kind, label] of W.KINDS) {
        card.appendChild(el('h3', 'shop-h', label));
        const grid = el('div', 'shop-grid');
        for (const c of W.COSMETICS.filter((x) => x.kind === kind)) {
          const owned = W.owns(wallet, c.id);
          const on = wallet.equipped[kind] === c.id;
          const short = !owned && wallet.coins < c.price;
          const b = el('button', 'shop-item' + (owned ? '' : ' locked') + (on ? ' on' : '') + (short ? ' short' : ''));
          b.appendChild(previewEl(c));
          b.appendChild(el('span', 'nm', c.name));
          b.appendChild(el('span', 'fl', short ? txt('shop.tooExpensive') : c.flavor));
          b.appendChild(el('span', 'pr', on ? txt('shop.inUse') : owned ? txt('shop.owned') : coins(c.price)));
          b.onclick = () => {
            if (owned) W.equip(wallet, c.id);
            else if (wallet.coins >= c.price) {
              ask({ title: txt('shop.buyTitle', { name: c.name }), body: txt('shop.buyBody', { price: coins(c.price), coins: coins(wallet.coins) }), ok: txt('shop.buy') }).then((yes) => {
                if (!yes) return;
                W.buy(wallet, c.id);
                saveWallet();
                applyLooks();
                draw();
              });
              return;
            } else return;
            saveWallet();
            applyLooks();
            draw();
          };
          grid.appendChild(b);
        }
        card.appendChild(grid);
      }
      card.scrollTop = scroll;
    };
    draw();
  });
}

function previewEl(c) {
  const box = el('span', 'pv');
  if (c.kind === 'avatar') {
    const a = el('span', 'av', c.emoji);
    a.style.setProperty('--c', c.color);
    box.appendChild(a);
    return box;
  }
  if (c.kind === 'felt') {
    box.classList.add('felt');
    box.style.background = `radial-gradient(circle at 50% 40%, ${c.vars['--felt']}, ${c.vars['--felt-2']})`;
    return box;
  }
  const t = c.kind === 'back' ? tileEl(null, { back: true }) : tileEl(32 * 4 + 1);
  for (const [k, v] of Object.entries(c.vars)) t.style.setProperty(k, v);
  box.appendChild(t);
  return box;
}
