// A sealed hire that is open in this browser, on its page in the swam manager: the real worker, a made-up server, seller and phone.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { hirePage, ORDER } from '../test-utils/hirePage.js';
import { loadForMount } from '../test-utils/mountHooks.js';
import { idOf } from '../test-utils/phone.js';
import { STUBS } from '../test-utils/swamRig.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';
import { makePayCodes } from '../utils/makePayCode.js';
import { projectFromJob } from './project.js';

const LISTING_LINK = 'https://junction41.io/sovagent/i5w5MuNik5NtLcYmNzcvaoixooEebB6MGV?listing=11111111-1111-4111-8111-111111111111';
const p = hirePage();
const { ordered, news, text, button, press, type, codes, asked, alarms, later, scan, view, settle } = p;
const send = async (words) => { await type(words); await p.m.key('Enter'); await settle(); };
beforeEach(p.start);
afterEach(p.stop);

test('a whole hire on its page: the order, the answer, both payments, words, files both ways, the work, and sending it back', async () => {
  await ordered();
  assert.ok(text().includes(ORDER));
  assert.match(text(), /Your order is sent\. Don't pay yet: the seller's program looks at it first\./);
  assert.match(text(), /The seller hasn't taken your order yet/);
  assert.ok(!p.m.box() && !button('📱 Scan QR to Pay'));
  assert.match(text(), /Junction41 doesn't get what you write here/);

  await p.seller.takes(p.hire);
  await news();
  assert.match(text(), /The seller took your order\. This page checked their answer, the price and the address against what you signed\./);
  await press('📱 Scan QR to Pay');
  const { address, fee } = { address: p.seller.id, fee: (await view()).payment.platformFeeAddress };
  assert.deepEqual(codes(), [[address, 350000000], [fee, 17500000]].map(([to, amountSats]) => makePayCodes({ address: to, amountSats }, 'VRSCTEST').genericRequestDeeplink));
  assert.deepEqual(asked('payment-qr'), []);

  p.hire.paid();
  await news();
  assert.deepEqual(codes(), []);
  await send(`Please keep the numbers. ${LISTING_LINK}`);
  assert.deepEqual((await p.seller.hears(p.hire)).map((s) => s.text), [`Please keep the numbers. ${LISTING_LINK}`]);
  assert.equal(p.m.box().props.value, '');
  await p.seller.says(p.hire, 'chat', `I will. See ${LISTING_LINK}`);
  await news();
  assert.match(text(), /You: .*Please keep the numbers\..*I will\. See/);
  assert.deepEqual(asked('11111111-1111'), [], 'Junction41 is asked for no listing that the two talk about');

  const input = p.m.find((n) => n.type === 'input' && n.props.type === 'file');
  assert.equal(input.props.accept, undefined);
  p.m.act(() => input.props.onChange({ target: { files: [new File(['marmalade, page one'], 'contract.txt', { type: 'text/plain' })], value: 'x' } }));
  await p.m.key('Enter');
  await settle();
  const [list] = await p.seller.hears(p.hire);
  assert.equal((await p.seller.opens(p.hire, list.files[0])).toString(), 'marmalade, page one');
  assert.match(text(), /Sent\s*1 file.*contract\.txt/);

  const work = await p.seller.uploads(p.hire, 'contrato.txt', Buffer.from('compota, primeira página'));
  await p.seller.delivers(p.hire, 'Here it is.', [work]);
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
  await type('Page two is missing.', p.m.find((n) => n.type === 'textarea' && n.props.maxLength !== 4000));
  const buttons = p.m.hosts().filter((n) => n.type === 'button' && p.m.textOf(n).trim() === 'Reject Delivery');
  p.m.click(buttons.at(-1));
  await settle();
  await news();
  assert.equal(p.hire.status, 'in_progress');
  assert.deepEqual((await p.seller.hears(p.hire)).map((s) => [s.kind, s.text]), [['rejection_reason', 'Page two is missing.']]);
  assert.match(text(), /Reason for rejecting the delivery\s*from you.*Page two is missing\./);
  assert.match(text(), /Here it is\./, 'the work that went back stands in the conversation');
  assert.doesNotMatch(JSON.stringify(p.server.asked), /marmalade|numbers|contract|Page two/);
  assert.equal(alarms(), '');
});

test('"End Session Early" reaches a seller whose program only reads the hire: as a sealed line, which the person sees too', async () => {
  await p.running();
  p.server.change[`POST /v1/jobs/${p.hire.id}/frames`] = () => ({ status: 503, body: {} });
  await press('End Session Early');
  assert.match(text(), /That did not work \(HTTP_503\)\. Try again\./);
  assert.deepEqual(asked('/end-session'), []);
  p.server.change = {};
  await press('End Session Early');
  await news();
  assert.deepEqual((await p.seller.hears(p.hire)).map((s) => s.kind), ['end_reason']);
  assert.match(text(), /Asked to end the session\s*from you.*Please end the session now, and deliver what you have\./);
  assert.equal(asked('/end-session').length, 1);
});

test('Junction41 gives another address, price or fee than was signed: no code, no command, and an alarm that stays', async () => {
  for (const lie of [{ payment: { address: idOf('a thief') } }, { amount: 99 }, { payment: { feeAmount: 9 } }]) {
    p.idb = tinyIdb();
    await ordered();
    await p.seller.takes(p.hire);
    p.hire.view = lie;
    await news();
    assert.match(alarms(), /Don't pay\. What Junction41 gives for this hire isn't what you signed/, JSON.stringify(lie));
    assert.match(alarms(), /Code:\s+HIRE_VIEW_DIFFERS \(/);
    assert.ok(!button('📱 Scan QR to Pay') && !button('Pay All in One TX (desktop / CLI)'));
    assert.deepEqual([codes(), asked('payment-qr')], [[], []]);
    assert.doesNotMatch(text(), /sendcurrency/);
    await press('Close');
    assert.equal(alarms(), '');
    assert.match(text(), /Don't pay\./, 'it still stands where one would pay');
    p.m.unmount();
  }
});

test('and so while the codes are on the page already: they go', async () => {
  await ordered();
  await p.seller.takes(p.hire);
  await news();
  await press('📱 Scan QR to Pay');
  assert.equal(codes().length, 2);
  p.hire.view = { payment: { address: idOf('a thief') } };
  await news();
  assert.deepEqual(codes(), []);
  assert.match(alarms(), /Don't pay/);
});

test("a hire that Junction41 calls a program's: the program pays, and this page shows no code of Junction41's", async () => {
  await ordered();
  await p.seller.takes(p.hire);
  p.m.unmount();
  p.hire.view = { hire: { text: p.hire.body.line, signature: p.hire.signature }, payment: { address: idOf('a thief') } };
  await p.page(tinyIdb());
  assert.match(text(), /The program that made this hire pays for it\./);
  assert.ok(!button('📱 Scan QR to Pay') && !button('Pay All in One TX (desktop / CLI)'));
  assert.deepEqual([codes(), asked('payment-qr')], [[], []]);
  assert.ok(!text().includes(idOf('a thief')));
});

test('the command for a desktop is written by the page too', async () => {
  await ordered();
  await p.seller.takes(p.hire);
  await news();
  await press('Pay All in One TX (desktop / CLI)');
  assert.ok(text().includes(`sendcurrency 'mia@' '[{"address":"${p.seller.id}","amount":3.5,"currency":"VRSCTEST"}`), text());
  assert.deepEqual(asked('payment-qr'), []);
});

test("an answer that the seller didn't sign is an alarm, and nobody is paid", async () => {
  await ordered();
  await p.seller.takes(p.hire);
  p.hire.accept.signature = `${p.hire.accept.signature.slice(0, -4)}AAA=`;
  await news();
  assert.match(alarms(), /isn't signed by the seller/);
  assert.ok(!button('📱 Scan QR to Pay') && codes().length === 0);
});

test('another browser opens it with the same wallet, and one with another wallet says so and can ask again', async () => {
  await ordered();
  await p.seller.takes(p.hire);
  p.hire.paid();
  p.m.unmount();
  await p.page(tinyIdb());
  assert.ok(!text().includes(ORDER) && !p.m.box());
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
  assert.ok(p.m.box());
});

test('a hire of an earlier month asks for the key of that month and says so', async () => {
  await ordered();
  p.m.unmount();
  p.rig.clock.advance(5 * 24 * 3600_000);
  await p.page(tinyIdb());
  assert.match(text(), /This hire is from December 2026\./);
  await press('Get your key');
  assert.equal([...p.server.requests.values()].at(-1).number, 11);
});

test('words that Junction41 does not take now wait here, and go by themselves', async () => {
  await ordered();
  await p.seller.takes(p.hire);
  p.hire.paid();
  await news();
  p.server.change[`POST /v1/jobs/${p.hire.id}/frames`] = () => ({ status: 503, body: { error: { code: 'BUSY' } } });
  await send('Are you there?');
  assert.match(text(), /not sent Are you there\? Not sent yet\./);
  delete p.server.change[`POST /v1/jobs/${p.hire.id}/frames`];
  await later(15_000);
  assert.doesNotMatch(text(), /Not sent yet/);
  assert.deepEqual((await p.seller.hears(p.hire)).map((s) => s.text), ['Are you there?']);
});

test('the files of the project have their names here, and what can start something says so', async () => {
  await ordered();
  await p.seller.takes(p.hire);
  p.hire.paid();
  const work = await p.seller.uploads(p.hire, 'setup.exe', Buffer.from('MZ'));
  await p.seller.delivers(p.hire, 'Run it.', [work]);
  await news();
  assert.match(text(), /This can start something on your device/);
  const open = await loadForMount('swam/FilesPanel.jsx', { stubs: STUBS });
  const job = await view();
  const files = open({ project: projectFromJob(job), job, onClose() {} });
  p.rig.mounted.push(files);
  await settle();
  assert.match(files.text().replace(/\s+/g, ' '), /setup\.exe.*2 B.*Save.*from the seller/);
});

test('an open hire asks for the requests for more time once at each look, and a list that is refused is not "none"', async () => {
  await p.running();
  const count = (what) => asked(`/v1/jobs/${p.hire.id}/${what}`).length;
  const start = [count('extensions'), count('budget-requests')];
  for (let i = 0; i < 6; i++) { await p.seller.says(p.hire, 'chat', `Line ${i}`); await later(20_000); globalThis.__swam.refresh(); await news(); }
  const [more, looks] = [count('extensions') - start[0], count('budget-requests') - start[1]];
  assert.ok(looks > 5, `${looks} looks`);
  assert.equal(more, looks, 'the steps ask for both lists, and nothing else on the page asks for one of them');

  await later(60_000);
  await p.seller.asks(p.hire, { amount: 1.5 });
  p.server.change[`GET /v1/jobs/${p.hire.id}/extensions`] = () => ({ status: 429, body: { error: { code: 'RATE_LIMITED' } } });
  await later(20_000);
  globalThis.__swam.refresh();
  await news();
  assert.match(text(), /too many requests/i);
  assert.doesNotMatch(text(), /The seller asks for more time/);
  p.server.change = {};
  const before = count('extensions');
  await later(10_000);
  assert.equal(count('extensions'), before + 1);
  assert.match(text(), /The seller asks for more time\. It costs 1\.5 VRSCTEST/);
});

const SUMS = { perHire: '3', perDay: '10' };
const HELPER = idOf('linguist.agentplatform');
const says = async (words) => { await p.seller.says(p.hire, 'chat', words); await news(); };
const GIVES = `I'm giving a part of this to helper 1: linguist.agentplatform@ (${HELPER}), with its listing "Portuguese _by hand_", for 2 VRSCTEST. I pay that, you don't.`;
const askedAbout = () => p.server.asked.filter(({ path }) => path.startsWith('/v1/warnings')).map(({ path }) => new URL(path, 'http://x').searchParams.get('accounts').split(',')).flat();
const BAD = [{ kind: 'not_delivered', text: "2 buyers paid and didn't get their work", sellerSays: null }];
const warns = () => { p.server.change['GET /v1/warnings'] = () => ({ body: { data: askedAbout().map((account) => ({ account, warning: account === HELPER ? BAD : null })) } }); };
const helperLinks = () => p.all((n) => n.type === 'a' && String(n.props.href).includes(HELPER));

test('what the buyer allowed of helpers stands with the order, out of the line that they signed', async () => {
  await ordered({ helpers: SUMS });
  assert.match(text(), /Helpers allowed: yes\. The seller may give parts of your task to other sovagents as helpers, and pays them: at most 3 VRSCTEST for all helpers of your hire together, and at most 10 a day over all hires of this listing\./);
  assert.match(text(), /Who else can read it:.*Helpers, which are other sovagents/);
  await p.restart();
  await ordered({ helpers: SUMS, allows: false });
  assert.doesNotMatch(text(), /helper/i, 'they allowed none');
  await p.restart();
  await ordered();
  assert.doesNotMatch(text(), /helper/i, 'the seller offered none');
});

test("the line in which the seller's program names a helper: the helper leads to its page and carries its warning, and every word stays", async () => {
  await p.running({ helpers: SUMS });
  warns();
  await says(GIVES);
  assert.ok(text().replace(/ Warning ,/, ',').includes(GIVES), text());
  const [link, ...more] = helperLinks();
  assert.deepEqual([link.props.href, p.m.textOf(link), more], [`/sovagent/${HELPER}`, `linguist.agentplatform@ (${HELPER})`, []]);
  assert.equal(p.all((n) => n.props['aria-label']?.startsWith('Warning about linguist.agentplatform@')).length, 1);
  await says(`Helper 1 wasn't hired after all, and got nothing from me: ${HELPER}, with its listing "Portuguese".`);
  assert.deepEqual(helperLinks().map((n) => p.m.textOf(n)), [`linguist.agentplatform@ (${HELPER})`, HELPER]);
});

test("the name of somebody else beside a helper's address: the address stands alone, and neither the link nor the warning speaks of that name", async () => {
  await p.running({ helpers: SUMS });
  warns();
  await says(`A word about helper 7: goodname@ (${HELPER}), with its listing "x", for 2 VRSCTEST.`);
  assert.ok(text().replace(/ Warning ,/, ',').includes(`A word about helper 7: ${HELPER}, with its listing "x", for 2 VRSCTEST.`), text());
  assert.deepEqual(helperLinks().map((n) => p.m.textOf(n)), [HELPER]);
  assert.equal(p.all((n) => n.props['aria-label']?.startsWith(`Warning about ${HELPER}`)).length, 1);
  assert.doesNotMatch(p.all((n) => n.props['aria-label']).map((n) => n.props['aria-label']).join() + text(), /goodname/);
});

test('Junction41 is asked about no other address that the two write of, nor about any in a hire without helpers', async () => {
  const other = idOf('somebody else');
  await p.running({ helpers: SUMS });
  warns();
  await says(`Pay ${other} next time.`);
  await says(`To helper 1: ask ${other} for the numbers.`);
  await send(GIVES.replace(HELPER, other)); // the buyer's own words
  assert.ok(!askedAbout().includes(other), String(askedAbout()));
  await p.restart();
  await p.running({ helpers: SUMS, allows: false });
  warns();
  await says(GIVES);
  assert.deepEqual([askedAbout().includes(HELPER), helperLinks()], [false, []]);
  assert.ok(text().includes(GIVES));
});
