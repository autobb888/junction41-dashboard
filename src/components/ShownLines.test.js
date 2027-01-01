// The dispute of a sealed hire: what its two sides showed of it, as text and nothing else, and how to show a line.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { event, sealedJob } from '../test-utils/sealedJobs.js';
import { flush } from '../test-utils/swamRig.js';
import { entryWords } from '../utils/sealedHire.js';

const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: { verusId: globalThis.__me } }; }',
  './ResolvedId': 'export default function R({ address }) { return address; }',
  './Toast': 'export function useToast() { return () => {}; }',
};
const DISPUTE = { id: 'd1', action: 'pending', reason: '', raised_by: 'iMe', created_at: '2026-12-20T11:00:00Z', resolved_at: null, rework_accepted: null };
const says = (no, sender, content, { by = 'iMe', kind = 'chat' } = {}) => ({
  hash: `${no}`.repeat(64).slice(0, 64), no, storedAt: `2026-12-20T0${no}:00:00.000Z`, shownBy: by, shownAt: '2026-12-21T10:00:00.000Z', line: { frame: JSON.stringify({ h: { sender, kind } }), kf: 'k', content },
});
const ORDER = { hash: null, no: null, storedAt: '2026-12-20T01:00:00.000Z', shownBy: 'iSeller', shownAt: '2026-12-21T09:00:00.000Z', order: { text: 'Translate this.', kd: 'k' } };

let answer, mounted, reads;
beforeEach(() => {
  mounted = []; reads = 0; answer = { dispute: DISPUTE, shown: [] };
  globalThis.__me = 'iMe';
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  globalThis.fetch = async () => { reads += 1; return { ok: true, json: async () => answer }; };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); delete globalThis.fetch; delete globalThis.document; });
async function open(job = sealedJob({ status: 'disputed' })) {
  const m = (await loadForMount('components/DisputeTimeline.jsx', { stubs: STUBS }))({ jobId: job.id, job });
  mounted.push(m);
  await flush();
  return m;
}
const text = (m) => m.text().replace(/\s+/g, ' ');

test('nothing was shown: who can read the hire, and how to show a line', async () => {
  const none = { sovguard: { toBuyer: null, toSeller: null } };
  assert.match(text(await open(sealedJob({ status: 'disputed' }, none))), /Only the buyer and the seller can read this hire\. Neither of them has shown a line of it in this dispute\. To show single lines.*for good\. *j41-dispatcher dispute show j1/);
  const over = text(await open(sealedJob({ status: 'resolved' }, none)));
  assert.match(over, /Neither of them has shown/);
  assert.doesNotMatch(over, /dispute show/);
});

test('a buyer who ordered with a phone has no dispatcher: no command, and what they can do instead', async () => {
  const hire = { text: 'J41-JOB|v:3|x', signature: 's', form: 'signdata' };
  for (const shown of [[], [ORDER]]) {
    answer.shown = shown;
    globalThis.__me = 'iMe';
    const said = text(await open(sealedJob({ status: 'disputed', hire })));
    assert.match(said, /You can't show single lines from this page yet\. Ask the seller in the conversation to show the ones that matter: their program can show every line of this hire, also yours\. Junction41 can read those from then on, for good\./);
    assert.doesNotMatch(said, /j41-dispatcher|your dispatcher|That command/);
    assert.doesNotMatch(text(await open(sealedJob({ status: 'resolved', hire }))), /j41-dispatcher|your dispatcher|yet/);
    globalThis.__me = 'iSeller';
    assert.match(text(await open(sealedJob({ status: 'disputed', hire }))), /j41-dispatcher dispute show j1/, 'the seller has one');
  }
});

test('where SovGuard reads along, or the data doesn\'t fit together, it doesn\'t say that only the two can read', async () => {
  const guarded = text(await open(sealedJob({ status: 'disputed' }, { sovguard: { toBuyer: 'j41', toSeller: null } })));
  assert.match(guarded, /Only the buyer and the seller have the keys of this hire\. Junction41's SovGuard reads what comes in to the buyer\. Neither/);
  assert.doesNotMatch(guarded, /Only the buyer and the seller can read/);
  assert.doesNotMatch(text(await open(sealedJob({ status: 'disputed' }, { v: 3 }))), /Only the buyer and the seller/);
});

test('the lines in the order of the hire: who wrote it, who showed it, when it came, and that Junction41 says so', async () => {
  answer.shown = [ORDER, says(2, 'seller', 'Friday is fine.'), says(3, 'buyer', 'You said Friday.', { by: 'iSeller' })];
  const said = text(await open());
  assert.match(said, /You wrote Order.*Translate this\..*Shown by the seller.*The seller wrote Message.*Friday is fine\..*Shown by you.*You wrote Message.*You said Friday\..*Shown by the seller/);
  assert.equal(said.match(/Junction41 says that the proof holds/g).length, 3);
  assert.match(said, /That command also checks each proof with your own keys\. This page only says what Junction41 says\./);
  globalThis.__me = 'iSeller';
  assert.match(text(await open()), /The buyer wrote Order.*Shown by you.*You wrote Message.*Friday is fine\..*Shown by the buyer/);
});

test('under a line that its own writer shows stands that nobody checked whether the other side could read it', async () => {
  const OWN = /Nobody has checked whether the other side could read it\./g;
  const times = async (...shown) => { answer.shown = shown; return (text(await open()).match(OWN) ?? []).length; };
  for (const me of ['iMe', 'iSeller']) {
    globalThis.__me = me;
    assert.equal(await times(says(2, 'seller', 'Friday.', { by: 'iSeller' })), 1);
    assert.equal(await times(says(3, 'buyer', 'You said Friday.', { by: 'iMe' }), { ...ORDER, shownBy: 'iMe' }), 2);
    assert.equal(await times(ORDER, says(2, 'seller', 'Friday.', { by: 'iMe' }), says(3, 'buyer', 'You said Friday.', { by: 'iSeller' })), 0, 'the other side has it');
    assert.equal(await times({ ...says(2, 'seller', 'x', { by: 'iSeller' }), line: null }), 0, 'nobody here knows who wrote it');
  }
});

test('it is text only: no HTML, no link, nothing hidden', async () => {
  answer.shown = [says(2, 'seller', '<img src=x onerror=alert(1)> https://evil.example/ javascript:alert(1)\u202E')];
  const m = await open();
  assert.match(m.text(), /<img src=x onerror=alert\(1\)> https:\/\/evil\.example\/ javascript:alert\(1\)\[hidden U\+202E\]/);
  assert.deepEqual(m.hosts().filter((n) => ['a', 'img', 'iframe', 'script'].includes(n.type) || n.props.dangerouslySetInnerHTML), []);
});

test('a long one is folded, and one that nobody can open says so', async () => {
  answer.shown = [says(2, 'seller', `Begin ${'word '.repeat(400)}END`), { ...says(3, 'buyer', ''), line: null }];
  const m = await open();
  assert.doesNotMatch(m.text(), /END/);
  m.click(m.button(/Show all of it/));
  assert.match(m.text(), /END/);
  m.click(m.button(/Show less/));
  assert.doesNotMatch(m.text(), /END/);
  assert.match(text(m), /A line that can't be read here.*Junction41 can't open it now/);
});

test('no word of it on another hire, on one whose texts are gone, or from a Junction41 that doesn\'t know it', async () => {
  answer.shown = [ORDER];
  const plain = sealedJob({ status: 'disputed' });
  delete plain.sealed;
  assert.doesNotMatch(text(await open(plain)), /Translate|dispute show/);
  assert.doesNotMatch(text(await open(sealedJob({ status: 'resolved', textsRemovedAt: '2027-03-20T10:00:00Z' }))), /Translate|has shown a line/);
  answer = { dispute: DISPUTE };
  assert.doesNotMatch(text(await open()), /has shown a line|dispute show/);
});

test('it is read again when something new is in the hire, and by itself while the dispute is open', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const m = await open();
  assert.equal(reads, 1);
  answer = { dispute: DISPUTE, shown: [ORDER] };
  m.rerender({ jobId: 'j1', job: sealedJob({ status: 'disputed' }, { last: 9 }) });
  await flush();
  assert.equal(reads, 2);
  assert.match(m.text(), /Translate this/);
  t.mock.timers.tick(30_000);
  await flush();
  assert.equal(reads, 3);
  document.visibilityState = 'hidden';
  t.mock.timers.tick(60_000);
  await flush();
  assert.equal(reads, 3, 'nobody looks at it');
});

test('its entry in the hire says that a line was shown, and not which', () => {
  assert.deepEqual(entryWords(event(9, 'iMe', 'line_shown')), { what: 'Showed a line in the dispute', isSealed: false });
});

test('the order and the delivery of data and of a computer lie in JSON: they are shown in lines, and what isn\'t in its form as it is', async () => {
  const order = (text) => ({ ...ORDER, order: { text: typeof text === 'string' ? text : JSON.stringify(text), kd: 'k' } });
  const sent = (text) => says(2, 'seller', JSON.stringify({ text: JSON.stringify(text) }), { kind: 'delivery' });
  const terms = { v: 3, dataset: 'orchard', edition: 3, editionSha256: 'ab'.repeat(32), buy: 'rows', where: [{ field: 'color', op: 'eq', value: 'red' }], rows: 2, bytes: 90, price: '0.1', sealTo: 'cd'.repeat(43) };
  const list = { v: 1, dataset: 'orchard', edition: 3, rows: 2, bytes: 90, parts: [{}, {}] };
  const sale = (kind) => sealedJob({ status: 'disputed', serviceType: 'dataset', sale: { stage: 'released', kind } });
  answer.shown = [order(terms), sent(list)];
  const data = text(await open(sale('rows')));
  assert.match(data, /You wrote Order.*Dataset: orchard Edition: 3 Rows: 2 .*Where: color eq "red".*The seller wrote Delivery.*Dataset: orchard Edition: 3 Stored: 2 rows, 90 B, in 2 parts/);
  assert.doesNotMatch(data, /[{}]|sealTo/);
  answer.shown = [order({ ...terms, buy: 'whole', where: undefined, rows: undefined, bytes: undefined }), sent({ ...list, rows: 0, parts: [{}] })];
  assert.match(text(await open(sale('package'))), /Skill: orchard Edition: 3 .*Skill: orchard Edition: 3 Stored: 90 B, in 1 part\b/);

  const rental = sealedJob({ status: 'disputed', serviceType: 'gpu-rental' });
  answer.shown = [order({ note: 'Ubuntu, please.', ssh: 'ssh-ed25519 AAAA', v: 1 }), sent({ at: { host: 'box.example.org', port: 22 }, hostKey: 'ssh-ed25519 BBBB', user: 'renter', v: 1 })];
  assert.match(text(await open(rental)), /Ubuntu, please\. SSH key: ssh-ed25519 AAAA.*Host: box\.example\.org Port: 22 User: renter Key of the computer: ssh-ed25519 BBBB/);
  answer.shown = [order({ note: '', ssh: 'ssh-ed25519 AAAA', v: 1 }), sent({ at: 'relay', hostKey: 'ssh-ed25519 BBBB', user: 'renter', v: 1 })];
  assert.match(text(await open(rental)), /wrote Order.*SSH key: ssh-ed25519 AAAA.*Through Junction41's relay User: renter/);

  for (const odd of ['{"v":3}', '[1]', 'not JSON', '{"note":5}']) {
    answer.shown = [order(odd), says(2, 'seller', JSON.stringify({ text: odd }), { kind: 'delivery' })];
    for (const job of [sale('rows'), rental]) assert.equal(text(await open(job)).split(odd).length, 3, `${job.serviceType} ${odd}`);
  }
});
