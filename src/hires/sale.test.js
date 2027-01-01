// Data and skills at their buyer's: the price of some rows is asked sealed, the order says to nobody but the seller what is bought, nothing is paid before
// what the seller sealed was held against it, and the data opens without another scan.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { CONTENT, dataSeller, released } from '../test-utils/dataSeller.js';
import { sellerKit } from '../test-utils/hireSeller.js';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { hireTab, verusLib } from '../test-utils/hireTab.js';
import { holds } from '../test-utils/holds.js';
import { idOf, wallet } from '../test-utils/phone.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';

const PERSON = idOf('a buyer');
const TOP = { buy: 'rows', where: [{ field: 'title', op: 'contains', value: 'Film 1' }], sort: { field: 'rank', dir: 'desc' }, limit: 5 };
const WHOLE = { buy: 'whole' };
const jobId = 'job-1';
let now, kit, server, seller, idb, locks, tabs;
const realFetch = globalThis.fetch;
beforeEach(async () => {
  now = Date.parse('2026-12-31T12:00:00Z');
  kit = await sellerKit();
  await sells();
  globalThis.fetch = (...a) => server.fetch(...a);
  [idb, locks, tabs] = [tinyIdb(), tinyLocks(), []];
});
afterEach(() => { globalThis.fetch = realFetch; });

async function sells(more) {
  seller = await dataSeller('a seller', { now: () => Math.floor(now / 1000), ...more });
  server = hireServer({ person: PERSON, now: () => now, listings: { svc1: seller } });
}
async function tab(box = idb) {
  const one = await hireTab({ idb: box, locks, now: () => now });
  tabs.push(one);
  return one;
}
async function scan(one) {
  await one.ask('askKey');
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), 'the wallet').answer({ ...request, requestId }));
  assert.equal((await one.ask('key')).is, 'here');
  return one;
}
const sold = (one) => one.ask('sold', { jobIds: [jobId, 'job-9'] });
const withKey = async () => scan(await tab());
const item = (datasetId) => ({ datasetId, isSkill: datasetId === 'tidy-notes', edition: seller.page(datasetId)?.edition });
const which = (datasetId, question = WHOLE) => ({ serviceId: 'svc1', seller: seller.id, item: item(datasetId), question });
/** The price, and the order of it that the phone has to sign. */
async function order(one, what) {
  const offer = await one.ask('salePrice', what);
  assert.equal(offer.is, 'priced');
  return { offer, asked: await one.ask('orderSale', { ...what, draft: { datasetId: what.item.datasetId, form: { q: 'marmalade' } }, seen: offer }) };
}
async function ordered(datasetId, question, one) {
  one ??= await withKey();
  const { asked, offer } = await order(one, which(datasetId, question));
  assert.equal(asked.is, 'asked');
  await server.phoneSigns('a buyer');
  assert.deepEqual(await one.ask('orderAt', { ref: asked.ref }), { is: 'placed', jobId });
  return { one, hire: server.hires.get(jobId), asked, offer };
}
const look = (one, more) => one.ask('hire', { jobId, ...more });
const code = (expected, field) => (e) => { assert.deepEqual([e.code, e.field], [expected, field]); return true; };
const page = () => JSON.stringify(tabs.flatMap((t) => t.said));
const askedFor = (start) => server.asked.filter((a) => a.path.startsWith(start)).length;
const textOf = async (blob) => blob.text();

test('a whole dataset and a skill: the price stands in the catalog, one scan orders it, and Junction41 gets nothing of what it is', async () => {
  for (const [id, first] of [['guide', /^You buy data or a skill from: a seller\.VRSCTEST@ /], ['tidy-notes', /^You buy data or a skill from: /]]) {
    await sells();
    [idb, locks] = [tinyIdb(), tinyLocks()];
    const { one, hire, asked, offer } = await ordered(id);
    assert.deepEqual([offer.sale.amount, offer.sale.fee, offer.sale.currency, offer.sale.rows, offer.sale.bytes, offer.sale.edition], ['2.5', '0.125', 'VRSCTEST', 0, CONTENT[id].length, 3]);
    assert.match(asked.lines[0], first);
    assert.ok(asked.lines.includes('Price: 2.5 VRSCTEST, plus 0.125 VRSCTEST fee'), asked.lines.join('\n'));
    assert.equal([...server.orders].length, 1, 'one scan');
    const terms = await seller.sells(hire);
    assert.deepEqual([terms.dataset, terms.buy, terms.v, 'sale' in terms], [id, 'whole', 3, false]);
    const said = server.asked.filter((a) => a.method === 'POST' || id === 'guide').map(({ path, body }) => [path, body]);
    assert.ok(!holds(said, id), 'nothing that is asked or sent names it; a skill only by its page');
    assert.ok(server.asked.filter((a) => /^\/v1\/(datasets|skills)/.test(a.path)).every((a) => a.credentials === 'omit'), 'and none says who reads the catalog');
    assert.ok(!holds(idb.all(), id) && !holds(idb.all(), 'marmalade'), 'and nothing that is kept, but locked');
    const is = await look(one);
    assert.deepEqual([is.order, is.sale.datasetId, is.sale.bytes, is.sale.lines.slice(-1)], [null, id, CONTENT[id].length, ['Price: 2.5']]);
    assert.doesNotMatch(page(), /sealTo|"job":|editionSha256/, 'no JSON for a person');
  }
});

test('the price of some rows is the first thing that a page asks for: it works before there is a key, or anything else was opened', async () => {
  const { ask } = await hireTab({ idb, locks, now: () => now, isNew: true });
  assert.equal((await ask('salePrice', which('movies', TOP))).is, 'priced');
});

test('some rows: the seller is asked sealed, the same packet again while it counts, and the order holds what it said', async () => {
  const one = await withKey();
  const what = which('movies', TOP);
  const answers = [{ status: 503, body: { error: { code: 'SELLER_COUNTING', message: 'x' } } }, { status: 503, body: { error: { code: 'SELLER_BUSY', message: 'x' } } }];
  seller.door = () => answers.shift();
  assert.deepEqual(await one.ask('salePrice', what), { is: 'counting', code: 'SELLER_COUNTING' });
  assert.deepEqual(await one.ask('salePrice', what), { is: 'counting', code: 'SELLER_BUSY' });
  const offer = await one.ask('salePrice', what);
  assert.deepEqual([offer.is, offer.sale.rows, offer.sale.amount, offer.sale.price], ['priced', 5, '0.005', '0.001']);
  const questions = server.asked.filter((a) => a.path.endsWith('/question')).map((a) => a.body);
  assert.equal(new Set(questions).size, 1);
  assert.equal(questions.length, 3);
  assert.ok(!holds(questions, 'Film') && !holds(questions, 'movies'));
  assert.deepEqual(seller.asked.at(-1), { dataset: 'movies', edition: 3, question: TOP });

  // The price that is known isn't asked for a second time.
  assert.equal((await one.ask('salePrice', what)).is, 'priced');
  assert.equal(askedFor(`/v1/datasets/${seller.id}/question`), 3);
  const asked = await one.ask('orderSale', { ...what, draft: { datasetId: 'movies' }, seen: offer });
  await server.phoneSigns('a buyer');
  await one.ask('orderAt', { ref: asked.ref });
  const { rows, bytes, price, where } = await seller.sells(server.hires.get(jobId));
  assert.deepEqual([rows, bytes, price, where], [5, offer.sale.bytes, '0.001', TOP.where]);
});

test('why there is no price: the seller says it sealed, another key is read again once, and all else is refused as it is', async () => {
  const one = await withKey();
  seller.saysCode = 'DATASET_SALE_TOO_LARGE';
  await assert.rejects(one.ask('salePrice', which('movies', TOP)), code('DATASET_SALE_TOO_LARGE'));
  await assert.rejects(one.ask('salePrice', which('movies', { ...TOP, where: [{ field: 'title', op: 'eq', value: 'nothing' }] })), code('DATASET_SALE_TOO_LARGE'));
  seller.saysCode = null;
  assert.equal((await one.ask('salePrice', which('movies', TOP))).is, 'priced', 'a refusal is no answer that is kept');

  let times = 0;
  seller.door = () => ((times += 1) === 1 ? { status: 409, body: { error: { code: 'SELLER_KEY_CHANGED' } } } : null);
  assert.equal((await one.ask('salePrice', which('movies', { ...TOP, limit: 3 }))).is, 'priced');
  const [first, second] = server.asked.filter((a) => a.path.endsWith('/question')).slice(-2).map((a) => a.body);
  assert.notEqual(first, second, 'sealed again, for the key of now');
  seller.door = () => ({ status: 409, body: { error: { code: 'SELLER_KEY_CHANGED' } } });
  await assert.rejects(one.ask('salePrice', which('movies', { ...TOP, limit: 2 })), code('SELLER_KEY_CHANGED'));
  seller.door = () => ({ status: 429, body: { error: { code: 'TOO_MANY_QUESTIONS' } } });
  await assert.rejects(one.ask('salePrice', which('movies', { ...TOP, limit: 1 })), code('TOO_MANY_QUESTIONS'));
});

test('what isn\'t sold now, or is another edition than the page shows, is never ordered', async () => {
  const one = await withKey();
  seller.catalog.guide = { catalogState: 'pending' };
  await assert.rejects(one.ask('salePrice', which('guide')), code('SALE_NOT_LISTED'));
  seller.catalog.guide = null;
  const nothing = { ...which('guide'), item: { datasetId: 'none', isSkill: false, edition: { number: 1, sha256: 'ab'.repeat(32) } } };
  await assert.rejects(one.ask('salePrice', nothing), code('DATASET_NOT_AVAILABLE'));

  const what = which('guide');
  const offer = await one.ask('salePrice', what);
  seller.catalog.guide = { wholePrice: { currency: 'VRSCTEST', amount: '3' } };
  const dearer = await one.ask('orderSale', { ...what, draft: {}, seen: offer });
  assert.deepEqual([dearer.is, dearer.sale.amount, dearer.now.wholePrice.amount], ['changed', '3', '3']);
  seller.catalog.guide = { edition: { ...what.item.edition, number: 4, sha256: 'ab'.repeat(32) } };
  for (const type of ['salePrice', 'orderSale']) {
    const newer = await one.ask(type, { ...what, draft: {}, seen: offer });
    assert.deepEqual([newer.is, newer.now.edition.number, newer.sale], ['changed', 4, undefined]);
  }
  // Of some rows the seller has said a price for the edition of before.
  const rows = which('movies', TOP);
  const counted = await one.ask('salePrice', rows);
  seller.catalog.movies = { edition: { ...rows.item.edition, number: 4, sha256: 'ab'.repeat(32) } };
  const moved = await one.ask('orderSale', { ...rows, draft: {}, seen: counted });
  assert.deepEqual([moved.is, moved.now.edition.number, moved.sale], ['changed', 4, undefined]);
  // Junction41 answers with another dataset than was asked for.
  seller.catalog['tidy-notes'] = { datasetId: 'other-notes' };
  await assert.rejects(one.ask('salePrice', which('tidy-notes')), code('SALE_FACTS_WRONG', 'datasetId'));
  // Nor a skill whose files nobody could be held to, and nor what belongs to another listing.
  seller.catalog['tidy-notes'] = { needs: 'anything' };
  await assert.rejects(one.ask('salePrice', which('tidy-notes')), code('SALE_FACTS_WRONG', 'the files'));
  seller.catalog['tidy-notes'] = { serviceId: 'svc2' };
  await assert.rejects(one.ask('salePrice', which('tidy-notes')), code('SALE_OTHER_LISTING'));
  assert.equal(server.orders.size, 0);
});

test('a seller whose program is too old for it can\'t be ordered from, and nothing goes readable instead', async () => {
  await sells({ reads: ['hire-1', 'steps-1'] });
  const one = await withKey();
  await assert.rejects(one.ask('salePrice', which('guide')), code('SELLER_NOT_YET', 'data-1'));
  assert.ok(!server.asked.some((a) => a.method === 'POST' && !a.path.startsWith('/v1/me/hire-key')));
});

test('an order that waits for the phone is found again by what it is for, also after a reload', async () => {
  const one = await withKey();
  const { asked } = await order(one, which('guide'));
  const again = await tab();
  assert.deepEqual(await again.ask('orderOf', { serviceId: 'svc1', datasetId: 'movies' }), { is: 'none' });
  const { ref, draft } = await again.ask('orderOf', { serviceId: 'svc1', datasetId: 'guide' });
  assert.deepEqual([ref, draft], [asked.ref, { datasetId: 'guide', form: { q: 'marmalade' } }]);
});

test('before anything is paid the seller\'s list is held against the order and against what Junction41 has, and the edition isn\'t asked for again', async () => {
  const { one, hire } = await ordered('movies', TOP);
  const before = askedFor('/v1/datasets');
  const waiting = await look(one);
  assert.deepEqual([waiting.seller, waiting.agreed, waiting.sale.fault], ['waiting', null, null]);
  await seller.sells(hire);
  const is = await look(one);
  assert.deepEqual([is.agreed, is.sale.fault], [{ payTo: seller.id, amount: '0.005', fee: '0.00025', currency: 'VRSCTEST' }, null]);
  assert.deepEqual([is.delivery.isData, is.delivery.text, is.items[0].text], [true, '', '']);
  assert.equal(askedFor('/v1/datasets'), before, 'it was kept with the hire');
  // The same after a reload.
  assert.equal((await look(await tab())).agreed.amount, '0.005');
  assert.equal(askedFor('/v1/datasets'), before);
});

test('nothing is paid for a list that isn\'t of this order, for parts that Junction41 doesn\'t have, or while that can\'t be asked', async () => {
  for (const [how, change, expected] of [
    [{ manifest: { rows: 4 } }, null, 'HIRE_SALE_LIST'],
    [{}, (hire) => { hire.saleSays = { parts: [] }; }, 'HIRE_SALE_PARTS'],
    [{ manifest: { edition: 2 } }, null, 'HIRE_SALE_LIST'],
  ]) {
    await sells();
    [idb, locks] = [tinyIdb(), tinyLocks()];
    const { one, hire } = await ordered('movies', TOP);
    await seller.sells(hire, how);
    change?.(hire);
    const is = await look(one);
    assert.deepEqual([is.is, is.agreed, is.sale.fault?.code], ['open', null, expected]);
  }
  await sells();
  [idb, locks] = [tinyIdb(), tinyLocks()];
  const { one, hire } = await ordered('guide');
  await seller.sells(hire);
  server.change[`GET /v1/jobs/${jobId}/sealed`] = () => ({ status: 503, body: { error: { code: 'HTTP_503' } } });
  await assert.rejects(look(one), code('HTTP_503'));
  server.change = {};
  assert.equal((await look(one)).agreed.amount, '2.5');
});

test('the hour to pay is over: for as long as Junction41 still takes the money, it is held against the order as before', async () => {
  const { one, hire } = await ordered('movies', TOP);
  await seller.sells(hire);
  Object.assign(hire, { status: 'cancelled' });
  hire.sale.stage = 'expired';
  assert.equal((await look(one)).agreed.amount, '0.005');
  hire.sale.stage = 'closed';
  assert.equal((await look(one)).agreed, null, 'and after that nothing is paid');
  await sells();
  [idb, locks] = [tinyIdb(), tinyLocks()];
  const wrong = await ordered('movies', TOP);
  await seller.sells(wrong.hire, { manifest: { rows: 4 } });
  Object.assign(wrong.hire, { status: 'cancelled' });
  wrong.hire.sale.stage = 'expired';
  const is = await look(wrong.one);
  assert.deepEqual([is.agreed, is.sale.fault.code], [null, 'HIRE_SALE_LIST']);
});

test('in another browser with the same key the edition is read, without saying who reads it, and only once', async () => {
  const { hire } = await ordered('tidy-notes');
  await seller.sells(hire);
  const other = tinyIdb();
  const one = await scan(await tab(other));
  const from = server.asked.length;
  const is = await look(one);
  assert.deepEqual([is.agreed.amount, is.sale.kind, is.sale.lines[0]], ['2.5', 'package', 'Skill: tidy-notes']);
  const read = server.asked.slice(from).filter((a) => a.path.includes('?edition=3'));
  assert.deepEqual(read.map((a) => [a.path, a.credentials]), [[`/v1/datasets/${seller.id}/tidy-notes?edition=3`, 'omit'], [`/v1/skills/${seller.id}/tidy-notes?edition=3`, 'omit']]);
  await look(await tab(other));
  assert.equal(server.asked.filter((a) => a.path.includes('?edition=3')).length, 2);
});

test('an edition of which Junction41 has no record any more is asked for once, and not with every look at the hire', async () => {
  const { hire } = await ordered('guide');
  await seller.sells(hire);
  const one = await scan(await tab(tinyIdb()));
  for (const kind of ['datasets', 'skills']) server.change[`GET /v1/${kind}/`] = () => ({ status: 404, body: { error: { code: 'NOT_FOUND' } } });
  const read = () => server.asked.filter((a) => a.path.includes('?edition=')).length;
  const from = read();
  for (let i = 0; i < 3; i++) {
    const is = await look(one);
    assert.deepEqual([is.agreed, is.sale.fault.code, is.sale.kind], [null, 'SALE_RECORD_GONE', null]);
  }
  assert.equal(read() - from, 2, 'as a dataset and as a skill');
});

test('the data opens without a scan, once it is paid, and is checked against the order', async () => {
  const { one, hire } = await ordered('movies', TOP);
  await seller.sells(hire);
  await assert.rejects(one.ask('openSale', { jobId }), code('SALE_NOT_THERE'));
  released(hire);
  const news = [];
  const is = await one.ask('openSale', { jobId }, (at) => news.push(at));
  assert.deepEqual([is.ok, is.rows, is.proof, is.failures], [true, 5, true, []]);
  assert.deepEqual((await textOf(is.blobs.jsonl)).trim().split('\n').map((l) => JSON.parse(l).rank), [19, 18, 17, 16, 15]);
  assert.deepEqual(news.at(-1), { part: 2, of: 2, done: 1 });
  assert.deepEqual([is.edition.number, is.deliveryNumber], [3, 1]);
  assert.doesNotMatch(page(), /ivk|saleKey|jobSecret/);

  await sells();
  [idb, locks] = [tinyIdb(), tinyLocks()];
  const skill = await ordered('tidy-notes');
  await seller.sells(skill.hire);
  released(skill.hire);
  const opened = await skill.one.ask('openSale', { jobId });
  assert.deepEqual([opened.ok, opened.skill.ok, Object.keys(opened.blobs)], [true, true, ['file']]);
});

test('whose fault it is that it doesn\'t open: the way here, or the seller', async () => {
  const { one, hire } = await ordered('guide');
  await seller.sells(hire, { content: new TextEncoder().encode('# Another\n'), manifest: { content: seller.page('guide').edition.sha256 } });
  released(hire);
  const wrong = await one.ask('openSale', { jobId });
  assert.deepEqual([wrong.ok, wrong.failures.map((f) => f.code)], [false, ['CONTENT_HASH', 'EDITION_HASH']]);
  hire.changed = { 1: new Uint8Array(hire.parts[1][0].length) };
  await assert.rejects(one.ask('openSale', { jobId }), code('PART_DAMAGED'));

  await sells();
  [idb, locks] = [tinyIdb(), tinyLocks()];
  const other = await ordered('guide');
  const { address } = (await verusLib()).zGetEncryptionAddress(new Uint8Array(32).fill(7), new Uint8Array(20), new Uint8Array(20), 0);
  await seller.sells(other.hire, { sealTo: kit.toHex(address) });
  released(other.hire);
  await assert.rejects(other.one.ask('openSale', { jobId }), code('CANNOT_OPEN'));
});

test('a complaint: nothing is shown to Junction41 unless the person says so, and then with the confirmation alone', async () => {
  const { one, hire } = await ordered('guide');
  await seller.sells(hire);
  released(hire);
  await look(one);
  const REASON = 'It is about marmalade and not about ships.';
  await one.ask('step', { jobId, action: 'dispute', text: REASON });
  await server.phoneSigns('a buyer');
  assert.deepEqual(await one.ask('stepAt', { jobId }), { is: 'done', action: 'dispute' });
  assert.deepEqual([hire.status, hire.proof], ['disputed', undefined]);

  await sells();
  [idb, locks] = [tinyIdb(), tinyLocks()];
  const shown = await ordered('guide');
  await seller.sells(shown.hire);
  released(shown.hire);
  await look(shown.one);
  const asked = await shown.one.ask('step', { jobId, action: 'dispute', text: REASON, withProof: true });
  assert.equal(asked.withProof, true);
  const challenge = server.asked.filter((a) => a.path.endsWith('/challenge')).at(-1);
  assert.ok(!JSON.parse(challenge.body).proof);
  assert.doesNotMatch(JSON.stringify([idb.all(), tabs.flatMap((t) => t.said)]), /saleKey|"proof"/);
  await server.phoneSigns('a buyer');
  assert.equal((await shown.one.ask('stepAt', { jobId })).is, 'done');
  assert.deepEqual(Object.keys(shown.hire.proof).sort(), ['delivery', 'order', 'saleKey', 'text']);
  assert.equal(JSON.parse(shown.hire.shown.text).dataset, 'guide');
});

test('data that was sent a second time: the new one opens, and a complaint about it needs the proof', async () => {
  const { one, hire } = await ordered('guide');
  await seller.sells(hire, { content: new TextEncoder().encode('# Wrong!!\n') });
  assert.equal((await look(one)).agreed.amount, '2.5', 'the first one was held against the order, with the parts of then');
  released(hire);
  await look(one);
  hire.status = 'disputed';
  await seller.sellsAgain(hire);
  hire.status = 'delivered';
  const is = await one.ask('openSale', { jobId });
  assert.deepEqual([is.ok, is.deliveryNumber], [true, 2]);
  await assert.rejects(one.ask('step', { jobId, action: 'dispute', text: 'Still wrong, I think.' }), code('HIRE_PROOF_NEEDED'));
  assert.equal((await one.ask('step', { jobId, action: 'dispute', text: 'Still wrong, I think.', withProof: true })).is, 'asked');
});

test('once Junction41 has removed the text of the order, nobody can say what it was, and nothing is made up', async () => {
  const { hire } = await ordered('guide');
  await seller.sells(hire);
  released(hire);
  const before = await look(await tab());
  assert.equal(before.sale.datasetId, 'guide');
  hire.status = 'completed';
  hire.view = { sealed: { v: 2, sovguard: { toBuyer: null, toSeller: null }, last: hire.log.length, order: null, accept: hire.accept, delivery: hire.delivered } };
  const after = await look(await tab());
  assert.deepEqual([after.is, after.order, after.sale], ['open', null, null]);
});

test('a sale has no work to send back and no more time to ask for', async () => {
  const { one, hire } = await ordered('guide');
  await seller.sells(hire);
  released(hire);
  await look(one);
  const { can } = await one.ask('steps', { jobId });
  assert.deepEqual([can.complete, can.dispute, can.time], [true, true, false]);
  await assert.rejects(one.ask('sendBack', { jobId, text: 'no' }), code('HIRE_NOT_NOW'));
});

test('what was bought is known in the browser that ordered it, and in another one from when it was opened there; Junction41 is asked nothing for it', async () => {
  for (const [datasetId, kind] of [['tidy-notes', 'package'], ['movies', 'rows']]) {
    await sells();
    idb = tinyIdb();
    const { one } = await ordered(datasetId);
    const before = server.asked.length;
    assert.deepEqual(await sold(one), { [jobId]: kind });
    assert.equal(server.asked.length, before);
    const other = await tab(tinyIdb());
    assert.deepEqual(await sold(other), {});
    await scan(other);
    await other.ask('hire', { jobId, after: 0 });
    assert.deepEqual(await sold(other), { [jobId]: kind });
  }
});
