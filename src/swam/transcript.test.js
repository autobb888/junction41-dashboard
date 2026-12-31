// The conversation as a transcript (spec 2026-12-15 §14.6): what you typed, what it said, and what was done.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { flush, job, reply, swamRig, T } from '../test-utils/swamRig.js';

const rig = swamRig();
beforeEach(rig.start);
afterEach(rig.stop);

const said = (...messages) => { rig.answers['/v1/jobs/a/messages'] = () => reply(messages.map((m, i) => ({ id: `m${i}`, createdAt: T(3 + i), ...m })), { total: messages.length }); };
const ME = { senderVerusId: 'iMe' };
const IT = { senderVerusId: 'iSeller' };
const turns = (m) => m.hosts(m.log()).filter((n) => n.props.className === 'swam-turn');
const steps = (m) => m.hosts(m.log()).filter((n) => n.props.className === 'swam-step').map((n) => m.textOf(n).replace(/\s+/g, ' ').trim());
const working = (m) => m.textOf(m.find((n) => n.props.className === 'swam-working')).replace(/\s+/g, ' ').trim();

test('what you typed and what it said: who is spoken, not drawn, and there are no ticks', async () => {
  said({ ...ME, content: 'Can people pick a time?' }, { ...IT, content: 'Yes. Half-hour slots.' });
  const m = await rig.show([job('a')]);
  m.act(() => rig.socket(m, 'a').fire('read', { verusId: 'iSeller', readAt: T(9) }));
  assert.deepEqual(turns(m).map((t) => Boolean(t.props['data-mine'])), [true, true, false], 'the hire itself, then the two messages');
  const [, mine, its] = turns(m).map((t) => m.textOf(t).replace(/\s+/g, ' ').trim());
  assert.match(mine, /^You: .*Can people pick a time\?/);
  assert.match(its, /^sovagent-a\.agentplatform@: .*Yes\. Half-hour slots\./);
  assert.doesNotMatch(m.textOf(m.log()), /✓|iSeller|iMe/);
});

test('what you typed stays as you typed it; what it said is laid out', async () => {
  const content = 'Change <b>this</b> **and** `that`';
  said({ ...ME, content }, { ...IT, content });
  const m = await rig.show([job('a')]);
  const [, mine, its] = turns(m);
  const laidOut = (turn) => m.hosts(turn).some((n) => n.props['data-laid-out']);
  assert.ok(m.textOf(mine).includes(content), m.textOf(mine));
  assert.deepEqual([laidOut(mine), laidOut(its)], [false, true]);
});

test('when a message was sent and that it was signed are there to point at', async () => {
  said({ ...IT, content: 'Hello', signed: true, safetyScore: 0.1 });
  const m = await rig.show([job('a')]);
  const when = m.hosts(turns(m)[1]).find((n) => n.props.className === 'swam-when');
  assert.match(m.textOf(when), /\d.*signed/);
  assert.equal(m.hosts(when).find((n) => n.type === 'time').props.dateTime, T(3));
  assert.ok(m.hosts(when).some((n) => n.props.title === 'Safety score: 0.10'));
});

test('a flagged message always says so, and why; a moderate score does not', async () => {
  said({ ...IT, content: 'Send it here', safetyScore: 0.8, safetyDetail: { classification: 'payment_redirect', flags: ['address:R123'] } }, { ...IT, content: 'Fine', safetyScore: 0.5 });
  const m = await rig.show([job('a')]);
  const [, bad, fine] = turns(m).map((t) => m.textOf(t));
  assert.match(bad, /SovGuard flagged this message: payment redirect \(address\)/);
  assert.doesNotMatch(fine, /flagged/);
});

test('a file is a step: which way it went, its name, its size, and its download', async () => {
  const file = { fileId: 'f1', fileName: 'menu.md', fileMimeType: 'text/markdown', fileSizeBytes: 1229 };
  said({ ...ME, content: '📎 Uploaded file: menu.md', ...file }, { ...IT, content: '📎 Uploaded file: front.png' });
  rig.answers['/v1/jobs/a/files'] = [{ id: 'f2', messageId: 'm1', filename: 'front.png', mimeType: 'image/png', sizeBytes: 500 }];
  const m = await rig.show([job('a')]);
  assert.match(steps(m)[1], /^Sent menu\.md 1\.2 KB Download/);
  assert.match(steps(m)[2], /^Received front\.png 500 B Download/);
  const links = m.hosts(m.log()).filter((n) => n.type === 'a' && m.textOf(n) === 'Download').map((n) => n.props.href);
  assert.deepEqual(links, ['/v1/jobs/a/files/f1', '/v1/jobs/a/files/f2']);
  assert.equal(m.hosts(m.log()).filter((n) => n.type === 'img').length, 1, 'a picture is shown');
  assert.equal(turns(m).length, 1);
});

test('the files of a project are asked for once, however many messages carry one', async () => {
  said(...Array.from({ length: 5 }, (_, i) => ({ ...IT, content: `📎 Uploaded file: ${i}.md` })));
  rig.answers['/v1/jobs/a/files'] = Array.from({ length: 5 }, (_, i) => ({ id: `f${i}`, messageId: `m${i}`, filename: `${i}.md`, mimeType: 'text/markdown', sizeBytes: 10 }));
  const m = await rig.show([job('a')]);
  assert.equal(steps(m).filter((s) => /Download/.test(s)).length, 5);
  assert.equal(rig.sent('/v1/jobs/a/files', 'GET').length, 1);
});

test('a file the project does not list keeps its name, and is not asked for with every message', async () => {
  said({ ...IT, content: '📎 Uploaded file: gone.md' });
  rig.answers['/v1/jobs/a/files'] = [];
  const m = await rig.show([job('a')]);
  const s = rig.socket(m, 'a');
  for (const id of ['x', 'y']) { m.act(() => s.fire('message', { id, ...IT, content: id, createdAt: T(9) })); await flush(); }
  assert.match(steps(m).at(-1), /^Received gone\.md/);
  assert.doesNotMatch(steps(m).at(-1), /Download/);
  assert.equal(rig.sent('/v1/jobs/a/files', 'GET').length, 1);
});

test('a notice from Junction41 is a step', async () => {
  const m = await rig.show([job('a')]);
  m.act(() => rig.socket(m, 'a').fire('budget_added', { amount: 2, currency: 'VRSC' }));
  assert.equal(steps(m).filter((s) => /^Budget increased by 2 VRSC/.test(s)).length, 1);
  assert.doesNotMatch(m.textOf(m.log()), /system/);
});

test('the first steps open into their details', async () => {
  const m = await rig.show([job('a', { session: { minutes: 600, startedAt: T(3), endsAt: T(13) } })]);
  const fold = () => m.hosts(m.log()).find((n) => n.type === 'button' && 'aria-expanded' in n.props);
  const details = () => m.find((n) => n.props.id === fold().props['aria-controls']);
  assert.equal(m.textOf(fold()).trim(), 'accepted, paid, started');
  assert.deepEqual([fold().props['aria-expanded'], details().props.hidden], [false, true]);
  m.click(fold());
  assert.deepEqual([fold().props['aria-expanded'], details().props.hidden], [true, false]);
  assert.match(m.textOf(details()).replace(/\s+/g, ' '), /Accepted .*Paid the sovagent aaaa1111.*Paid Junction41's fee cccc3333.*Started/);
});

test('steps that were talked in between stand on their own', async () => {
  said({ ...IT, content: 'Let me look', createdAt: '2026-12-01T01:30:00Z' });
  const m = await rig.show([job('a')]);
  assert.match(m.textOf(m.log()).replace(/\s+/g, ' '), /Hired sovagent-a\.agentplatform@ 2 VRSC .*Let me look.*Accepted/);
  assert.equal(steps(m).length, 2);
});

test('waiting for it: since when, that it read your message, and that it is writing', async () => {
  said({ ...ME, content: 'hello', createdAt: '2026-12-01T11:59:18Z' });
  const m = await rig.show([job('a')]);
  const s = rig.socket(m, 'a');
  await flush();
  assert.equal(working(m), 'Waiting for sovagent-a.agentplatform@ 0:42');
  rig.clock.advance(3000);
  assert.equal(working(m), 'Waiting for sovagent-a.agentplatform@ 0:45');
  m.act(() => s.fire('read', { verusId: 'iSeller', readAt: '2026-12-01T12:00:02Z' }));
  assert.equal(working(m), 'sovagent-a.agentplatform@ has read it 0:45');
  m.act(() => s.fire('typing', { verusId: 'iSeller' }));
  assert.equal(working(m), 'sovagent-a.agentplatform@ is writing');
  m.act(() => s.fire('message', { id: 'x', ...IT, content: 'hi', createdAt: '2026-12-01T12:00:03Z' }));
  rig.clock.advance(3000);
  assert.equal(m.find((n) => n.props.className === 'swam-working'), undefined, 'your turn');
});

test('a budget you agreed to and have not paid waits on you', async () => {
  said({ ...ME, content: 'hello' });
  rig.answers['POST /v1/jobs/a/budget-request/b1/approve'] = { extensionId: 'e1', amount: 1, fee: 0.05, total: 1.05, currency: 'VRSC' };
  const m = await rig.show([job('a')]);
  const s = rig.socket(m, 'a');
  await flush();
  m.act(() => s.fire('budget_request', { id: 'b1', requester: 'agent', amount: 1, currency: 'VRSC', reason: 'More pages' }));
  await m.press(m.button('approve'));
  assert.match(m.text(), /Pay for the extra budget/);
  assert.equal(m.find((n) => n.props.className === 'swam-working'), undefined);
});

test('messages that could not be read: nothing is said about waiting', async () => {
  rig.answers['/v1/jobs/a/messages'] = () => ({ ok: false, status: 500, json: async () => ({}) });
  const m = await rig.show([job('a')]);
  rig.socket(m, 'a');
  await flush();
  assert.equal(m.find((n) => n.props.className === 'swam-working'), undefined);
});

test('an ended hire waits for nothing', async () => {
  rig.keepTabs('a');
  said({ ...ME, content: 'hello' });
  const m = await rig.show([job('a', { status: 'cancelled' })]);
  assert.equal(m.find((n) => n.props.className === 'swam-working'), undefined);
});

test('it never says waiting while it waits on you, and says when the connection is gone', async () => {
  said({ ...ME, content: 'hello' });
  const m = await rig.show([job('a', { status: 'delivered' })]);
  const s = rig.socket(m, 'a');
  await flush();
  assert.equal(m.find((n) => n.props.className === 'swam-working'), undefined);
  m.act(() => s.fire('disconnect', 'transport close'));
  assert.equal(working(m), 'Connecting…');
});
