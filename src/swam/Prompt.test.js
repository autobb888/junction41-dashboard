// Where you type (spec 2026-12-15 §14.6): the prompt, its "/" commands, and the line under it.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { codeOf } from '../test-utils/payCodes.js';
import { flush, job, reply, swamRig, T } from '../test-utils/swamRig.js';

const rig = swamRig();
beforeEach(rig.start);
afterEach(rig.stop);

const sent = () => rig.sockets.flatMap((s) => s.emitted).filter(([e]) => e === 'message').map(([, d]) => d.content);
const options = (m) => m.hosts().filter((n) => n.props.role === 'option');
const names = (m) => options(m).map((o) => m.textOf(o).trim().split(/\s+/)[0]);
const chosen = (m) => names(m)[options(m).findIndex((o) => o.props['aria-selected'])];
const dialogs = (m) => m.hosts().filter((n) => n.props.role === 'dialog').map((n) => n.props['aria-label']);
const commands = (m) => m.hosts().find((n) => n.type === 'button' && n.props['aria-haspopup'] === 'listbox');
const open = async (over) => { const m = await rig.show([job('a', over)]); rig.socket(m, 'a'); await flush(); return m; };
const run = async (m, text) => { m.change(m.box(), text); await m.key('Enter'); };

test('Enter sends, Shift+Enter starts a new line, and Enter that picks a character does neither', async () => {
  const m = await open();
  m.change(m.box(), 'one\ntwo');
  assert.equal(await m.key('Enter', { shiftKey: true }), false);
  assert.equal(await m.key('Enter', { nativeEvent: { isComposing: true } }), false);
  assert.deepEqual(sent(), []);
  assert.equal(await m.key('Enter'), true, 'and the Enter itself is not typed');
  assert.deepEqual([sent(), m.box().props.value], [['one\ntwo'], '']);
  m.change(m.box(), 'three');
  await m.press(m.byLabel('Send'));
  assert.deepEqual(sent(), ['one\ntwo']);
  m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} }));
  assert.deepEqual(sent(), ['one\ntwo', 'three']);
});

test('nothing is sent without words or without a connection, and the words stay', async () => {
  const m = await rig.show([job('a')]);
  assert.equal(m.byLabel('Send').props.disabled, true);
  m.change(m.box(), 'hello');
  assert.equal(m.byLabel('Send').props.disabled, true);
  await m.key('Enter');
  assert.deepEqual([sent(), m.box().props.value], [[], 'hello']);
});

test('the other side is told that you are typing', async () => {
  const m = await open();
  m.change(m.box(), 'h');
  assert.deepEqual(rig.sockets.flatMap((s) => s.emitted).filter(([e]) => e === 'typing').map(([, d]) => d.jobId), ['a']);
});

test('/ lists the commands; arrows choose, Enter runs, and the slash is gone', async () => {
  const m = await open();
  m.change(m.box(), '/');
  assert.deepEqual(names(m).slice(0, 3), ['/confirm', '/time', '/dispute']);
  assert.equal(chosen(m), '/confirm');
  assert.equal(await m.key('ArrowUp'), true);
  assert.equal(chosen(m), '/history', 'round to the last');
  await m.key('ArrowUp');
  assert.equal(chosen(m), '/browse');
  assert.equal(m.box().props['aria-activedescendant'], options(m).find((o) => o.props['aria-selected']).props.id);
  await m.key('ArrowDown');
  await m.key('ArrowDown');
  assert.equal(chosen(m), '/confirm');
  m.change(m.box(), '/ma');
  assert.deepEqual([names(m), chosen(m)], [['/map'], '/map']);
  await m.key('Tab');
  assert.deepEqual([globalThis.__commands, m.box().props.value, options(m).length, sent()], [['map'], '', 0, []]);
});

test('every command the frame answers reaches it', async () => {
  const m = await open();
  for (const c of ['files', 'map', 'record', 'browse', 'history']) await run(m, `/${c}`);
  assert.deepEqual(globalThis.__commands, ['files', 'map', 'record', 'browse', 'history']);
});

test('a message that starts with a slash is still a message', async () => {
  const m = await open();
  await run(m, '/home/me/shop is the folder');
  m.change(m.box(), '/map');
  await m.key('Escape');
  assert.equal(options(m).length, 0);
  await m.key('Enter');
  assert.deepEqual(sent(), ['/home/me/shop is the folder', '/map']);
  assert.deepEqual(globalThis.__commands, []);
});

test('the commands button keeps what you were writing', async () => {
  const m = await open();
  m.change(m.box(), 'could you al');
  await m.press(commands(m));
  assert.ok(names(m).length > 5);
  await m.press(options(m).find((o) => m.textOf(o).includes('/map')));
  assert.deepEqual([globalThis.__commands, m.box().props.value, options(m).length], [['map'], 'could you al', 0]);
  await m.press(commands(m));
  await m.press(commands(m));
  assert.equal(options(m).length, 0, 'pressed again, it closes');
});

test('/dispute opens the dispute window', async () => {
  const m = await open();
  await run(m, '/dispute');
  assert.match(m.textOf(m.find((n) => n.props.role === 'dialog')), /File a Dispute/);
});

test('/confirm opens the confirmation with Verus Mobile', async () => {
  const m = await open();
  assert.ok(m.find((n) => n.type === 'button' && m.textOf(n).includes('Confirm with Verus Mobile')));
  await run(m, '/confirm');
  assert.match(m.text(), /Verus Mobile/);
  assert.equal(m.find((n) => n.type === 'button' && m.textOf(n).includes('Confirm with Verus Mobile')), undefined, 'the panel took the place of its button');
});

test('/pay opens the payment again after you closed it', async () => {
  rig.answers['/v1/jobs/a/payment-qr'] = (url) => reply(codeOf(rig.jobs.a, url));
  const m = await open({ status: 'accepted', payment: {} });
  m.click(m.hosts().filter((n) => n.type === 'button' && m.textOf(n).trim() === 'Close').at(-1));
  await flush();
  assert.doesNotMatch(m.text(), /Pay both/);
  await run(m, '/pay');
  assert.match(m.text(), /Pay both/);
});

test('/review opens the review', async () => {
  rig.answers['/v1/reviews/job/h-a'] = () => ({ ok: false, status: 404, json: async () => ({}) });
  const m = await open({ serviceType: 'dataset', status: 'delivered', timestamps: { requested: T(1), delivered: T(5) } });
  assert.deepEqual(dialogs(m), []);
  await run(m, '/review');
  assert.deepEqual(dialogs(m), ['Leave a Review']);
});

test('/dispute on an open dispute reads it first', async () => {
  rig.answers['/v1/jobs/a/dispute'] = () => ({ ok: true, status: 200, json: async () => ({ dispute: { action: 'rework', reason: 'Wrong size', raised_by: 'iMe', created_at: T(6), rework_cost: 0 } }) });
  const m = await open({ status: 'disputed' });
  await run(m, '/dispute');
  assert.match(m.textOf(m.find((n) => n.props.role === 'dialog')), /Rework Offer/);
});

test('/actions opens the card and closes nothing', async () => {
  const m = await open();
  const toggle = () => m.find((n) => n.type === 'button' && n.props['aria-controls']?.startsWith('actions-'));
  assert.equal(toggle().props['aria-expanded'], false);
  await run(m, '/actions');
  assert.equal(toggle().props['aria-expanded'], true);
  await run(m, '/actions');
  assert.equal(toggle().props['aria-expanded'], true);
  m.click(toggle());
  assert.equal(toggle().props['aria-expanded'], false);
  await run(m, '/actions');
  assert.equal(toggle().props['aria-expanded'], true, 'again after you closed it');
});

test('a command does not throw away a signature under way', async () => {
  const m = await open();
  await run(m, '/actions');
  m.click(m.button('Confirm Complete'));
  const box = () => m.find((n) => n.type === 'input' && n.props.placeholder === 'AW1B...');
  m.change(box(), 'half a sig');
  for (const c of ['/time', '/confirm']) await run(m, c);
  assert.equal(box().props.value, 'half a sig');
});

test('/attach and + attach offer a file; it waits there until you send it', async () => {
  rig.answers['POST /v1/jobs/a/files'] = {};
  const m = await open();
  m.change(m.find((n) => n.type === 'input' && n.props.type === 'file'), '');
  m.act(() => m.find((n) => n.type === 'input' && n.props.type === 'file').props.onChange({ target: { files: [{ name: 'menu.md', size: 1229, type: 'text/markdown' }], value: 'x' } }));
  assert.match(m.text(), /menu\.md 1\.2 KB/);
  await m.key('Enter');
  assert.equal(rig.sent('/v1/jobs/a/files').length, 1);
  assert.doesNotMatch(m.text(), /menu\.md 1\.2 KB/);
});

test('under the prompt: the price, or what was paid', async () => {
  const line = (m) => m.textOf(m.find((n) => n.props.className === 'swam-under')).replace(/\s+/g, ' ');
  assert.match(line(await open()), /Paid 2 VRSC/);
  assert.match(line(await rig.show([job('b', { status: 'requested', payment: {} })])), /Price 2 VRSC/);
});

test('a paused hire keeps what you had typed and does not send it', async () => {
  const m = await open({ status: 'paused' });
  m.change(m.box(), 'typed before it was paused');
  assert.equal(m.byLabel('Send').props.disabled, true);
  await m.key('Enter');
  assert.deepEqual([sent(), m.box().props.value], [[], 'typed before it was paused']);
});

test('an ended hire takes no message, and its commands still work', async () => {
  rig.keepTabs('a');
  const m = await rig.show([job('a', { status: 'cancelled' })]);
  assert.equal(m.box().props.disabled, true);
  await m.press(commands(m));
  assert.deepEqual(names(m), ['/review', '/files', '/map', '/record', '/browse', '/history']);
  await m.press(options(m)[1]);
  assert.deepEqual(globalThis.__commands, ['files']);
});
