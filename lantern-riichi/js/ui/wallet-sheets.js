// Your profile (name, icon, colour), the bank and the Customize shop.

import * as W from '../wallet.js';
import { btn, coins, el } from './dom.js';
import { applyLooks } from './looks.js';
import { renderMenu } from './menu.js';
import { ask, openSheet, sheetHead } from './sheets.js';
import { saveSettings, saveWallet, settings, wallet } from './state.js';
import { tileEl } from './tile-els.js';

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
    sheetHead(card, first ? 'Welcome!' : 'Your profile', first ? {} : { close: () => { done(); renderMenu(); } });
    if (first) card.appendChild(el('p', 'sub', 'What should we call you? Pick a name and an icon. You can change them any time by tapping your icon on the menu.'));
    const top = el('div', 'profile-top');
    const prev = el('span', 'av');
    top.appendChild(prev);
    const lab = el('label', '', 'Name');
    const input = el('input');
    Object.assign(input, { type: 'text', maxLength: 16, value: name, placeholder: 'Your name', autocomplete: 'nickname', enterKeyHint: 'done' });
    lab.appendChild(input);
    top.appendChild(lab);
    card.appendChild(top);
    card.appendChild(el('h3', 'shop-h', 'Icon'));
    const grid = el('div', 'icon-grid');
    card.appendChild(grid);
    card.appendChild(el('h3', 'shop-h', 'Background'));
    const sw = el('div', 'swatches');
    card.appendChild(sw);
    const locked = W.COSMETICS.filter((c) => c.kind === 'avatar' && !W.owns(wallet, c.id)).length;
    if (locked) card.appendChild(el('p', 'profile-more', `${locked} more icon${locked === 1 ? '' : 's'} in Customize.`));
    const btns = el('div', 'sheet-btns');
    const ok = btn(first ? 'Let’s play' : 'Save', '', save);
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
      sw.innerHTML = '';
      for (const col of AV_COLORS) {
        const b = el('button', (color || c.color) === col ? 'on' : '');
        b.style.setProperty('--c', col);
        b.setAttribute('aria-label', `Background ${col}`);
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
      sheetHead(card, 'The bank', { close: () => { done(); renderMenu(); } });
			card.appendChild(el('p', 'sub', `The bank can grant you loans for ${coins(W.LOAN.amount)} each, but you'll have to pay them back with ${Math.round(W.LOAN.interest * 100)}% interest.`));
			card.appendChild(el('p', 'sub', `You can have up to four loans at a time (up to ${coins(W.LOAN.maxBorrow)}). While you have a loan, half of all your winnings will go to the bank until it's paid off.`))
      const grid = el('div', 'stat-grid');
      grid.appendChild(el('div', 'stat', `<b>${coins(wallet.coins)}</b><small>coins</small>`));
      grid.appendChild(el('div', 'stat', `<b class="${wallet.debt ? 'neg' : ''}">${coins(wallet.debt)}</b><small>owed</small>`));
      grid.appendChild(el('div', 'stat', `<b>${coins(W.LOAN.maxBorrow - W.onLoan(wallet))}</b><small>left to borrow</small>`));
      card.appendChild(grid);
      const btns = el('div', 'sheet-btns');
      const next = W.nextLoan(wallet);
      const b1 = btn(`Borrow ${coins(next || W.LOAN.amount)}`, '', () => { W.borrow(wallet); saveWallet(); draw(); });
      b1.disabled = !next;
      if (b1.disabled) b1.style.opacity = 0.5;
      btns.appendChild(b1);
      const amt = Math.min(wallet.debt, wallet.coins);
      const b2 = btn(amt ? `Repay ${coins(amt)}` : 'Repay', 'ghost', () => { W.repay(wallet, amt); saveWallet(); draw(); });
      b2.disabled = !amt;
      if (!amt) b2.style.opacity = 0.5;
      btns.appendChild(b2);
      card.appendChild(btns);
      card.appendChild(el('h3', 'shop-h', ''));
      const bk = el('div', 'bankrupt');
      bk.appendChild(btn('Declare bankruptcy', 'danger', async () => {
        const lost = wallet.owned.filter((id) => W.cosmeticById(id)?.price > 0).length;
        const ok = await ask({
          title: 'Go bankrupt?',
          body: `Your debt of ${coins(wallet.debt)} will be cleared, and you will start over with ${coins(W.START_COINS)}. <b>You will lose ${lost ? `all ${lost} cosmetic${lost === 1 ? '' : 's'} you have bought` : 'any cosmetics you have bought'}</b>. This can’t be undone.`,
          ok: 'Go bankrupt',
          danger: true,
        });
        if (!ok) return;
        W.goBankrupt(wallet);
        saveWallet();
        applyLooks();
        draw();
			}));
			bk.appendChild(el('p', 'sub', `Going bankrupt will wipe your debt. You will start over with ${coins(W.START_COINS)}, <b>but the bank will take every cosmetic you have bought</b>.`));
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
      sheetHead(card, 'Customize', { close: () => { done(); renderMenu(); } });
      card.appendChild(el('p', 'sub', `You can spend your ${coins(wallet.coins)} here to buy cosmetics. Select any owned cosmetic to equip it.`));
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
          b.appendChild(el('span', 'fl', short ? 'Too expensive!' : c.flavor));
          b.appendChild(el('span', 'pr', on ? 'In use' : owned ? 'Owned' : coins(c.price)));
          b.onclick = () => {
            if (owned) W.equip(wallet, c.id);
            else if (wallet.coins >= c.price) {
              ask({ title: `Buy ${c.name}?`, body: `It costs ${coins(c.price)}. You have ${coins(wallet.coins)}.`, ok: 'Buy' }).then((yes) => {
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
