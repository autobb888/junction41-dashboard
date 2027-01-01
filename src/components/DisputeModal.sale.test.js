// The dispute of an order for a dataset. The buyer may let the key of this one sale go along, and then Junction41 checks the
// data; the seller sees only what they can answer. Driven as a person does it, and read by what goes to the server.
import { toBuyer } from '../utils/goods.js';
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { loadForMount } from '../test-utils/mountHooks.js';
import { A_SKILL, saleJob } from '../test-utils/saleJobs.js';
import { forgetKey, rememberKey } from '../utils/saleKey.js';

const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer, refreshUser() {} }; }',
  'sovdata/saleWorker.js': 'export const browserProblem = () => null; export const startSaleWorker = () => globalThis.__startWorker();',
  'hooks/useFoundHere': 'export const setFoundHere = () => {}; export const useFoundHere = () => globalThis.__found;',
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
  './SignCopyButtons': 'export default function S() { return null; }',
};
const KEY = 'c0ffee'.padEnd(64, '1');
const NEW_KEY = 'beef'.padEnd(64, '2');
const SEAL_TO = 'cd'.repeat(43);
const PLACE = 'iMe/iSeller/7';
const REASON = 'Half of the rows are missing.';
const DEEPLINK = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc';
const CHALLENGE = ['i9LGrcmXCKe6YeyQNEZ3WqMLxBonfswMjV', '404142434445464748494a4b4c4d4e4f50515253'];
const PENDING = { id: 'd1', action: 'pending', reason: REASON, created_at: '2026-12-16T11:00:00Z', dispute_cycle: 1 };

let calls, server, mounted;
const keep = (key = KEY, addressHex = SEAL_TO) => rememberKey(PLACE, key, { seller: 'iSeller', sale: 7, addressHex });
beforeEach(() => {
  calls = []; mounted = [];
  globalThis.sessionStorage = fakeStorage();
  globalThis.localStorage = fakeStorage();
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, body: { style: {} } };
  globalThis.document.activeElement = globalThis.document.body;
  globalThis.__viewer = { verusId: 'iMe', identityName: 'me' };
  globalThis.__found = null;
  globalThis.__startWorker = () => ({
    stop() {}, load: async () => ({}), newOneTimeKey: async () => ({ addressHex: 'ee'.repeat(43), ivkHex: 'onetime' }),
    openAnswer: async () => ({ ivkHex: NEW_KEY, addressHex: SEAL_TO, wrapped: false, requestIdHex: CHALLENGE[1] }),
  });
  server = {
    'POST /v1/jobs/j-sale/dispute': [200, { data: {} }],
    'POST /v1/jobs/dispute-consent/challenge': [200, { data: { challengeId: 'c1', deeplink: DEEPLINK, message: 'J41-DISPUTE|Job:h-sale|…', lines: ['File a dispute'] } }],
    'GET /v1/jobs/dispute-consent/status/c1': [200, { data: { status: 'awaiting_confirm' } }],
    'POST /v1/jobs/dispute-consent/confirm/c1': [200, { data: { action: 'file', updated: true } }],
    'POST /v1/datasets/sales/iSeller/7/keyreq': [200, { challengeId: CHALLENGE[0], deeplink: DEEPLINK, expectedSigner: 'iMe' }],
    [`GET /v1/datasets/sales/iSeller/7/keyreq/${CHALLENGE[0]}`]: [200, { data: { status: 'answered', answer: { epk: 'aa', objectdata: 'bb' } } }],
  };
  globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
    const call = `${method} ${String(url).replace(/^.*(?=\/v1)/, '')}`;
    calls.push([call, body]);
    const [status, said] = server[call] ?? [404, {}];
    return new Response(JSON.stringify(said), { status });
  };
});
afterEach(() => {
  for (const m of mounted) if (m.mounted) m.unmount();
  for (const name of ['sessionStorage', 'localStorage', 'document', 'window', 'fetch']) delete globalThis[name];
});
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); };

async function open(job = saleJob('released'), props = {}) {
  const all = { job, dispute: null, role: 'buyer', onClose() {}, onAction() {}, ...props };
  const m = (await loadForMount('components/DisputeModal.jsx', { stubs: STUBS }))(all);
  mounted.push(m);
  m.again = async (over) => { m.rerender({ ...all, ...over }); await flush(); };
  m.press = async (name) => { m.click(m.button(name)); await flush(); };
  await flush();
  return m;
}
/** The window to file one, with a reason, and with a signature of the desktop's. */
async function filing(job) {
  const m = await open(job);
  m.change(m.byLabel('Dispute reason'), REASON);
  return m;
}
const box = (m) => m.find((n) => n.type === 'input' && n.props.type === 'checkbox');
const tick = async (m, checked = true) => { m.act(() => box(m).props.onChange({ target: { checked } })); await flush(); };
const has = (m, label) => Boolean(m.find((n) => n.props?.['aria-label'] === label));
const sign = (m) => m.change(m.byLabel('Paste signature'), 'AWsig');
const bodiesOf = (path) => calls.filter(([call]) => call === `POST ${path}`).map(([, body]) => (body === undefined ? undefined : JSON.parse(body)));
const filed = () => bodiesOf('/v1/jobs/j-sale/dispute');
const confirmed = () => bodiesOf('/v1/jobs/dispute-consent/confirm/c1');
/** Nowhere but in the calls named: no address, no text, no other request. */
function expectKeyOnlyIn(m, ...paths) {
  for (const [call, body] of calls) {
    assert.ok(!call.includes(KEY), call);
    if (!paths.some((path) => call === `POST ${path}`)) assert.ok(!(body ?? '').includes(KEY), call);
  }
  const drawn = JSON.stringify(m.hosts().map(({ props }) => props), (name, value) => (name === 'children' || typeof value === 'function' ? undefined : value));
  assert.ok(!m.text().includes(KEY) && !drawn.includes(KEY), 'not on the page');
  assert.deepEqual(Object.keys(localStorage), []);
}

// ── What the buyer is asked ─────────────────────────────────────────────────

test('an order made with the phone is disputed with the phone: that comes first, and a command is there for who wants it', async () => {
  const buttons = (m) => m.hosts().filter((n) => n.type === 'button').map((n) => m.textOf(n));
  const m = await filing();
  assert.deepEqual(buttons(m).filter((name) => /Verus Mobile|File Dispute/.test(name)), ['Sign with Verus Mobile', 'File Dispute']);
  const command = m.find((n) => n.type === 'details');
  assert.match(m.textOf(command), /^Sign with a command instead/);
  assert.match(m.textOf(command), /signmessage[^]*File Dispute$/, 'the button that sends the pasted signature is with it');

  const other = await filing(saleJob('released', { sale: { hire: { form: 'signmessage' } } }));
  assert.equal(other.find((n) => n.type === 'details'), undefined);
  assert.match(other.text(), /signmessage/);
});

test('it is taken back with the phone too, and a command is there for who wants it', async () => {
  const m = await open(saleJob('released', { status: 'disputed' }), { dispute: PENDING });
  await m.press('Withdraw dispute');
  const command = m.find((n) => n.type === 'details');
  assert.match(m.textOf(command), /^Sign with a command instead[^]*signmessage[^]*Withdraw Dispute$/);
  const signing = () => m.text().indexOf('Sign with Verus Mobile');
  assert.ok(signing() > 0 && signing() < m.text().indexOf('Sign with a command instead'));
});

test('the window says what follows, and how much it wants to read', async () => {
  const m = await open();
  const words = toBuyer(null, saleJob('released').sale.ifBad.text);
  assert.match(words, /owes you/);
  assert.ok(m.text().includes(words));
  assert.match(m.text(), /At least 10 characters/);
  m.change(m.byLabel('Dispute reason'), REASON);
  assert.doesNotMatch(m.text(), /At least 10 characters/);
  const again = await open(saleJob('released', { sale: { deliveryNumber: 2 } }));
  assert.ok(!again.text().includes(words), 'nothing is sent a third time');
});

test('the box is off, and says what it means before anything is sent', async () => {
  keep();
  const m = await open();
  assert.equal(box(m).props.checked, false);
  assert.match(m.text(), /Junction41 can then read this one sale and no other\./);
  assert.match(m.text(), /can only go along now, not later/);
  assert.deepEqual(calls, []);
});

test('about a skill the window says "skill", also of the key', async () => {
  const skill = (over) => saleJob('released', { ...A_SKILL, ...over, sale: { ...A_SKILL.sale, ...over?.sale } });
  const by = { form: 'signmessage' };
  for (const [job, found, says] of [
    [skill(), null, /Describe the issue with the skill ?\..*You haven't opened the skill on this page.*so that Junction41 checks the skill.*nobody checks the skill for you/],
    [skill(), { ok: true, complete: true, says: [] }, /This page opened your skill, and every check passed\./],
    [skill(), { ok: false, complete: true, says: ['scripts/data.py is another file.'] }, /This page checked your skill, and it isn't what you ordered: scripts\/data\.py is another file\./],
    [skill({ sale: { deliveryNumber: 2 } }), null, /The first skill of this order was wrong, so Junction41 checks this skill too/],
    [skill({ sale: { hire: by } }), null, /only that dispatcher has the key to the skill\..*Junction41 doesn't check the skill\./],
    [skill({ sale: { hire: by, deliveryNumber: 2 } }), null, /The first skill of this order was wrong, so Junction41 checks this skill too, and needs the key/],
  ]) {
    globalThis.__found = found;
    const m = await open(job);
    assert.match(m.text().replace(/\s+/g, ' '), says);
    assert.doesNotMatch(m.text().replace('scripts/data.py', ''), /\bdata\b/i);
    m.unmount();
  }
});

test('without the tick no request holds the key, on the desktop and by phone', async () => {
  keep();
  const m = await filing();
  sign(m);
  await m.press('File Dispute');
  assert.deepEqual(Object.keys(filed()[0]).sort(), ['reason', 'signature', 'timestamp']);
  expectKeyOnlyIn(m);

  const phone = await filing();
  await phone.press('Sign with Verus Mobile');
  await phone.press('Show phone code');
  assert.deepEqual(confirmed(), [undefined], 'the confirm is the one of before, without a body');
  expectKeyOnlyIn(phone);
});

test('ticked and unticked again: the key stays here', async () => {
  keep();
  const m = await filing();
  await tick(m);
  await tick(m, false);
  sign(m);
  await m.press('File Dispute');
  expectKeyOnlyIn(m);
  assert.equal(filed().length, 1);
});

test('with the tick the key goes along when it is filed, and nothing else of it', async () => {
  keep();
  const m = await filing();
  await tick(m);
  assert.match(m.text(), /Your key is in this tab/);
  sign(m);
  await m.press('File Dispute');
  assert.equal(filed()[0].saleKey, KEY);
  assert.deepEqual(Object.keys(filed()[0]).sort(), ['reason', 'saleKey', 'signature', 'timestamp']);
  expectKeyOnlyIn(m, '/v1/jobs/j-sale/dispute');
});

test('by phone it goes with the confirm only: not when the code is asked for, and not in what the phone shows', async () => {
  keep();
  const m = await filing();
  await tick(m);
  server['GET /v1/jobs/dispute-consent/status/c1'] = [200, { data: { status: 'pending' } }];
  await m.press('Sign with Verus Mobile');
  await m.press('Show phone code');
  assert.deepEqual(bodiesOf('/v1/jobs/dispute-consent/challenge'), [{ jobId: 'j-sale', action: 'file', reason: REASON }]);
  expectKeyOnlyIn(m);
  assert.deepEqual(confirmed(), []);

  const signed = await filing();
  await tick(signed);
  server['GET /v1/jobs/dispute-consent/status/c1'] = [200, { data: { status: 'awaiting_confirm' } }];
  await signed.press('Sign with Verus Mobile');
  await signed.press('Show phone code');
  assert.deepEqual(confirmed(), [{ saleKey: KEY }]);
  expectKeyOnlyIn(signed, '/v1/jobs/dispute-consent/confirm/c1');
});

// ── The key isn't here ──────────────────────────────────────────────────────

test('no key in this tab: one scan gets it, and until then nothing can be filed with the tick', async () => {
  const m = await filing();
  sign(m);
  assert.doesNotMatch(m.text(), /Get your key again/, 'nobody is asked to scan before the tick');
  await tick(m);
  assert.match(m.text(), /Get your key again/);
  assert.equal(m.button('File Dispute').props.disabled, true);
  await m.press('Scan again');
  assert.match(m.text(), /Your key is in this tab/);
  sign(m);
  await m.press('File Dispute');
  assert.equal(filed()[0].saleKey, NEW_KEY);
});

test('a key for another address is none', async () => {
  keep(KEY, 'ab'.repeat(43));
  const m = await filing();
  await tick(m);
  assert.match(m.text(), /Get your key again/);
  assert.equal(m.button('File Dispute').props.disabled, true);
});

test('the key went before the press, or before the confirm: nothing is filed without it, and the buyer can go on', async () => {
  keep();
  const m = await filing();
  await tick(m);
  sign(m);
  forgetKey(PLACE);
  await m.press('File Dispute');
  assert.deepEqual(filed(), []);
  assert.match(m.text(), /isn't in this tab any more.*Nothing was filed/);

  keep();
  const phone = await filing();
  await tick(phone);
  await phone.press('Sign with Verus Mobile');
  forgetKey(PLACE);
  await phone.press('Show phone code');
  assert.deepEqual(confirmed(), []);
  assert.match(phone.text(), /isn't in this tab any more.*Nothing was filed/);
  keep();
  await phone.press('Try the confirm again');
  assert.deepEqual(confirmed(), [{ saleKey: KEY }]);
});

test('Junction41 refuses the key: its words, nothing is lost, and it can go without', async () => {
  const words = "This key doesn't open the data of this sale, so nothing was filed.";
  for (const [status, code] of [[422, 'SALE_KEY_DOES_NOT_FIT'], [503, 'SALE_CHECK_UNAVAILABLE']]) {
    calls = [];
    keep();
    server['POST /v1/jobs/dispute-consent/confirm/c1'] = [status, { error: { code, message: words } }];
    const m = await filing();
    await tick(m);
    await m.press('Sign with Verus Mobile');
    await m.press('Show phone code');
    assert.match(m.text(), /doesn't open the data of this sale, so nothing was filed\./, code);
    server['POST /v1/jobs/dispute-consent/confirm/c1'] = [200, { data: { action: 'file', updated: true } }];
    await tick(m, false);
    await m.press('Try the confirm again');
    assert.deepEqual(confirmed(), [{ saleKey: KEY }, undefined], code);
  }
});

test('while the confirm is on its way, the box can no longer be changed', async () => {
  keep();
  const m = await filing();
  await tick(m);
  await m.press('Sign with Verus Mobile');
  let answer;
  const { fetch } = globalThis;
  globalThis.fetch = (url, init) => (String(url).includes('/confirm/') ? new Promise((resolve) => { answer = () => resolve(new Response('{"data":{}}')); }) : fetch(url, init));
  await m.press('Show phone code');
  assert.equal(box(m).props.disabled, true);
  answer();
  await flush();
});

// ── What this page found ────────────────────────────────────────────────────

test('beside the box: what this page found itself, and nothing it did not', async () => {
  const table = [
    [null, /You haven't opened the data on this page, so it has checked nothing\./, /every check/],
    [{ ok: true, complete: true, says: [] }, /This page opened your data, and every check passed\./, /haven't opened/],
    [{ ok: true, complete: false, says: ['Nobody can check that the rows were in it.'] }, /This page opened your data and found nothing wrong, but it couldn't check everything\. Nobody can check that the rows were in it\./, /every check/],
    [{ ok: false, says: ['It has 213 rows, and you ordered 214.', "Row 5 can't be read."] }, /This page checked your data, and it isn't what you ordered: It has 213 rows, and you ordered 214\. Row 5 can't be read\./, /every check/],
  ];
  for (const [found, says, not] of table) {
    globalThis.__found = found;
    const m = await open();
    assert.match(m.text(), says);
    assert.doesNotMatch(m.text(), not);
  }
});

test('an order that a dispatcher made: its key is not here, so there is no box and no scan', async () => {
  const m = await open(saleJob('released', { sale: { hire: { text: 'o', signature: 's', form: 'signmessage' } } }));
  assert.equal(box(m), undefined);
  assert.match(m.text(), /only that dispatcher has the key.*Junction41 doesn't check the data/);
});

test('data that was sent again: the key is asked for, without a box, and nothing is filed without it', async () => {
  const second = saleJob('released', { sale: { deliveryNumber: 2 } });
  const m = await filing(second);
  assert.equal(box(m), undefined);
  assert.match(m.text(), /The first data of this order was wrong, so Junction41 checks this data too/);
  assert.doesNotMatch(m.text(), /the seller can reject the dispute/);
  assert.ok(!has(m, 'Paste signature'), 'nothing to sign before the key is here');
  assert.equal(m.button('File Dispute').props.disabled, true);
  await m.press('Scan again');
  assert.match(m.text(), /Your key is in this tab/);
  sign(m);
  await m.press('File Dispute');
  assert.equal(filed()[0].saleKey, NEW_KEY);

  calls = [];
  keep();
  const phone = await filing(second);
  await phone.press('Sign with Verus Mobile');
  await phone.press('Show phone code');
  assert.deepEqual(confirmed(), [{ saleKey: KEY }]);
});

test('data that was sent again is deleted, or was bought with a dispatcher: no key is asked for here', async () => {
  const gone = await filing(saleJob('released', { sale: { deliveryNumber: 2, partsDeletedAt: '2026-12-16T11:00:00Z' } }));
  assert.equal(box(gone).props.checked, false);
  const other = await filing(saleJob('released', { sale: { deliveryNumber: 2, hire: { text: 'o', signature: 's', form: 'signmessage' } } }));
  assert.match(other.text(), /open the dispute with that dispatcher/);
  assert.ok(!has(other, 'Paste signature'));
  assert.ok(!other.text().includes('Sign with Verus Mobile'));
});

test('other work has no box and no word of a key; neither has the seller of an order', async () => {
  const work = { id: 'j1', jobHash: 'h', status: 'delivered', currency: 'VRSCTEST', amount: 5, sellerVerusId: 'iSeller' };
  for (const m of [await open(work), await open(work, { role: 'seller' }), await open(saleJob('released', { status: 'disputed' }), { role: 'seller', dispute: PENDING })]) {
    assert.equal(box(m), undefined);
    // Who can read an order for data is said with its key; that line asks nobody for one.
    const readers = m.hosts().filter((n) => /\bhire-readers\b/.test(n.props?.className ?? '')).map((n) => m.textOf(n).replace(/\s+/g, ' ').trim());
    assert.doesNotMatch(readers.reduce((text, line) => text.replace(line, ''), m.text()), /\bkey\b/i);
  }
});

// ── What the seller can answer ──────────────────────────────────────────────

const disputed = (status) => saleJob('released', { status: 'disputed', sale: { check: status && { status, codes: [], details: [], checkedAt: null } } });
const answers = (m) => m.hosts().filter((n) => n.type === 'button').map((n) => m.textOf(n).trim()).filter((name) => /^(Refund|Rework|Reject)$/.test(name));
const respond = async (m, name) => { m.change(m.byLabel('Response to dispute'), 'An answer'); sign(m); await m.press(name); return bodiesOf('/v1/jobs/j-sale/dispute/respond').at(-1); };

test('while the data is checked, and once it was wrong, the seller can only give back the whole amount', async () => {
  for (const status of ['pending', 'running', 'failed']) {
    const m = await open(disputed(status), { role: 'seller', dispute: PENDING });
    assert.deepEqual(answers(m), [], status);
    assert.equal(m.find((n) => n.props.type === 'range'), undefined, status);
    assert.match(m.text(), status === 'failed' ? /isn't what the buyer ordered.*Give back the whole amount/ : /is checking the data.*you can't reject the dispute/);
    assert.match(m.text(), /0\.0214 VRSCTEST back to the buyer/);
    const sent = await respond(m, 'Give back the whole amount');
    assert.deepEqual([sent.action, sent.refundPercent], ['refund', 100], status);
  }
});

test('by phone the seller signs the whole amount too', async () => {
  const m = await open(disputed('failed'), { role: 'seller', dispute: PENDING });
  m.change(m.byLabel('Response to dispute'), 'An answer');
  await m.press('Sign with Verus Mobile');
  await m.press('Show phone code');
  const asked = calls.map(([, body]) => body && JSON.parse(body)).find((body) => body?.action === 'dispute_respond');
  assert.deepEqual([asked.respond, asked.refundPercent], ['refund', 100]);
});

test('a dispute that nobody checks, that passed or whose check broke off: the seller answers as before', async () => {
  for (const status of [null, 'passed', 'error']) {
    const m = await open(disputed(status), { role: 'seller', dispute: PENDING });
    assert.deepEqual(answers(m), ['Refund', 'Reject'], String(status));
    assert.equal((await respond(m, 'Refund 50%')).refundPercent, 50);
  }
});

test('the check passes while the seller looks: the other answers come, and the amount does not drop by itself', async () => {
  const m = await open(disputed('running'), { role: 'seller', dispute: PENDING });
  await m.again({ job: disputed('passed') });
  assert.deepEqual(answers(m), ['Refund', 'Reject']);
  assert.ok(m.button('Refund 100%'));
});

test('the window was open before the check was known: the whole amount from then on, whatever was picked', async () => {
  const m = await open(disputed(null), { role: 'seller', dispute: PENDING });
  await m.press('Reject');
  await m.again({ job: disputed('failed') });
  const sent = await respond(m, 'Give back the whole amount');
  assert.deepEqual([sent.action, sent.refundPercent], ['refund', 100]);
});

test('the buyer reads what the seller can still answer', async () => {
  assert.match((await open(disputed(null), { dispute: PENDING })).text(), /can respond with a refund or a rejection/);
  for (const status of ['running', 'failed']) {
    const said = (await open(disputed(status), { dispute: PENDING })).text();
    assert.match(said, /can only give back the whole amount/, status);
    assert.doesNotMatch(said, /rejection/, status);
  }
});
