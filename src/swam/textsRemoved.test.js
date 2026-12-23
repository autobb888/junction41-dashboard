// The swam manager on a hire whose texts are gone: it says so where your words stood, and not as if you had typed it.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { job, swamRig } from '../test-utils/swamRig.js';

const rig = swamRig();
beforeEach(rig.start);
afterEach(rig.stop);

test('the start of the conversation says that it was removed', async () => {
  rig.keepTabs('a');
  const m = await rig.show([job('a', { status: 'completed', description: '', textsRemovedAt: '2026-12-01T00:00:00Z' })]);
  const text = m.textOf(m.log()).replace(/\s+/g, ' ');
  assert.match(text, /Hired.*What you asked for and the conversation: Removed 90 days after the job ended/);
  assert.equal(m.hosts(m.log()).filter((n) => n.props['data-mine']).length, 0);
});
