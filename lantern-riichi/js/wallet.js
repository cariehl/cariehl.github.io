// The economy: a coin wallet kept in localStorage, table stakes, bank loans and cosmetics.
// No DOM here, so the rules can be tested under Node.

export const START_COINS = 10000;

// Payout = buy-in + final points × rate, never below zero. Final points sum to zero
// across the table, so on average the bots neither gain nor lose.
export const STAKES = [
  { id: 'free', name: 'Friendly', buyIn: 0, rate: 0, blurb: 'No coins at stake' },
  { id: 'low', name: 'Low stakes', buyIn: 500, rate: 10, blurb: '500 buy-in · 10 per point' },
  { id: 'mid', name: 'Mid stakes', buyIn: 2000, rate: 40, blurb: '2,000 buy-in · 40 per point' },
  { id: 'high', name: 'High stakes', buyIn: 8000, rate: 160, blurb: '8,000 buy-in · 160 per point' },
];
export const stakeById = (id) => STAKES.find((s) => s.id === id) || STAKES[1];

// You can have up to maxBorrow coins on loan at once (what you owe, less the interest).
export const LOAN = { amount: 5000, interest: 0.1, maxBorrow: 20000, autoRepay: 0.5 };

// Cosmetics. `vars` are CSS custom properties set on the page; avatars change your emoji.
export const COSMETICS = [
  { id: 'back-ember', kind: 'back', name: 'Ember backs', price: 0, vars: { '--back': '#b8432e', '--back-2': '#8f2f1f' } },
  { id: 'back-jade', kind: 'back', name: 'Jade backs', price: 1500, vars: { '--back': '#2f8a6d', '--back-2': '#1c5c48' } },
  { id: 'back-indigo', kind: 'back', name: 'Indigo backs', price: 1500, vars: { '--back': '#3d4f9a', '--back-2': '#273370' } },
  { id: 'back-plum', kind: 'back', name: 'Plum backs', price: 3000, vars: { '--back': '#7d3c7a', '--back-2': '#552553' } },
  { id: 'back-gold', kind: 'back', name: 'Gilded backs', price: 12000, vars: { '--back': '#d9a63a', '--back-2': '#9c6d16' } },
  { id: 'felt-pine', kind: 'felt', name: 'Pine felt', price: 0, vars: { '--felt': '#1d3a33', '--felt-2': '#17302a' } },
  { id: 'felt-wine', kind: 'felt', name: 'Wine felt', price: 2500, vars: { '--felt': '#4a1f29', '--felt-2': '#33141c' } },
  { id: 'felt-sea', kind: 'felt', name: 'Night sea felt', price: 2500, vars: { '--felt': '#1b3150', '--felt-2': '#132338' } },
  { id: 'felt-ink', kind: 'felt', name: 'Ink felt', price: 4000, vars: { '--felt': '#2a2a2e', '--felt-2': '#1b1b1f' } },
  { id: 'felt-lantern', kind: 'felt', name: 'Lantern glow felt', price: 15000, vars: { '--felt': '#5a3a17', '--felt-2': '#3a250e' } },
  { id: 'face-ivory', kind: 'face', name: 'Ivory faces', price: 0, vars: { '--tile': '#f8f2e3', '--tile-edge': '#d6c8a8' } },
  { id: 'face-bamboo', kind: 'face', name: 'Bamboo faces', price: 3500, vars: { '--tile': '#f3e7c2', '--tile-edge': '#b8984f' } },
  { id: 'face-frost', kind: 'face', name: 'Frost faces', price: 3500, vars: { '--tile': '#eef4f7', '--tile-edge': '#a9c0cc' } },
  { id: 'face-rose', kind: 'face', name: 'Rose quartz faces', price: 9000, vars: { '--tile': '#f9e8e6', '--tile-edge': '#d4a6a0' } },
  { id: 'av-smile', kind: 'avatar', name: 'Smile', price: 0, emoji: '🙂', color: '#5d7f74' },
  // free faces, for the profile; anything priced 0 counts as owned
  { id: 'av-grin', kind: 'avatar', name: 'Grin', price: 0, emoji: '😄', color: '#c98b3f' },
  { id: 'av-cool', kind: 'avatar', name: 'Cool', price: 0, emoji: '😎', color: '#4a6fa5' },
  { id: 'av-nerd', kind: 'avatar', name: 'Nerd', price: 0, emoji: '🤓', color: '#7a6bb0' },
  { id: 'av-party', kind: 'avatar', name: 'Party', price: 0, emoji: '🥳', color: '#a85d7a' },
  { id: 'av-angel', kind: 'avatar', name: 'Angel', price: 0, emoji: '😇', color: '#6f8fa6' },
  { id: 'av-cowboy', kind: 'avatar', name: 'Cowboy', price: 0, emoji: '🤠', color: '#8a6a4a' },
  { id: 'av-think', kind: 'avatar', name: 'Thinker', price: 0, emoji: '🤔', color: '#3f8f6b' },
  { id: 'av-smirk', kind: 'avatar', name: 'Smirk', price: 0, emoji: '😏', color: '#c4553a' },
  { id: 'av-sleepy', kind: 'avatar', name: 'Sleepy', price: 0, emoji: '😴', color: '#56606a' },
  { id: 'av-cat', kind: 'avatar', name: 'Cat', price: 1000, emoji: '🐱', color: '#c98b3f' },
  { id: 'av-frog', kind: 'avatar', name: 'Frog', price: 1000, emoji: '🐸', color: '#4f8f3a' },
  { id: 'av-panda', kind: 'avatar', name: 'Panda', price: 2500, emoji: '🐼', color: '#56606a' },
  { id: 'av-tiger', kind: 'avatar', name: 'Tiger', price: 5000, emoji: '🐯', color: '#d07a26' },
  { id: 'av-dragon', kind: 'avatar', name: 'Dragon', price: 20000, emoji: '🐲', color: '#2e8a5c' },
];
export const KINDS = [['back', 'Tile backs'], ['felt', 'Table felt'], ['face', 'Tile faces'], ['avatar', 'Your avatar']];
export const cosmeticById = (id) => COSMETICS.find((c) => c.id === id);

export function newWallet() {
  return {
    coins: START_COINS,
    debt: 0,
    loans: 0,
    bankruptcies: 0,
    owned: COSMETICS.filter((c) => c.price === 0).map((c) => c.id),
    equipped: { back: 'back-ember', felt: 'felt-pine', face: 'face-ivory', avatar: 'av-smile' },
    earned: 0, // net coins from games, for the history page
  };
}

export function canAfford(w, stake) {
  return w.coins >= stake.buyIn;
}

export function payBuyIn(w, stake) {
  if (!canAfford(w, stake)) return false;
  w.coins -= stake.buyIn;
  return true;
}

// Settle a finished game. Returns what happened, for the result sheet and history.
export function settleGame(w, stake, points) {
  return credit(w, stake, Math.max(0, Math.round(stake.buyIn + points * stake.rate)));
}

// Pay out, with half of any profit going to the bank while you owe it.
function credit(w, stake, payout, extra = {}) {
  const profit = payout - stake.buyIn;
  let repaid = 0;
  if (profit > 0 && w.debt > 0) repaid = Math.min(w.debt, Math.floor(profit * LOAN.autoRepay));
  w.coins += payout - repaid;
  w.debt -= repaid;
  w.earned += profit;
  return { stake: stake.id, buyIn: stake.buyIn, payout, profit, repaid, ...extra };
}

// Tournament games pay by place, so every 1st pays about the same. The four buy-ins are the
// prize pool, split the way tournament uma ranks the table (WRC and EMA: +15 / +5 / -5 / -15,
// i.e. +1, +1/3, -1/3 and -1 buy-ins net): 2, 4/3, 2/3 and 0 buy-ins. Players tied on score
// share their places' prizes, as tied players share uma. A big game adds a bonus on top, paid
// by the house: bonusRate x the table's per-point rate for each point above par (riichi: per
// 1,000 above 30,000; American: the final points), so a yakuman 1st pays more than a cheap one.
export const TOURNAMENT = { prizes: [2, 4 / 3, 2 / 3, 0], bonusRate: 0.5 };

// final: [{ seat, score }] for all four; margin: your points above par (see above).
export function tournamentPrize(stake, final, seat, margin) {
  const me = final.find((f) => f.seat === seat);
  const sorted = final.map((f) => f.score).sort((a, b) => b - a);
  const first = sorted.indexOf(me.score);
  const tied = sorted.filter((s) => s === me.score).length;
  let share = 0;
  for (let i = first; i < first + tied; i++) share += TOURNAMENT.prizes[i];
  const prize = Math.round((stake.buyIn * share) / tied);
  const bonus = Math.round(Math.max(0, margin) * stake.rate * TOURNAMENT.bonusRate);
  return { prize, bonus, place: first + 1, tied: tied > 1 };
}

// The prize for each place at this table, for the menu.
export const tournamentPrizes = (stake) => TOURNAMENT.prizes.map((p) => Math.round(stake.buyIn * p));

export function settleTournament(w, stake, final, seat, margin) {
  const { prize, bonus } = tournamentPrize(stake, final, seat, margin);
  return credit(w, stake, prize + bonus, { tournament: true, prize, bonus });
}

// Coins still on loan: the debt without its interest.
export const onLoan = (w) => Math.ceil(w.debt / (1 + LOAN.interest));
// The next loan: a full LOAN.amount, or whatever is left under the limit.
export const nextLoan = (w) => Math.max(0, Math.min(LOAN.amount, LOAN.maxBorrow - onLoan(w)));

export function canBorrow(w) {
  return nextLoan(w) > 0;
}

export function borrow(w) {
  const a = nextLoan(w);
  if (!a) return false;
  w.coins += a;
  w.debt += Math.round(a * (1 + LOAN.interest));
  w.loans++;
  return a;
}

export function repay(w, amount) {
  const a = Math.max(0, Math.min(amount, w.debt, w.coins));
  w.coins -= a;
  w.debt -= a;
  return a;
}

// Start over: starting coins and no debt, but every cosmetic bought is lost.
export function goBankrupt(w) {
  const fresh = newWallet();
  w.coins = fresh.coins;
  w.debt = 0;
  w.owned = fresh.owned;
  w.equipped = fresh.equipped;
  w.bankruptcies++;
}

export function isBroke(w) {
  const cheapest = Math.min(...STAKES.filter((s) => s.buyIn > 0).map((s) => s.buyIn));
  return w.coins < cheapest && !canBorrow(w);
}

export function buy(w, id) {
  const c = cosmeticById(id);
  if (!c || w.owned.includes(id) || w.coins < c.price) return false;
  w.coins -= c.price;
  w.owned.push(id);
  w.equipped[c.kind] = id;
  return true;
}

// Free things are always yours, even if your wallet predates them.
export const owns = (w, id) => w.owned.includes(id) || cosmeticById(id)?.price === 0;

export function equip(w, id) {
  const c = cosmeticById(id);
  if (!c || !owns(w, id)) return false;
  w.equipped[c.kind] = id;
  return true;
}
