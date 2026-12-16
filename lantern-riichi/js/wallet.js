// The economy: a coin wallet kept in localStorage, table stakes, bank loans and cosmetics.
// No DOM here, so the rules can be tested under Node. Names and descriptions are in text/wallet.md.

import { txt } from './text.js';

export const START_COINS = 10000;

// Payout = buy-in + final points × rate, never below zero. Final points sum to zero
// across the table, so on average the bots neither gain nor lose.
export const STAKES = [
  { id: 'free', name: txt('wallet.stake.free'), short: txt('wallet.stake.free.short'), buyIn: 0, rate: 0 },
  { id: 'low', name: txt('wallet.stake.low'), short: txt('wallet.stake.low.short'), buyIn: 500, rate: 10 },
  { id: 'mid', name: txt('wallet.stake.mid'), short: txt('wallet.stake.mid.short'), buyIn: 2000, rate: 40 },
  { id: 'high', name: txt('wallet.stake.high'), short: txt('wallet.stake.high.short'), buyIn: 8000, rate: 160 },
];
export const stakeById = (id) => STAKES.find((s) => s.id === id) || STAKES[1];

// You can have up to maxBorrow coins on loan at once (what you owe, less the interest).
export const LOAN = { amount: 5000, interest: 0.1, maxBorrow: 20000, autoRepay: 0.5 };

// Cosmetics. `vars` are CSS custom properties set on the page; avatars change your emoji.
// `flavor` is the line shown under each one in Customize.
export const COSMETICS = [
  { id: 'back-ember', kind: 'back', name: txt('wallet.back-ember'), flavor: txt('wallet.back-ember.flavor'), price: 0, vars: { '--back': '#b8432e', '--back-2': '#8f2f1f' } },
  { id: 'back-jade', kind: 'back', name: txt('wallet.back-jade'), flavor: txt('wallet.back-jade.flavor'), price: 1500, vars: { '--back': '#2f8a6d', '--back-2': '#1c5c48' } },
  { id: 'back-indigo', kind: 'back', name: txt('wallet.back-indigo'), flavor: txt('wallet.back-indigo.flavor'), price: 1500, vars: { '--back': '#3d4f9a', '--back-2': '#273370' } },
  { id: 'back-plum', kind: 'back', name: txt('wallet.back-plum'), flavor: txt('wallet.back-plum.flavor'), price: 3000, vars: { '--back': '#7d3c7a', '--back-2': '#552553' } },
  { id: 'back-gold', kind: 'back', name: txt('wallet.back-gold'), flavor: txt('wallet.back-gold.flavor'), price: 12000, vars: { '--back': '#d9a63a', '--back-2': '#9c6d16' } },
  { id: 'felt-pine', kind: 'felt', name: txt('wallet.felt-pine'), flavor: txt('wallet.felt-pine.flavor'), price: 0, vars: { '--felt': '#1d3a33', '--felt-2': '#17302a' } },
  { id: 'felt-wine', kind: 'felt', name: txt('wallet.felt-wine'), flavor: txt('wallet.felt-wine.flavor'), price: 2500, vars: { '--felt': '#4a1f29', '--felt-2': '#33141c' } },
  { id: 'felt-sea', kind: 'felt', name: txt('wallet.felt-sea'), flavor: txt('wallet.felt-sea.flavor'), price: 2500, vars: { '--felt': '#1b3150', '--felt-2': '#132338' } },
  { id: 'felt-ink', kind: 'felt', name: txt('wallet.felt-ink'), flavor: txt('wallet.felt-ink.flavor'), price: 4000, vars: { '--felt': '#2a2a2e', '--felt-2': '#1b1b1f' } },
  { id: 'felt-lantern', kind: 'felt', name: txt('wallet.felt-lantern'), flavor: txt('wallet.felt-lantern.flavor'), price: 15000, vars: { '--felt': '#5a3a17', '--felt-2': '#3a250e' } },
  { id: 'face-ivory', kind: 'face', name: txt('wallet.face-ivory'), flavor: txt('wallet.face-ivory.flavor'), price: 0, vars: { '--tile': '#f8f2e3', '--tile-edge': '#d6c8a8' } },
  { id: 'face-bamboo', kind: 'face', name: txt('wallet.face-bamboo'), flavor: txt('wallet.face-bamboo.flavor'), price: 3500, vars: { '--tile': '#f3e7c2', '--tile-edge': '#b8984f' } },
  { id: 'face-frost', kind: 'face', name: txt('wallet.face-frost'), flavor: txt('wallet.face-frost.flavor'), price: 3500, vars: { '--tile': '#eef4f7', '--tile-edge': '#a9c0cc' } },
  { id: 'face-rose', kind: 'face', name: txt('wallet.face-rose'), flavor: txt('wallet.face-rose.flavor'), price: 9000, vars: { '--tile': '#f9e8e6', '--tile-edge': '#d4a6a0' } },
  { id: 'av-smile', kind: 'avatar', name: txt('wallet.av-smile'), flavor: txt('wallet.av-smile.flavor'), price: 0, emoji: '🙂', color: '#5d7f74' },
  // free faces, for the profile; anything priced 0 counts as owned
  { id: 'av-grin', kind: 'avatar', name: txt('wallet.av-grin'), flavor: txt('wallet.av-grin.flavor'), price: 0, emoji: '😄', color: '#c98b3f' },
  { id: 'av-cool', kind: 'avatar', name: txt('wallet.av-cool'), flavor: txt('wallet.av-cool.flavor'), price: 0, emoji: '😎', color: '#4a6fa5' },
  { id: 'av-nerd', kind: 'avatar', name: txt('wallet.av-nerd'), flavor: txt('wallet.av-nerd.flavor'), price: 0, emoji: '🤓', color: '#7a6bb0' },
  { id: 'av-party', kind: 'avatar', name: txt('wallet.av-party'), flavor: txt('wallet.av-party.flavor'), price: 0, emoji: '🥳', color: '#a85d7a' },
  { id: 'av-angel', kind: 'avatar', name: txt('wallet.av-angel'), flavor: txt('wallet.av-angel.flavor'), price: 0, emoji: '😇', color: '#6f8fa6' },
  { id: 'av-cowboy', kind: 'avatar', name: txt('wallet.av-cowboy'), flavor: txt('wallet.av-cowboy.flavor'), price: 0, emoji: '🤠', color: '#8a6a4a' },
  { id: 'av-think', kind: 'avatar', name: txt('wallet.av-think'), flavor: txt('wallet.av-think.flavor'), price: 0, emoji: '🤔', color: '#3f8f6b' },
  { id: 'av-smirk', kind: 'avatar', name: txt('wallet.av-smirk'), flavor: txt('wallet.av-smirk.flavor'), price: 0, emoji: '😏', color: '#c4553a' },
  { id: 'av-sleepy', kind: 'avatar', name: txt('wallet.av-sleepy'), flavor: txt('wallet.av-sleepy.flavor'), price: 0, emoji: '😴', color: '#56606a' },
  { id: 'av-cat', kind: 'avatar', name: txt('wallet.av-cat'), flavor: txt('wallet.av-cat.flavor'), price: 1000, emoji: '🐱', color: '#c98b3f' },
  { id: 'av-frog', kind: 'avatar', name: txt('wallet.av-frog'), flavor: txt('wallet.av-frog.flavor'), price: 1000, emoji: '🐸', color: '#4f8f3a' },
  { id: 'av-panda', kind: 'avatar', name: txt('wallet.av-panda'), flavor: txt('wallet.av-panda.flavor'), price: 2500, emoji: '🐼', color: '#56606a' },
  { id: 'av-tiger', kind: 'avatar', name: txt('wallet.av-tiger'), flavor: txt('wallet.av-tiger.flavor'), price: 5000, emoji: '🐯', color: '#d07a26' },
  { id: 'av-dragon', kind: 'avatar', name: txt('wallet.av-dragon'), flavor: txt('wallet.av-dragon.flavor'), price: 20000, emoji: '🐲', color: '#2e8a5c' },
];
export const KINDS = ['back', 'felt', 'face', 'avatar'].map((k) => [k, txt(`wallet.kind.${k}`)]);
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

// Endless games (length 'endless'): you bring any amount of coins, at least ENDLESS_MIN_POINTS
// points' worth, and play at the table's rate per point until you cash out or run out. Cashing
// out pays your points back at the same rate (rounded down).
export const ENDLESS_MIN_POINTS = 10;
export const endlessMin = (stake) => stake.rate * ENDLESS_MIN_POINTS;
export const canEndless = (w, stake) => stake.rate > 0 && w.coins >= endlessMin(stake);
// Bring is kept to whole points: a multiple of the rate, between the minimum and your coins.
export function clampBring(w, stake, amount) {
  const max = Math.floor(w.coins / stake.rate) * stake.rate;
  const n = Math.floor((+amount || 0) / stake.rate) * stake.rate;
  return Math.max(endlessMin(stake), Math.min(max, n));
}
export function payIn(w, amount) {
  if (!(amount > 0) || w.coins < amount) return false;
  w.coins -= amount;
  return true;
}
// Every seat starts an endless game with the points the player brought (perPoint table points
// each). Only the player's coins are at stake: the bots' stacks are just their starting points.
export const endlessStartScores = (stake, brought, perPoint) => Array(4).fill((brought / stake.rate) * perPoint);
export const cashOutValue = (stake, points) => Math.max(0, Math.floor(points * stake.rate));
export function settleEndless(w, stake, brought, points) {
  return credit(w, { ...stake, buyIn: brought }, cashOutValue(stake, points), { endless: true });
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
