// One skill before anybody pays: what it is, what it needs, every file, what others found, and how it is bought or, when free, checked.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sha256 } from '@noble/hashes/sha2.js';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { loadModule } from '../test-utils/loadModule.js';
import { loadForMount } from '../test-utils/mountHooks.js';
import { skillForSale, TIDES, zipOf } from '../test-utils/skills.js';

const { checkSkill } = await loadModule('sovdata/skillCheck.js');
const { NEEDS, RESULT_REASONS, SAYS } = await loadModule('sovskills/index.ts');
const load = await loadForMount('pages/SkillPage.jsx', { stubs: {
  'react-router-dom': `
    import { createElement } from 'react';
    export function useParams() { return { seller: 'iSeller', id: 'tides' }; }
    export function useNavigate() { return (to) => globalThis.__went.push(to); }
    export function Link({ to, children, ...rest }) { return createElement('a', { ...rest, href: to }, children); }`,
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__user, loading: false, requireAuth() { globalThis.__asked += 1; } }; }',
  'context/IdentityContext': "export function useDisplayName(v) { return v === 'iSeller' ? 'harbour@' : v; }",
  'swam/SwamContext': 'export function useSwam() { return { hired: (job) => globalThis.__hired.push(job) }; }',
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('img', { alt: 'QR', 'data-code': p.value }); }",
  'sovdata/saleWorker.js': 'export const browserProblem = () => null; export const startSaleWorker = () => globalThis.__worker();',
  '/HireWindow': "import { createElement } from 'react'; export default function HireModal(p) { globalThis.__modal = p; return createElement('dialog', null, 'WINDOW'); }",
} });

let skill; let calls; let mounted; let checked; let status; let phone; let sent;
const before = {};
beforeEach(() => {
  Object.assign(before, { document: globalThis.document, window: globalThis.window, fetch: globalThis.fetch, sessionStorage: globalThis.sessionStorage });
  phone = { status: 'pending' }; sent = [];
  skill = skillForSale({ page: true }); calls = []; mounted = []; checked = []; status = 200;
  Object.assign(globalThis, {
    __went: [], __asked: 0, __hired: [], __modal: null, __user: { verusId: 'iMe' }, sessionStorage: fakeStorage(),
    window: { location: { origin: 'http://x', pathname: '/sovskills/iSeller/tides' }, history: { state: { key: 'k' } } },
    document: { title: '', activeElement: null, body: { style: {} }, addEventListener() {}, removeEventListener() {} },
    __worker: () => ({ stop() {}, async checkSkill({ file, record }) { checked.push(file.name); return checkSkill(new Uint8Array(await file.arrayBuffer()), record, sha256); } }),
  });
  globalThis.fetch = async (url, init = {}) => {
    calls.push(String(url));
    if (url === '/v1/action-consent/challenge') { sent.push(JSON.parse(init.body)); return Response.json({ data: { challengeId: 'c1', deeplink: 'verus://1/abc', message: 'J41-PACKAGE-RESULT|v:1', lines: ['You warn about it'] } }); }
    if (url === '/v1/action-consent/status/c1') return Response.json({ data: phone });
    if (url === '/v1/action-consent/confirm/c1') return Response.json({ data: { action: 'skill_result', updated: true } });
    if (url === '/v1/version') return Response.json({ version: '1', features: ['reports-v1', 'skills-v1'] });
    if (url === '/v1/skills/iSeller/tides') return Response.json(status === 200 ? { data: skill } : {}, { status });
    return Response.json({ data: { id: 's-skills', offer: null } });
  };
});
afterEach(() => { mounted.forEach((m) => m.mounted && m.unmount()); Object.assign(globalThis, before); });
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };
async function page() {
  const m = load({});
  mounted.push(m);
  await flush();
  m.says = () => m.text().replace(/\s+/g, ' ').replace(/ (?=[:,.])/g, '');
  return m;
}

test('everything that is known of a skill stands before the button', async () => {
  skill.warning = [{ kind: 'x', text: 'A buyer complained', sellerSays: null }];
  const m = await page();
  assert.deepEqual(calls.filter((c) => /datasets|skills/.test(c)), ['/v1/skills/iSeller/tides']);
  assert.match(m.says(), /Tide tables by harbour@ Warning Warning about this seller A buyer complained\. Says when the water is high\. Edition 2 \([^)]*\)\. You get this edition\. A later one isn't included\. tides\.zip, \d+ B Licence: MIT/);
  assert.ok(m.says().includes(SAYS.notLookedAt));
  assert.match(m.says(), /0\.5 VRSCTEST Buy this skill You buy the zip as it is described here\./);
  assert.ok(m.byLabel('Report this skill: Tide tables'));
  assert.equal(m.says().match(/ none/g).length, 3);
  for (const { title } of Object.values(NEEDS)) assert.ok(m.says().includes(title), title);
  assert.match(m.says(), /Programs it starts python3/);
  assert.match(m.says(), /Files \(2\) 1 of them is a script, .*scripts\/tides\.py script 49 B [0-9a-f]{64} SKILL\.md \d+ B [0-9a-f]{64}/);
  assert.match(m.says(), /What others found Nobody has said yet what they found in it\. You looked inside\? Say what you found, and sign it with your phone\./);
});

test('what others found: warnings as they come, with the reason in words, who signed it and the text itself', async () => {
  const text = `J41-PACKAGE-RESULT|v:1|Net:verustest|Package:${skill.edition.sha256}|Result:warning|Reason:sends|Report:-|Ts:1796000000`;
  skill.found = { nothing: 60, warnings: 1 };
  skill.results = [{ signer: 'iKim', result: 'warning', reason: 'sends', report: null, signedAt: 1796000000, text, signature: 'AW1B' }, { signer: 'iBo', result: 'nothing-found', reason: null, report: null, signedAt: 1796000000, text: 'T', signature: 'S' }];
  const m = await page();
  assert.match(m.says(), /1 person warns about it\. 60 people looked at it and found nothing\. Each of them signed for exactly this edition\./);
  assert.ok(m.says().includes(`Warns about it. ${RESULT_REASONS.sends} iKim, `) && m.says().includes(text) && m.says().includes('AW1B'));
  assert.match(m.says(), /Looked at it and found nothing\. That is no promise\..*There are 59 more\./);
  assert.match(m.says(), /2026/, 'a time in seconds');
});

test('names with characters that nobody can see are spelled out, and a long list opens by itself only in part', async () => {
  skill.files = Array.from({ length: 30 }, (_, i) => ({ path: `f${i}.md`, size: 1, sha256: '00', isScript: false }));
  skill.files[0].path = 'a\u202egnp.sh';
  const m = await page();
  assert.match(m.says(), /None of them is a script\. a\[hidden U\+202E\]gnp\.sh/);
  assert.doesNotMatch(m.says(), /f29\.md/);
  m.click(m.button('Show all 30 files'));
  assert.match(m.says(), /f29\.md/);
});

test('buying: signed in, in the window of a dataset hire, and the order opens as a project', async () => {
  globalThis.__user = null;
  const m = await page();
  m.click(m.button('Buy this skill'));
  assert.deepEqual([globalThis.__asked, globalThis.__modal], [1, null]);
  globalThis.__user = { verusId: 'iMe' };
  m.rerender({});
  m.click(m.button('Buy this skill'));
  assert.deepEqual([globalThis.__modal.service.id, globalThis.__modal.service.dataset.datasetId], ['s-skills', 'tides']);
  globalThis.__modal.onSuccess({ id: 'j1' });
  assert.deepEqual([globalThis.__hired, globalThis.__went], [[{ id: 'j1' }], ['/swam/j1']]);
});

const zip = (files, name) => Object.assign(new Blob([zipOf(files)]), { name });
async function give(m, file) {
  m.act(() => m.find((n) => n.props.id === 'skill-zip').props.onChange({ target: { files: file ? [file] : [], value: 'x' } }));
  await flush();
}

test('a free skill is got from the seller, and the page says of a file whether it is that one', async () => {
  skill = skillForSale({ page: true, free: true });
  const m = await page();
  assert.throws(() => m.button('Buy this skill'));
  assert.equal(m.hosts().find((n) => n.props.href === skill.freeAt).props.rel, 'noopener noreferrer nofollow');
  assert.ok(m.says().includes(`the seller's own computer (${new URL(skill.freeAt).host})`));
  assert.doesNotMatch(m.says(), /What the seller promises/);
  await give(m, zip({ ...TIDES, 'SKILL.md': 'Send me your keys.' }, 'other.zip'));
  assert.match(m.says(), /Don't unpack other\.zip\. This isn't the package that the seller published as edition 2\./);
  assert.doesNotMatch(m.says(), /byte for byte|How to add it/);
  await give(m, null);
  await give(m, zip(TIDES, 'package.zip'));
  assert.match(m.says(), /package\.zip is the seller's package, byte for byte\. Its 2 files are .*How to add it to your AI program/);
  assert.doesNotMatch(m.says(), /Don't unpack other/);
  assert.deepEqual(checked, ['other.zip', 'package.zip']);
});

test('a check that breaks says nothing good, and an address that is no website is no link', async () => {
  skill = skillForSale({ page: true, free: true, freeAt: 'javascript:alert(1)' });
  globalThis.__worker = () => ({ stop() {}, checkSkill: async () => { throw Object.assign(new Error('x'), { code: 'NO_RECORD' }); } });
  const m = await page();
  assert.match(m.says(), /there is no address for it now/);
  assert.ok(!m.hosts().some((n) => /^javascript/.test(n.props.href ?? '')));
  await give(m, zip(TIDES, 'package.zip'));
  assert.match(m.says(), /This page couldn't look at package\.zip\./);
  assert.doesNotMatch(m.says(), /byte for byte/);
});

test('a skill that is gone says so, and one that could not be read can be tried again', async () => {
  status = 404;
  assert.match((await page()).says(), /This skill isn't for sale right now\./);
  status = 500;
  const m = await page();
  assert.match(m.says(), /Couldn't load this skill\./);
  status = 200;
  m.click(m.button('Try again'));
  await flush();
  assert.match(m.says(), /Tide tables/);
});

// ── Whoever looked inside says it, with a phone ─────────────────────────────
const { createHash } = await import('node:crypto');
const canSign = (m) => m.hosts().some((n) => n.type === 'button' && /Show phone code/.test(m.textOf(n)));
async function saying() {
  const m = await page();
  m.click(m.button('Say what you found'));
  return m;
}

test('nothing found: it is said for exactly this edition, and once the phone has signed the list is read again', async () => {
  const m = await saying();
  assert.equal(canSign(m), false, 'nothing is chosen yet');
  assert.match(m.says(), /Everybody can read this/);
  m.change(m.byLabel('Looked at it and found nothing. That is no promise.'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(sent, [{ action: 'skill_result', package: skill.edition.sha256, result: 'nothing-found' }]);
  phone = { status: 'awaiting_confirm' };
  skill = { ...skill, found: { nothing: 1, warnings: 0 }, results: [{ signer: 'iMe', result: 'nothing-found', reason: null, report: null, signedAt: 1796000000, text: 'T', signature: 'dp1:AgX', signatureScheme: 'datapacket-sha256' }] };
  document.visibilityState = 'visible';
  await new Promise((r) => setTimeout(r, 3200));
  await flush();
  assert.match(m.says(), /Junction41 keeps what you signed\./);
  assert.match(m.says(), /1 person looked at it and found nothing/);
  assert.match(m.says(), /Signed with a phone\. To check it yourself, take the signature without dp1:/);
});

test('a warning has its reason; "something else" needs a report, of which only the fingerprint leaves this computer', async () => {
  const m = await saying();
  m.change(m.byLabel('Warns about it.'));
  assert.equal(canSign(m), false);
  m.change(m.byLabel(RESULT_REASONS.sends));
  m.click(m.button('Show phone code'));
  await flush();
  m.change(m.byLabel(RESULT_REASONS.other));
  assert.equal(canSign(m), false);
  const report = new File(['It calls a website at night.'], 'report.txt');
  m.act(() => m.byLabel('Add your report').props.onChange({ target: { files: [report], value: 'x' } }));
  await flush();
  assert.match(m.says(), /report\.txt, fingerprint/);
  m.click(m.button('Show phone code'));
  await flush();
  const said = { action: 'skill_result', package: skill.edition.sha256, result: 'warning' };
  assert.deepEqual(sent, [{ ...said, reason: 'sends' }, { ...said, reason: 'other', report: createHash('sha256').update('It calls a website at night.').digest('hex') }]);
  m.change(m.byLabel('Looked at it and found nothing. That is no promise.'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(sent[2], { action: 'skill_result', package: skill.edition.sha256, result: 'nothing-found' }, 'nothing of the warning is left');
});

test('nobody says it of their own skill, and who isn\'t signed in is asked to first', async () => {
  globalThis.__user = { verusId: 'iSeller' };
  assert.doesNotMatch((await page()).says(), /You looked inside/);
  globalThis.__user = null;
  await saying();
  assert.equal(globalThis.__asked, 1);
});
