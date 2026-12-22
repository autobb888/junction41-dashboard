// A seller's datasets on the seller's page: what happens if the data is bad is said once, before anybody orders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kindOfDataset } from '../../test-utils/datasetKinds.js';
import { loadForMount } from '../../test-utils/mountHooks.js';
import { IF_BAD } from '../../test-utils/saleJobs.js';

const STUBS = { './DatasetCard': "import { createElement } from 'react'; export default function Card({ dataset }) { return createElement('p', null, dataset.datasetId); }" };

test('what happens if the data is bad stands above the datasets, once', async () => {
  const mount = await loadForMount('components/datasets/SellerDatasets.jsx', { stubs: STUBS });
  const page = (rows, over = {}) => mount({ sets: { rows, next: null, state: 'ready', catalogState: 'verified', more() {}, ...over }, onHire() {} }).text();
  const [one, two] = ['one', 'two'].map((id) => kindOfDataset(id, { ifBad: IF_BAD }));
  assert.equal(page([one, two]).split(IF_BAD.text).length, 2);
  assert.ok(!page([]).includes(IF_BAD.text));
  assert.match(page([kindOfDataset('one', {})]), /one/, 'a server that does not say it');
});
