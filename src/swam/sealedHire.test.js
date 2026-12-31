// A hire that Junction41 can't read, in the swam manager: the steps and what lies in it, and nowhere to write.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { event, frame, SECRET, sealedFile, sealedJob, sealedRoutes } from '../test-utils/sealedJobs.js';
import { flush, job, reply, STUBS, swamRig } from '../test-utils/swamRig.js';
import { loadForMount } from '../test-utils/mountHooks.js';
import { commandsFor } from './commands.js';
import { projectFromJob } from './project.js';
import { recordCards } from './stream.js';

const rig = swamRig();
beforeEach(() => rig.start());
afterEach(rig.stop);

const LINE = "Junction41's SovGuard reads what comes in to the buyer";
const said = (m) => m.text().replace(/\s+/g, ' ');
const buttons = (m) => m.hosts().filter((n) => n.type === 'button').map((n) => m.textOf(n).trim()).join(' | ');
function give(id, entries, files) {
  for (const [path, answer] of Object.entries(sealedRoutes(id, entries, files))) {
    rig.answers[path] = (url) => { const { data, meta } = answer(url); return reply(data, meta); };
  }
}
const mine = (over, sealed) => ({ ...sealedJob({ id: 'a', ...over }, sealed) });

test('a sealed hire: who can read it, its steps, what lies in it, and no text box', async () => {
  give('a', [frame(1, 'iMe'), event(2, 'junction41', 'sovguard_away'), frame(3, 'iSeller', 'delivery')], [sealedFile()]);
  const m = await rig.show([mine({}, { last: 3 })]);
  const text = said(m);
  assert.equal(text.split(LINE).length - 1, 1);
  assert.match(text, /Hired.*sovagent-a\.agentplatform@.*2 VRSC/);
  assert.match(text, /2 sealed texts and 1 file/);
  assert.match(text, /Message.*You.*SovGuard was away.*Junction41.*Delivery.*The seller/);
  assert.match(text, /with the program that made this hire/);
  assert.ok(!m.box());
  assert.doesNotMatch(buttons(m), /attach|Request Extension|Reject|Extend/);
  assert.match(buttons(m), /commands/);
  assert.match(buttons(m), /Confirm Complete.*Dispute/);
  assert.ok(!text.includes(SECRET) && !/undefined|null|NaN|Untitled|Tell .* what to do/.test(text), text);
  assert.equal(rig.calls.filter((c) => /\/(messages|held-messages|files)$/.test(c.path)).length, 0);
});

test('another hire says that Junction41 can read it, and has its text box', async () => {
  const m = await rig.show([job('a')]);
  assert.equal(said(m).split('Junction41 can read this hire').length - 1, 1);
  assert.ok(m.box());
  assert.match(buttons(m), /attach/);
});

test('news in a background tab counts as unread, and your own does not', async () => {
  give('a', []);
  const m = await rig.show([mine(), job('b')], 'b');
  const socket = rig.socket(m, 'a');
  m.act(() => socket.fire('hire_message', { jobId: 'a', by: 'iMe', no: 1, kind: 'chat' }));
  m.act(() => socket.fire('hire_message', { jobId: 'a', by: 'iSeller', no: 2, kind: 'chat' }));
  m.act(() => socket.fire('hire_message', { jobId: 'a', by: 'iSeller', no: 2, kind: 'chat' }));
  await flush();
  assert.equal(globalThis.__swam.extras.a.unread, 1);
  assert.ok(!socket.emitted.some(([name]) => name === 'read'));
});

test('the commands of a sealed hire are the ones that need no words', () => {
  const names = (o) => commandsFor({ status: 'in_progress', needs: null, canReview: false, dataset: false, ...o }).map((c) => c.name);
  const all = names({});
  const some = names({ sealed: true });
  assert.deepEqual(all.filter((n) => !some.includes(n)), ['time', 'attach']);
  assert.ok(names({ sealed: true, status: 'disputed' }).includes('dispute'));
});

test('no JailBox goes into a sealed hire', () => {
  const seller = { workspaceCapable: true };
  const cards = (one) => recordCards(one).map((c) => c.type);
  assert.ok(!cards(mine({ seller })).includes('jailbox'));
  assert.ok(cards(job('b', { seller })).includes('jailbox'));
});

test('its project is named in words of ours, and says who can read it', () => {
  const p = projectFromJob(mine());
  assert.equal(p.title, 'Sealed hire: Contract review');
  assert.deepEqual([p.readers.kind, p.readers.sovguard], ['sealed-hire', 'buyer']);
  assert.equal(projectFromJob(job('b')).readers.kind, 'hire');
});

test('its files have no names, and none can be opened here', async () => {
  give('a', [], [sealedFile(), sealedFile({ stored: 'f2', by: 'iMe', bytes: 900 })]);
  const open = await loadForMount('swam/FilesPanel.jsx', { stubs: STUBS });
  const m = open({ project: projectFromJob(mine()), job: mine(), onClose() {} });
  rig.mounted.push(m);
  await flush();
  assert.match(said(m), /File.*The seller.*4\.1 MB.*File.*You.*900 B/);
  assert.equal(m.hosts().filter((n) => n.type === 'a').length, 0);
  assert.deepEqual([...new Set(rig.calls.map((c) => c.path))], ['/v1/jobs/a/sealed-files']);
});
