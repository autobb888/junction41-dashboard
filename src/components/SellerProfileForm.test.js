// What a seller below one of the five parents (alice.sovagent@) writes on their VerusID, and what they are told when something there isn't right. The page reads the
// chain with the SDK's functions, as Junction41 does, and sends only the fields that Junction41 takes for such a name.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { loadModule } from '../test-utils/loadModule.js';
import { loadForMount } from '../test-utils/mountHooks.js';

const { sellerContent, FOR_EVER, writeEndpoints } = await loadModule('account/index.ts');
const { keyAddress, kindOfParent } = await loadModule('keys/index.ts');
const { sellerNow, sellerUpdate, notRight, ownKind } = await loadModule('utils/sellerProfile.js');
const NET = 'verustest';
const PARENT = { agent: 'iLNsmcWacTYbtqW52Shi9ArJmJwGXYGXhL', data: 'iHHW5Pa6QkZRJBdEqJTcP4BZ3ZC5v4pRjL', skill: 'iAuDJULjhfR5cb8NehGm6bsekJFSHtR3Rv', model: 'iGNQEQXadnQnGb84EbNQrQGPf5amwSbadB', compute: 'iSPZNQANbui67foiz8mtRWtuRNQ9ti4PUq' };
const hex = (text) => Buffer.from(text).toString('hex');
const NAMES = ['kind', 'since', 'displayname', 'description', 'status', 'payaddress', 'endpoints', 'profile.website', 'profile.tags', 'sealkeys', 'offer'].map((n) => `listing.${n}`);

/** GET /v1/me/identity of a name below the parent of this kind. `more`: key → value in place of what `says` makes. */
function identity(kind, says = {}, more = {}) {
  const made = says ? sellerContent({ parent: PARENT[kind], name: 'Alice', ...says }, NET) : { [keyAddress('listing.kind', NET)]: [hex(kind)] };
  const cmm = { ...made, ...Object.fromEntries(Object.entries(more).map(([name, value]) => [keyAddress(name, NET), value === null ? [] : [value]])) };
  const label = (address) => { const name = NAMES.find((n) => keyAddress(n, NET) === address); return `own.er::${name}${name === 'listing.displayname' ? ' (agent.displayname)' : ''}`; };
  return { iAddress: 'iMe', parent: PARENT[kind], fullyqualifiedname: `alice.sov${kind}.VRSCTEST@`, contentmultimap: cmm, decoded: { contentmultimap: Object.fromEntries(Object.entries(cmm).filter(([, v]) => v.length).map(([a, v]) => [label(a), v[0]])), contentmap: {} } };
}

test('whose form it is: a name below one of the five, and no other', () => {
  for (const kind of Object.keys(PARENT)) assert.equal(kindOfParent(PARENT[kind], NET), kind);
  assert.equal(sellerNow({ parent: 'iMJbDy8t8sK9PGKmgK7WMHZr5dn7sTwMZG', contentmultimap: {} }), null);
  assert.equal(sellerNow(null), null);
  assert.deepEqual([{ identityName: 'alice.sovdata' }, { identityName: 'alice.sovdata@' }, { identityName: 'alice.agentplatform' }, { identityName: 'alice' }, { identityName: null }, null].map(ownKind), ['data', 'data', null, null, null, null]);
});

test('the form starts from what stands there now, and not from what an earlier update left in the history', () => {
  const is = identity('data', { description: 'Tides.', status: 'invite', website: 'https://tides.example', tags: ['sea', 'tides'], program: 'https://box.example/j41' });
  assert.deepEqual(sellerNow(is).before, { displayname: 'Alice', description: 'Tides.', status: 'invite', 'profile.website': 'https://tides.example', 'profile.tags': 'sea, tides', program: 'https://box.example/j41', catalog: '' });
  delete is.decoded.contentmultimap['own.er::listing.profile.website'];
  assert.equal(sellerNow(is).before['profile.website'], '', 'the last update left it out, so it is gone');
  is.contentmultimap[keyAddress('listing.description', NET)].push(hex('Tides of 2027.'));
  assert.equal(sellerNow(is).before.description, 'Tides of 2027.', 'the last one of several');
});

test('only what was changed is sent, in the fields that Junction41 takes for such a name', () => {
  const now = sellerNow(identity('data', { status: 'active', program: 'https://box.example/j41' }));
  assert.deepEqual(sellerUpdate(now.before, now), { isSame: true });
  const { body } = sellerUpdate({ ...now.before, displayname: ' Alice Two ', status: 'inactive', 'profile.tags': 'sea,  tides,', 'profile.website': 'https://a.example', catalog: 'https://c.example', description: 'New.' }, now);
  assert.deepEqual(body, { kind: 'profile', profile: { displayname: 'Alice Two', status: 'inactive', 'profile.tags': ['sea', 'tides'], 'profile.website': 'https://a.example', catalog: 'https://c.example', description: 'New.' } });
  assert.deepEqual(sellerUpdate({ ...now.before, program: 'https://new.example' }, now).body.profile, { program: 'https://new.example' });
});

test('what no reader of the chain takes is refused here, at its field', () => {
  const now = sellerNow(identity('data', { program: 'https://box.example' }));
  const at = (more) => sellerUpdate({ ...now.before, ...more }, now).field;
  assert.deepEqual([at({ displayname: 'x'.repeat(65) }), at({ description: 'x'.repeat(1001) }), at({ 'profile.website': 'http://a.example' }), at({ 'profile.tags': Array.from({ length: 21 }, (_, i) => `t${i}`).join(',') }), at({ program: 'box' }), at({ catalog: 'box' })],
    ['displayname', 'description', 'profile.website', 'profile.tags', 'program', 'catalog']);
  const bare = sellerNow(identity('data', null));
  assert.equal(sellerUpdate(bare.before, bare).field, 'program', 'data is handed over by the program');
  assert.equal(sellerUpdate({ ...bare.before, program: 'https://box.example' }, bare).field, 'displayname');
  const work = sellerNow(identity('agent', null));
  assert.equal(sellerUpdate(work.before, work).field, 'displayname', 'work needs no address');
});

test('a VerusID that isn\'t right: which key, why, and who can mend it', () => {
  const read = (kind, says, more) => notRight(sellerNow(identity(kind, says, more)));
  assert.deepEqual(read('agent', {}), { stops: [], unread: [] });
  const { stops } = read('model', {}, { 'listing.displayname': null, 'listing.status': hex('on'), 'listing.payaddress': hex('RXL3YXG2ceaB6C5hfJcN4fvmLH2C34knhB') });
  assert.deepEqual(stops.map((s) => [s.key, s.byForm]).sort(), [['listing.displayname', true], ['listing.endpoints', true], ['listing.payaddress', false], ['listing.status', true]]);
  const text = Object.fromEntries(stops.map((s) => [s.key, s.text]));
  assert.equal(text['listing.displayname'], "Your name isn't there.");
  assert.equal(text['listing.endpoints'], "Where your program answers isn't there.");
  assert.equal(text['listing.status'], "Whether you can be hired isn't right: it has to be one of active, invite and inactive.");
  assert.equal(text['listing.payaddress'], "The address that buyers pay to isn't right: a letter in it is mistyped.");
  assert.deepEqual(read('agent', {}, { 'listing.profile.website': hex('tides') }).unread.map((s) => s.text), ["Your website isn't right: it has to be a web address with https:// in front."]);
  assert.equal(sellerNow(identity('agent', {}, { 'listing.status': hex('on') })).before.status, '', 'and it has to be chosen again');
});

test('an address with a port that Junction41 doesn\'t ask is told, as Junction41 does: it stops data, a model and a skill, and work or a computer is hired all the same', () => {
  const read = (kind, says) => notRight(sellerNow(identity(kind, says)));
  const PORT = "The address of your program has a number after a colon that Junction41 doesn't use: take it out, or write 443.";
  for (const kind of ['data', 'model', 'skill']) {
    const { stops, unread } = read(kind, { program: 'https://box.example:8443/j41' });
    assert.deepEqual([stops.map((s) => s.text), unread], [[PORT], []], kind);
  }
  for (const kind of ['agent', 'compute']) {
    const { stops, unread } = read(kind, { program: 'https://box.example:8443/j41' });
    assert.deepEqual([stops, unread.map((s) => s.text)], [[], [`${PORT} This alone stops nobody from hiring you.`]], kind);
  }
  const { stops, unread } = read('data', { program: 'https://box.example', catalog: 'https://c.example:81' });
  assert.deepEqual([stops, unread.map((s) => s.text)], [[], ["The address of your catalog has a number after a colon that Junction41 doesn't use: take it out, or write 443."]]);
  for (const program of ['https://box.example', 'https://box.example:443/j41', 'https://box.example:80']) assert.deepEqual(read('data', { program }), { stops: [], unread: [] }, program);
});

test('an address that no browser can read, and a wrong one of a sovagent', () => {
  const at = (kind, value) => notRight(sellerNow(identity(kind, {}, { 'listing.endpoints': hex(value) })));
  const isWrong = "Where your program answers isn't right: it has to be a web address with https:// in front.";
  assert.deepEqual(at('data', '{"v":1,"program":"https://box.example:99999"}').stops.map((s) => s.text), [isWrong]);
  assert.deepEqual(at('agent', '{"v":1,"program":"https://box.example:99999"}'), { stops: [], unread: [{ key: 'listing.endpoints', text: `${isWrong} This alone stops nobody from hiring you.`, byForm: true }] });
  assert.deepEqual(at('compute', 'box').unread.map((s) => s.text), [`${isWrong} This alone stops nobody from hiring you.`]);
});

test('a port that Junction41 doesn\'t ask is refused at its field before it is written, and one that stands there stops no other change', () => {
  const now = sellerNow(identity('data', { program: 'https://box.example' }));
  const PORT = 'Take the number after the colon out of the address (or write 443): Junction41 reaches a program only there.';
  assert.deepEqual(sellerUpdate({ ...now.before, program: 'https://box.example:8443' }, now), { field: 'program', error: PORT });
  assert.deepEqual(sellerUpdate({ ...now.before, catalog: 'https://box.example:99999' }, now).field, 'catalog');
  const there = sellerNow(identity('agent', { program: 'https://box.example:8443' }));
  assert.deepEqual(sellerUpdate({ ...there.before, displayname: 'Alice Two' }, there).body.profile, { displayname: 'Alice Two' });
});

let posts, open;
beforeEach(() => {
  posts = []; open = [];
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  globalThis.fetch = async (url, init = {}) => {
    if (init.method === 'POST') posts.push([String(url), JSON.parse(init.body)]);
    const r = { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data: { requestId: 'iReq1', deeplink: 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc', lines: [], status: 'pending', movesKeys: false } }) };
    r.clone = () => r;
    return r;
  };
});
afterEach(() => { for (const m of open) if (m.mounted) m.unmount(); delete globalThis.window; delete globalThis.document; });
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const mount = await loadForMount('components/SellerProfileForm.jsx', { stubs: { 'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }" } });
async function show(is) {
  const m = mount({ now: sellerNow(is), onDone() {} });
  open.push(m);
  await flush();
  return m;
}

test('a name that was only registered: no alarm, what comes first, and that it is for ever before anything is written', async () => {
  const m = await show(identity('agent', null));
  assert.match(m.text(), /Your name is there, and says nothing yet/);
  assert.doesNotMatch(m.text(), /Nobody can hire you: /);
  assert.ok(m.text().includes(FOR_EVER));
  assert.doesNotMatch(m.text(), /Where your/, 'work is hired without an address');
  assert.doesNotMatch(m.text(), /Sovagent Type|Protocols|Capabilities|Services|Price/);
  m.click(m.button('Publish it'));
  assert.match(m.text(), /Write a name of 1 to 64 characters/);
  assert.deepEqual(posts, []);
  m.change(m.byLabel('Name *'), 'Alice');
  m.click(m.button('Publish it'));
  await flush();
  assert.deepEqual(posts, [['/v1/me/identity/update-request', { kind: 'profile', profile: { displayname: 'Alice' } }]]);
});

test('no field has a number or a word of ours in it, and nothing can be published before something was changed', async () => {
  const m = await show(identity('data', { program: 'https://box.example' }));
  assert.deepEqual(m.hosts().filter((n) => ['input', 'textarea', 'select'].includes(n.type)).map((n) => n.props.value), ['Alice', '', 'active', '', '', 'https://box.example', '']);
  assert.equal(m.button('Publish it').props.disabled, true);
  assert.match(m.text(), /this is what stands on your VerusID/);
  m.change(m.byLabel('Name *'), '');
  assert.match(m.text(), /this stays on your VerusID: Alice/, 'an empty field takes nothing away');
});

test('what stops nobody from hiring stands in a box of its own, without that alarm', async () => {
  const m = await show(identity('agent', { program: 'https://box.example:8443' }));
  assert.equal(m.find((n) => n.props.role === 'alert'), undefined);
  assert.match(m.text(), /This on your VerusID isn't right, so Junction41 leaves it out.*has a number after a colon that Junction41 doesn't use.*This alone stops nobody from hiring you\..*Write it below/s);
  assert.doesNotMatch(m.text(), /Nobody can hire you: /);
});

test('a refused one says so above the form', async () => {
  const m = await show(identity('data', {}, { 'listing.endpoints': writeEndpoints({ v: 1, program: 'https://box.example' }).replace(/^7b/, '5b') }));
  const alarm = m.find((n) => n.props.role === 'alert');
  assert.match(m.textOf(alarm), /Nobody can hire you: something on your VerusID isn't right.*Where your program answers isn't right.*listing\.endpoints.*Write it below/s);
});

test('the code to scan is made again for every change: one that stands there is never for something else than the form', async () => {
  const m = await show(identity('data', { program: 'https://box.example' }));
  const drawn = () => m.find((n) => n.props['data-qr']);
  m.change(m.byLabel('Name *'), 'Alice Two');
  m.click(m.button('Publish it'));
  await flush();
  assert.ok(drawn(), m.text());
  m.change(m.byLabel('Name *'), 'Alice Three');
  await flush();
  assert.equal(drawn(), undefined);
});

test('no word on the form and in what isn\'t right that only a programmer knows', async () => {
  const m = await show(identity('model', { program: 'https://box.example' }));
  assert.match(m.text(), /The web address at which your program answers buyers\. Without it nobody can buy from you\./);
  const { stops, unread } = notRight(sellerNow(identity('agent', {}, { 'listing.kind': hex('data'), 'listing.since': 'zz', 'listing.payaddress': hex('box') })));
  const says = [...stops, ...unread].map((s) => s.text).join(' ');
  assert.match(says, /it says something else than the ending of your name, and the ending counts/);
  assert.match(says, /it has to be a VerusID's address \(starts with i\) or a wallet address \(starts with R\)/);
  assert.match(says, /From when your offers count/);
  assert.doesNotMatch(says, /\bparent\b|\bport\b|i-address/);
});
