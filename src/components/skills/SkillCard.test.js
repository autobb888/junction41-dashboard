// A card of a skill for sale: the badge of its seller comes with the skill itself, and only an older Junction41 is asked for it.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../../test-utils/mountHooks.js';
import { answer } from '../../test-utils/orders.js';
import { testId } from '../../test-utils/payCodes.js';
import { skillForSale } from '../../test-utils/skills.js';

const load = await loadForMount('components/skills/SkillCard.jsx', { stubs: {
  'react-router-dom': "import { createElement } from 'react'; export function Link({ to, children, ...rest }) { return createElement('a', { ...rest, href: to }, children); }",
  'context/IdentityContext': "export function useDisplayName() { return 'harbour@'; }",
} });
const { fetch } = globalThis;
let m;
afterEach(() => { if (m?.mounted) m.unmount(); globalThis.fetch = fetch; });

test('the badge stands right after the name of the seller', async () => {
  const asked = [];
  globalThis.fetch = async (url) => { asked.push(String(url)); return answer([]); };
  const card = async (over) => {
    if (m?.mounted) m.unmount();
    m = load({ skill: { ...skillForSale(), seller: testId(`skill card ${Object.keys(over).length}`), ...over } });
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
    return m.text().replace(/\s+/g, ' ');
  };
  assert.match(await card({ warning: [{ kind: 'x', times: 1, last: '2027-01-02', text: 'A buyer complained', sellerSays: null }] }), /by harbour@ Warning/);
  assert.doesNotMatch(await card({ warning: null }), /Warning/);
  const { length } = asked.filter((url) => url.startsWith('/v1/warnings'));
  assert.equal(length, 0, 'the answer had it already');
  await card({});
  assert.equal(asked.filter((url) => url.startsWith('/v1/warnings')).length, 1, 'an older Junction41 sends none with it');
});
