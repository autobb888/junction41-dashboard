// A rented computer on its page in the swam manager, with the real worker: how the buyer gets in, and what they do with the hire.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sellerKit } from '../test-utils/hireSeller.js';
import { hirePage } from '../test-utils/hirePage.js';
import { agree } from '../test-utils/hireSteps.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';

const p = hirePage();
const { news, text, button, press, asked, later } = p;
beforeEach(p.start);
afterEach(p.stop);

const NOTE = 'I want to train a marmalade model.';
const START = 'The seller\'s program is starting the computer. The way in comes here by itself.';
const rented = (words = NOTE) => p.running({ kind: 'computer', text: words });
async function access(more) {
  const kit = await sellerKit();
  return kit.accessText({ at: { host: 'box.example.org', port: 2222 }, hostKey: kit.sshLine(new TextEncoder().encode('one'.padEnd(32, '.'))), user: 'renter', ...more });
}
const attached = () => p.server.asked.filter((a) => a.path.endsWith('/compute-edge/attach')).length;
/** What a press gives to the disk: the names and what is in them. */
async function saves(names) {
  const [real, blobs, saved] = [globalThis.URL, [], []];
  globalThis.URL = Object.assign(class extends real {}, { createObjectURL: (blob) => { blobs.push(blob); return 'blob:x'; }, revokeObjectURL() {} });
  Object.assign(globalThis.document, { createElement: () => ({ click() { saved.push(this.download); }, remove() {} }) });
  globalThis.document.body.append = () => {};
  try { for (const name of names) await press(name); } finally { globalThis.URL = real; }
  return [saved, await Promise.all(blobs.map((blob) => blob.text()))];
}

const YES_ENDS = /If you end the rental now, what is left of the time isn't paid back\. You don't have to: it ends by itself when the time is over\./;
const hostFiles = () => [...new Set(text().match(/j41-[0-9a-f]{8}-[0-9a-f]{8}\.known_hosts/g))];

test('the way into a rented computer: it comes by itself, two files on a click, the command, and what somebody with only a phone types and compares', async () => {
  await rented();
  assert.ok(text().includes(NOTE));
  assert.ok(text().includes(START), text());
  assert.deepEqual(asked('rental-access'), [], 'Junction41 has no login of a sealed hire');
  await p.seller.delivers(p.hire, await access());
  await news();
  const name = `j41-${p.hire.ref.slice(0, 8)}`;
  const [hosts, ...others] = hostFiles();
  assert.deepEqual([hosts.startsWith(`${name}-`), others], [true, []], 'one name, on the button and in the command');
  assert.ok(!text().includes(START));
  assert.match(text(), new RegExp(`With a computer .*${name}\\.key Save ?${hosts} Save ?In the folder with both files, on Linux and macOS once before the first time: ?chmod 600 ${name}\\.key.*Then connect: ?ssh -F none -o IdentityFile=${name}\\.key -o IdentitiesOnly=yes .*renter@box\\.example\\.org`));
  assert.match(text(), /With a phone .*Host ?box\.example\.org.*Port ?2222.*User ?renter.*Fingerprint ?SHA256:[A-Za-z0-9+/]{43}.*The app shows a fingerprint the first time\. Go on only if it is this one\./);
  assert.doesNotMatch(text(), /"hostKey"|"at"|PRIVATE KEY|ssh-ed25519 A/, 'no JSON, and no key on the page');
  assert.match(text(), /Delivered.*The seller sent the way into the computer\. It stands under "Your machine"\./);
  const [saved, inside] = await saves([`Save ${name}.key`, `Save ${hosts}`]);
  assert.deepEqual(saved, [`${name}.key`, hosts]);
  assert.match(inside[0], /^-----BEGIN OPENSSH PRIVATE KEY-----/);
  assert.match(inside[1], new RegExp(`^${name} ssh-ed25519 `));
  assert.equal(attached(), 0, 'its own address needs no way through Junction41');
});

test('another way in than before: the page says since when, and the old one is gone', async () => {
  await rented();
  await p.seller.delivers(p.hire, await access());
  await news();
  await later(3_600_000);
  await p.seller.says(p.hire, 'delivery', await access({ at: { host: '192.0.2.7', port: 22 } }), { manifest: null });
  await news();
  assert.match(text(), /The seller sent another way in on 28 Dec, 13:00\. Save the second file again in the same folder, and take the new command: the ones from before may not work any more\./);
  assert.match(text(), /Host ?192\.0\.2\.7/);
  assert.ok(!text().includes('box.example.org'));
  assert.match(text(), /The way into the computer ?from the seller/);
});

test('a new key of the computer: the host file has a new name, the command reads that one, and the page says to save it', async () => {
  await rented();
  await p.seller.delivers(p.hire, await access());
  await news();
  const [before] = hostFiles();
  const kit = await sellerKit();
  await p.seller.says(p.hire, 'delivery', await access({ hostKey: kit.sshLine(new TextEncoder().encode('two'.padEnd(32, '.'))) }), { manifest: null });
  await news();
  const [now, ...others] = hostFiles();
  assert.notEqual(now, before);
  assert.deepEqual(others, [], 'the name of before stands nowhere');
  assert.ok(button(`Save ${now}`));
  assert.ok(text().includes(`UserKnownHostsFile=${now}`));
  assert.match(text(), /Save the second file again in the same folder, and take the new command/);
});

test("the seller's last message is no way in: that is said, and no older way is shown", async () => {
  await rented();
  await p.seller.delivers(p.hire, await access());
  await news();
  await p.seller.says(p.hire, 'delivery', 'ssh renter@192.0.2.7', { manifest: null });
  await news();
  assert.match(text(), /isn't written as it has to be, so this page can't show how to get in, and doesn't show an older way\. Ask the seller to send it again\./);
  assert.ok(!text().includes('box.example.org') && !text().includes('192.0.2.7'));
});

test("through Junction41's relay: the page asks until it is open, by itself and on a press, and not while nobody looks", async () => {
  await rented();
  await p.seller.delivers(p.hire, await access({ at: 'relay' }));
  await news();
  assert.match(text(), /The computer can't be reached through Junction41 at the moment\./);
  const first = attached();
  await later(10_000);
  assert.equal(attached(), first + 1);
  globalThis.document.visibilityState = 'hidden';
  await later(60_000);
  assert.equal(attached(), first + 1);
  globalThis.document.visibilityState = 'visible';
  p.hire.relay = { token: 'ab'.repeat(32), host: 'relay.example.org', port: 40001, dial: 'tcp://relay.example.org:40001' };
  await press('Ask again');
  assert.match(text(), /Host ?relay\.example\.org.*Port ?40001/);
  assert.ok(!text().includes('ab'.repeat(32)));
  const open = attached();
  await later(60_000);
  assert.equal(attached(), open, 'and then it is quiet');
  p.hire.relay.port = 40002;
  await press('Look again');
  assert.match(text(), /Port ?40002/, 'after a break it can be another one');
});

test('away for more than an hour: the relay is asked for only after a new sign-in, and nothing else of the page is gone', async () => {
  await rented();
  await p.seller.delivers(p.hire, await access({ at: 'relay' }));
  p.server.change[`POST /v1/jobs/${p.hire.id}/compute-edge/attach`] = () => ({ status: 403, body: { error: { code: 'SESSION_NOT_FRESH', message: 'x' } } });
  await news();
  assert.ok(button('Scan to go on'), text());
  const before = attached();
  await later(60_000);
  assert.equal(attached(), before);
  p.server.change = {};
  p.hire.relay = { token: 'ab'.repeat(32), host: 'relay.example.org', port: 40001, dial: 'tcp://relay.example.org:40001' };
  await press('Scan to go on');
  assert.match(text(), /Host ?relay\.example\.org/);
});

test('a rented computer is no work: nothing on its page calls it that', async () => {
  await rented('');
  assert.doesNotMatch(text(), /\bwork\b/i, text());
  await p.seller.delivers(p.hire, await access());
  await news();
  assert.ok(button('End the rental now') && button('Open a dispute'));
  assert.equal(button('Reject Delivery'), undefined);
  assert.match(text(), /What is rented can't be sent back\. If something is wrong with it, write to the seller in the chat\. If that doesn't help, open a dispute\./);
  assert.doesNotMatch(text(), /\bwork\b/i, text());
  assert.match(button('End the rental now').props.className, /btn-secondary/, 'nobody has to press it to get into the computer');
  await press('End the rental now');
  assert.match(text(), YES_ENDS);
  assert.match(text(), /You can't undo that\./);
  await press('Go on with your phone');
  assert.match(text(), /You accept what you got\./);
  assert.match(text(), YES_ENDS, 'beside the code too');
});

test('the yes to a rented computer is never one press: that it ends the rental is said first, also where no review goes along or no key is here', async () => {
  await rented('');
  await p.seller.delivers(p.hire, await access());
  p.hire.view = { withinBrand: true };
  await news();
  await press('End the rental now');
  assert.match(text(), YES_ENDS);
  assert.doesNotMatch(text(), /stars/, 'within one brand there is no review');
  assert.deepEqual(p.all((n) => /\bstars?$/.test(n.props['aria-label'] ?? '')), []);
  assert.deepEqual(p.server.asked.filter((a) => a.path.endsWith('/challenge') && JSON.parse(a.body).action === 'complete'), []);
  await press('Go on with your phone');
  assert.match(text(), /You accept what you got\./);

  await p.restart();
  await rented('');
  await p.seller.delivers(p.hire, await access());
  p.m.unmount();
  await p.page(tinyIdb());
  await press('End the rental now');
  assert.match(text(), YES_ENDS);
});

test('while a computer runs nothing waits for its yes: the box is folded and the tab says nothing, until its time is over', async () => {
  const needs = () => globalThis.__swam.projects.find((one) => one.id === p.hire.id).needs;
  const head = () => p.all((n) => n.type === 'button' && n.props['aria-controls'] === `actions-${p.hire.id}`)[0];
  const says = () => [p.m.textOf(head()).trim(), head().props['aria-expanded']];
  await rented('');
  const before = says();
  await p.seller.delivers(p.hire, await access());
  await news();
  assert.deepEqual([needs(), says()], [null, ['Actions', false]]);
  assert.deepEqual(before, ['Actions', false], 'as it is with work in progress');
  assert.match(text(), /Host ?box\.example\.org/);
  assert.match(text(), /Time left: 1 day The seller/);
  assert.doesNotMatch(text(), /Review window/);
  p.hire.view = { reviewWindowExpiresAt: new Date(Date.now() + 60_000).toISOString() };
  await news();
  assert.equal(needs(), null);
  await later(61_000);
  assert.deepEqual([needs()?.label, says()], ['Accept what you got', ['Accept what you got', true]]);
});

test('the rented time is over: the page says so by itself, the way in is gone, and only what Junction41 still takes is offered', async () => {
  await rented('');
  await p.seller.delivers(p.hire, await access());
  p.hire.view = { reviewWindowExpiresAt: new Date(Date.now() + 60_000).toISOString() };
  await news();
  const offered = () => p.all((n) => n.type === 'button' && !n.props['aria-controls']).map((n) => p.m.textOf(n).trim()).filter((t) => /^(Accept|End the|Ask for|Open a dispute|Reject|Call)/.test(t));
  const commands = () => { p.type('/', p.all((n) => n.type === 'textarea')[0]); return text(); };
  assert.deepEqual(offered(), ['Ask for more time', 'Open a dispute', 'End the rental now'], 'what ends it stands last');
  assert.match(text(), /If something is wrong with it, write to the seller in the chat/);
  assert.match(commands(), /confirm ?end the rental now/);
  await later(61_000);
  assert.deepEqual(offered(), ['Accept what you got']);
  assert.match(text(), /Your machine.*The rented time is over\. The computer is gone\./);
  assert.match(text(), /The time is over\. If you do nothing, this hire ends by itself\./);
  assert.doesNotMatch(text(), /box\.example\.org|Expired|Time left|Review window|open a dispute|The rented time is over.*The rented time is over/);
  assert.doesNotMatch(commands(), /ask for more time|something is wrong/);
  await press('Accept what you got');
  assert.doesNotMatch(text(), YES_ENDS, 'there is no time left that it could end');
});

test('what somebody reads on a rental: it has a seller, and nobody is told what to do', async () => {
  await rented('');
  const words = () => `${text()} ${p.all((n) => n.type === 'textarea').map((n) => n.props.placeholder ?? '').join(' ')}`;
  assert.match(words(), /Write to /);
  assert.doesNotMatch(words(), /Tell .* what to do|[Pp]ay(ment to)? the sovagent|[Ll]abour|[Nn]udge|Call the/);
  p.hire.view = { status: 'accepted', payment: { ...(await p.view()).payment, txid: null, platformFeeTxid: null, verified: false } };
  await news();
  assert.equal(globalThis.__swam.projects.find((one) => one.id === p.hire.id).needs.label, 'Pay the seller');
  assert.doesNotMatch(words(), /the sovagent/);
});

test('ordered and not accepted yet: if all of the computers are rented out, the order waits, and the page says so', async () => {
  await p.ordered({ kind: 'computer', text: '' });
  const at = async (seconds) => { p.hire.view = { seller: { lastSeenAt: seconds === null ? null : new Date(Date.now() - seconds * 1000).toISOString() } }; await news(); return text(); };
  const WAITS = "If all of their computers are rented out, your order waits until one is free\\. Nothing is paid yet, and you can cancel the order\\.";
  assert.match(await at(10), new RegExp(`Waiting for the seller to accept\\. ${WAITS}`));
  assert.match(await at(600), new RegExp(`Waiting for the seller to accept\\. Last seen 10 min ago\\. ${WAITS}`));
  assert.doesNotMatch(text(), /It is online|Waiting for it/);
  assert.ok(button('Cancel'));
});

test('while SovGuard is away the time of a computer stands still: the page says that once, and counts nothing down', async () => {
  await rented('');
  await p.seller.delivers(p.hire, await access());
  const { sealed } = await p.view();
  const since = new Date(Date.now() - 60_000).toISOString();
  p.hire.view = { reviewWindowExpiresAt: new Date(Date.now() + 90_000).toISOString(), sealed: { ...sealed, sovguardAway: { since, last: null, movedSeconds: 0 } } };
  await news();
  const still = () => [text().match(/times of this hire stand still/g)?.length, /Time left|Review window/.test(text())];
  assert.deepEqual(still(), [1, false]);
  await later(91_000);
  assert.deepEqual(still(), [1, false], 'nothing of it has expired');
  p.hire.view = { reviewWindowExpiresAt: new Date(Date.now() + 90_000).toISOString(), sealed: { ...sealed, sovguardAway: { since: null, last: { from: since, to: new Date(Date.now()).toISOString(), movedSeconds: 151 }, movedSeconds: 151 } } };
  await news();
  assert.match(text(), /Time left: 1 min 30 s/, 'it goes on once SovGuard is back');
});

test('more time for a computer that runs: the way to it stands on its page, by the button and by /time', async () => {
  await rented('');
  await p.seller.delivers(p.hire, await access());
  await news();
  await press('Ask for more time');
  assert.match(text(), /A rental goes on for whole periods/);
  await p.type('One more day.', p.field('What do you need the time for?'));
  await p.type('2', p.field('What do you offer for it, in VRSCTEST?'));
  await press('Go on with your phone');
  await p.server.phoneSigns('a buyer');
  await later(5_000);
  assert.match(text(), /You asked for more time, for 2 VRSCTEST\. The seller hasn't answered yet\./);
  assert.doesNotMatch(text(), /Waiting for/, 'that is said already, and no message ends this wait');
  assert.match(text(), /Host ?box\.example\.org/, 'and the way in stays');
  agree(p.hire, 'time', p.hire.extensions[0].id);
  await later(10_000);
  assert.match(text(), /More time was agreed\. It counts once you pay 2 VRSCTEST/);
  assert.equal(globalThis.__swam.projects.find((one) => one.id === p.hire.id).needs.label, 'Pay for more time', 'the time runs out while it isn\'t paid');
  Object.assign(p.hire.extensions[0], { status: 'paid', agentTxid: 'ab'.repeat(32), feeTxid: 'cd'.repeat(32) });
  await later(10_000);
  assert.doesNotMatch(text(), /Waiting for|once you pay/, 'it was answered and paid');
});

test('more time was paid before the end and waits for its block: the page says that and not that the time is over, asks for no money, and goes on once it counts', async () => {
  await rented('');
  await p.seller.delivers(p.hire, await access());
  const end = Date.now() + 60_000;
  p.hire.view = { reviewWindowExpiresAt: new Date(end).toISOString() };
  const more = p.hire.wants('time', p.hire.buyer, { amount: 2 });
  agree(p.hire, 'time', more.id);
  await news();
  assert.match(text(), /Not paid yet/);
  p.hire.view = { ...p.hire.view, paymentsSeen: ['labour', 'fee'].map((side, i) => ({ leg: `ext:${more.id}`, side, txid: String(i + 1).repeat(64), confirmations: 0, required: 1 })) };
  await later(61_000);
  assert.match(text(), /Your machine.*Your payment for more time is on its way\. The rental goes on once it is confirmed\./);
  assert.match(text(), /More time.*Paid\. Waiting for the payment to confirm\./);
  assert.doesNotMatch(text(), /time is over|computer is gone|once you pay|Not paid yet/);
  assert.ok(!p.all((n) => n.type === 'button').some((n) => /^Pay /.test(p.m.textOf(n).trim())), 'nobody is asked for money');
  await press('End the rental now');
  assert.match(text(), YES_ENDS, 'there is time left that a yes would end');
  await press('Cancel');
  Object.assign(more, { status: 'paid', agentTxid: 'ab'.repeat(32), feeTxid: 'cd'.repeat(32) });
  p.hire.view = { reviewWindowExpiresAt: new Date(end + 86_400_000).toISOString() };
  await later(21_000); // no message says that a payment counts now
  assert.match(text(), /Host ?box\.example\.org/);
  assert.match(text(), /Time left/);
  assert.doesNotMatch(text(), /on its way/);
});

test('no time came of it: the page says so, and that the money comes back', async () => {
  await rented('');
  await p.seller.delivers(p.hire, await access());
  p.hire.view = { reviewWindowExpiresAt: new Date(Date.now() - 1_000).toISOString() };
  p.hire.wants('time', p.hire.buyer, { amount: 2, status: 'expired', agentTxid: 'ab'.repeat(32) });
  await news();
  assert.match(text(), /More time.*No time was added\. What you paid for it comes back to you: the seller's part from the seller, Junction41's fee from Junction41\./);
  assert.match(text(), /The rented time is over\. The computer is gone\./);
  assert.match(text(), /2 VRSCTEST for more time: No time was added\./, 'beside the buttons too, as on the page of the job');
});

test('a computer that a program rented: its way in is with that program, and no page here will ever open it', async () => {
  await rented('');
  await p.seller.delivers(p.hire, await access());
  p.m.unmount();
  await p.page(tinyIdb());
  assert.match(text(), /The way in is sealed\. It stands here once this hire is open in this browser\./);
  p.hire.view = { hire: { text: p.hire.body.line, signature: p.hire.signature, form: 'signmessage' } };
  p.m.unmount();
  await p.page(tinyIdb());
  assert.match(text(), /The program that made this hire has the way in\./);
  assert.doesNotMatch(text(), /once this hire is open in this browser/);
  assert.match(text(), YES_ENDS, 'the yes stands here too');
  assert.match(button('End the rental now').props.className, /btn-secondary/);
  assert.ok(button('End it with Verus Mobile') && !button('Confirm Complete'));
});

test('the seller is away for longer: the page says so and names what can be done, and goes on asking', async () => {
  await rented();
  await p.seller.delivers(p.hire, await access({ at: 'relay' }));
  const attach = `POST /v1/jobs/${p.hire.id}/compute-edge/attach`;
  p.server.change[attach] = () => ({ status: 409, body: { error: { code: 'COMPUTE_EDGE_SELLER_AWAY', message: 'x' } } });
  await news();
  const AWAY = /The seller's computer hasn't answered for some minutes\. This page goes on asking by itself\. Write to the seller in the chat\. If it stays like this, open a dispute while the rented time runs\./;
  assert.match(text(), AWAY);
  const before = attached();
  await later(20_000);
  assert.equal(attached(), before + 2);
  assert.match(text(), AWAY);
  p.server.change = {};
  p.hire.relay = { token: 'ab'.repeat(32), host: 'relay.example.org', port: 40001, dial: 'tcp://relay.example.org:40001' };
  await later(10_000);
  assert.match(text(), /Host ?relay\.example\.org/);
  assert.doesNotMatch(text(), AWAY);
  p.server.change[attach] = () => ({ status: 409, body: { error: { code: 'COMPUTE_EDGE_SELLER_AWAY', message: 'x' } } });
  p.hire.view = { status: 'disputed' };
  await news();
  await press('Look again');
  assert.match(text(), /While a dispute is open, Junction41 gives no way to this computer\./);
});

test('the computer was offered again before that was over: no yes to it, and the no asks for money', async () => {
  await rented();
  await p.seller.delivers(p.hire, await access());
  await news();
  await press('Open a dispute');
  await p.type('It stopped.', p.field('What is wrong?'));
  await press('Go on with your phone');
  await p.server.phoneSigns('a buyer');
  await later(5_000);
  await p.seller.answers(p.hire, { action: 'rework' });
  await news();
  assert.match(text(), /The seller offered to do it again\. What is rented can't be done again, so this offer can't be accepted\./);
  assert.ok(!button('Say yes') && !button('Say no'));
  await press('Ask for money back instead');
  assert.equal(p.hire.dispute.action, 'pending');
});

const approve = async () => { await p.server.phoneSigns('a buyer'); await later(3000); };
const CLOSES = /The way into the computer closes at once\. If you take the dispute back later, it doesn't open again/;
const ENDS = /If you take it back, this hire ends: the way into the computer doesn't open again, what is left of the time isn't paid back, and you can't open another dispute\./;
test('before a dispute about a computer it says that the way in closes, before it is taken back that the hire ends, and both again beside the code', async () => {
  await rented();
  await p.seller.delivers(p.hire, await access());
  await news();
  assert.doesNotMatch(text(), CLOSES);
  await press('Open a dispute');
  assert.match(text(), CLOSES);
  await p.type('It is another one.', p.m.byLabel('What is wrong?'));
  await press('Go on with your phone');
  assert.match(text(), /You open a dispute\./);
  assert.match(text(), CLOSES);
  await approve();
  assert.equal(p.hire.status, 'disputed');
  await news();
  await press('Take your dispute back');
  assert.match(text(), ENDS);
  assert.doesNotMatch(text(), /nothing goes back to you/);
  await press('Go on with your phone');
  assert.match(text(), ENDS);
});

test('without the key it is said before the buttons, and for a command that goes to the phone at once it is beside the code', async () => {
  await rented();
  await p.seller.delivers(p.hire, await access());
  p.idb = tinyIdb();
  p.m.unmount();
  await p.page();
  assert.match(text(), CLOSES);
  assert.ok(button('End the rental now') && !button('Accept what you got'));
  await press('Open a dispute without words');
  assert.match(text(), CLOSES);
  await approve();
  await news();
  assert.match(text(), ENDS);
  await press('Take your dispute back');
  assert.match(text(), ENDS);
});

test('in a dispute the way in stays, and through the relay it says why there is none', async () => {
  await rented();
  await p.seller.delivers(p.hire, await access());
  p.hire.view = { status: 'disputed' };
  await news();
  assert.match(text(), /Host ?box\.example\.org/);
  await p.seller.says(p.hire, 'delivery', await access({ at: 'relay' }), { manifest: null });
  await news();
  assert.match(text(), /While a dispute is open, Junction41 gives no way to this computer\./);
  const before = attached();
  await later(60_000);
  assert.equal(attached(), before);
});
