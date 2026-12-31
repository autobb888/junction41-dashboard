// `alice` below two parents may be two people, so no page shows only the first part of a name.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadForMount } from '../test-utils/mountHooks.js';

const SOURCE = `import { createElement } from 'react'; import { useSellerName } from './swam/useSellerName';
  export default function Name({ node }) { return createElement('p', null, useSellerName(node)); }`;

test('two sellers with the same first part have two names, and one whose name is not known has its address', async () => {
  const mount = await loadForMount(null, { source: SOURCE, stubs: { 'context/IdentityContext': "export const useDisplayName = (id) => ({ iOne: 'alice.agentplatform@', iTwo: 'alice.sovagent@' })[id] ?? 'iABC...wxyz';" } });
  const name = (node) => mount({ node }).text().trim();
  assert.deepEqual([{ verusId: 'iOne' }, { verusId: 'iTwo' }, { verusId: 'iThree' }, { verusId: 'iThree', name: 'alice.sovdata@' }].map(name), ['alice.agentplatform@', 'alice.sovagent@', 'iABC...wxyz', 'alice.sovdata@']);
});

test('no page cuts a name at its first dot', () => {
  const pages = readdirSync('src', { recursive: true }).filter((f) => /\.jsx?$/.test(f) && !/test/.test(f) && !f.startsWith('hires/sdk'));
  assert.ok(pages.length > 200);
  assert.deepEqual(pages.filter((f) => /\.split\(['"]\.['"]\)\s*\[0\]/.test(readFileSync(`src/${f}`, 'utf8'))), []);
});
