// The packs of a listing on the page of its seller: what is in each, what it costs, and the websites that sell them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../../test-utils/mountHooks.js';

const mount = await loadForMount('components/packs/SoldPacks.jsx', { stubs: {} });
const PACK = { id: 'small', name: 'Small', unit: 'answer', units: 100, days: 30, price: { amount: '5', currency: 'VRSCTEST' } };
const show = (listing) => mount({ listing });

test('each pack with its price, and links to the websites', () => {
  const m = show({ packs: [PACK, { ...PACK, id: 'one', name: '1 answer', units: 1, days: 1, price: { amount: '0.25', currency: 'VRSCTEST' } }], soldOn: ['https://shop.example', 'https://boats.example:8443'] });
  assert.match(m.text(), /Small: 100 answers, to be used within 30 days, 5 VRSCTEST/);
  assert.match(m.text(), /1 answer, to be used within 1 day, 0\.25 VRSCTEST/);
  assert.deepEqual(m.hosts().filter((n) => n.type === 'a').map((n) => [n.props.href, m.textOf(n), n.props.rel]), [
    ['https://shop.example', 'shop.example', 'noopener noreferrer nofollow'], ['https://boats.example:8443', 'boats.example:8443', 'noopener noreferrer nofollow'],
  ]);
});

test('an older Junction41 says nothing of packs, and then nothing stands here', () => {
  for (const listing of [{}, { packs: [PACK] }, { soldOn: ['https://shop.example'] }, { packs: [], soldOn: ['https://shop.example'] }, { packs: null, soldOn: null }]) assert.equal(show(listing).text(), '');
});

test('no link to anything but a website', () => {
  assert.equal(show({ packs: [PACK], soldOn: ['javascript:alert(1)', 'http://shop.example', 'https://shop.example/pay?to=me', 'https://a@shop.example'] }).text(), '');
});
