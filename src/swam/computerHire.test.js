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

const YES_ENDS = /Your yes ends the rental now, also if time is left\. Without it the rental ends by itself when the time is over\./;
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
  assert.ok(button('Accept what you got') && button('Open a dispute'));
  assert.equal(button('Reject Delivery'), undefined);
  assert.match(text(), /What is rented can't be sent back\. If something is wrong with it, write to the seller in the chat\. If that doesn't help, open a dispute\./);
  assert.doesNotMatch(text(), /\bwork\b/i, text());
  assert.match(button('Accept what you got').props.className, /btn-secondary/, 'nobody has to press it to get into the computer');
  await press('Accept what you got');
  assert.match(text(), YES_ENDS);
  await press('Go on with your phone');
  assert.match(text(), /You accept what you got\./);
});

test('the yes to a rented computer is never one press: that it ends the rental is said first, also where no review goes along or no key is here', async () => {
  await rented('');
  await p.seller.delivers(p.hire, await access());
  p.hire.view = { withinBrand: true };
  await news();
  await press('Accept what you got');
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
  await press('Accept what you got');
  assert.match(text(), YES_ENDS);
});

test('while a computer runs nothing waits for its yes: the box is folded and the tab says nothing, until its time is over', async () => {
  const CONFIRM = 'Confirm or dispute the delivery';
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
  assert.deepEqual([needs()?.label, says()], [CONFIRM, [CONFIRM, true]]);
  assert.match(text(), /Review window: Expired/);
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
  assert.match(text(), /Host ?box\.example\.org/, 'and the way in stays');
  agree(p.hire, 'time', p.hire.extensions[0].id);
  await later(10_000);
  assert.match(text(), /More time was agreed\. It counts once you pay 2 VRSCTEST/);
  assert.equal(globalThis.__swam.projects.find((one) => one.id === p.hire.id).needs.label, 'Pay for more time', 'the time runs out while it isn\'t paid');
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
  assert.match(button('Confirm Complete').props.className, /btn-secondary/);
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
