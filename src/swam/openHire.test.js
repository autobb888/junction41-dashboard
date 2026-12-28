// A sealed hire that is open in this browser, on its page in the swam manager: the real worker, a made-up server, seller and phone.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { hireSeller } from '../test-utils/hireSeller.js';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { hireTab, verusLib } from '../test-utils/hireTab.js';
import { loadForMount } from '../test-utils/mountHooks.js';
import { idOf, wallet } from '../test-utils/phone.js';
import { STUBS, swamRig } from '../test-utils/swamRig.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';
import { makePayCodes } from '../utils/makePayCode.js';
import { projectFromJob } from './project.js';

const PERSON = idOf('a buyer');
const ORDER = 'Translate the marmalade contract into Portuguese.';
const LISTING_LINK = 'https://junction41.io/sovagent/i5w5MuNik5NtLcYmNzcvaoixooEebB6MGV?listing=11111111-1111-4111-8111-111111111111';
const rig = swamRig();
let server, seller, idb, locks, hire, m;
const settle = async () => { for (let i = 0; i < 160; i++) await new Promise((r) => { setTimeout(r, 0); }); };
const later = async (ms) => { rig.clock.advance(ms); await settle(); };

beforeEach(async () => {
  rig.start(Date.parse('2026-12-28T12:00:00Z'));
  seller = await hireSeller('a seller', { now: () => Math.floor(Date.now() / 1000) });
  server = hireServer({ person: PERSON, now: () => Date.now(), listings: { svc1: seller } });
  rig.server = server;
  [idb, locks] = [tinyIdb(), tinyLocks()];
  globalThis.__me = { verusId: PERSON, identityName: 'mia' };
});
afterEach(rig.stop);

const tab = async (box = idb) => { const { ask } = await hireTab({ idb: box, locks: box === idb ? locks : tinyLocks(), now: () => Date.now() }); globalThis.__askHires = ask; return ask; };
async function scan(name = 'the wallet') {
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), name).answer({ ...request, requestId }));
}
/** An order that the phone signed, and its page. */
async function ordered() {
  const ask = await tab();
  await ask('askKey', {});
  await scan();
  await ask('key', {});
  const which = { serviceId: 'svc1', seller: seller.id };
  const { ref } = await ask('order', { ...which, draft: { text: ORDER, day: '', time: '' }, deadline: null, seen: await ask('seller', which) });
  await server.phoneSigns('a buyer');
  const { jobId } = await ask('orderAt', { ref });
  hire = server.hires.get(jobId);
  await page();
}
const view = async () => (await (await server.fetch(`/v1/jobs/${hire.id}`)).json()).data;
async function page() {
  await tab();
  m = await rig.show([await view()]);
  await settle();
}
/** The page hears from Junction41 that something changed. */
async function news() {
  globalThis.__swam.setJob(await view());
  await settle();
}
const text = () => m.text().replace(/\s+/g, ' ');
const button = (name) => m.find((n) => n.type === 'button' && (m.textOf(n).trim() === name || n.props['aria-label'] === name));
const press = async (name) => { assert.ok(button(name), `${name}: ${text()}`); m.click(button(name)); await settle(); };
async function type(words, node = m.box()) { m.act(() => node.props.onChange({ target: { value: words } })); await settle(); }
const send = async (words) => { await type(words); await m.key('Enter'); await settle(); };
const codes = () => m.hosts().filter((n) => n.props['data-qr']).map((n) => n.props['data-qr']);
const asked = (part) => rig.calls.filter((c) => c.url.includes(part));
const alarms = () => m.hosts().filter((n) => n.props.className === 'alarms').map((n) => m.textOf(n)).join(' ');

test('a whole hire on its page: the order, the answer, both payments, words, files both ways, the work, and sending it back', async () => {
  await ordered();
  assert.ok(text().includes(ORDER));
  assert.match(text(), /Your order is sent\. Don't pay yet: the seller's program looks at it first\./);
  assert.match(text(), /The seller hasn't taken your order yet/);
  assert.ok(!m.box() && !button('📱 Scan QR to Pay'));
  assert.match(text(), /Junction41 doesn't get what you write here/);

  await seller.takes(hire);
  await news();
  assert.match(text(), /The seller took your order\. This page held their answer, the price and the address against what you signed\./);
  await press('📱 Scan QR to Pay');
  const { address, fee } = { address: seller.id, fee: (await view()).payment.platformFeeAddress };
  assert.deepEqual(codes(), [[address, 350000000], [fee, 17500000]].map(([to, amountSats]) => makePayCodes({ address: to, amountSats }, 'VRSCTEST').genericRequestDeeplink));
  assert.deepEqual(asked('payment-qr'), []);

  hire.paid();
  await news();
  assert.deepEqual(codes(), []);
  await send(`Please keep the numbers. ${LISTING_LINK}`);
  assert.deepEqual((await seller.hears(hire)).map((s) => s.text), [`Please keep the numbers. ${LISTING_LINK}`]);
  assert.equal(m.box().props.value, '');
  await seller.says(hire, 'chat', `I will. See ${LISTING_LINK}`);
  await news();
  assert.match(text(), /You: .*Please keep the numbers\..*I will\. See/);
  assert.deepEqual(asked('11111111-1111'), [], 'Junction41 is asked for no listing that the two talk about');

  const input = m.find((n) => n.type === 'input' && n.props.type === 'file');
  assert.equal(input.props.accept, undefined);
  m.act(() => input.props.onChange({ target: { files: [new File(['marmalade, page one'], 'contract.txt', { type: 'text/plain' })], value: 'x' } }));
  await m.key('Enter');
  await settle();
  const [list] = await seller.hears(hire);
  assert.equal((await seller.opens(hire, list.files[0])).toString(), 'marmalade, page one');
  assert.match(text(), /Sent\s*1 file.*contract\.txt/);

  const work = await seller.uploads(hire, 'contrato.txt', Buffer.from('compota, primeira página'));
  await seller.delivers(hire, 'Here it is.', [work]);
  await news();
  assert.match(text(), /Delivered.*Here it is\..*contrato\.txt/);
  assert.equal(text().split('contrato.txt').length, 2, 'once, and not again as a file that came');
  const saved = [];
  const realUrl = globalThis.URL;
  globalThis.URL = Object.assign(class extends realUrl {}, { createObjectURL: (blob) => { saved.push(blob); return 'blob:x'; }, revokeObjectURL() {} });
  const links = [];
  Object.assign(globalThis.document, { createElement: () => ({ click() { links.push(this.download); }, remove() {} }) });
  globalThis.document.body.append = () => {};
  await press('Save contrato.txt');
  globalThis.URL = realUrl;
  assert.deepEqual([links, await saved[0].text()], [['contrato.txt'], 'compota, primeira página']);

  await press('Reject Delivery');
  await type('Page two is missing.', m.find((n) => n.type === 'textarea' && n.props.maxLength !== 4000));
  const buttons = m.hosts().filter((n) => n.type === 'button' && m.textOf(n).trim() === 'Reject Delivery');
  m.click(buttons.at(-1));
  await settle();
  await news();
  assert.equal(hire.status, 'in_progress');
  assert.deepEqual((await seller.hears(hire)).map((s) => [s.kind, s.text]), [['rejection_reason', 'Page two is missing.']]);
  assert.match(text(), /Reason for rejecting the delivery\s*from you.*Page two is missing\./);
  assert.match(text(), /Here it is\./, 'the work that went back stands in the conversation');
  assert.doesNotMatch(JSON.stringify(server.asked), /marmalade|numbers|contract|Page two/);
  assert.equal(alarms(), '');
});

test('Junction41 gives another address, price or fee than was signed: no code, no command, and an alarm that stays', async () => {
  for (const lie of [{ payment: { address: idOf('a thief') } }, { amount: 99 }, { payment: { feeAmount: 9 } }]) {
    idb = tinyIdb();
    await ordered();
    await seller.takes(hire);
    hire.view = lie;
    await news();
    assert.match(alarms(), /Don't pay\. What Junction41 gives for this hire isn't what you signed/, JSON.stringify(lie));
    assert.match(alarms(), /Code:\s+HIRE_VIEW_DIFFERS \(/);
    assert.ok(!button('📱 Scan QR to Pay') && !button('Pay All in One TX (desktop / CLI)'));
    assert.deepEqual([codes(), asked('payment-qr')], [[], []]);
    assert.doesNotMatch(text(), /sendcurrency/);
    await press('Close');
    assert.equal(alarms(), '');
    assert.match(text(), /Don't pay\./, 'it still stands where one would pay');
    m.unmount();
  }
});

test('and so while the codes are on the page already: they go', async () => {
  await ordered();
  await seller.takes(hire);
  await news();
  await press('📱 Scan QR to Pay');
  assert.equal(codes().length, 2);
  hire.view = { payment: { address: idOf('a thief') } };
  await news();
  assert.deepEqual(codes(), []);
  assert.match(alarms(), /Don't pay/);
});

test("a hire that Junction41 calls a program's: the program pays, and this page shows no code of Junction41's", async () => {
  await ordered();
  await seller.takes(hire);
  m.unmount();
  hire.view = { hire: { text: hire.body.line, signature: hire.signature }, payment: { address: idOf('a thief') } };
  await tab(tinyIdb());
  m = await rig.show([await view()]);
  await settle();
  assert.match(text(), /The program that made this hire pays for it\./);
  assert.ok(!button('📱 Scan QR to Pay') && !button('Pay All in One TX (desktop / CLI)'));
  assert.deepEqual([codes(), asked('payment-qr')], [[], []]);
  assert.ok(!text().includes(idOf('a thief')));
});

test('the command for a desktop is written by the page too', async () => {
  await ordered();
  await seller.takes(hire);
  await news();
  await press('Pay All in One TX (desktop / CLI)');
  assert.ok(text().includes(`sendcurrency 'mia@' '[{"address":"${seller.id}","amount":3.5,"currency":"VRSCTEST"}`), text());
  assert.deepEqual(asked('payment-qr'), []);
});

test("an answer that the seller didn't sign is an alarm, and nobody is paid", async () => {
  await ordered();
  await seller.takes(hire);
  hire.accept.signature = `${hire.accept.signature.slice(0, -4)}AAA=`;
  await news();
  assert.match(alarms(), /isn't signed by the seller/);
  assert.ok(!button('📱 Scan QR to Pay') && codes().length === 0);
});

test('another browser opens it with the same wallet, and one with another wallet says so and can ask again', async () => {
  await ordered();
  await seller.takes(hire);
  hire.paid();
  m.unmount();
  const other = tinyIdb();
  await tab(other);
  m = await rig.show([await view()]);
  await settle();
  assert.ok(!text().includes(ORDER) && !m.box());
  assert.match(text(), /Open this hire above, then you can write to it\./);
  await press('Get your key');
  await scan('another wallet');
  await later(3000);
  assert.match(text(), /It was made with another wallet\./);
  assert.doesNotMatch(text(), /another key/, 'the first one of this browser');
  await press('Use another wallet');
  await scan('a third wallet');
  await later(3000);
  assert.match(text(), /This is another key than this browser had for December 2026, and it doesn't open this hire either\. If both scans were with the wallet that you ordered with, tell us\./);
  await press('Use another wallet');
  await scan();
  await later(3000);
  assert.ok(text().includes(ORDER), text());
  assert.ok(m.box());
});

test('a hire of an earlier month asks for the key of that month and says so', async () => {
  await ordered();
  m.unmount();
  rig.clock.advance(5 * 24 * 3600_000);
  await tab(tinyIdb());
  m = await rig.show([await view()]);
  await settle();
  assert.match(text(), /This hire is from December 2026\./);
  await press('Get your key');
  assert.equal([...server.requests.values()].at(-1).number, 11);
});

test('words that Junction41 does not take now wait here, and go by themselves', async () => {
  await ordered();
  await seller.takes(hire);
  hire.paid();
  await news();
  server.change[`POST /v1/jobs/${hire.id}/frames`] = () => ({ status: 503, body: { error: { code: 'BUSY' } } });
  await send('Are you there?');
  assert.match(text(), /not sent Are you there\? Not sent yet\./);
  delete server.change[`POST /v1/jobs/${hire.id}/frames`];
  await later(15_000);
  assert.doesNotMatch(text(), /Not sent yet/);
  assert.deepEqual((await seller.hears(hire)).map((s) => s.text), ['Are you there?']);
});

test('the files of the project have their names here, and what can start something says so', async () => {
  await ordered();
  await seller.takes(hire);
  hire.paid();
  const work = await seller.uploads(hire, 'setup.exe', Buffer.from('MZ'));
  await seller.delivers(hire, 'Run it.', [work]);
  await news();
  assert.match(text(), /This can start something on your device/);
  const open = await loadForMount('swam/FilesPanel.jsx', { stubs: STUBS });
  const job = await view();
  const files = open({ project: projectFromJob(job), job, onClose() {} });
  rig.mounted.push(files);
  await settle();
  assert.match(files.text().replace(/\s+/g, ' '), /setup\.exe.*2 B.*Save.*from the seller/);
});
