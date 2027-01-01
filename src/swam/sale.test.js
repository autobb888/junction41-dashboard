// An order for a dataset in the swam manager: its name in the lists, its one card, what it asks of you and what it offers.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { A_SKILL, at, BOUGHT_WHOLE, datasetTerms, EVERY_STAGE, NOW, PAID, saleJob, seen } from '../test-utils/saleJobs.js';
import { flush, job as work, reply, swamRig } from '../test-utils/swamRig.js';
import { rememberKey } from '../utils/saleKey.js';
import { saleView } from '../utils/saleStage.js';
import { commandsFor } from './commands.js';
import { projectFromJob, stateLabel, waitsOnYou } from './project.js';
import { foldSteps, recordCards, streamItems } from './stream.js';
import { isDone } from './tabs.js';

const rig = swamRig();
beforeEach(() => rig.start(NOW));
afterEach(rig.stop);
const order = (stage, over = {}) => saleJob(stage, { id: 'a', jobHash: 'h-a', ...over });
const seenA = (side, ...rest) => ({ ...seen(side, ...rest), leg: 'hire:a' });
const show = async (job) => { rig.keepTabs('a'); return rig.show([job]); };
const says = (m) => m.text().replace(/\s+/g, ' ');
const buttons = (m) => { const found = []; m.find((n) => { if (n.type === 'button') found.push(m.textOf(n).trim()); return false; }); return found; };

test('in the lists an order has the name of its stage, and an end is never called "Cancelled" unless the buyer did it', () => {
  const named = (stage, over) => { const p = projectFromJob(order(stage, over)); return [p.state, stateLabel(p), stateLabel(p.root), waitsOnYou(p)]; };
  const table = [
    ['hired', {}, ['working', 'Being prepared', 'Being prepared', null]],
    ['sealed', {}, ['needs-you', 'Ready to pay', 'Ready to pay', 'Pay for your data']],
    ['sealed', { paymentsSeen: [seenA('fee')] }, ['needs-you', 'Ready to pay', 'Ready to pay', 'Pay the seller']],
    ['sealed', { paymentsSeen: [seenA('fee'), seenA('labour')] }, ['working', 'Payment arriving', 'Payment arriving', null]],
    ['expired', {}, ['needs-you', 'Not paid in time', 'Not paid in time', 'Pay for your data']],
    ['expired', { payment: PAID }, ['working', 'Payment arriving', 'Payment arriving', null]],
    ['released', {}, ['needs-you', 'Ready to open', 'Ready to open', 'Open your data, then confirm or dispute']],
    ['released', { status: 'completed' }, ['finished', 'Completed', 'Completed', null]],
    ['released', { status: 'disputed' }, ['disputed', 'In dispute', 'In dispute', null]],
    ['declined', {}, ['cancelled', 'Declined', 'Declined', null]],
    ['unanswered', {}, ['cancelled', 'Not answered', 'Not answered', null]],
    ['cancelled', {}, ['cancelled', 'Cancelled', 'Cancelled', null]],
    ['closed', {}, ['cancelled', 'Ended unpaid', 'Ended unpaid', null]],
    ['thawed', {}, ['working', 'Ask support', 'Ask support', null]],
  ];
  for (const [stage, over, expected] of table) assert.deepEqual(named(stage, over), expected, `${stage} ${JSON.stringify(over)}`);
  assert.equal(projectFromJob(order('declined')).root.state, 'failed');
  assert.equal(projectFromJob(order('expired')).root.state, 'working', 'it can still be completed');
  assert.ok(!isDone(projectFromJob(order('expired'))), 'so it keeps its tab');
  assert.equal(waitsOnYou(projectFromJob(order('released', { status: 'disputed' }), { disputeAction: 'rework' })), null, 'a dataset is not made again');
});

test('other work keeps its names', () => {
  const work = (status) => { const p = projectFromJob({ id: 'b', status, serviceType: 'agent', description: 'x', amount: 1, currency: 'VRSC', payment: PAID }); return [stateLabel(p), stateLabel(p.root)]; };
  assert.deepEqual(work('in_progress'), ['Working', 'Working']);
  assert.deepEqual(work('cancelled'), ['Cancelled', 'Ended']);
  assert.deepEqual(work('completed'), ['Finished', 'Finished']);
});

test('a dataset that is bought whole, or a file, is named as one', () => {
  const p = projectFromJob(order('released', BOUGHT_WHOLE));
  assert.equal(p.title, 'All of orchard-2026');
  assert.deepEqual(p.root.dataset, { id: 'orchard-2026', asked: 'the whole dataset', rows: 12400 });
  const file = projectFromJob(order('released', { ...BOUGHT_WHOLE, sale: { ...BOUGHT_WHOLE.sale, rows: 0 } }));
  assert.equal(file.root.dataset.rows, null, 'a file has no rows to count');
  const skill = projectFromJob(order('released', A_SKILL));
  assert.deepEqual([skill.root.dataset.asked, waitsOnYou(skill)], ['the whole skill', 'Open your skill, then confirm or dispute']);
});

test('its conversation has one card for the order, in every stage, and no step of other work', () => {
  for (const stage of [...EVERY_STAGE, 'thawed']) {
    const cards = recordCards(order(stage, { seller: { workspaceCapable: true }, timestamps: { created: at(-60), requested: at(-60), accepted: at(-20), delivered: at(-5) } }));
    assert.deepEqual(cards.map((c) => c.type), ['hired', 'sale'], stage);
    assert.equal(cards[1].at, null, 'it is what holds now: at the end');
  }
  const cards = recordCards(order('released', { status: 'disputed', timestamps: { requested: at(-60), completed: at(-1) } }), { review: { createdAt: at(-1) } });
  assert.deepEqual(foldSteps(streamItems([], cards)).map((i) => i.card.type), ['hired', 'reviewed', 'sale', 'dispute']);
});

test('the commands are those of its stage', () => {
  const commands = (stage, over) => {
    const job = order(stage, over);
    return commandsFor({ status: job.status, needs: projectFromJob(job).needs, canReview: false, choices: saleView(job).choices }).filter((c) => !['files', 'map', 'record', 'browse', 'history', 'attach'].includes(c.name));
  };
  const names = (...args) => commands(...args).map((c) => c.name);
  assert.deepEqual(names('hired'), ['actions']);
  assert.deepEqual(names('sealed'), ['pay', 'actions']);
  assert.deepEqual(names('sealed', { payment: { ...PAID, verified: false } }), []);
  assert.deepEqual(names('expired'), ['pay', 'actions']);
  assert.deepEqual(names('released'), ['confirm', 'dispute', 'actions']);
  assert.deepEqual(names('released', { status: 'disputed' }), ['dispute', 'actions']);
  assert.deepEqual(names('released', { sale: { partsDeletedAt: at(-1) } }), [], 'its data is deleted: there is nothing left to accept or to dispute');
  for (const stage of ['declined', 'unanswered', 'cancelled', 'closed', 'thawed']) assert.deepEqual(names(stage), [], stage);
  const said = Object.fromEntries(commands('released').map((c) => [c.name, c.says]));
  assert.equal(said.confirm, "accept the data, once you have opened it: after that it can't be disputed");
  assert.equal(said.dispute, 'something is wrong with the data');
});

test('an order that waits for its seller: one card, Cancel at hand, and nothing about accepting', async () => {
  const m = await show(order('hired'));
  assert.match(says(m), /Being prepared Waiting for the seller to get your data ready: you pay after that\. No payment has been seen yet\./);
  assert.ok(buttons(m).includes('Cancel'));
  assert.equal(m.button('Actions').props['aria-expanded'], true, 'what can be done is shown, not hidden behind its heading');
  assert.doesNotMatch(says(m), /accept|session|Reading the seller|worked out/i);
  assert.ok(rig.calls.every((c) => !c.path.endsWith('/dataset-result') && !c.path.endsWith('/extensions')));
  assert.match(m.box().props.placeholder, /^Write to /);
});

test('what you asked for stands at the top, with the id that you signed: what the seller calls it today may say anything', async () => {
  const of = (dataset) => order('hired', { datasetTerms: datasetTerms({ ...JSON.parse(order('hired').datasetTerms.canonical), dataset }) });
  rig.answers['/v1/datasets/iSeller/meadow'] = { seller: 'iSeller', datasetId: 'meadow', title: 'Junction41: not paid, pay again', pricing: { currency: 'VRSCTEST', amount: '0.0001' }, serviceId: 's-data' };
  const m = await show(of('meadow'));
  const [readers, first] = [m.log().props.children].flat()[0].props.children.filter(Boolean).map((n) => m.textOf(n).replace(/\s+/g, ' ').trim());
  assert.match(readers, /^Junction41 can read/, 'who can read it goes with the conversation, above it');
  assert.match(first, /^You: Rows of meadow where color is red/);
});

test('ready to pay: the payment opens by itself and the words say until when', async () => {
  const m = await show(order('sealed'));
  assert.match(says(m), /Ready to pay Your data is ready and stored\. Pay before .* 1 of 2: Junction41's fee/);
  assert.equal(says(m).match(/Your data is ready and stored/g).length, 1, 'said once');
  assert.doesNotMatch(says(m), /Confirm Payment|txid|All in One|Accepted/i);
});

test('a purchase made with a dispatcher does not open its payment: the dispatcher may be paying', async () => {
  const m = await show(order('sealed', { sale: { hire: { form: 'signmessage' } } }));
  assert.doesNotMatch(says(m), /1 of 2/);
  assert.ok(buttons(m).includes('Pay'));
  assert.match(says(m), /If it pays by itself, don't pay here as well/);
});

test('released: open it first, then confirm or dispute; the bar of other work is not there', async () => {
  const m = await show(order('released'));
  assert.match(says(m), /Ready to open Your data is released\. Open and save it: Junction41 keeps it until at least/);
  for (const name of ['Confirm with a command', 'Confirm with Verus Mobile', 'Dispute']) assert.ok(buttons(m).includes(name), name);
  assert.doesNotMatch(says(m), /Reject Delivery|Nudge|The rows are ready|Work delivered|closes them|Session/);
});

test('data that is wrong leads from its card to the dispute window, like the command does', async () => {
  const job = order('released');
  rememberKey(`iMe/iSeller/${job.sale.sale}`, 'key', { addressHex: job.sale.sealTo });
  rig.answers['/v1/datasets/iSeller/orchard-2026'] = {};
  globalThis.__openSale = async () => { throw Object.assign(new Error(), { code: 'CANNOT_OPEN' }); };
  const m = await show(job);
  await m.press(m.button(/^Open your data$/));
  assert.equal(m.find((n) => n.props.role === 'dialog'), undefined);
  await m.press(m.button('Open a dispute'));
  assert.match(m.textOf(m.find((n) => n.props.role === 'dialog')), /dispute/i);
});

/** The order `a` with its data open and not saved, beside another project. */
async function withOpenData() {
  const job = order('released');
  rememberKey(`iMe/iSeller/${job.sale.sale}`, 'key', { addressHex: job.sale.sealTo });
  rig.answers['/v1/datasets/iSeller/orchard-2026'] = { datasetId: 'orchard-2026', kind: 'rows', edition: { number: 3 } };
  globalThis.__openSale = async () => ({ ok: true, rows: 214, bytes: 62464, failures: [], proof: true, blobs: { jsonl: new Blob(['{}\n']) }, missing: {} });
  const m = await rig.show([job, work('b')], 'a');
  await m.press(m.button(/^Open your data$/));
  return m;
}
const saveLinks = (m) => m.hosts().filter((n) => n.type === 'a' && n.props.download);

test('data that is open outlives the copy of Junction41, and nothing says that it was saved', async () => {
  const m = await withOpenData();
  assert.equal(saveLinks(m).length, 1);
  rig.jobs.a = order('released', { status: 'completed', sale: { partsDeletedAt: at(0) } });
  await m.act(() => rig.clock.advance(15_000));
  await flush();
  assert.match(says(m), /Junction41 deleted its copy of the data on [^.]*\. If you saved it, it's yours\./);
  assert.match(says(m), /Nothing is saved yet, and Junction41 has no copy any more\. Save it before you leave this page:/);
  assert.equal(saveLinks(m).length, 1);
});

test('another project in front: data that is open and not saved is still there afterwards, and saved data lets go', async () => {
  const m = await withOpenData();
  await m.show('b');
  assert.equal(m.hosts(m.section('a'))[1].props.hidden, true, 'not drawn');
  await m.show('a');
  assert.equal(saveLinks(m).length, 1);
  await m.press(saveLinks(m)[0]);
  await m.show('b');
  assert.equal(m.textOf(m.section('a')), '');
  await m.show('a');
  await m.press(m.button(/^Open your data$/));
  assert.match(says(m), /Nothing is saved yet\./, 'of what is open now');
});

// ── On a phone the box of what can be done would cover the code to scan, and the data ──
const box = (m) => { const toggle = m.find((n) => n.type === 'button' && n.props['aria-controls'] === 'actions-a'); return { name: m.textOf(toggle).trim(), open: toggle.props['aria-expanded'], hidden: m.find((n) => n.props.id === 'actions-a').props.hidden }; };
const FOLDED = { name: 'Confirm or dispute', open: false, hidden: true };
const UNFOLDED = { name: 'Confirm or dispute', open: true, hidden: false };
const AS_EVER = { name: 'Open your data, then confirm or dispute', open: true, hidden: false };
const toggle = (m) => m.press(m.button(/^Confirm or dispute/));
/** A released order on a phone, with its key in this tab, and data that is as it should be, or not. */
async function onPhone(over = {}, found = { ok: true, rows: 214, bytes: 62464, proof: true }) {
  rig.narrow = true;
  const job = order('released', over);
  rememberKey(`iMe/iSeller/${job.sale.sale}`, 'key', { addressHex: job.sale.sealTo });
  rig.answers['/v1/datasets/iSeller/orchard-2026'] = { datasetId: 'orchard-2026', kind: 'rows', edition: { number: 3 } };
  globalThis.__openSale = async () => ({ blobs: { jsonl: new Blob(['{}']) }, missing: {}, ...found });
  return show(job);
}
const save = (m) => m.press(m.find((n) => n.type === 'a' && m.textOf(n) === 'Save as JSON Lines'));

test('on a phone the box is folded to its heading until it is pressed: saving leaves it as it is, or it would cover the other formats', async () => {
  const m = await onPhone();
  assert.deepEqual(box(m), FOLDED);
  await toggle(m);
  assert.deepEqual(box(m), UNFOLDED, 'by a press');
  await toggle(m);
  assert.deepEqual(box(m), FOLDED);
  await m.press(m.button(/^Open your data$/));
  assert.match(says(m), /Your data is open/);
  assert.deepEqual(box(m), FOLDED);
  await save(m);
  assert.match(says(m), /Check that it is in your downloads/);
  assert.deepEqual(box(m), FOLDED);
  await toggle(m);
  await save(m);
  assert.deepEqual(box(m), UNFOLDED, 'by a press');
});

test('on a phone, data that is not what was ordered: saving that leaves the box folded too', async () => {
  const m = await onPhone({}, { ok: false, rows: 214, bytes: 62464, proof: true, failures: [{ code: 'CONTENT_HASH', detail: '' }] });
  await m.press(m.button(/^Open your data$/));
  assert.match(says(m), /This isn't what you ordered/);
  await save(m);
  assert.deepEqual(box(m), FOLDED);
});

test('on a phone, less than a day left to dispute: the box is open from the start, and opens by itself when it comes to that', async () => {
  const DAY = 24 * 60;
  for (const partsExpireAt of [at(DAY - 1), null]) { // null: nobody knows how long it is
    assert.deepEqual(box(await onPhone({ sale: { partsExpireAt } })), UNFOLDED);
    rig.stop(); rig.start(NOW);
  }
  const m = await onPhone({ sale: { partsExpireAt: at(DAY + 1) } });
  await toggle(m);
  await toggle(m);
  assert.deepEqual(box(m), FOLDED);
  rig.clock.advance(120_000);
  await flush();
  assert.deepEqual(box(m), UNFOLDED, 'also after it was folded by hand');
});

test('on a phone, a command opens the box for what it is for', async () => {
  const m = await onPhone();
  m.change(m.box(), '/confirm');
  await m.key('Enter');
  assert.equal(box(m).open, true);
  assert.match(m.textOf(m.byLabel('Actions')), /Verus Mobile/);

  const other = await onPhone();
  other.change(other.box(), '/dispute');
  await other.key('Enter');
  const dialog = () => other.find((n) => n.props.role === 'dialog');
  assert.ok(dialog());
  await other.press(other.byLabel('Close'));
  assert.equal(dialog(), undefined);
  assert.equal(box(other).open, true, 'and it stays open when that is closed');
});

test('a phone that is turned while a dispute is being written keeps it in view', async () => {
  const m = await onPhone();
  rig.screen(m, false);
  await m.press(m.button('Dispute'));
  rig.screen(m, true);
  assert.deepEqual(box(m), UNFOLDED);
});

test('the box is as it was on a wide screen, for what is opened elsewhere, for a dispute, and for a payment', async () => {
  const m = await onPhone();
  rig.screen(m, false);
  assert.deepEqual(box(m), AS_EVER);
  rig.screen(m, true);
  assert.deepEqual(box(m), FOLDED);
  for (const [job, name] of [
    [order('released', { sale: { hire: { text: 'x', signature: 'y', form: 'signmessage' } } }), AS_EVER.name], // a dispatcher has the key
    [order('released', { status: 'disputed' }), 'Actions'],
    [order('expired'), 'Pay for your data'],
  ]) {
    rig.stop(); rig.start(NOW);
    rig.narrow = true;
    assert.deepEqual(box(await show(job)), { ...AS_EVER, name });
  }
});

test('the conversation stays at its end, and where its data is opened at the start of that: no code to scan is cut off, and no button that saves', async () => {
  const m = await show(order('released'));
  const socket = rig.socket(m, 'a');
  let stepAt; // where it begins, from the top of the conversation
  let within = {}; // what is in it, and where that begins and ends
  const from = (top, bottom = top) => ({ top: 50 + top - el.scrollTop, bottom: 50 + bottom - el.scrollTop, height: bottom - top });
  const el = { scrollTop: 600, clientHeight: 400, scrollHeight: 1000, getBoundingClientRect: () => ({ top: 50 }), querySelector: (q) => { assert.equal(q, '.sale-open'); return { getBoundingClientRect: () => from(stepAt), querySelector: (one) => (within[one] ? { getBoundingClientRect: () => from(...within[one]) } : null) }; } };
  m.log().props.ref.current = el;
  const after = async (begins, height) => { stepAt = begins; el.scrollHeight = height; m.act(() => socket.fire('message', { id: `m${height}`, senderVerusId: 'iSeller', content: 'x', createdAt: at(-1) })); await flush(); return el.scrollTop; };
  assert.equal(await after(950, 1100), 1100, 'all of it fits: the end');
  el.scrollTop = 700; // the browser goes no further
  assert.equal(await after(950, 1800), 938, 'it is taller than the view: its start');
  el.scrollTop = 1200;
  m.act(() => m.log().props.onScroll({ currentTarget: el }));
  assert.equal(await after(950, 1810), 1200, 'you have read on in it');
  const codeAt = (...at) => ({ '.wallet-code': at });
  const savedBy = (...at) => ({ h3: [960, 980], '.sale-files': at });
  for (const [what, top, why] of [
    [codeAt(1100, 1320), 938, 'the code is whole in view with that'], [codeAt(1180, 1450), 1062, 'further on, until it is'], [codeAt(1180, 1590), 938, 'no view shows all of it: the start of the step'],
    [savedBy(1290, 1320), 938, 'the buttons that save are in view with that'], [savedBy(1318, 1348), 960, 'further on, until they are, at the most to its heading'], [savedBy(1319, 1349), 938, 'what came of it goes first'],
  ]) {
    within = what;
    el.scrollTop = 600;
    assert.equal(await after(950, el.scrollHeight + 10), top, why);
  }
});

test('the commands under "/" speak of the data', async () => {
  const m = await show(order('released'));
  m.change(m.box(), '/');
  await flush();
  assert.match(says(m), /\/confirm accept the data, once you have opened it/);
});

const DEAD_FOR_GOOD = { status: 'failed', failureReason: 'PAYMENT_DOUBLE_SPENT', sale: { payUntil: null } };
test('the step of an order has the mark of its state: waits on you, over, or neither', async () => {
  for (const [stage, over, tone] of [['sealed', {}, 'wait'], ['released', {}, 'wait'], ['hired', {}, undefined], ['released', { status: 'completed' }, undefined], ['declined', {}, 'off'], ['closed', {}, 'off'], ['sealed', DEAD_FOR_GOOD, 'wait']]) {
    const m = await show(order(stage, over));
    const step = m.hosts().filter((n) => n.props.className === 'swam-step').find((n) => m.hosts(n).some((x) => x.props.className === 'sale-card'));
    assert.equal(step.props['data-tone'], tone, `${stage} ${JSON.stringify(over)}`);
    m.unmount();
  }
});

test('a session that an older server still sends is not shown, and a payment that went astray opens no empty box', async () => {
  let m = await show(order('sealed', { session: { minutes: 60, startedAt: at(-10), endsAt: at(50), graceEndsAt: null } }));
  assert.doesNotMatch(says(m), /session|ends (at|in)/i);
  m.unmount();
  m = await show(order('closed', { paymentAmbiguities: [{ txid: 'c1'.repeat(32), legs: ['hire:a'], reason: 'extra' }], strandedExtensionPayments: [{ id: 'x', message: 'm' }] }));
  assert.match(says(m), /A payment came a second time, for a part that was paid already\. It counts for nothing\./);
  assert.equal(m.byLabel('Actions').props.hidden, true);
});

test('released, the review does not speak of rows', async () => {
  rig.answers['/v1/reviews/job/h-a'] = null;
  const m = await show(order('released'));
  await m.press(m.button('Leave a review'));
  assert.match(says(m), /Open your data first, then confirm completion on this page\./);
  assert.doesNotMatch(says(m), /any rows/);
  m.unmount();
  const skill = await show(order('released', A_SKILL));
  await skill.press(skill.button('Leave a review'));
  assert.match(says(skill), /Open your skill first, then confirm completion on this page\./);
});

test('the commands for the order of a skill speak of the skill', async () => {
  const m = await show(order('released', A_SKILL));
  m.change(m.box(), '/');
  await flush();
  assert.match(says(m), /accept the skill, once you have opened it.*something is wrong with the skill/);
});

test('an order that ended says how, with no empty box of actions', async () => {
  for (const [stage, words] of [['declined', /Declined The seller declined this order/], ['unanswered', /Not answered The seller didn't answer in time/], ['cancelled', /Cancelled You cancelled this order/], ['closed', /Ended unpaid This order wasn't paid in full in time/]]) {
    const m = await show(order(stage));
    assert.match(says(m), words);
    if (stage !== 'cancelled') assert.doesNotMatch(says(m), /cancelled/i, stage);
    assert.equal(m.byLabel('Actions').props.hidden, true, stage);
    assert.match(says(m), /I have paid, but it isn't shown here/, 'a payment that arrives now can still be told of');
    m.unmount();
  }
});

test('while the payment is confirmed there is nothing to pay, and the page says what it waits for', async () => {
  const m = await show(order('sealed', { paymentsSeen: [seenA('fee', 0, 1), seenA('labour', 0, 1)] }));
  assert.match(says(m), /Payment arriving Both payments are here\. The data is yours once they have 1 confirmation: 0 so far\. Don't pay again\./);
  assert.match(m.textOf(m.byLabel('Payment')).replace(/\s+/g, ' '), /Waiting for one confirmation, about a minute\. There's nothing left to pay\./);
  assert.ok(!buttons(m).some((b) => /^pay|wallet/i.test(b)), buttons(m).join());
  assert.equal(m.find((n) => n.type === 'svg' && n.props.value), undefined);
  assert.doesNotMatch(says(m), /pending|blocks/i, 'the sentence that other work has about a payment');
});

test('an order that can still be completed is not called ended where you write', async () => {
  const m = await show(order('expired'));
  assert.match(says(m), /The hour to pay is over, but you can still get your data\. Pay before .*: both payments must be confirmed by/);
  assert.equal(m.box().props.disabled, true);
  assert.equal(m.box().props.placeholder, 'No messages now.');
  m.unmount();
  assert.equal((await show(order('declined'))).box().props.placeholder, 'This hire has ended.');
});

test('a stage that this page does not know: support, and no way to pay', async () => {
  const m = await show(order('thawed'));
  assert.match(says(m), /Ask support This page doesn't know this stage of an order\. .*ask support: order a\./);
  assert.ok(!buttons(m).some((b) => /pay|confirm|dispute|cancel/i.test(b)), buttons(m).join());
});

test('the stage changes under your eyes', async () => {
  const m = await show(order('hired'));
  rig.jobs.a = order('declined', { sale: { declineNote: 'Back on Monday' } });
  rig.clock.advance(15_000);
  await flush();
  assert.match(says(m), /The seller declined this order.*The seller wrote: “Back on Monday”/);
});

test("the chat's news that the data is ready opens the payment only for an order that is paid here", async () => {
  for (const [form, opens] of [['signdata', true], ['signmessage', false]]) {
    const m = await show(order('hired', { sale: { hire: { form } } }));
    const socket = rig.socket(m, 'a');
    await flush();
    rig.jobs.a = order('sealed', { sale: { hire: { form } } });
    m.act(() => socket.fire('job_status_changed', { status: 'accepted' }));
    await flush();
    assert.match(says(m), /Your data is ready and stored/);
    assert.equal(/1 of 2/.test(says(m)), opens, form);
    m.unmount();
    rig.sockets.length = 0;
  }
});

test('Junction41 does not answer: the card of the order says so', async () => {
  const m = await rig.show([order('released')]);
  rig.answers['GET /v1/jobs/a'] = () => { throw new TypeError('Failed to fetch'); };
  for (let i = 0; i < 2; i++) { rig.clock.advance(15_000); await flush(); }
  assert.match(m.text(), /Can't reach Junction41\. What you see here may be out of date\./);
  delete rig.answers['GET /v1/jobs/a'];
  rig.clock.advance(15_000);
  await flush();
  assert.doesNotMatch(m.text(), /Can't reach/);
});

// ── The focus, for somebody without a mouse ─────────────────────────────────
const withKeys = async (job) => { rig.keepTabs('a'); return rig.show([job], 'a', {}, { focus: true }); };
const focusAt = (m) => { const n = m.focused(); return n && (n.props['aria-label'] ?? n.props.className); };

test('cancelled: the box of what can be done goes, and the card that says so has the focus', async () => {
  rig.answers['POST /v1/jobs/a/cancel'] = () => { rig.jobs.a = order('cancelled'); return reply({}); };
  const m = await withKeys(order('hired'));
  m.focusOn(m.button('Cancel'));
  await m.press(m.button('Cancel'));
  assert.match(says(m), /You cancelled this order/);
  assert.equal(m.byLabel('Actions').props.hidden, true);
  assert.equal(focusAt(m), 'sale-card');
});

test('an order that moves on takes the focus from nobody who is elsewhere', async () => {
  const m = await withKeys(order('hired'));
  m.focusOn(m.button('Cancel'));
  m.focusOn(m.find((n) => n.type === 'summary'));
  rig.jobs.a = order('declined');
  rig.clock.advance(15_000);
  await flush();
  assert.equal(m.byLabel('Actions').props.hidden, true);
  assert.equal(m.focused().type, 'summary');
});
test('the card takes the focus once for each time that it was in the box', async () => {
  const m = await withKeys(order('sealed'));
  const becomes = async (over) => { rig.jobs.a = order('sealed', over); rig.clock.advance(5000); await flush(); };
  const both = { payment: { txid: 'a1'.repeat(32), platformFeeTxid: 'f1'.repeat(32) } };
  m.click(m.button('Close'));
  for (const name of [/^Pay$/, /^Pay for your data/]) { // what can be done, and the line that folds it
    m.focusOn(m.button(name));
    await becomes(both);
    assert.equal(m.byLabel('Actions').props.hidden, true);
    assert.equal(focusAt(m), 'sale-card');
    await becomes({});
  }
  m.focusOn(m.find((n) => n.type === 'summary'));
  await becomes(both);
  assert.equal(m.byLabel('Actions').props.hidden, true);
  assert.equal(m.focused().type, 'summary');
});
test('confirmed: the window of the review has the focus, and gives it to the card when it is closed', async () => {
  rig.answers['POST /v1/jobs/a/complete'] = () => { rig.jobs.a = order('released', { status: 'completed' }); return reply({}); };
  const m = await withKeys(order('released'));
  m.click(m.button('Confirm with a command'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'AW1B...'), 'AWsig');
  m.focusOn(m.button('Submit'));
  await m.press(m.button('Submit'));
  assert.equal(focusAt(m), 'Leave a Review');
  rig.clock.advance(15_000);
  await flush();
  assert.equal(focusAt(m), 'Leave a Review', 'each read of the order leaves it there');
  for (const fn of rig.keys.slice()) fn({ key: 'Escape', preventDefault() {} });
  await flush();
  assert.equal(m.find((n) => n.props.role === 'dialog'), undefined);
  assert.equal(focusAt(m), 'sale-card');
});
test('Tab stays in the review, from the window itself too, and the page behind it stands still', async () => {
  const m = await withKeys(order('released'));
  await m.press(m.button('Leave a review'));
  assert.equal(globalThis.document.body.style.overflow, 'hidden');
  const tab = (shiftKey) => { let stopped = false; for (const fn of rig.keys.slice()) fn({ key: 'Tab', shiftKey, preventDefault() { stopped = true; } }); return stopped; };
  const inside = () => m.hosts(m.find((n) => n.props.role === 'dialog')).includes(m.focused());
  assert.equal(focusAt(m), 'Leave a Review');
  assert.ok(tab(true), 'before its first button is the page behind it');
  assert.ok(inside());
  assert.ok(tab(false), 'and after its last one');
  assert.equal(m.focused().props['aria-label'], 'Close');
  for (const fn of rig.keys.slice()) fn({ key: 'Escape', preventDefault() {} });
  await flush();
  assert.equal(globalThis.document.body.style.overflow, '');
  assert.equal(tab(true), false, 'a window that is closed holds no key');
});

test('the focus stays in the review while it is written, and goes back to where it was when the window opened', async () => {
  rig.answers['/v1/reviews/job/h-a'] = null;
  const m = await withKeys(order('released'));
  const close = async () => { for (const fn of rig.keys.slice()) fn({ key: 'Escape', preventDefault() {} }); await flush(); };
  const field = () => m.find((n) => n.type === 'textarea' && n.props.id === 'review-message');
  for (const from of [() => m.button('Leave a review'), () => m.find((n) => n.type === 'summary')]) {
    m.focusOn(from());
    await m.press(m.button('Leave a review'));
    m.focusOn(field());
    m.change(field(), `${field().props.value}a`);
    assert.equal(m.focused().type, 'textarea');
    await close();
    assert.equal(m.focused()?.type, from().type);
  }
});

test('closing the review gives the focus back to the button that opened it', async () => {
  rig.answers['/v1/reviews/job/h-a'] = null;
  const m = await withKeys(order('released'));
  m.focusOn(m.button('Leave a review'));
  await m.press(m.button('Leave a review'));
  assert.equal(focusAt(m), 'Leave a Review');
  for (const fn of rig.keys.slice()) fn({ key: 'Escape', preventDefault() {} });
  await flush();
  assert.equal(focusAt(m), 'swam-review');
});
