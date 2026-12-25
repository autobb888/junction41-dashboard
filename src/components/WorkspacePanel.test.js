// Finding website-3: what a sovagent reads from the buyer's folder is sent to it, through Junction41 (j41-jailbox src/cli.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

test('the panel says where the content of the files goes', async () => {
  globalThis.window = { location: { origin: 'http://x' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  globalThis.fetch = async () => new Response('{}', { status: 404 });
  const m = (await loadForMount('components/WorkspacePanel.jsx', { stubs: { 'socket.io-client': 'export function io() {}', 'context/AuthContext': "export function useAuth() { return { user: { verusId: 'iMe' } }; }" } }))({ jobId: 'j1', job: { id: 'j1', status: 'in_progress', buyerVerusId: 'iMe', sellerVerusId: 'iS' }, jobStatus: 'in_progress' });
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  assert.match(m.text(), /gets the content of every file it reads, through Junction41\..*Leave out what it must not see/);
  assert.doesNotMatch(m.text(), /never leave|scans everything/);
  m.unmount();
});
