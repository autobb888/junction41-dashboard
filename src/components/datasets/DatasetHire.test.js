// The hire window of a dataset, up to its price: what to buy, the question, and the seller's exact price for it. Driven as a
// person does it; the server is made up, and answers what it is asked. What comes after the price: SaleHire.test.js.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { FOUR_KINDS, kindOfDataset } from '../../test-utils/datasetKinds.js';
import { fakeStorage } from '../../test-utils/fakeStorage.js';
import { loadModule } from '../../test-utils/loadModule.js';
import { installFakeTimers, loadForMount } from '../../test-utils/mountHooks.js';
import { datasetListing } from '../../utils/listing.js';

const { checkQuestion, questionHash } = await loadModule('sovdata/shared/index.ts');
const sha256 = (b) => new Uint8Array(createHash('sha256').update(b).digest());
const nothing = 'export default function Stub() { return null; }';
const load = () => loadForMount('components/HireModal.jsx', { stubs: {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__user, requireAuth: () => { globalThis.__signIns += 1; } }; }',
  './Toast': 'export function useToast() { return () => {}; }',
  './AuthenticityCard': nothing, './AuthenticityRulesLine': nothing,
  'sovdata/saleWorker.js': "export const browserProblem = () => null; export const startSaleWorker = () => { throw new Error('no key is made here'); };",
  'react-qr-code': "export default function QRCode() { throw new Error('nothing is signed here'); }",
} });

const price = (amount, currency = 'VRSCTEST') => ({ currency, amount });
const orchard = (over = {}) => kindOfDataset('orchard-2026', {
  title: 'Orchard 2026', rows: 48000, pricing: price('0.001'), wholePrice: price('4'),
  fields: [{ name: 'color', type: 'enum', values: ['red', 'green'] }, { name: 'variety', type: 'string' }, { name: 'weight_g', type: 'number' }, { name: 'organic', type: 'boolean' }], ...over,
});
const reply = (status, body) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => body, clone() { return this; } });
const refuse = (status, code, message) => () => reply(status, { error: { code, message } });

let asks; // every question that was asked for its price: { dataset, ...body }
let reads; // every dataset that was read again
let answer; // what the next price request gets: (the price of it, the question) => a reply
let sold; // what GET /v1/datasets/:seller/:id says: a dataset, a status, or a function that gives one
let timers;
let open;
beforeEach(() => {
  asks = []; reads = []; open = []; sold = 500;
  answer = (data) => reply(200, { data });
  globalThis.__user = { verusId: 'iBuyer', identityName: 'buyer' };
  globalThis.__signIns = 0;
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/', pathname: '/' }, history: { state: null } };
  globalThis.fetch = async (url, init = {}) => {
    const [, dataset, isPrice] = /^\/v1\/datasets\/iSeller\/([\w-]+)(\/price)?$/.exec(String(url)) ?? assert.fail(`not asked for: ${url}`);
    if (!isPrice) {
      reads.push(dataset);
      const now = await (typeof sold === 'function' ? sold() : sold);
      return typeof now === 'number' ? reply(now, {}) : reply(200, { data: now });
    }
    assert.equal(init.method, 'POST');
    const { edition, ...question } = JSON.parse(init.body);
    asks.push({ dataset, edition, ...question });
    return answer({ edition, editionSha256: 'ab'.repeat(32), buy: question.buy, rows: 214, bytes: 62464, price: '0.001', amount: '0.214', fee: '0.0107', currency: 'VRSCTEST', questionHash: questionHash(dataset, edition, question, { sha256 }) }, question);
  };
  timers = installFakeTimers(1_000_000);
});
afterEach(() => { open.forEach((m) => m.mounted && m.unmount()); timers.restore(); });
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };

async function hireWindow(dataset = orchard(), props = {}, options) {
  globalThis.sessionStorage = fakeStorage(); // nothing is left of the window before
  const mount = await load();
  const m = mount({ service: datasetListing(dataset), agent: { name: 'grove', id: 'iSeller' }, onClose: () => m.unmount(), onSuccess() {}, ...props }, options);
  open.push(m);
  await settle();
  m.fill = (label, value) => m.change(m.byLabel(label), value);
  m.press = async (label) => { m.click(m.button(label)); await settle(); };
  m.pick = (label) => m.act(() => m.byLabel(label).props.onChange({ target: { checked: true, value: m.byLabel(label).props.value } }));
  m.pass = async (seconds) => { m.act(() => timers.advance(seconds * 1000)); await settle(); };
  m.says = () => m.text().replace(/\s+/g, ' ').replace(/ (?=[:,.])/g, ''); // text() puts a space around a <b>
  m.has = (label) => { try { return Boolean(m.byLabel(label)); } catch { return false; } };
  m.offers = (text) => { try { return Boolean(m.button(text)); } catch { return false; } };
  m.problems = () => m.hosts().filter((n) => n.props.role === 'alert').map((n) => m.textOf(n).replace(/\s+/g, ' ').trim()).join(' | ');
  return m;
}
const CHECK = 'Check the price';
const FIND = 'Text to find in the rows (optional)';
const ORDER = 'Order (optional)';
const MOST = 'At most this many rows (optional)';
const PRICED = /214 rows, 61\.0 KB: 0\.214 VRSCTEST, plus 0\.0107 fee/;

test('what happens if the data is bad is said before the price, in the words of the server', async () => {
  const text = 'If the data is bad, the seller sends it again, or owes the price back.';
  assert.ok((await hireWindow(orchard({ ifBad: { sendAgainHours: 24, refundPercent: 100, text } }))).says().includes(text));
  assert.ok(!(await hireWindow()).says().includes('undefined'));
});

test('who reads the question and the data stands in the window, before the price', async () => {
  const says = (await hireWindow()).says();
  assert.match(says, /Junction41 can read this order, but not its data/);
  assert.match(says, /Junction41 reads the question and the messages, and in a dispute the data too/);
});

test('a seller by invitation: it stands in the window, before the price; the listing alone says it', async () => {
  const PICKS = /The seller picks who can order this\. If they haven't picked you yet, your order waits for their yes, and you aren't asked to pay before it\./;
  const { fetch } = globalThis;
  globalThis.fetch = async (url, init) => (/^\/v1\/services\//.test(url) ? reply(200, { data: { id: decodeURIComponent(url.split('/').at(-1)), sellerPicks: true } }) : url === '/v1/version' ? reply(200, { version: '1' }) : fetch(url, init));
  assert.match((await hireWindow()).says(), PICKS);
  globalThis.fetch = fetch;
  assert.doesNotMatch((await hireWindow()).says(), /picks who can order/);
  assert.match((await hireWindow(orchard(), { service: { ...datasetListing(orchard()), sellerPicks: true } })).says(), PICKS, 'as the page knew it');
});

// ── What to buy ─────────────────────────────────────────────────────────────
test('rows or everything is a choice only where both have a price; everything asks nothing more', async () => {
  for (const { dataset, says } of FOUR_KINDS) {
    const m = await hireWindow(dataset);
    assert.ok(m.says().includes(says), says);
    assert.equal(m.has('Some rows'), Boolean(dataset.pricing && dataset.wholePrice), dataset.datasetId);
    assert.equal(m.offers('Add a condition'), Boolean(dataset.pricing), dataset.datasetId);
    await m.press(CHECK);
    assert.equal(asks.at(-1).buy, dataset.pricing ? 'rows' : 'whole');
  }
  const m = await hireWindow();
  assert.deepEqual([m.byLabel('Some rows').props.checked, m.byLabel('Everything').props.checked], [true, false]);
  m.fill(FIND, 'ripe');
  m.fill(MOST, '50');
  m.pick('Everything');
  assert.deepEqual([m.byLabel('Some rows').props.checked, m.byLabel('Everything').props.checked], [false, true]);
  assert.deepEqual([FIND, ORDER, MOST].filter(m.has), []);
  assert.equal(m.offers('Add a condition'), false);
  assert.doesNotMatch(m.says(), /Your phone shows/);
  await m.press(CHECK);
  assert.deepEqual(asks.at(-1), { dataset: 'orchard-2026', edition: 3, buy: 'whole' });
  m.pick('Some rows');
  assert.deepEqual([m.byLabel(FIND).props.value, m.byLabel(MOST).props.value], ['ripe', '50'], 'what you typed is still there');
  assert.deepEqual([m.byLabel('Some rows').props.checked, m.byLabel('Everything').props.checked], [true, false]);
});

const SINCE = 'New since (optional)';
test('a dataset whose rows say when they were seen is asked for what is new since a day', async () => {
  const m = await hireWindow(orchard({ fields: [{ name: 'variety', type: 'string' }, { name: 'observed_at', type: 'number' }] }));
  assert.match(m.says(), /Only rows that were seen on this day or later\./);
  m.fill(SINCE, '2026-12-24');
  assert.match(m.says(), /Your phone shows.*observed_at gte 1798070400/);
  assert.doesNotMatch(m.says(), /Every row\./);
  await m.press(CHECK);
  assert.deepEqual(asks.at(-1).where, [{ field: 'observed_at', op: 'gte', value: 1798070400 }]);
  assert.equal((await hireWindow()).has(SINCE), false, 'no such column, no such field');
});

test('a whole question: conditions, text, order and a limit, and the lines the phone shows of it', async () => {
  const m = await hireWindow();
  assert.match(m.says(), /Every row/);
  assert.doesNotMatch(m.says(), /Your phone shows/, 'every row has no line of its own');
  await m.press('Add a condition');
  m.fill('Comparison for condition 1', 'in');
  m.act(() => m.byLabel('red for condition 1').props.onChange({ target: { checked: true } }));
  m.act(() => m.byLabel('green for condition 1').props.onChange({ target: { checked: true } }));
  await m.press('Add a condition');
  m.fill('Column for condition 2', 'weight_g');
  m.fill('Value for condition 2', '150,5');
  m.fill(FIND, ' Ripe ');
  assert.equal(m.has('Direction'), false, 'no direction without a column');
  m.fill(ORDER, 'weight_g');
  m.fill('Direction', 'desc');
  m.fill(MOST, '100');
  assert.match(m.says(), /Your phone shows your question like this:? Question: ripe Where: color in \["red","green"\] Where: weight_g gte 150\.5 Sort: weight_g desc Limit: 100/);
  await m.press(CHECK);
  assert.deepEqual(asks, [{
    dataset: 'orchard-2026', edition: 3, buy: 'rows', where: [{ field: 'color', op: 'in', value: ['red', 'green'] }, { field: 'weight_g', op: 'gte', value: 150.5 }],
    q: 'ripe', sort: { field: 'weight_g', dir: 'desc' }, limit: 100,
  }]);
  m.fill(ORDER, '');
  await m.press(CHECK);
  assert.equal(asks.at(-1).sort, undefined, 'and back to the order of the seller');
});

test('the order offers every column that can be sorted, with words for its kind', async () => {
  const m = await hireWindow();
  const options = (label) => m.hosts().filter((n) => n.type === 'option').filter((n) => m.byLabel(label).props.children.flat(9).some((c) => c?.props === n.props)).map((n) => m.textOf(n).trim());
  assert.deepEqual(options(ORDER), ['As the seller has them', 'color', 'variety', 'weight_g']);
  m.fill(ORDER, 'weight_g');
  assert.deepEqual(options('Direction'), ['Lowest first', 'Highest first']);
  assert.match(m.says(), /Rows without a value come last\./);
  assert.doesNotMatch(m.says(), /Capital letters/);
  m.fill('Direction', 'desc');
  m.fill(ORDER, 'variety');
  assert.deepEqual(options('Direction'), ['A to Z', 'Z to A']);
  assert.equal(m.byLabel('Direction').props.value, 'desc', 'another column keeps the direction');
  assert.match(m.says(), /Capital letters come before small ones\. Rows without a value come last\./);
  const flags = await hireWindow(orchard({ fields: [{ name: 'organic', type: 'boolean' }] }));
  assert.equal(flags.has(ORDER), false, 'nothing to sort by');
});

// ── The price ───────────────────────────────────────────────────────────────
test('nothing is asked before the button; then the line has the digits of the server, and the total below it', async () => {
  const m = await hireWindow();
  m.fill(FIND, 'ripe');
  await m.pass(30);
  assert.equal(asks.length, 0);
  await m.press(CHECK);
  assert.equal(asks.length, 1);
  assert.match(m.says(), PRICED);
  assert.match(m.says(), /Total: 0\.2247 VRSCTEST/);
  assert.equal(m.offers(CHECK), false, 'there is nothing to check while the price stands');
});

test('every digit is there: no amount is rounded, cut or written another way', async () => {
  for (const [over, line, total] of [
    [{ rows: 1, bytes: 12, price: '0.00065', amount: '0.00065', fee: '0.0000325' }, /1 row, 12 B: 0\.00065 VRSCTEST, plus 0\.0000325 fee/, /Total: 0\.0006825 VRSCTEST/],
    [{ rows: 20000, bytes: 104857600, amount: '19999.9998', fee: '999.99999' }, /20,000 rows, 100\.0 MB: 19999\.9998 VRSCTEST, plus 999\.99999 fee/, /Total: 20999\.99979 VRSCTEST/],
    [{ amount: '1.5', fee: '0.5' }, /1\.5 VRSCTEST, plus 0\.5 fee/, /Total: 2 VRSCTEST/],
    [{ amount: '9007199254740993', fee: '0.00000001' }, /9007199254740993 VRSCTEST/, /Total: 9007199254740993\.00000001 VRSCTEST/],
  ]) {
    answer = (data) => reply(200, { data: { ...data, ...over } });
    const m = await hireWindow();
    await m.press(CHECK);
    assert.match(m.says(), line);
    assert.match(m.says(), total);
    assert.equal(/a lot to open on a phone/.test(m.says()), over.bytes > 1e6, 'said before anything is ordered');
  }
});

test('a file has no rows to count', async () => {
  answer = (data) => reply(200, { data: { ...data, rows: 0, bytes: 1258291, price: '2', amount: '2', fee: '0.1' } });
  const m = await hireWindow(FOUR_KINDS[3].dataset);
  await m.press(CHECK);
  assert.match(m.says(), /The file, 1\.2 MB: 2 VRSCTEST, plus 0\.1 fee/);
  assert.match(m.says(), /The fee goes to Junction41, the rest to the seller\. If a dispute ends in a refund, the fee comes back only when Junction41's check found the data wrong\./);
  assert.doesNotMatch(m.says(), /0 rows|has no rows|too large for a proof/);
});

test('the seller asks another price than the listing said: that is said', async () => {
  answer = (data) => reply(200, { data: { ...data, price: '0.002', amount: '0.428', fee: '0.0214' } });
  const m = await hireWindow();
  await m.press(CHECK);
  assert.match(m.says(), /The seller asks 0\.002 VRSCTEST per row now, not 0\.001/);
  answer = (data) => reply(200, { data: { ...data, price: '4.0', amount: '4.0' } });
  m.pick('Everything');
  await m.press(CHECK);
  assert.doesNotMatch(m.says(), /The seller asks/, '4.0 is 4');
  answer = (data) => reply(200, { data: { ...data, price: '5', amount: '5' } });
  const whole = await hireWindow(FOUR_KINDS[1].dataset);
  await whole.press(CHECK);
  assert.match(whole.says(), /The seller asks 5 VRSCTEST for everything now, not 0\.5/);
});

test('each kind of edit takes the price down, and it has to be asked again', async () => {
  const other = orchard({ datasetId: 'pears', title: 'Pears' });
  const m = await hireWindow(orchard(), { datasets: [orchard(), other] });
  const edits = {
    'a condition more': () => m.click(m.button('Add a condition')),
    'its value': () => m.fill('Value for condition 1', 'red'),
    'its comparison': () => { m.fill('Comparison for condition 1', 'in'); for (const color of ['red', 'green']) m.act(() => m.byLabel(`${color} for condition 1`).props.onChange({ target: { checked: true } })); },
    'its column': () => { m.fill('Column for condition 1', 'weight_g'); m.fill('Value for condition 1', '5'); },
    'a condition less': () => m.click(m.byLabel('Remove condition 1')),
    'the text': () => m.fill(FIND, 'ripe'),
    'the order': () => m.fill(ORDER, 'weight_g'),
    'the direction': () => m.fill('Direction', 'desc'),
    'the limit': () => m.fill(MOST, '7'),
    'everything': () => m.pick('Everything'),
    'another dataset': () => m.fill('Dataset', 'pears'),
  };
  await m.press(CHECK);
  for (const [what, edit] of Object.entries(edits)) {
    assert.match(m.says(), PRICED, `before: ${what}`);
    edit();
    await settle();
    assert.doesNotMatch(m.says(), /0\.214|Total/, what);
    if (what === 'a condition more') m.fill('Value for condition 1', 'green');
    await m.press(CHECK);
  }
  assert.deepEqual([asks.length, asks.at(-1).dataset], [Object.keys(edits).length + 1, 'pears']);
});

test('what is wrong is said where it is and by the button, and nothing is asked', async () => {
  const m = await hireWindow();
  await m.press('Add a condition');
  m.fill('Column for condition 1', 'weight_g');
  m.fill('Value for condition 1', 'heavy');
  assert.equal(m.byLabel('Value for condition 1').props['aria-invalid'], undefined, 'not while you are still typing');
  assert.equal(m.problems(), '');
  await m.press(CHECK);
  const value = m.byLabel('Value for condition 1');
  assert.equal(value.props['aria-invalid'], true);
  assert.match(m.textOf(m.byLabel(value.props['aria-describedby'])), /weight_g takes a number/);
  assert.match(m.problems(), /weight_g takes a number/, 'on a phone the condition can be far above the button');
  m.fill('Value for condition 1', '150');
  assert.equal(m.problems(), '');
  m.fill(MOST, '20001');
  const most = m.byLabel(MOST);
  assert.equal(most.props['aria-invalid'], true, 'a number that cannot be is named at once');
  assert.match(m.textOf(m.byLabel(most.props['aria-describedby'])), /a whole number from 1 to 20,000/);
  await m.press(CHECK);
  m.fill(MOST, '');
  m.fill(FIND, 'ripe.');
  await m.press(CHECK);
  const ids = m.byLabel(FIND).props['aria-describedby'].split(' ');
  assert.match(ids.map((id) => m.textOf(m.find((n) => n.props.id === id))).join(' '), /Looks in color and variety.*not a full stop/);
  assert.equal(asks.length, 0);
});

test('a question that is too long as a whole is said in the form', async () => {
  const m = await hireWindow();
  await m.press('Add a condition');
  m.fill('Column for condition 1', 'variety');
  m.fill('Comparison for condition 1', 'in');
  m.fill('Value for condition 1', Array.from({ length: 32 }, (_, i) => `${i}`.padEnd(240, 'x')).join('\n'));
  await m.press(CHECK);
  assert.equal(asks.length, 0);
  assert.equal(m.says().match(/This question is too long\. Use fewer or shorter values\./g).length, 2, 'in the form, and by the button');
});

test('while the seller counts: its words, how long already, and a button that stops it', async () => {
  answer = refuse(503, 'SELLER_COUNTING', "The seller's computer is still counting. Ask again in a few seconds.");
  const m = await hireWindow();
  assert.equal(m.offers('Stop'), false);
  await m.press(CHECK);
  assert.equal(m.button(CHECK).props['aria-disabled'], true);
  await m.press(CHECK);
  assert.equal(asks.length, 1, 'a press more asks nothing');
  assert.match(m.says(), /The seller's computer is still counting\. Ask again in a few seconds\. This page asks again by itself\./);
  await m.pass(1);
  assert.match(m.says(), /Waiting for 1 second\./);
  await m.pass(1);
  assert.equal(asks.length, 2);
  assert.match(m.says(), /Waiting for 2 seconds\./);
  const live = m.hosts().filter((n) => n.props.role === 'status').map((n) => m.textOf(n)).join(' ');
  assert.doesNotMatch(live, /Waiting for/, 'a screen reader does not read out every second');
  await m.press('Stop');
  await m.pass(60);
  assert.equal(asks.length, 2);
  assert.ok(m.offers(CHECK));
  assert.doesNotMatch(m.says(), /still counting|Waiting/);
  answer = refuse(503, 'SELLER_BUSY', "The seller's computer is still counting two other questions of yours.");
  await m.press(CHECK);
  assert.match(m.says(), /still counting two other questions of yours/, "the server's own words: it has more than one reason");
  m.unmount();
  await settle();
  timers.advance(60_000);
  await settle();
  assert.equal(asks.length, 3, 'closed: nothing is asked any more');
});

test('a request that hangs: how long already is said from the first second, before the seller has said anything', async () => {
  answer = () => new Promise(() => {});
  const m = await hireWindow();
  await m.press(CHECK);
  assert.match(m.says(), /Checking the price…/);
  assert.doesNotMatch(m.says(), /Waiting for/);
  await m.pass(1);
  assert.match(m.says(), /Checking the price….*Waiting for 1 second\./);
  assert.doesNotMatch(m.says(), /asks again by itself/);
});

test('a refusal is said, and the price can be checked again; a change takes the refusal away', async () => {
  answer = refuse(409, 'DATASET_NO_ROWS', 'No row of this dataset fits the question. Change it and ask again; nothing was ordered.');
  const m = await hireWindow();
  m.fill(FIND, 'ripe');
  await m.press(CHECK);
  assert.match(m.problems(), /No row of this dataset fits the question/);
  assert.equal(m.offers('Load the new edition'), false);
  m.fill(FIND, 'rip');
  assert.equal(m.problems(), '');
  answer = (data) => reply(200, { data });
  await m.press(CHECK);
  assert.match(m.says(), PRICED);
});

// ── A new edition ───────────────────────────────────────────────────────────
const CHANGED = refuse(409, 'DATASET_EDITION_CHANGED', 'The seller sells edition 4 of this dataset now. Ask about that one; nothing was ordered.');
/** The server once the seller has `now` for sale (backend dataset-price.ts): it has checked the question before the edition, and the other way round. */
function sells(now, { editionFirst = false } = {}) {
  sold = now;
  answer = (data, question) => {
    const wrong = checkQuestion(question, now.fields);
    const refusals = [!wrong.ok && refuse(400, 'VALIDATION_ERROR', wrong.message), data.edition !== now.edition.number && CHANGED];
    const refused = (editionFirst ? refusals.reverse() : refusals).find(Boolean);
    return refused ? refused() : reply(200, { data });
  };
}
const ORDERS = [{ editionFirst: false }, { editionFirst: true }];
const fourth = (over) => orchard({ edition: { number: 4, date: '2026-12-16', sha256: 'ef'.repeat(32), rowsRoot: 'cd'.repeat(32) }, ...over });

for (const order of ORDERS) test(`a new edition is loaded on a press; the question stays, and what no longer fits is named ${JSON.stringify(order)}`, async () => {
  const m = await hireWindow();
  await m.press('Add a condition');
  m.fill('Value for condition 1', 'red');
  await m.press('Add a condition');
  m.fill('Column for condition 2', 'weight_g');
  m.fill('Value for condition 2', '150');
  m.fill(MOST, '9');
  sells(fourth({ pricing: price('0.002'), fields: orchard().fields.slice(1) }), order);
  await m.press(CHECK);
  assert.match(m.problems(), order.editionFirst ? /The seller sells edition 4 of this dataset now/ : /does not take your question any more.*published a new edition/);
  assert.doesNotMatch(m.problems(), /Reload|where\[/);
  assert.deepEqual(reads, [], 'not by itself: the question on the screen is yours');
  await m.press('Load the new edition');
  assert.deepEqual(reads, ['orchard-2026']);
  assert.equal(m.problems().split(' | ')[0], 'This is Edition 4 (Dec 16, 2026) now. One row costs 0.002 VRSCTEST now, not 0.001 VRSCTEST. The columns changed: color is gone.');
  assert.match(m.says(), /Edition 4 \(Dec 16, 2026\)/);
  assert.match(m.says(), /has no column color any more/, 'at once, not after another press');
  assert.equal(m.byLabel('Value for condition 2').props.value, '150');
  assert.equal(m.byLabel(MOST).props.value, '9');
  m.click(m.byLabel('Remove condition 1'));
  await m.press(CHECK);
  assert.deepEqual(asks.at(-1), { dataset: 'orchard-2026', edition: 4, buy: 'rows', where: [{ field: 'weight_g', op: 'gte', value: 150 }], limit: 9 });
  assert.equal(m.problems(), '', 'what changed was said, and you went on');
  assert.match(m.says(), PRICED);
});

test('a value that is gone is filled in again; only sold whole now, everything is what you ask for', async () => {
  const m = await hireWindow();
  await m.press('Add a condition');
  m.fill('Value for condition 1', 'red');
  sells(fourth({ fields: [{ name: 'color', type: 'enum', values: ['Red', 'green'] }, ...orchard().fields.slice(1)] }));
  await m.press(CHECK);
  await m.press('Load the new edition');
  assert.match(m.problems(), /‘red’ was taken out of your question: color has no such value any more\./);
  assert.match(m.problems(), /The columns changed: color is different\..*Choose a value for color from the list/);
  assert.equal(m.byLabel('Value for condition 1').props.value, '');
  m.fill('Value for condition 1', 'Red');
  sells(fourth({ pricing: null, edition: { ...fourth().edition, number: 5 } }));
  await m.press(CHECK);
  await m.press('Load the new edition');
  assert.match(m.problems(), /It is not sold by the row any more\./);
  await m.press(CHECK);
  assert.deepEqual(asks.at(-1), { dataset: 'orchard-2026', edition: 5, buy: 'whole' });
});

test('the column of the order is gone: it stays and is named, also when no other column can be sorted', async () => {
  const m = await hireWindow();
  m.fill(ORDER, 'weight_g');
  sells(fourth({ fields: [{ name: 'organic', type: 'boolean' }] }));
  await m.press(CHECK);
  await m.press('Load the new edition');
  const order = m.byLabel(ORDER);
  assert.deepEqual([order.props.value, order.props['aria-invalid']], ['weight_g', true]);
  assert.match(m.textOf(m.byLabel(order.props['aria-describedby'])), /no column weight_g any more.*leave the order to the seller/);
  assert.ok(m.hosts().some((n) => n.type === 'option' && m.textOf(n).trim() === 'weight_g (gone)'));
  m.fill(ORDER, '');
  await m.press(CHECK);
  assert.deepEqual([asks.at(-1).edition, asks.at(-1).sort], [4, undefined]);
});

test('a text to find that has no column left to look in is named when it goes', async () => {
  const m = await hireWindow();
  m.fill(FIND, 'ripe');
  answer = CHANGED;
  await m.press(CHECK);
  sold = fourth({ fields: [{ name: 'weight_g', type: 'number' }] });
  await m.press('Load the new edition');
  assert.match(m.problems(), /Your text to find, ‘ripe’, was taken out: no column is left to look in\./);
});

test('the new edition is not there yet, not for sale, or cannot be read: each is said, and the form stays', async () => {
  for (const [now, words, again] of [
    [orchard(), /Junction41 still has edition 3, as it is here\. Try again in a few minutes\./, true],
    [404, /This dataset is not for sale right now\./, false],
    [500, /The dataset could not be read\. Try again\./, true],
    [fourth({ fields: null }), /The dataset could not be read\. Try again\./, true],
  ]) {
    const m = await hireWindow();
    m.fill(FIND, 'ripe');
    answer = CHANGED;
    await m.press(CHECK);
    sold = now;
    await m.press('Load the new edition');
    assert.match(m.problems(), words);
    assert.equal(m.byLabel(FIND).props.value, 'ripe');
    assert.equal(m.offers('Load the new edition'), again);
  }
});

test('not sold that way any more, under the same edition: the new price is loaded', async () => {
  answer = refuse(409, 'DATASET_NOT_PRICED', 'This dataset is only sold as a whole, for 4.5 VRSCTEST. Nothing was ordered.');
  const m = await hireWindow(orchard({ wholePrice: null }));
  await m.press(CHECK);
  assert.match(m.problems(), /only sold as a whole, for 4\.5 VRSCTEST/);
  assert.equal(m.offers('Load the new edition'), false);
  sold = 500;
  await m.press('Load the new price');
  assert.match(m.problems(), /could not be read\. Try again\./);
  sold = orchard({ pricing: null, wholePrice: price('4.5') });
  await m.press('Load the new price');
  assert.match(m.problems(), /^It is not sold by the row any more\. Everything costs 4\.5 VRSCTEST now\.$/);
  answer = (data) => reply(200, { data });
  await m.press(CHECK);
  assert.deepEqual(asks.at(-1), { dataset: 'orchard-2026', edition: 3, buy: 'whole' });
});

test('priced in another currency now: that is loaded too', async () => {
  answer = refuse(400, 'CURRENCY_NOT_ACCEPTED', 'This service accepts: VRSC');
  const m = await hireWindow();
  await m.press(CHECK);
  sold = orchard({ pricing: price('2', 'vETH') });
  await m.press('Load the new price');
  assert.match(m.says(), /This dataset is priced in vETH/);
});

test('a new edition stays loaded: another dataset and back is not the old one again', async () => {
  const pears = orchard({ datasetId: 'pears', title: 'Pears' });
  const m = await hireWindow(orchard(), { datasets: [orchard(), pears] });
  sells(fourth({ title: 'Orchard, all of 2026', pricing: price('0.002') }));
  await m.press(CHECK);
  await m.press('Load the new edition');
  m.fill(FIND, 'ripe');
  m.fill('Dataset', 'pears');
  assert.match(m.says(), /Edition 3 \(Dec 1, 2026\).*0\.001 VRSCTEST per row/);
  m.fill('Dataset', 'orchard-2026');
  assert.deepEqual([m.byLabel(FIND).props.value, m.problems()], ['ripe', ''], 'its question is of this edition');
  assert.match(m.says(), /Edition 4 \(Dec 16, 2026\).*0\.002 VRSCTEST per row/);
  assert.equal(m.hosts().filter((n) => n.type === 'option' && m.textOf(n).includes('Orchard, all of 2026')).length, 1, 'also by its new name');
  sells(fourth({ edition: { ...fourth().edition, number: 5 }, pricing: null }));
  await m.press(CHECK);
  await m.press('Load the new edition');
  m.fill('Dataset', 'pears');
  m.fill('Dataset', 'orchard-2026');
  await m.press(CHECK);
  assert.deepEqual(asks.at(-1), { dataset: 'orchard-2026', edition: 5, buy: 'whole' }, 'and it starts with what is sold now');
  m.fill('Dataset', 'pears');
  sells(fourth({ datasetId: 'pears', title: 'Pears' }));
  await m.press(CHECK);
  await m.press('Load the new edition');
  m.fill('Dataset', 'orchard-2026');
  assert.match(m.says(), /Edition 5/, 'another one that is loaded does not take its place');
  m.fill('Dataset', 'pears');
  assert.match(m.says(), /Edition 4/);
});

test('while the new edition is loaded nothing can be changed, and closed, its answer changes nothing', async () => {
  const m = await hireWindow(orchard(), { datasets: [orchard(), orchard({ datasetId: 'pears' })] });
  answer = CHANGED;
  await m.press(CHECK);
  let late;
  sold = () => new Promise((r) => { late = r; });
  await m.press('Load the new edition');
  assert.match(m.says(), /Reading the dataset again…/);
  for (const button of ['Load the new edition', CHECK]) {
    assert.equal(m.button(button).props['aria-disabled'], true);
    await m.press(button);
  }
  assert.deepEqual([asks.length, reads.length], [1, 1], 'neither does anything now');
  assert.equal(m.byLabel('Dataset').props.disabled, true);
  assert.ok(m.hosts().filter((n) => n.type === 'fieldset').every((n) => n.props.disabled), 'the form');
  late(fourth());
  await settle();
  assert.ok(m.hosts().filter((n) => n.type === 'fieldset').every((n) => !n.props.disabled));
});

// ── Said before the price ───────────────────────────────────────────────────
test('rows of a dataset that is too large for a proof: said before the price is asked; not for everything, and not for a file', async () => {
  const NO_PROOF = /This dataset is too large for a proof\. Nobody can check later that these rows were in it\./;
  const huge = orchard({ rows: 3_000_000, edition: { number: 3, date: '2026-12-01', sha256: 'ab'.repeat(32) } });
  const m = await hireWindow(huge);
  assert.match(m.says(), NO_PROOF);
  assert.equal(asks.length, 0);
  m.pick('Everything');
  assert.doesNotMatch(m.says(), NO_PROOF);
  assert.doesNotMatch((await hireWindow()).says(), NO_PROOF);
  assert.doesNotMatch((await hireWindow({ ...FOUR_KINDS[3].dataset, edition: huge.edition })).says(), NO_PROOF);
});

test('a number that is read as another one is shown as it is read, before the price is asked', async () => {
  const m = await hireWindow();
  await m.press('Add a condition');
  m.fill('Column for condition 1', 'weight_g');
  m.fill('Value for condition 1', '150');
  assert.doesNotMatch(m.says(), /is read as/);
  m.fill('Value for condition 1', '12345678901234567890');
  assert.match(m.says(), /12345678901234567890 is read as 12345678901234567000: a number this long is rounded\./);
  assert.equal(asks.length, 0);
});

test('signed out: sign in to see the price; the question stays', async () => {
  globalThis.__user = null;
  const m = await hireWindow();
  m.fill(FIND, 'ripe');
  assert.match(m.says(), /Sign in to see the price\./);
  assert.equal(m.offers(CHECK), false);
  await m.press('Sign in');
  assert.equal(globalThis.__signIns, 1);
  globalThis.__user = { verusId: 'iBuyer' };
  m.act(() => m.fill(FIND, 'ripe'));
  m.rerender({ ...m.props });
  assert.equal(m.byLabel(FIND).props.value, 'ripe');
  await m.press(CHECK);
  assert.equal(asks.length, 1);
});

test('what cannot be bought here says why first, and has no form and no price to check', async () => {
  for (const [dataset, words] of [
    [orchard({ rows: 0 }), /This dataset has no rows right now, so there is nothing to buy\./],
    [orchard({ pricing: price('0.1', 'vETH'), wholePrice: null }), /This dataset is priced in vETH\. Only VRSCTEST can be paid on Junction41, so it cannot be hired here\./],
    [orchard({ wholePrice: price('4', 'vETH') }), /This dataset is priced in vETH/],
    [orchard({ pricing: null, wholePrice: null }), /This dataset can't be hired on this site right now\./],
    [orchard({ edition: undefined }), /This dataset can't be hired on this site right now\./],
  ]) {
    const m = await hireWindow(dataset, { datasets: [dataset, orchard({ datasetId: 'pears' })] });
    assert.match(m.says(), words);
    assert.deepEqual([m.offers(CHECK), m.offers('Add a condition'), m.has('Everything')], [false, false, false]);
    m.fill('Dataset', 'pears');
    assert.ok(m.offers(CHECK), 'another one of the seller can be picked');
  }
});

/** The mouse goes down on one element and is let go on another: the browser then clicks what holds both. */
const drag = (m, from, to, clicked = m.hosts()[0]) => {
  const backdrop = m.hosts()[0];
  m.act(() => backdrop.props.onMouseDown({ target: from.props, currentTarget: backdrop.props }));
  m.act(() => backdrop.props.onClick({ target: clicked.props, currentTarget: backdrop.props }));
};
test('×, Escape and a press beside the window close it; a press that began in the window does not', async () => {
  const inside = await hireWindow();
  inside.fill(FIND, 'ripe');
  drag(inside, inside.byLabel(FIND), inside.hosts()[0]);
  assert.equal(inside.mounted, true, 'text was selected with the mouse, and let go beside the window');
  assert.equal(inside.byLabel(FIND).props.value, 'ripe');
  const ways = [(m) => m.click(m.byLabel('Close')), (m, keys) => m.act(() => keys.at(-1)({ key: 'Escape' })), (m) => drag(m, m.hosts()[0], m.hosts()[0])];
  for (const close of ways) {
    const keys = [];
    globalThis.document.addEventListener = (type, fn) => { if (type === 'keydown') keys.push(fn); };
    const m = await hireWindow();
    close(m, keys);
    assert.equal(m.mounted, false);
  }
});

// ── The form ────────────────────────────────────────────────────────────────
test('a condition can be removed, eight are the most, and removing one leaves you on the button that adds one', async () => {
  const m = await hireWindow();
  for (let i = 0; i < 8; i++) m.click(m.button('Add a condition'));
  assert.equal(m.button('Add a condition').props.disabled, true);
  const log = [];
  m.button('Add a condition').props.ref.current = { focus: () => log.push(m.button('Add a condition').props.disabled) };
  m.click(m.byLabel('Remove condition 8'));
  assert.deepEqual(log, [false], 'a disabled button cannot take the focus');
  m.click(m.button('Add a condition'));
  assert.equal(log.length, 1, 'the new condition has the focus');
  m.click(m.byLabel('Remove condition 8'));
  for (let i = 0; i < 6; i++) m.click(m.byLabel('Remove condition 1'));
  m.fill('Value for condition 1', 'green');
  await m.press(CHECK);
  assert.deepEqual(asks[0].where, [{ field: 'color', op: 'eq', value: 'green' }]);
});

test('from "is one of" to "contains" the first line stays, and it can be asked', async () => {
  const m = await hireWindow();
  await m.press('Add a condition');
  m.fill('Column for condition 1', 'variety');
  m.fill('Comparison for condition 1', 'in');
  m.fill('Value for condition 1', 'calm\nstorm');
  m.fill('Comparison for condition 1', 'contains');
  assert.equal(m.byLabel('Value for condition 1').props.value, 'calm');
  await m.press(CHECK);
  assert.deepEqual(asks[0].where, [{ field: 'variety', op: 'contains', value: 'calm' }]);
});

test('columns whose names look the same are told apart wherever the form names them', async () => {
  const alike = { fields: [{ name: 'price', type: 'number' }, { name: 'price\u200b', type: 'number' }, { name: 'note ', type: 'string' }, { name: 'kind', type: 'string' }] };
  const m = await hireWindow(orchard(alike));
  await m.press('Add a condition');
  const named = () => m.hosts().filter((n) => n.type === 'option').map((n) => m.textOf(n).trim());
  assert.deepEqual(named().filter((n) => /^price/.test(n)), ['price', 'price[hidden U+200B]', 'price', 'price[hidden U+200B]'], 'in the condition and in the order');
  assert.match(m.says(), /Looks in note\[space\] and kind\./);
  m.fill('Column for condition 1', 'price\u200b');
  m.fill('Value for condition 1', '5');
  m.fill(ORDER, 'note ');
  sells(fourth());
  await m.press(CHECK);
  await m.press('Load the new edition');
  assert.deepEqual(named().filter((n) => /gone/.test(n)), ['price[hidden U+200B] (gone)', 'note[space] (gone)']);
  sold = null;
});

test('the limit of one hire is said of rows, beside "Everything" of a larger dataset', async () => {
  assert.match((await hireWindow()).says(), /You get the first ones in this order\. Bought by the row, one hire holds 20,000 rows at most\./);
});

// ── With the keyboard, and for who cannot see it ────────────────────────────
/** The window on a page that has a button before it, which opened it, and one behind it. */
async function keyboard(dataset, props) {
  const keys = [];
  const doc = globalThis.document;
  doc.addEventListener = (type, fn) => { if (type === 'keydown') keys.push(fn); };
  doc.removeEventListener = (type, fn) => { if (keys.includes(fn)) keys.splice(keys.indexOf(fn), 1); };
  const opener = { focus() { doc.activeElement = opener; } };
  opener.focus();
  const m = await hireWindow(dataset, props, { focus: true });
  m.opener = opener;
  m.tab = (shiftKey = false) => {
    let stayed = false;
    m.act(() => [...keys].forEach((key) => key({ key: 'Tab', shiftKey, preventDefault() { stayed = true; } })));
    if (!stayed) m.focus.tab(shiftKey);
  };
  m.at = () => { const at = m.focused(); return at && (at.props['aria-label'] || m.textOf(at).replace(/\s+/g, ' ').trim() || at.props.id); };
  /** Enter on a button, with the focus on it. */
  m.enter = async (label) => { m.focusOn(m.button(label)); await m.press(label); };
  /** Once round in each direction: Tab never leaves the window. */
  m.goesRound = (when) => {
    const from = globalThis.document.activeElement;
    for (const shift of [false, true]) {
      for (let i = 0; i < 25; i++) { m.tab(shift); assert.ok(m.focused(), `${when}: Tab${shift ? ' back' : ''} left the window`); }
      from.focus();
    }
  };
  return m;
}

test('the focus is in the window from opening on, stays in it, and goes back where it was', async () => {
  const m = await keyboard();
  assert.equal(m.at(), 'Hire a dataset');
  m.goesRound('opened');
  m.tab();
  assert.equal(m.at(), 'Close');
  m.tab(true);
  assert.equal(m.at(), CHECK, 'round the corner');
  m.focusOn(m.button(CHECK));
  globalThis.__user = null;
  m.act(() => m.fill(MOST, '5'));
  assert.equal(m.at(), 'Hire a dataset', 'signed out meanwhile: the button went, and nothing came that could take the focus');
  m.unmount();
  assert.equal(globalThis.document.activeElement, m.opener);
});

test('from the button to the price: the focus waits on the button, then it is on the price', async () => {
  const replies = [];
  answer = (data) => new Promise((r) => { replies.push(() => r(reply(200, { data }))); });
  const m = await keyboard();
  await m.enter(CHECK);
  assert.equal(m.at(), CHECK);
  m.goesRound('asking');
  replies[0]();
  await settle();
  assert.match(m.at(), /^214 rows, 61\.0 KB.*Total: 0\.2247 VRSCTEST/, 'all of it, so that all of it is scrolled to');
  m.goesRound('priced');
  // Whoever went on meanwhile is left where they are.
  m.fill(MOST, '7');
  await m.enter(CHECK);
  m.focusOn(m.byLabel(ORDER));
  replies[1]();
  await settle();
  assert.equal(m.focused(), m.byLabel(ORDER));
});

test('a refusal leaves the focus on the button, "Stop" brings it back there, and a price that comes while it is on "Stop" takes it', async () => {
  answer = refuse(409, 'DATASET_NO_ROWS', 'No row of this dataset fits the question. Change it and ask again; nothing was ordered.');
  const m = await keyboard();
  await m.enter(CHECK);
  assert.equal(m.at(), CHECK);
  assert.match(m.problems(), /No row of this dataset fits/);
  m.goesRound('refused');
  answer = refuse(503, 'SELLER_COUNTING', "The seller's computer is still counting. Ask again in a few seconds.");
  await m.enter(CHECK);
  await m.enter('Stop');
  assert.equal(m.at(), CHECK);
  await m.enter(CHECK);
  m.focusOn(m.button('Stop'));
  answer = refuse(409, 'DATASET_NO_ROWS', 'No row of this dataset fits the question.');
  await m.pass(2);
  assert.match(m.at(), /No row of this dataset fits/);
  m.goesRound('refused while on Stop');
  answer = refuse(503, 'SELLER_COUNTING', "The seller's computer is still counting.");
  await m.enter(CHECK);
  m.focusOn(m.button('Stop'));
  answer = (data) => reply(200, { data });
  await m.pass(2);
  assert.match(m.at(), /^214 rows/);
});

test('"Load the new edition": the focus waits on it, then it is on what changed, or on why it cannot be bought', async () => {
  for (const [now, at] of [[fourth(), /^This is Edition 4/], [404, /not for sale right now/], [500, /^Load the new edition$/], [fourth({ rows: 0 }), /has no rows right now/]]) {
    const m = await keyboard();
    answer = CHANGED;
    await m.enter(CHECK);
    assert.equal(m.at(), CHECK);
    let late;
    sold = () => new Promise((r) => { late = r; });
    await m.enter('Load the new edition');
    assert.equal(m.at(), 'Load the new edition');
    m.goesRound('loading');
    late(now);
    await settle();
    assert.match(m.at(), at);
    m.goesRound('loaded');
  }
});

test('what comes above the buttons does not push them out of the window, and nobody who is elsewhere is taken along', async () => {
  answer = refuse(503, 'SELLER_COUNTING', "The seller's computer is still counting. Ask again in a few seconds.");
  const m = await keyboard();
  const area = () => m.hosts().find((n) => n.props.className === 'dataset-price');
  const scrolls = async (what) => { m.focus.scrolled.length = 0; await what(); return m.focus.scrolled.map((at) => at === m.focus.places.get(area())); };
  // A phone's browser does not put the focus on a button that is pressed, so the window does.
  m.focusOn(m.byLabel(MOST));
  assert.deepEqual(await scrolls(() => m.press(CHECK)), [true, true], 'asked, and the first words of the seller');
  assert.equal(m.at(), CHECK);
  assert.deepEqual(await scrolls(() => m.pass(1)), [true], 'the line with the seconds');
  assert.deepEqual(await scrolls(() => m.pass(8)), [], 'and then no more: you may look at the form meanwhile');
  answer = CHANGED;
  assert.deepEqual(await scrolls(() => m.pass(2)), [true], 'refused');
  let late;
  sold = () => new Promise((r) => { late = r; });
  m.focusOn(m.byLabel(MOST));
  assert.deepEqual(await scrolls(() => m.press('Load the new edition')), [true], 'loading');
  assert.equal(m.at(), 'Load the new edition');
  assert.deepEqual(await scrolls(async () => { late(fourth()); await settle(); }), [true], 'loaded');
  m.click(m.button('Add a condition'));
  assert.deepEqual(await scrolls(() => m.press(CHECK)), [true], 'what changed goes');
  m.focusOn(m.byLabel('Value for condition 1'));
  assert.deepEqual(await scrolls(() => m.fill('Value for condition 1', 'red')), []);
  answer = (data) => new Promise((r) => { late = () => r(reply(200, { data })); });
  await m.press(CHECK);
  m.focusOn(m.byLabel(MOST));
  assert.deepEqual(await scrolls(async () => { late(); await settle(); }), []);
  assert.match(m.says(), PRICED);
  const other = await keyboard();
  other.click(other.button('Add a condition'));
  other.focus.scrolled.length = 0;
  await other.press(CHECK);
  assert.match(other.problems(), /Choose a value for color/);
  assert.equal(other.focus.scrolled.length, 1, 'a problem of the form stands above the button too');
});

test('in the form: a new condition has the focus, after one is removed the button that adds one, after "Remove it" the field', async () => {
  const m = await keyboard();
  await m.enter('Add a condition');
  assert.equal(m.at(), 'Column for condition 1');
  m.focusOn(m.byLabel('Some rows'));
  m.pick('Everything');
  m.pick('Some rows');
  assert.equal(m.focused().props.value, 'rows', 'a condition that comes back was not just added');
  m.fill('Column for condition 1', 'variety');
  m.fill('Value for condition 1', 'pink\u200b lady');
  await m.enter('Remove it');
  assert.equal(m.at(), 'Value for condition 1');
  m.fill(FIND, 'ri\u200bpe');
  await m.enter('Remove it');
  assert.equal(m.focused(), m.byLabel(FIND));
  m.focusOn(m.byLabel('Remove condition 1'));
  m.click(m.byLabel('Remove condition 1'));
  await settle();
  assert.equal(m.at(), 'Add a condition');
  for (let i = 0; i < 8; i++) m.click(m.button('Add a condition'));
  m.goesRound('eight conditions: the button that adds one is off');
});

test('going through the datasets with the arrow keys leaves the focus on the list, whatever was asked of them', async () => {
  const other = orchard({ datasetId: 'pears', title: 'Pears' });
  const m = await keyboard(orchard(), { datasets: [orchard(), other] });
  await m.enter('Add a condition');
  m.focusOn(m.byLabel('Dataset'));
  for (const id of ['pears', 'orchard-2026', 'pears', 'orchard-2026']) {
    m.fill('Dataset', id);
    await settle();
    assert.equal(m.focused(), m.byLabel('Dataset'), id);
  }
  assert.ok(m.has('Column for condition 1'), 'the question came back');
  await m.enter('Add a condition');
  assert.equal(m.at(), 'Column for condition 2');
});

test('what happens is announced: the place for it is there before anything is in it', async () => {
  const m = await hireWindow();
  const live = () => m.hosts().filter((n) => n.type === 'div' && n.props.role === 'status');
  assert.deepEqual(live().map((n) => m.textOf(n).trim()), ['']);
  let late;
  answer = () => new Promise((r) => { late = r; });
  await m.press(CHECK);
  assert.match(m.textOf(live()[0]), /Checking the price…/);
  late(CHANGED());
  await settle();
  sold = () => new Promise((r) => { late = r; });
  await m.press('Load the new edition');
  assert.match(m.textOf(live()[0]), /Reading the dataset again…/);
  late(fourth());
  await settle();
  answer = (data) => reply(200, { data });
  await m.press(CHECK);
  assert.match(m.textOf(live()[0]), /0\.214 VRSCTEST/);
  const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /role='status'\]:empty/, 'a place that is taken away while it is empty is not listened to');
});

test('every control has a name', async () => {
  const m = await hireWindow(orchard(), { datasets: [orchard(), orchard({ datasetId: 'pears' })] });
  await m.press('Add a condition');
  m.fill(ORDER, 'weight_g');
  const labelled = new Set(m.hosts().filter((n) => n.type === 'label').map((n) => n.props.htmlFor));
  const controls = m.hosts().filter((n) => ['input', 'select', 'textarea'].includes(n.type));
  assert.ok(controls.length >= 9, String(controls.length));
  for (const { type, props } of controls) assert.ok(props['aria-label'] || labelled.has(props.id), `${type} ${JSON.stringify(props.id)}`);
});

test("the seller's other datasets can be picked; each has its own question", async () => {
  const other = orchard({ datasetId: 'pears', title: 'Pears', pricing: null });
  assert.equal((await hireWindow(orchard(), { datasets: [orchard()] })).has('Dataset'), false, 'one is no choice');
  const m = await hireWindow(orchard(), { datasets: [orchard(), other] });
  await m.press('Add a condition');
  await m.press(CHECK);
  assert.match(m.problems(), /Choose a value for color/);
  m.click(m.byLabel('Remove condition 1'));
  m.fill(FIND, 'ripe');
  answer = CHANGED;
  await m.press(CHECK);
  sold = 404;
  await m.press('Load the new edition');
  assert.match(m.problems(), /not for sale right now/);
  m.fill('Dataset', 'pears');
  assert.match(m.says(), /4 VRSCTEST for everything/);
  assert.equal(m.problems(), '', 'that was said of the other one');
  assert.equal(m.has(FIND), false);
  m.fill('Dataset', 'orchard-2026');
  assert.equal(m.byLabel(FIND).props.value, 'ripe');
  await m.press('Add a condition');
  assert.equal(m.problems(), '', 'nothing is wrong before you go on');
});

test('the dataset is described as it is sold: its id, its edition and how much there is; two equal titles can be told apart', async () => {
  const m = await hireWindow(orchard(), { datasets: [orchard(), orchard({ datasetId: 'orchard-2025' })] });
  assert.match(m.says(), /Orchard 2026 Dataset: orchard-2026 .*48,000 rows, 3\.0 MB .*Edition 3 \(Dec 1, 2026\)/);
  assert.deepEqual(m.hosts().filter((n) => n.type === 'option' && /orchard/.test(n.props.value)).map((n) => m.textOf(n).trim()), ['Orchard 2026 (orchard-2026)', 'Orchard 2026 (orchard-2025)']);
});

test('a hidden character in typed text is named as soon as it is there, and can be taken out with a press', async () => {
  const m = await hireWindow();
  await m.press('Add a condition');
  m.fill('Column for condition 1', 'variety');
  m.fill('Value for condition 1', 'pink​ lady');
  assert.match(m.text(), /has a hidden character \(U\+200B\)/);
  await m.press(CHECK);
  assert.equal(asks.length, 0);
  await m.press('Remove it');
  assert.equal(m.byLabel('Value for condition 1').props.value, 'pink lady');
  assert.doesNotMatch(m.text(), /hidden character/);
  m.fill(FIND, 'ripe‮​');
  assert.match(m.text(), /has hidden characters \(U\+202E, U\+200B\)/);
  await m.press('Remove them');
  await m.press(CHECK);
  assert.equal(asks[0].q, 'ripe');
});

test('spaces that look alike become one when you leave the field, so you see what is sent', async () => {
  const m = await hireWindow();
  await m.press('Add a condition');
  m.fill('Column for condition 1', 'variety');
  m.fill('Value for condition 1', 'pink   lady');
  m.act(() => m.byLabel('Value for condition 1').props.onBlur());
  assert.equal(m.byLabel('Value for condition 1').props.value, 'pink lady');
});

test('the text box names the columns it looks in, and is not there when there are none', async () => {
  assert.match((await hireWindow()).text(), /Looks in color and variety\./);
  const numbers = await hireWindow(orchard({ fields: [{ name: 'weight_g', type: 'number' }] }));
  assert.equal(numbers.has(FIND), false);
  assert.doesNotMatch(numbers.text(), /Text to find/);
});

test("a seller's value is sent as the seller wrote it: a space at its end and a hidden character are marked, not taken out", async () => {
  const m = await hireWindow(orchard({ fields: [{ name: 'pier', type: 'enum', values: ['lock', 'lock ', 'lo​ck'] }] }));
  await m.press('Add a condition');
  assert.deepEqual(m.hosts().filter((n) => n.type === 'option' && /^lo/.test(n.props.value)).map((n) => m.textOf(n).trim()), ['lock', 'lock[space]', 'lo[hidden U+200B]ck']);
  for (const value of ['lock ', 'lo​ck']) {
    m.fill('Value for condition 1', value);
    assert.equal(m.offers('Remove it'), false);
    await m.press(CHECK);
    assert.equal(asks.at(-1).where[0].value, value);
  }
});

test("an empty value in the seller's list is not offered, and a condition left open is asked about", async () => {
  const m = await hireWindow(orchard({ fields: [{ name: 'pier', type: 'enum', values: ['', 'lock'] }] }));
  await m.press('Add a condition');
  assert.deepEqual(m.hosts().filter((n) => n.type === 'option' && ['Choose…', 'lock'].includes(m.textOf(n).trim())).map((n) => m.textOf(n).trim()), ['Choose…', 'lock']);
  await m.press(CHECK);
  assert.equal(asks.length, 0);
  assert.match(m.text(), /Choose a value for pier from the list/);
  m.fill('Comparison for condition 1', 'in');
  assert.equal(m.hosts().filter((n) => n.type === 'input' && n.props.type === 'checkbox').length, 1);
});

test('before the buyer signs it says who gets the money, and who alone can send it back', async () => {
  const m = await hireWindow();
  await m.press(CHECK);
  const said = m.says().indexOf('You pay the seller directly. Junction41 never holds that money, so only the seller can send it back.');
  assert.ok(said > m.says().indexOf('Total:') && said < m.says().indexOf('1. Get your key'), m.says());
});

test('the window names the seller with the whole name', async () => {
  const says = (await hireWindow(orchard(), { service: { ...datasetListing(orchard()), qualifiedName: 'tides.sovdata@', agentName: 'Tides' } })).says();
  assert.match(says, /by tides\.sovdata@/);
  assert.doesNotMatch(says, /by Tides/);
});
