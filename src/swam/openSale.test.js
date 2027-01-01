// Data and skills that were ordered sealed, on their page in the swam manager, with the real worker: what was ordered, what is paid and when, opening it, and
// what the buyer does when it isn't what they ordered.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { released } from '../test-utils/dataSeller.js';
import { hirePage } from '../test-utils/hirePage.js';
import { verusLib } from '../test-utils/hireTab.js';
import { FEE_R, payCode } from '../test-utils/payCodes.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';
import { makePayCodes } from '../utils/makePayCode.js';

const p = hirePage();
const { bought, news, text, button, press, codes, asked, all } = p;
let real;
beforeEach(async () => { real = globalThis.URL; await p.start(); });
afterEach(() => { globalThis.URL = real; p.stop(); });

const TOP = { buy: 'rows', where: [{ field: 'title', op: 'contains', value: 'Film 1' }], sort: { field: 'rank', dir: 'desc' }, limit: 5 };
const seen = (side) => ({ leg: `hire:${p.hire.id}`, side, txid: (side === 'fee' ? 'f1' : 'a1').repeat(32), confirmations: 0, required: 1 });
const seesPaid = (...sides) => { p.hire.view = { ...p.hire.view, paymentsSeen: sides.map(seen) }; };
const codeFor = (address, amountSats, lastBlock = null) => makePayCodes({ address, amountSats, lastBlock }, 'VRSCTEST').genericRequestDeeplink;
const label = (words) => all((n) => n.type === 'label' && p.m.textOf(n).trim().startsWith(words)).at(-1);
const box = () => all((n) => n.type === 'input' && n.props.type === 'checkbox')[0];
const tick = async () => { p.m.act(() => box().props.onChange({ target: { checked: true } })); await p.settle(); };
/** The files that the page has made, by the name to save them under. */
function files() {
  const made = [];
  globalThis.URL = Object.assign(class extends real {}, { createObjectURL: (blob) => `blob:${made.push(blob) - 1}`, revokeObjectURL() {} });
  return async (name) => made[Number(all((n) => n.type === 'a' && n.props.download?.endsWith(name))[0].props.href.slice(5))].text();
}
async function ready(id, question, how) {
  await bought(id, question);
  await p.seller.sells(p.hire, how);
  await news();
}
async function here(...rest) {
  await ready(...rest);
  released(p.hire);
  await news();
}

test('from the order to the yes: what was ordered, both payments by what the order says, the data checked and saved, and accepted', async () => {
  await bought('movies', TOP);
  assert.match(text(), /You: ?At most 5 rows of movies where title contains ‘Film 1’.*Being prepared ?Waiting for the seller to get your data ready/);
  assert.match(text(), /5 rows, 150 B, for 0\.005 VRSCTEST and Junction41's fee of 0\.00025 VRSCTEST/);
  for (const [name, value] of [['Dataset', 'movies'], ['Edition', '3'], ['Rows', '5'], ['Limit', '5']]) assert.match(text(), new RegExp(`${name} ?${value}\\b`), name);
  assert.doesNotMatch(text(), /sealTo|\{"|null|undefined|Accept/);
  const inPlace = (name) => p.m.textOf(all((n) => n.props.className === name)[0]).replace(/\s+/g, ' ');
  assert.match(inPlace('swam-log'), /^\s*Junction41 doesn't get what you write here.*Junction41 sees what was paid and how large the delivery is\. From that, what you bought can often be narrowed down/);
  assert.doesNotMatch(inPlace('swam-notices'), /Junction41/, 'on a phone these lines would leave no room for the order, so they go with the conversation');
  assert.ok(button('Cancel'));
  assert.deepEqual([codes(), button('Pay')], [[], undefined]);

  await p.seller.sells(p.hire);
  await news();
  assert.match(text(), /Ready to pay ?Your data is ready and stored\. Pay before /);
  await press('Pay');
  assert.match(text(), /1 of 2: Junction41's fee, 0\.00025 VRSCTEST/);
  assert.deepEqual(codes(), [codeFor(FEE_R, 25000)]);
  assert.doesNotMatch(text(), /Delivered|or skill/);
  seesPaid('fee');
  await news();
  assert.deepEqual(codes(), [codeFor(p.seller.id, 500000)]);
  seesPaid('fee', 'labour');
  await news();
  assert.deepEqual(codes(), []);
  assert.match(text(), /Both payments are here/);

  const saved = files();
  released(p.hire);
  await news();
  assert.match(text(), /Ready to open/);
  assert.ok(!text().includes('Scan again') && !asked('/seal/key').length, 'no other scan');
  await press('Open your data');
  assert.match(text(), /Your data is open ?5 rows, .* Every row fits what you asked for, and was in edition 3 when the seller published it\./);
  assert.match(text(), /Nothing is saved yet\./);
  assert.deepEqual((await saved('.jsonl')).trim().split('\n').map((l) => JSON.parse(l).rank), [19, 18, 17, 16, 15]);
  assert.match(text(), /After that a dispute isn't possible any more/);
  await press('Accept what you got');
  await press('Go on with your phone');
  await p.server.phoneSigns('a buyer');
  await p.later(5_000);
  await news();
  assert.equal(p.hire.status, 'completed');
  assert.match(text(), /Your data is open/, 'what is open stays');
  const sent = p.server.asked.filter(({ method }) => method !== 'GET').map((c) => JSON.stringify([c.path, c.body]));
  assert.ok(sent.length > 1 && !sent.some((c) => /movies|Film 1|"rank"/.test(c)), 'nothing that was sent says what was bought');
  assert.ok(!p.server.asked.some(({ path }) => path.includes('movies')), 'and no address that was asked for');
});

test('nobody pays before the seller\'s list was held against the order, and never by what Junction41 says', async () => {
  await ready('movies', TOP, { manifest: { rows: 4 } });
  assert.match(text(), /Before you pay.*Don't pay\. What the seller has ready isn't what you ordered\. An order that isn't paid ends by itself\./);
  assert.deepEqual([codes(), button('Pay'), asked('payment-qr')], [[], undefined, []]);
  assert.equal(all((n) => n.type === 'button' && /Pay/.test(p.m.textOf(n))).length, 0, 'nor any other button to pay');

  await p.restart();
  await bought('guide');
  p.hire.code = () => ({ address: p.seller.id, amount: 9, currency: 'VRSCTEST', deeplink: 'x', genericRequestDeeplink: codeFor('iJSViNY8UqU88smnEA2PHB3ovgqk21mRBP', 900000000) });
  await p.seller.sells(p.hire);
  await news();
  await press('Pay');
  assert.deepEqual(codes(), [codeFor(FEE_R, 12500000)], 'the page writes the code itself');

  await p.restart();
  await bought('guide');
  p.hire.view = { payment: { address: 'iJSViNY8UqU88smnEA2PHB3ovgqk21mRBP' } };
  await p.seller.sells(p.hire);
  await news();
  assert.match(text(), /Don't pay\..*isn't what you signed \(PayTo\)/);
  assert.deepEqual([codes(), button('Pay')], [[], undefined]);
});

test('the hour to pay is over: it can still be paid, and is held as before', async () => {
  await ready('guide');
  Object.assign(p.hire, { status: 'cancelled' });
  Object.assign(p.hire.sale, { stage: 'expired', partsExpireAt: p.hire.sale.payUntil });
  await news();
  assert.match(text(), /The hour to pay is over, but you can still get your data/);
  p.hire.code = () => payCode(FEE_R, 0.125, { lastBlock: 1400090 });
  await press('Pay');
  assert.deepEqual(codes(), [codeFor(FEE_R, 12500000, 1400090)], 'the code ends where Junction41 says that it takes nothing more');
});

test('an order can be taken back before it is ready', async () => {
  await bought('guide');
  p.server.change[`POST /v1/jobs/${p.hire.id}/cancel`] = (body) => { assert.deepEqual(body, {}); p.hire.status = 'cancelled'; p.hire.sale.stage = 'closed'; p.hire.sale.sealedAt = null; return { body: { data: {} } }; };
  await press('Cancel');
  await news();
  assert.match(text(), /You cancelled this order before its data was ready/);
  const link = all((n) => n.type === 'a' && p.m.textOf(n) === 'Ask again')[0];
  assert.match(link.props.href ?? link.props.to, /dataset=guide/);
});

test('a skill is called one, and its files are looked at', async () => {
  await ready('tidy-notes');
  assert.match(text(), /Your skill is ready and stored\./);
  assert.match(text(), /Skill ?tidy-notes/);
  assert.doesNotMatch(text(), /\bdata\b/i);
  released(p.hire);
  await news();
  files();
  await press('Open your skill');
  assert.match(text(), /Your skill is here/);
  assert.ok(all((n) => n.type === 'a' && n.props.download === 'tidy-notes.zip')[0]);
});

test('the tab and the map call a skill a skill, in the browser that ordered it and in one that opened it', async () => {
  const kind = () => globalThis.__swam.projects[0].root.kind;
  await bought('tidy-notes');
  assert.equal(kind(), 'skill');
  p.m.unmount();
  const other = tinyIdb();
  await p.page(other);
  assert.equal(kind(), 'goods');
  await press('Get your key');
  await p.scan();
  await p.later(3000);
  assert.equal(kind(), 'skill');
  p.m.unmount();
  await p.page(other);
  assert.equal(kind(), 'skill', 'and it is kept');
});

test('it isn\'t what was ordered: a dispute, and Junction41 gets to see the sale only if the person ticks that', async () => {
  const wrong = { content: new TextEncoder().encode('# Another\n') };
  await here('guide', undefined, wrong);
  files();
  await press('Open your data');
  assert.match(text(), /This isn't what you ordered.*It isn't edition 3 as the seller published it\./);
  await press('Open a dispute');
  assert.match(text(), /the seller has 24 hours to send the right data, once/);
  assert.match(text(), /This page checked your data, and it isn't what you ordered/);
  assert.match(text(), /Without it nobody checks the data for you, and the seller can reject the dispute\./);
  assert.equal(box().props.checked, false);
  assert.ok(label('Let Junction41 check this sale'));
  await p.type('It is about marmalade.', p.field('What is wrong?'));
  await tick();
  await press('Go on with your phone');
  assert.ok(!p.server.asked.some((a) => a.path.endsWith('/challenge') && a.body.includes('"proof"')));
  await p.server.phoneSigns('a buyer');
  await p.later(5_000);
  await news();
  assert.equal(p.hire.status, 'disputed');
  assert.equal(JSON.parse(p.hire.shown.text).dataset, 'guide');
  assert.match(text(), /In dispute/);

  await p.restart();
  await here('guide');
  await press('Open a dispute');
  assert.match(text(), /You haven't opened the data on this page, so it has checked nothing\./);
  await p.type('I wanted another one.', p.field('What is wrong?'));
  await press('Go on with your phone');
  await p.server.phoneSigns('a buyer');
  await p.later(5_000);
  assert.deepEqual([p.hire.status, p.hire.proof], ['disputed', undefined]);
});

test('sent a second time: the new one opens, and a dispute about it always goes with the proof', async () => {
  await here('guide', undefined, { content: new TextEncoder().encode('# Wrong!!\n') });
  files();
  await press('Open your data');
  p.m.click(all((n) => n.type === 'a' && n.props.download)[0]);
  await p.settle();
  assert.match(text(), /Check that it is in your downloads before you leave this page\./);
  p.hire.status = 'disputed';
  await news();
  await p.seller.sellsAgain(p.hire);
  p.hire.status = 'delivered';
  await news();
  assert.match(text(), /The seller has sent the data again\. What is open here is what they sent first\./);
  assert.match(text(), /Stored what you ordered ?from the seller/, 'the first one, as something that was');
  await press('Open the new data');
  assert.match(text(), /Your data is open.*Nothing is saved yet\./, 'only the first one was saved');
  await press('Open a dispute');
  assert.equal(box(), undefined);
  assert.match(text(), /The first data of this order was wrong, so Junction41 checks this data too/);
  await p.type('Still wrong, I think.', p.field('What is wrong?'));
  await press('Go on with your phone');
  await p.server.phoneSigns('a buyer');
  await p.later(5_000);
  assert.deepEqual([p.hire.status, Boolean(p.hire.proof)], ['disputed', true]);
});

test('a download that breaks off says so, and opening it again goes on', async () => {
  await here('guide');
  files();
  p.server.change[`GET /v1/jobs/${p.hire.id}/sealed/1/parts/1`] = () => ({ status: 403, body: { error: { code: 'NOT_NOW', message: 'Not at the moment.' } } });
  await press('Open your data');
  assert.match(text(), /Junction41 doesn't hand over the data now\. Nothing was saved\. Try again later\./);
  p.server.change = {};
  await press('Open your data');
  assert.match(text(), /Your data is open/);

  await p.restart();
  await here('movies', TOP); // the rows, and the proof for them
  files();
  p.server.change[`GET /v1/jobs/${p.hire.id}/sealed/1/parts/2`] = () => ({ status: 403, body: { error: { code: 'NOT_NOW', message: 'Not at the moment.' } } });
  await press('Open your data');
  assert.match(text(), /What has come so far stays here until you load this page again: opening it once more goes on from there\./);
  p.server.change = {};
  await press('Open your data');
  assert.match(text(), /Your data is open/);
  assert.deepEqual([1, 2].map((no) => p.server.asked.filter((a) => a.path.endsWith(`/parts/${no}`)).length), [1, 2], 'what was here is not asked for again');
});

test('trouble that needn\'t be the seller\'s: what to do if it stays, as long as a dispute can be opened', async () => {
  await here('guide');
  files();
  const { parts } = p.hire;
  p.hire.saleSays = { parts: [] };
  await press('Open your data');
  assert.match(text(), /Junction41 doesn't have the files that the seller signed for\. Load the page again\. They may only be late\..*If it stays so, open a dispute before 4 Jan, 13:00\./);
  assert.ok(!/If it stays so/.test(text().replace(/If it stays so/, '')), 'once');
  p.hire.status = 'disputed';
  await news();
  assert.doesNotMatch(text(), /If it stays so/);
  p.hire.status = 'delivered';
  Object.assign(p.hire, { saleSays: undefined, parts });
  await news();
  await press('Open your data');
  assert.match(text(), /Your data is open/);
  assert.doesNotMatch(text(), /If it stays so/);
});

test('what doesn\'t open with the key of the order is the seller\'s fault, and the dispute says so', async () => {
  const { address } = (await verusLib()).zGetEncryptionAddress(new Uint8Array(32).fill(7), new Uint8Array(20), new Uint8Array(20), 0);
  await here('guide', undefined, { sealTo: Buffer.from(address).toString('hex') });
  files();
  await press('Open your data');
  assert.doesNotMatch(text(), /Your data is open/);
  await press('Open a dispute');
  assert.match(text(), /It doesn't open with the key of this order\./);
});

test('where the order isn\'t open: both words, nothing to pay, and where it opens', async () => {
  await ready('guide');
  p.m.unmount();
  await p.page(tinyIdb());
  assert.match(text(), /Your data or skill is ready and stored/);
  assert.match(text(), /Open this hire first\. This page shows what to pay once it has checked the price and the address against what you signed\./);
  assert.deepEqual([codes(), button('Pay')], [[], undefined]);
  assert.doesNotMatch(text(), /guide|null|undefined/);
  released(p.hire);
  await news();
  assert.match(text(), /It opens here once this hire is open in this browser\./);
  assert.equal(button('Open your data'), undefined);
});

test('without the key of the order nobody can prove what came: that is said beside the dispute, and what was sent again has none here', async () => {
  await here('guide');
  p.m.unmount();
  await p.page(tinyIdb());
  assert.match(text(), /You can't open this hire any more\?.*Without the key nobody checks the data or skill for you, and the seller can reject the dispute\./);
  assert.ok(button('Open a dispute without words'));
  p.hire.sale.deliveryNumber = 2;
  await news();
  assert.match(text(), /The seller has sent this a second time, so a dispute about it goes only with a proof, and only a browser that opens this hire can make one\. Open this hire here with one scan of the wallet that you ordered with\. You can open a dispute until 4 Jan, 13:00\./);
  assert.equal(button('Open a dispute without words'), undefined);
});

test('an order that a program made: that program pays and opens it', async () => {
  await ready('guide');
  p.m.unmount();
  p.hire.view = { hire: { text: p.hire.body.line, signature: p.hire.signature, form: 'signmessage' } };
  await p.page(tinyIdb());
  assert.match(text(), /The program that made this hire pays for it/);
  assert.deepEqual([codes(), button('Pay')], [[], undefined]);
  released(p.hire);
  await news();
  assert.match(text(), /The program that made this hire opens it\./);
  assert.ok(button('Confirm with a command'));
  await press('Dispute');
  assert.match(text(), /This order was made with a program, and only that program has the key to the data or skill\. A dispute that is filed here goes without it, so Junction41 doesn't check the data or skill\./);
  assert.ok(button('File Dispute'));
  await press('Close');

  p.hire.sale.deliveryNumber = 2;
  await news();
  await press('Dispute');
  assert.match(text(), /The first data or skill of this order was wrong, so Junction41 checks this data or skill too, and needs the key for it\. This order was made with a program, and only that program has the key: open the dispute with that program\./);
  assert.equal(button('File Dispute'), undefined, 'no button that can do nothing');
});
