// What Junction41 owes back, on the admin's page: the tab with the number of open lines, each line, and putting a payment on record.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { fakeStorage } from '../test-utils/fakeStorage.js';

const none = (names) => names.map((n) => `export const ${n} = () => null;`).join(' ');
const mount = await loadForMount('pages/AdminDashboard.jsx', { stubs: {
  recharts: none(['AreaChart', 'Area', 'BarChart', 'Bar', 'PieChart', 'Pie', 'Cell', 'XAxis', 'YAxis', 'CartesianGrid', 'Tooltip', 'ResponsiveContainer', 'LineChart', 'Line', 'Legend']),
  '/Toast': 'const add = () => {}; export function useToast() { return add; }',
  'context/AuthContext': "const user = { verusId: 'iMe' }; export function useAuth() { return { user }; }",
  'react-router-dom': "import { createElement } from 'react'; export function Link({ to, children, ...rest }) { return createElement('a', { ...rest, href: to }, children); } export function useNavigate() { return () => {}; }",
} });
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const tx = (n) => String(n).padStart(64, 'a');
const BUYER = 'iJhCezBExJHvtyH3fGhNnt2NhU4Ztkf2yq';
const PAYER = 'RTZMZHDFSTFQst8XmX2dR4DaH87cEUs3gC';
const line = (over = {}) => ({
  txid: tx(1), why: 'ended', part: 'hire', orderCode: null, jobId: 'job-1', leg: 'hire:job-1', amount: '0.05000123', currency: 'VRSCTEST', returnTo: BUYER, returnToName: 'some buyer@', whyNot: null,
  createdAt: '2027-01-01T10:00:00.000Z', dueAt: '2099-01-04T10:00:00.000Z', isUrgent: false, ...over,
});
const loose = (over = {}) => line({ txid: tx(9), why: 'unmatched', part: null, jobId: null, leg: null, returnTo: PAYER, returnToName: null, ...over });

let list, answer, asked, m, before;
beforeEach(() => {
  before = { fetch: globalThis.fetch, document: globalThis.document, window: globalThis.window, localStorage: globalThis.localStorage };
  globalThis.localStorage = fakeStorage();
  globalThis.window = { location: { origin: 'http://x' }, addEventListener() {}, removeEventListener() {} };
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  list = [line()]; asked = [];
  answer = () => res(200, { data: { alreadyRecorded: false } });
  globalThis.fetch = async (url, init = {}) => {
    const [path, query] = String(url).split('?');
    if (path !== '/v1/admin/fee-returns') return path.includes('admin-stats') ? res(200, { overview: {} }) : path.includes('/admin/') ? res(404, { error: { code: 'NOT_FOUND' } }) : res(200, { data: [] });
    if (init.method === 'POST') { asked.push(JSON.parse(init.body)); return answer(asked.at(-1)); }
    if (typeof list === 'function') return list();
    const q = new URLSearchParams(query);
    const [from, limit] = [Number(q.get('offset')), Number(q.get('limit'))];
    return res(200, { data: list.slice(from, from + limit), total: list.length });
  };
});
afterEach(() => { if (m?.mounted) m.unmount(); Object.assign(globalThis, before); });
async function open() {
  if (m?.mounted) m.unmount();
  m = mount({});
  await flush();
  m.press = async (name) => { m.click(m.button(name)); await flush(); };
  m.type = (name, value) => m.change(m.byLabel(name), value);
  return m;
}
const opened = async () => { await open(); await m.press(/^Money to send back/); return m; };
const commands = () => m.hosts().filter((n) => n.type === 'code').map((n) => m.textOf(n));

test('the number of open lines stands on the tab before anybody opens it, and the rest of the page is still there', async () => {
  list = [line(), line({ txid: tx(2) }), loose()];
  await open();
  assert.match(m.text(), /Overview Money to send back \(3\)/);
  assert.match(m.text(), /Total Agents/);
  assert.doesNotMatch(m.text(), /0\.05000123/);
  await m.press('Money to send back (3)');
  assert.match(m.text(), /0\.05000123/);
  assert.doesNotMatch(m.text(), /Total Agents/);
  await m.press('Overview');
  assert.match(m.text(), /Total Agents/);
});

test('nothing waits: it says so, and the tab has no number', async () => {
  list = [];
  await opened();
  assert.match(m.text(), /Nothing to send back\./);
  assert.doesNotMatch(m.text(), /Money to send back \(/);
});

test('a list that can\'t be read is never an empty one', async () => {
  list = () => res(500, { error: { code: 'X', message: 'The database is away.' } });
  await opened();
  assert.match(m.text(), /Money to send back \(\?\)/);
  assert.match(m.text(), /The database is away\./);
  assert.doesNotMatch(m.text(), /Nothing to send back/);
  list = [line()];
  await m.press('Try again');
  assert.match(m.text(), /Money to send back \(1\).*0\.05000123/);
});

test('a server without that list: the page is as it was', async () => {
  list = () => res(404, { error: { code: 'NOT_FOUND' } });
  await open();
  assert.match(m.text(), /Total Agents/);
  assert.doesNotMatch(m.text(), /Money to send back|Overview/);
});

test('each line: what it was for, the whole amount, to whom, since when', async () => {
  const says = async (over) => { list = [line(over)]; await opened(); return m.text(); };
  assert.match(await says({}), /0\.05000123 VRSCTEST.*Junction41's part for a hire\. It has ended, so the part goes back\..*To: some buyer@ iJhCezBExJHvtyH3fGhNnt2NhU4Ztkf2yq.*Waits since 1 January 2027.*to be back by 4 January 2099/);
  assert.match(await says({ why: 'twice', part: 'extension' }), /Junction41's part for more time in a hire\. It was paid twice\./);
  assert.match(await says({ why: 'twice', part: 'rework' }), /for a rework\. It was paid twice/);
  assert.match(await says({ why: 'together', part: 'reactivation' }), /for a restart of a hire\. The same payment paid for something else too, so it didn't count for this\./);
  assert.match(await says({ why: 'too_much', part: 'data' }), /for an order of data\. More came than that part: this is what was too much\./);
  assert.match(await says({ why: 'too_little', part: 'skill' }), /for an order of a skill\. Less came than that part, so it didn't count\./);
  assert.match(await says({ part: 'pack', orderCode: 'ABCD-1234', jobId: null, leg: null }), /for a pack\. It has ended.*Order: ABCD-1234/);
  // Digits stay digits: no 1e-7, and nothing rounded.
  assert.match(await says({ amount: '0.00000012' }), /0\.00000012 VRSCTEST/);
  assert.match(await says({ amount: '12.50000000' }), /12\.5 VRSCTEST/);
  assert.match(await says({ isUrgent: true, dueAt: '2020-01-01T10:00:00.000Z' }), /It is late: it was to be back by 1 January 2020/);
});

test('the command stands on one line, with this amount and address, and takes no wallet of ours for granted', async () => {
  list = [line({ amount: '0.00000012' })];
  await opened();
  assert.deepEqual(commands(), [`sendcurrency '*' '[{"address":"${BUYER}","amount":0.00000012}]'`]);
  assert.match(m.text(), /uses whatever money is in the wallet of that node/);
});

test('"It\'s sent" goes to the server for exactly this line, which is gone then, with its number on the tab', async () => {
  list = [line(), line({ txid: tx(2), leg: 'ext:e2' })];
  await opened();
  m.type('Transaction number', ` ${tx(5)} `);
  answer = () => { list = list.slice(1); return res(200, { data: { alreadyRecorded: false } }); };
  await m.press('It\'s sent');
  assert.deepEqual(asked, [{ txid: tx(1), why: 'ended', orderCode: null, leg: 'hire:job-1', returnedTxid: tx(5) }]);
  assert.match(m.text(), /0\.05000123 VRSCTEST to some buyer@ is on record as sent back\./);
  assert.match(m.text(), /Money to send back \(1\)/);
  assert.equal(m.byLabel('Transaction number').props.value, '', 'the next line has a field of its own');
});

test('what is no transaction number isn\'t sent anywhere; the number of a wallet\'s task says how to get the right one', async () => {
  await opened();
  await m.press('It\'s sent');
  assert.match(m.text(), /A transaction number has 64 characters, 0 to 9 and a to f\./);
  m.type('Transaction number', 'opid-12ab');
  assert.ok(commands().includes(`z_getoperationresult '["opid-12ab"]'`));
  await m.press('It\'s sent');
  assert.deepEqual(asked, []);
});

test('sent and not in a block yet: the server\'s words, the number stays also after a reload, and nobody is given the command a second time', async () => {
  await opened();
  m.type('Transaction number', tx(5));
  answer = () => res(400, { error: { code: 'REFUND_UNCONFIRMED', message: 'This transaction isn\'t in a block yet. Enter it again when it is.' } });
  await m.press('It\'s sent');
  assert.match(m.text(), /isn't in a block yet\. Enter it again when it is\./);
  await opened();
  assert.equal(m.byLabel('Transaction number').props.value, tx(5));
  assert.deepEqual(commands(), []);
  assert.match(m.text(), /Don't send it again/);
  // The same when nothing answered: it may have been put on record or not.
  globalThis.localStorage = fakeStorage();
  await opened();
  m.type('Transaction number', tx(6));
  answer = () => { throw new TypeError('offline'); };
  await m.press('It\'s sent');
  assert.match(m.text(), /didn’t answer.*Don't send it again/);
  assert.deepEqual(commands(), []);
});

test('a refusal is said in the server\'s words, and that number isn\'t kept', async () => {
  await opened();
  m.type('Transaction number', tx(5));
  answer = () => res(400, { error: { code: 'WRONG_RECIPIENT', message: 'This transaction doesn\'t pay the address that the money goes back to.' } });
  await m.press('It\'s sent');
  assert.match(m.text(), /doesn't pay the address that the money goes back to/);
  await opened();
  assert.equal(m.byLabel('Transaction number').props.value, '');
  assert.equal(commands().length, 1);
});

test('what fits nothing needs a look first, and can go to another address than the one it came from', async () => {
  list = [line(), loose()];
  await opened();
  const said = m.text();
  assert.equal(said.match(/Needs a look first/g).length, 1);
  assert.ok(said.indexOf('Needs a look first') > said.indexOf(BUYER));
  assert.match(said, /Nothing says what it was for\..*exchange/);
  assert.match(said, new RegExp(`Came from: ${PAYER}`));
  assert.equal(said.match(/to be back by/g).length, 1, 'nobody was promised a day for it');
  m.type('Another address', 'other@');
  assert.equal(commands().at(-1), `sendcurrency '*' '[{"address":"other@","amount":0.05000123}]'`);
  m.type('Another address', 'http://x');
  assert.equal(commands().length, 1, 'only that of the other line');
  m.type('Another address', 'other@');
  const [, field] = m.hosts().filter((n) => n.type === 'input' && m.hosts().some((l) => l.type === 'label' && l.props.htmlFor === n.props.id && m.textOf(l) === 'Transaction number'));
  m.change(field, tx(7));
  m.click(m.hosts().filter((n) => n.type === 'button' && m.textOf(n) === 'It\'s sent')[1]);
  await flush();
  assert.deepEqual(asked, [{ txid: tx(9), why: 'unmatched', orderCode: null, leg: null, returnedTxid: tx(7), toAddress: 'other@' }]);
});

test('nobody knows where it goes: no command before an address is typed, and the server is asked with it', async () => {
  list = [line({ why: 'together', returnTo: null, returnToName: null })];
  await opened();
  assert.match(m.text(), /Nobody can be read from this payment/);
  assert.deepEqual(commands(), []);
  m.type('Transaction number', tx(7));
  await m.press('It\'s sent');
  assert.match(m.text(), /Type the address or the VerusID that it went to\./);
  assert.deepEqual(asked, []);
  m.type('Where it goes', PAYER);
  assert.equal(commands().length, 1);
  await m.press('It\'s sent');
  assert.equal(asked[0].toAddress, PAYER);
  list = [line({ part: 'pack', orderCode: 'ABCD-1234', returnTo: null, returnToName: null })];
  await opened();
  assert.match(m.text(), /The buyer can say on the page of the order where it goes\./);
});

test('another coin: no amount is made up, and no command', async () => {
  list = [loose({ amount: '0.00000000', whyNot: 'token' })];
  await opened();
  assert.match(m.text(), /Money in another coin than VRSCTEST/);
  assert.match(m.text(), /Look at the payment itself to see what came/);
  assert.match(m.text(), /exchange/);
  list = [loose({ returnTo: null })];
  await opened();
  assert.doesNotMatch(m.text(), /exchange/, 'no address stands below');
  list = [loose({ amount: '0.00000000', whyNot: 'token' })];
  await opened();
  assert.deepEqual(commands(), []);
  assert.doesNotMatch(m.text(), /0\.00000000|0 VRSCTEST/);
});

test('more lines than fit on one page', async () => {
  list = Array.from({ length: 26 }, (_, i) => line({ txid: tx(100 + i), amount: `0.${String(5_000_100 + i).padStart(8, '0')}` }));
  await opened();
  assert.match(m.text(), /Money to send back \(26\).*1 to 25 of 26/);
  assert.doesNotMatch(m.text(), /0\.05000125 /);
  await m.press('Next');
  assert.match(m.text(), /0\.05000125 VRSCTEST.*26 to 26 of 26/);
  // The only line of the last page is settled: the page before it is shown, and not an empty one.
  m.type('Transaction number', tx(5));
  answer = () => { list = list.slice(0, 25); return res(200, { data: { alreadyRecorded: false } }); };
  await m.press('It\'s sent');
  assert.match(m.text(), /0\.05000125 VRSCTEST to some buyer@ is on record/);
  assert.match(m.text(), /0\.05000100 VRSCTEST|0\.050001 VRSCTEST/);
  assert.doesNotMatch(m.text(), /Nothing to send back| of 25/);
});
