import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isActive, siteNav } from './siteNav.js';

const paths = (items) => items.map((i) => `${i.label} ${i.path}`);

test('signed out: listings, developers and a free ID', () => {
  const nav = siteNav({ user: null, isAdmin: false });
  assert.deepEqual(paths(nav.main), ['Listings /listings', 'Developers /developers', 'Get Free ID /get-id']);
  assert.deepEqual([nav.selling, nav.account], [[], []]);
});

test('signed in: the swam, with selling and account apart', () => {
  const nav = siteNav({ user: { verusId: 'i' }, isAdmin: false });
  assert.deepEqual(paths(nav.main), ['SWAM /swam', 'Developers /developers']);
  assert.deepEqual(paths(nav.selling), ['Overview /selling', 'Services /services', 'Register /register', 'Jobs /jobs']);
  assert.deepEqual(paths(nav.account), ['Profile /profile', 'Contracts /contracts', 'API Access /api-access', 'Settings /settings']);
  assert.deepEqual(paths(siteNav({ user: {}, isAdmin: true }).account).at(-1), 'Admin /admin');
});

test('the swam entry stays lit on its own pages and on every browse page', () => {
  const [swam] = siteNav({ user: {}, isAdmin: false }).main;
  for (const p of ['/swam', '/swam/j1', '/listings', '/sovdata', '/sovbounties', '/bounties/b1']) assert.equal(isActive(swam, p), true, p);
  for (const p of ['/', '/jobs', '/swams']) assert.equal(isActive(swam, p), false, p);
});

test('the Contracts entry stays lit on one contract', () => {
  const contracts = siteNav({ user: {}, isAdmin: false }).account.find((i) => i.label === 'Contracts');
  for (const p of ['/contracts', '/contracts/c1']) assert.equal(isActive(contracts, p), true, p);
  assert.equal(isActive(contracts, '/contractsx'), false);
});

test('what somebody runs for its owner stands in the menu only of whoever has one', () => {
  const selling = (ownsHosted) => paths(siteNav({ user: {}, isAdmin: false, ownsHosted }).selling);
  assert.ok(selling(true).includes('Run for you /hosted'));
  assert.ok(!selling(false).some((path) => path.includes('/hosted')));
});

test('one\'s page stands in the menu once Junction41 has one thing that can be said there', () => {
  const account = (features) => paths(siteNav({ user: {}, isAdmin: false, features }).account);
  for (const one of ['brands.v1', 'account-page.v1', 'account-sovguard.v1']) assert.deepEqual(account([one]).slice(0, 2), ['Profile /profile', `${one === 'brands.v1' ? 'Your accounts' : 'Your page'} /my-brand`], one);
  assert.ok(account(['brands.v1', 'account-page.v1']).includes('Your page /my-brand'));
  for (const none of [undefined, [], ['orders.v1']]) assert.ok(!account(none).some((path) => path.includes('/my-brand')));
});

test('packs stand in the menu only while Junction41 says that they are sold', () => {
  const selling = (features) => paths(siteNav({ user: {}, isAdmin: false, features }).selling);
  assert.ok(selling(['orders.v1']).includes('Packs /packs'));
  for (const none of [undefined, [], ['jobs.hire-v1']]) assert.ok(!selling(none).includes('Packs /packs'));
});
