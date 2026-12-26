// A seller's datasets on the seller's page: what happens if the data is bad is said once, before anybody orders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kindOfDataset } from '../../test-utils/datasetKinds.js';
import { loadForMount } from '../../test-utils/mountHooks.js';
import { IF_BAD } from '../../test-utils/saleJobs.js';
import { skillForSale } from '../../test-utils/skills.js';

const STUBS = { './DatasetCard': "import { createElement } from 'react'; export default function Card({ dataset }) { return createElement('p', null, dataset.datasetId); }" };

test('what happens if the data is bad stands above the datasets, once', async () => {
  const mount = await loadForMount('components/datasets/SellerDatasets.jsx', { stubs: STUBS });
  const page = (rows, over = {}) => mount({ sets: { rows, next: null, state: 'ready', catalogState: 'verified', more() {}, ...over }, onHire() {} }).text();
  const [one, two] = ['one', 'two'].map((id) => kindOfDataset(id, { ifBad: IF_BAD }));
  assert.equal(page([one, two]).split(IF_BAD.text).length, 2);
  assert.ok(!page([]).includes(IF_BAD.text));
  assert.match(page([kindOfDataset('one', {})]), /one/, 'a server that does not say it');
});

test('the skills of a seller are cards to their pages', async () => {
  const mount = await loadForMount('components/datasets/SellerDatasets.jsx', { stubs: { ...STUBS, '../skills/SkillCard': "import { createElement } from 'react'; export default function Card({ skill }) { return createElement('p', null, 'skill ' + skill.datasetId); }" } });
  const page = (over) => mount({ skills: true, sets: { rows: [], next: null, state: 'ready', more() {}, ...over }, expected: true }).text(); // GET /v1/skills says nothing of the catalog
  assert.match(page({ rows: [skillForSale()] }), /^Skills\s+skill tides$/);
  assert.match(page({}), /This seller has no skill for sale right now\./);
});
