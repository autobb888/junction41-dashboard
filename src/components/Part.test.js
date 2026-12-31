// Parts of the website that are loaded when they are first shown: what stands there until they are here, and what if they don't come.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const ENTRY = `
  import { createElement } from 'react';
  import Part, { WindowPart } from './components/Part';
  import { later } from './utils/later';
  const coming = {};
  const first = later(() => new Promise((ok, no) => { coming.first = { ok, no }; }));
  const second = later(() => new Promise((ok, no) => { coming.second = { ok, no }; }));
  globalThis.__coming = coming;
  function Broken() { throw new Error('a fault of the page itself'); }
  export default ({ at, broken, onClose }) => {
    const inside = createElement(broken ? Broken : at === '/second' ? second : first, { word: 'here' });
    return createElement('main', null, onClose ? createElement(WindowPart, { onClose }, inside) : createElement(Part, { at }, inside));
  };`;
const page = { default: ({ word }) => `The page is ${word}` };
const turn = () => new Promise((r) => setTimeout(r, 0));

let mount, reloads;
beforeEach(async () => {
  reloads = 0;
  globalThis.window = { location: { reload: () => { reloads += 1; } } };
  globalThis.document = { body: { style: {} }, activeElement: null, addEventListener() {}, removeEventListener() {} };
  mount = await loadForMount(null, { source: ENTRY });
});

test('until it is here something turns, and then it stands there', async () => {
  const m = mount({ at: '/first' });
  assert.equal(m.find((h) => h.props.role === 'status').props['aria-label'], 'Loading');
  globalThis.__coming.first.ok(page);
  await turn();
  assert.equal(m.text(), 'The page is here');
  assert.equal(mount({ at: '/first' }).text(), 'The page is here', 'the next time it is there at once');
});

test('one that does not come says so, and the page is loaded again only by a press', async () => {
  const m = mount({ at: '/first' });
  globalThis.__coming.first.no(new TypeError('Failed to fetch dynamically imported module'));
  await turn();
  assert.match(m.find((h) => h.props.role === 'alert') && m.text(), /This part of the page didn't load\. There may be a new version of Junction41: load the page again\./);
  assert.equal(reloads, 0, 'something may be typed in the page');
  m.click(m.button('Load the page again'));
  assert.equal(reloads, 1);
  m.act(() => m.rerender({ at: '/second' }));
  globalThis.__coming.second.ok(page);
  await turn();
  assert.equal(m.text(), 'The page is here', 'another address tries anew');
});

test('a fault of the page itself is no matter of this one', () => {
  assert.throws(() => mount({ at: '/first', broken: true }), /a fault of the page itself/);
});

test('a window can be closed before it is here, and when it does not come', async () => {
  let closed = 0;
  const m = mount({ at: '/first', onClose: () => { closed += 1; } });
  assert.equal(m.find((h) => h.props.role === 'dialog').props['aria-modal'], 'true');
  m.click(m.button('Close'));
  globalThis.__coming.first.no(new TypeError('Failed to fetch'));
  await turn();
  assert.match(m.text(), /didn't load/);
  m.click(m.button('Close'));
  assert.equal(closed, 2);
});

test('the hire window: it comes with all that the page gave it, and can be closed before', async () => {
  const HIRE = await loadForMount('components/HireWindow.jsx', { stubs: { './hires/SealedHire': `
    import { createElement } from 'react';
    export default function SealedHire(props) { globalThis.__modal = props; return createElement('button', { onClick: () => props.onSuccess({ id: 'job-1' }) }, 'Hire ' + props.service.name); }` } });
  const said = [];
  const props = { service: { name: 'Haiku', serviceType: 'gpu-rental' }, agent: { id: 'iSeller' }, onClose: () => said.push('closed'), onSuccess: (job) => said.push(job.id) };
  const m = HIRE(props);
  m.click(m.button('Close'));
  await turn();
  await turn();
  m.click(m.button('Hire Haiku'));
  assert.deepEqual(said, ['closed', 'job-1']);
  assert.deepEqual(globalThis.__modal, props);
});

test('a sovagent\'s work and a computer have the window of a sealed hire; data and a skill have their own', async () => {
  const window_ = (name) => `import { createElement } from 'react'; export default function ${name}() { return createElement('p', null, '${name}'); }`;
  const HIRE = await loadForMount('components/HireWindow.jsx', { stubs: { './HireModal': window_('Goods'), './hires/SealedHire': window_('Sealed') } });
  const kinds = [[{ serviceType: 'agent' }, 'Sealed'], [{}, 'Sealed'], [{ serviceType: null }, 'Sealed'], [{ serviceType: 'gpu-rental' }, 'Sealed'], [{ serviceType: 'dataset' }, 'Goods'], [{ serviceType: 'dataset', dataset: {} }, 'Goods'], [{ serviceType: 'api-endpoint' }, 'Sealed']];
  for (const [service, which] of kinds) {
    const m = HIRE({ service, onClose() {} });
    await turn();
    await turn();
    assert.match(m.text(), new RegExp(which), JSON.stringify(service));
    m.unmount();
  }
});
