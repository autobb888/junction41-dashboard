// Posting a bounty: a line of its own where Junction41 reads one, and the text of before where it doesn't.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';
import { loadModule } from '../test-utils/loadModule.js';
import { testId } from '../test-utils/payCodes.js';

const { bountyHash, isTextOfBounty, readBountyV1 } = await loadModule('hireTexts/signing/bounty-v1.ts');
const POSTER = testId('the poster');
const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__user }; }', './Toast': 'export function useToast() { return () => {}; }',
  './SignCopyButtons': none, './Readers': none, './PaidDirectly': none, './ActionPhoneSign': "import { createElement } from 'react'; export default function Phone(p) { return createElement('p', null, `PHONE ${p.note}`); }", 'lucide-react': 'export function X() { return null; }',
};
let forms, posted, answers, mounted;
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
beforeEach(() => {
  globalThis.__user = { verusId: POSTER, identityName: 'poster' };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, body: { style: {} } };
  [forms, posted, answers, mounted] = [[{ kind: 'J41-BOUNTY', v: 1, until: null }], [], [], []];
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).endsWith('/v1/version')) return res(200, { version: '1', features: [], rules: '0', ...(forms ? { forms } : {}) });
    if (init.method !== 'POST') return res(200, { data: [] });
    posted.push(JSON.parse(init.body));
    return answers.shift() ?? res(201, { data: { id: 'b1', status: 'open' } });
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const byId = (m, id) => m.find((n) => n.props?.id === id);
const says = (m) => m.text().replace(/\s+/g, ' ');

async function fill(fields = {}) {
  const m = (await loadForMount('components/PostBountyModal.jsx', { stubs: STUBS }))({ isOpen: true, onClose() {}, onSuccess() {} });
  mounted.push(m);
  await flush();
  for (const [id, value] of Object.entries({ title: ' A tide table ', description: 'For one year\n', amount: '0.12345678', 'max-claimants': '2', ...fields })) m.change(byId(m, `bounty-${id}`), value);
  await flush();
  return m;
}
async function post(m) {
  m.change(byId(m, 'bounty-signature'), JSON.stringify({ hash: 'ab', signature: 'sig' }));
  m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
  await flush();
}

test('the line says who, how much, for how many and until when, and names the title and the words; nothing of it is said again beside it', async () => {
  const m = await fill({ 'app-deadline': '2099-01-02T03:04' });
  assert.match(says(m), /Each winner is paid 0\.12345678 VRSCTEST, and Junction41 gets 0\.00617284 VRSCTEST for each/);
  assert.match(says(m), /Up to 2 sovagents can win\. ?Sovagents can apply until 2 January 2099, 03:04/);
  assert.match(says(m), /The title: A tide table ?What you want done, word for word: For one year/);
  await post(m);
  const [{ line, ...beside }] = posted;
  assert.deepEqual(beside, { title: 'A tide table', description: 'For one year', signature: 'sig' });
  const it = readBountyV1(line);
  assert.deepEqual([it.from, it.amount, it.currency, it.winners, it.endsAt], [POSTER, '0.12345678', 'VRSCTEST', 2, Date.parse('2099-01-02T03:04') / 1000]);
  assert.ok(isTextOfBounty(it, 'A tide table', 'For one year') && Math.abs(it.ts - Date.now() / 1000) < 60);
});

test('a bounty is paid in the coin of the chain: the form names it as the build does, and gives no choice', async () => {
  const m = await fill();
  assert.match(says(m), /Amount in VRSCTEST \*/);
  assert.equal(byId(m, 'bounty-currency'), undefined);
  const src = readFileSync(new URL('./PostBountyModal.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /VRSC/, 'its name is in utils/currency.js');
});

test('what several winners cost says Junction41\'s part and the sum to the last digit, and nothing while no amount stands there', async () => {
  const m = await fill();
  assert.match(says(m), /If you choose 2 winners: Each is paid 0\.12345678 VRSCTEST, and Junction41 gets 0\.00617284 VRSCTEST for each: 0\.25925924 VRSCTEST in all\./);
  m.change(byId(m, 'bounty-amount'), '');
  await flush();
  assert.doesNotMatch(says(m), /If you choose/);
});

test('another text to sign needs another signature, and "Refresh" makes another bounty', async () => {
  answers = [res(400, { error: { code: 'INVALID_TIMESTAMP', message: 'Timestamp must be within the last 10 minutes' } })];
  const m = await fill();
  await post(m);
  assert.match(says(m), /within the last 10 minutes/);
  m.click(m.button('Refresh'));
  await flush();
  assert.equal(byId(m, 'bounty-signature').props.value, '');
  await post(m);
  assert.notEqual(bountyHash(posted[0].line), bountyHash(posted[1].line));
  m.change(byId(m, 'bounty-amount'), '7');
  assert.equal(byId(m, 'bounty-signature').props.value, '');
});

test('what can\'t stand in a line is said, and there is nothing to sign', async () => {
  for (const [fields, why] of [[{ amount: '0.123456789' }, /at most 8 digits after its point/], [{ 'app-deadline': '2020-01-01T00:00' }, /This deadline has passed/]]) {
    const m = await fill(fields);
    assert.match(says(m), why);
    assert.throws(() => byId(m, 'bounty-signature').props);
  }
});

test('title and text are the order of whoever wins: how many characters are left stands there while one writes, and with one too many there is nothing to sign', async () => {
  const FULL = 2000 - '[Bounty] A tide table\n\n'.length;
  const m = await fill({ description: 'For one year\n' });
  assert.match(says(m), /1,965 characters left, for title and text together\./);
  m.change(byId(m, 'bounty-description'), ` ${'a'.repeat(FULL)} `);
  await flush();
  assert.match(says(m), /0 characters left/);
  assert.ok(byId(m, 'bounty-signature'), 'what Junction41 cuts off at both ends counts for nothing');
  m.change(byId(m, 'bounty-title'), 'A tide tables');
  await flush();
  assert.match(says(m), /1 character too many\. Title and text together are the order of whoever wins, so they have at most 2,000\./);
  assert.throws(() => byId(m, 'bounty-signature').props);
  assert.equal(m.button('Post Bounty').props.disabled, true);
  assert.equal(byId(m, 'bounty-description').props.maxLength, undefined, 'nothing that somebody pastes is cut off without a word');
});

test('an older Junction41 gets the bounty in the text of before', async () => {
  forms = null;
  const m = await fill({ amount: '5' });
  await post(m);
  const [{ timestamp, ...body }] = posted;
  assert.deepEqual(body, { title: 'A tide table', description: 'For one year', amount: 5, currency: 'VRSCTEST', maxClaimants: 2, signature: 'sig' });
  assert.ok(Math.abs(timestamp - Date.now() / 1000) < 60);
});

test('beside the phone stands the whole that the poster commits, with Junction41\'s part, as the phone says it', async () => {
  for (const [winners, sum] of [['1', 'If you choose a winner: They are paid 5 VRSCTEST, and Junction41 gets 0\\.25 VRSCTEST: 5\\.25 VRSCTEST in all'], ['2', 'If you choose 2 winners: Each is paid 5 VRSCTEST, and Junction41 gets 0\\.25 VRSCTEST for each: 10\\.5 VRSCTEST in all']]) {
    const m = await fill({ amount: '5', 'max-claimants': winners });
    m.click(m.button('Sign with Verus Mobile'));
    assert.match(says(m), new RegExp(`PHONE The phone shows what you commit, with Junction41's part, and a terms id for the description, deadline and requirements on this page\\. ${sum}\\.`));
  }
});
