// The red and green notes at the edge of the page. What Junction41 says of a file or a message that it didn't take is shown
// only there, so a long sentence stays long enough to be read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const PROBE = `
  import { ToastProvider, useToast } from './components/Toast';
  function Inside() { globalThis.__toast = useToast(); return null; }
  export default function Probe() { return <ToastProvider><Inside /></ToastProvider>; }`;

test('a short note goes after 4 seconds, a long one stays longer', async (t) => {
  const m = (await loadForMount(null, { source: PROBE }))({});
  const real = globalThis.setTimeout;
  const waits = [];
  t.after(() => { globalThis.setTimeout = real; m.unmount(); });
  globalThis.setTimeout = (fn, ms) => { waits.push([fn, ms]); };
  const full = "Each side of a hire can send 50 files, and yours are used up. Delete one of them to make room.";
  m.act(() => { globalThis.__toast('Copied'); globalThis.__toast(full, 'error'); });
  assert.equal(waits[0][1], 4000);
  assert.ok(waits[1][1] >= 6500, `${waits[1][1]} ms for ${full.length} characters`);
  assert.match(m.text(), /Copied.*yours are used up/);
  m.act(() => waits[0][0]());
  assert.doesNotMatch(m.text(), /Copied/);
  assert.match(m.text(), /yours are used up/);
});
