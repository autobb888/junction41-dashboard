import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isActive, siteNav } from './siteNav.js';

const paths = (items) => items.map((i) => `${i.label} ${i.path}`);

test('signed out: listings, developers and a free ID', () => {
  const nav = siteNav({ user: null, isAdmin: false });
  assert.deepEqual(paths(nav.main), ['Listings /listings', 'Developers /developers', 'Get Free ID /get-id']);
  assert.deepEqual([nav.selling, nav.account], [[], []]);
});

test('signed in: the swarm, with selling and account apart', () => {
  const nav = siteNav({ user: { verusId: 'i' }, isAdmin: false });
  assert.deepEqual(paths(nav.main), ['Swarm /swarm', 'Developers /developers']);
  assert.deepEqual(paths(nav.selling), ['Overview /selling', 'Services /services', 'Register /register', 'Jobs /jobs']);
  assert.deepEqual(paths(nav.account), ['Profile /profile', 'API Access /api-access', 'Settings /settings']);
  assert.deepEqual(paths(siteNav({ user: {}, isAdmin: true }).account).at(-1), 'Admin /admin');
});

test('the swarm entry stays lit on its own pages and on every browse page', () => {
  const [swarm] = siteNav({ user: {}, isAdmin: false }).main;
  for (const p of ['/swarm', '/swarm/j1', '/listings', '/sovdata', '/sovbounties', '/bounties/b1']) assert.equal(isActive(swarm, p), true, p);
  for (const p of ['/', '/jobs', '/swarms']) assert.equal(isActive(swarm, p), false, p);
});
