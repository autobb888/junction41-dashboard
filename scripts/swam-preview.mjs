// Look at the swam manager without a backend: serves dist/ and answers the few reads the screen makes from made-up
// projects below. Nothing is sent anywhere, nothing is saved, and no payment code in it can be paid.
//   VITE_API_URL= VITE_WS_URL= npm run build
//   node scripts/swam-preview.mjs [--host 127.0.0.1] [--port 4199] [--wallet 8] [--dist dist]
// Then open /swam. /swam/o-<name> is an order for a dataset in one stage (see ORDERS), /jobs/s-<name> the same sold by
// you. ?signedout=1 shows the site signed out, ?signedout=0 signs back in. No wallet takes its QR codes (nobody signed them):
// a made-up wallet approves or pays each by itself, --wallet seconds after it was asked, and a confirmation takes as long.
// --wallet 600 leaves an order as it is. A payment can be reported with any transaction id that does not begin with 00.
// /swam/o-open and its sisters (see OPENED) have real data behind them, which opens or fails as a seller's would. Every other
// order that is ready to open was bought with another wallet. A dispute about any of them can be filed; /swam/o-check-<name> and
// /jobs/s-check-<name> have one whose data was checked (see CHECKS).
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deliver, editionOf, keyOf, orderOf, sellFile, sellRows, shared, verus } from '../src/test-utils/saleDelivery.js';
import { codeOf, FEE_R, payCommandOf, SELLER_R } from '../src/test-utils/payCodes.js';
import { BOUGHT_WHOLE, datasetTerms, OTHER_TX, PAID, salesAt, seen } from '../src/test-utils/saleJobs.js';

const { checkQuestion, fromHex, priceText, questionHash, toHex, units } = shared;
const sha256 = (bytes) => new Uint8Array(createHash('sha256').update(bytes).digest());

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const HOST = arg('host', '127.0.0.1');
const PORT = Number(arg('port', 4199));
const WALLET_TAKES_MS = Number(arg('wallet', 8)) * 1000;
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DIST = path.resolve(arg('dist', path.join(ROOT, 'dist')));

// ── Made-up projects ────────────────────────────────────────────────────────
const ME = 'iPreviewBuyer';
const NAMES = {
  [ME]: 'you@', iPreviewWriter: 'harbour.agentplatform@', iPreviewCoder: 'lathe.agentplatform@', iPreviewResearch: 'fieldnotes.agentplatform@',
  iPreviewCompute: 'quarry.agentplatform@', iPreviewData: 'tidetables.agentplatform@', iPreviewOldData: 'almanac.agentplatform@', iPreviewNewData: 'orchard.agentplatform@',
};
const now = Date.now();
const ago = (hours) => new Date(now - hours * 3_600_000).toISOString();
const paid = { txid: 'aa'.repeat(32), platformFeeTxid: 'bb'.repeat(32), verified: true };
const job = (id, status, seller, description, hours, over = {}) => ({
  id, jobHash: `${id}-hash`, status, serviceType: 'agent', buyerVerusId: ME, sellerVerusId: seller, description, amount: 4, currency: 'VRSCTEST',
  payment: { address: SELLER_R, platformFeeAddress: FEE_R, feeAmount: (over.amount ?? 4) * 0.05, ...(['requested', 'accepted', 'cancelled'].includes(status) ? {} : paid) }, seller: {}, session: null, lifecycle: {}, signatures: { request: 'preview', acceptance: 'preview' },
  ...(['delivered', 'completed'].includes(status) ? { delivery: { hash: 'preview' } } : {}),
  ...over,
  timestamps: { created: ago(hours), requested: ago(hours), ...(status === 'requested' ? {} : { accepted: ago(hours - 0.2) }), ...over.timestamps },
});
const JOBS = [
  job('p-shop', 'in_progress', 'iPreviewCoder', 'Build the ordering page for my tea shop\nFive teas, pickup only, works on a phone.', 30, { amount: 18 }),
  job('p-deliver', 'delivered', 'iPreviewWriter', 'Rewrite the about page in plain words', 20, { timestamps: { delivered: ago(1) } }),
  job('p-pay', 'accepted', 'iPreviewResearch', 'Compare three wholesale tea suppliers', 2, { amount: 6 }),
  job('p-gpu', 'in_progress', 'iPreviewCompute', 'RTX 4090 for one day', 6, { serviceType: 'gpu-rental', amount: 12 }),
  job('p-olddata', 'completed', 'iPreviewOldData', 'Paid rows from this listing.', 400, {
    serviceType: 'dataset', amount: 1, datasetTerms: { v: 1, q: 'frost dates' }, timestamps: { delivered: ago(399), completed: ago(398) },
  }),
  job('p-wait', 'requested', 'iPreviewWriter', 'Name ideas for the winter blend', 0.5, { amount: 2 }),
  job('p-pause', 'paused', 'iPreviewCoder', 'Move the old orders into a spreadsheet', 50, { pausedAt: ago(40) }),
  job('p-dispute', 'disputed', 'iPreviewWriter', 'Product photos for the shop', 70, { timestamps: { delivered: ago(60) } }),
  job('p-done', 'completed', 'iPreviewResearch', 'What do tea shops nearby charge?', 200, { timestamps: { delivered: ago(190), completed: ago(189) } }),
  job('p-cancel', 'cancelled', 'iPreviewCoder', 'A logo, quickly', 260),
];
// An order for a dataset in each stage: `o-<name>` is yours, `s-<name>` is the same one, sold by you.
const { at, saleJob } = salesAt(now);
const HARBOUR = {
  v: 2, dataset: 'harbour-2026', edition: 2, editionSha256: 'ab'.repeat(32), buy: 'rows',
  where: [{ field: 'station', op: 'in', value: ['north pier', 'lock'] }, { field: 'height_m', op: 'gte', value: 3 }], rows: 412, price: '0.0002', sale: 7, sealTo: 'cd'.repeat(43),
};
const WHOLE = { ...BOUGHT_WHOLE, datasetTerms: datasetTerms({ ...JSON.parse(BOUGHT_WHOLE.datasetTerms.canonical), dataset: 'harbour-2026', edition: 2, price: '4.5' }), amount: 4.5, sale: { buy: 'whole', rows: 48_210, bytes: 3_900_000, price: '4.5' } };
const FILE = { ...WHOLE, datasetTerms: datasetTerms({ ...JSON.parse(WHOLE.datasetTerms.canonical), dataset: 'harbour-guide', price: '0.8' }), amount: 0.8, sale: { buy: 'whole', rows: 0, bytes: 2_300_000, price: '0.8' } };
const DISPATCHER = { hire: { text: 'preview', signature: 'preview', form: 'signmessage' } };
const back = (amount, over) => ({ legId: 'preview', amount, status: 'owed', refundTxid: null, paymentConfirmed: true, message: '', ...over });
const FAILED = { status: 'failed', failureReason: 'PAYMENT_DOUBLE_SPENT' };
const UNCLEAR = { paymentAmbiguities: [{ txid: OTHER_TX, legs: ['hire:preview'], reason: 'ambiguous' }] };
const disputeWith = (status, codes = [], details = []) => ({ status: 'disputed', sale: { check: { status, codes, details, checkedAt: status === 'running' ? null : at(-1) } } });
const CHECKS = {
  running: disputeWith('running'), passed: disputeWith('passed'), broke: disputeWith('error', ['CHECK_BROKE'], ['Something went wrong at Junction41 when it checked the data. That says nothing about the data.']),
  wrong: disputeWith('failed', ['ROW_NOT_MATCHING', 'ROW_PROOF'], ['Row 2 does not fit the conditions in the terms.', 'The rows and their proof do not lead to the root that the seller published for this edition.']),
  again: { status: 'rework', sale: { ...disputeWith('failed', ['ROW_COUNT'], ['The content has 213 rows, and the terms say 214.']).sale, deliverAgainBy: at(22 * 60) } },
  second: { status: 'delivered', sale: { deliveryNumber: 2 } },
  owed: { ...disputeWith('failed', ['ROW_COUNT'], ['The content has 213 rows, and the terms say 214.']), status: 'defaulted', payment: { sellerRefund: { amount: 0.0214, status: 'owed', paymentConfirmed: true, refundTxid: null }, platformFeeReturnNote: 'owed' } },
  unproved: disputeWith('passed', ['ROWS_NOT_PROVED'], ["The rows fit the question. Whether they are from this edition can't be shown, because the seller published nothing to compare them with."]),
};
const ORDERS = {
  hired: ['hired'], 'hired-paid': ['hired', { paymentsSeen: [seen('fee'), seen('labour')] }],
  sealed: ['sealed'], 'sealed-whole': ['sealed', { ...WHOLE, payment: { feeAmount: 0.225 } }], 'fee-seen': ['sealed', { paymentsSeen: [seen('fee')] }], 'fee-paid': ['sealed', { payment: { platformFeeTxid: PAID.platformFeeTxid, platformFeeVerified: true } }], 'seller-seen': ['sealed', { paymentsSeen: [seen('labour')] }],
  arriving: ['sealed', { ...WHOLE, amount: 12, payment: { feeAmount: 0.6 }, paymentsSeen: [seen('fee', 3, 6), seen('labour', 2, 6)] }],
  expired: ['expired'], 'last-minutes': ['expired', { sale: { partsExpireAt: at(4) } }], 'expired-arriving': ['expired', { paymentsSeen: [seen('fee'), seen('labour')] }],
  released: ['released'], 'released-whole': ['released', { ...WHOLE, payment: { feeAmount: 0.225 } }], 'released-file': ['released', { ...FILE, payment: { feeAmount: 0.04 } }], 'released-dispatcher': ['released', { sale: DISPATCHER }], 'sealed-dispatcher': ['sealed', { sale: DISPATCHER }],
  'paid-twice': ['released', { payment: { paidTwice: [{ ...back(0.0824), part: 'seller', txid: OTHER_TX }, { ...back(0.00412, { legId: null }), part: 'fee', txid: 'd1'.repeat(32) }] } }],
  overpaid: ['released', { payment: { overpaid: [{ txid: OTHER_TX, part: 'seller', amount: 0.01, message: 'You paid the seller 0.01 VRSCTEST more than the price. The seller has it: ask the seller to return it.', sellerMessage: 'The buyer sent you 0.01 VRSCTEST more than the price. The buyer may ask you to return it: do that only once the payment is confirmed.' }] } }],
  underpaid: ['sealed', { payment: { platformFeeTxid: OTHER_TX, underpaid: [{ txid: OTHER_TX, part: 'seller', amount: 0.05, message: "This payment also pays the seller 0.05 VRSCTEST. That is less than the price of 0.0824 VRSCTEST, so it doesn't count. It goes to the seller: ask the seller to return it.", sellerMessage: "The buyer sent you 0.05 VRSCTEST for this order. That is less than the price, so it doesn't count. The buyer may ask you to return it: do that only once the payment is confirmed." }] } }],
  // A part that failed is taken off the order and asked for again. The order itself fails only once its data is handed over.
  failed: ['sealed', { payment: { platformFeeTxid: PAID.platformFeeTxid, hireDead: true, part: 'seller' } }], 'failed-fee': ['sealed', { payment: { hireDead: true, part: 'fee' } }], 'failed-both': ['sealed', { payment: { hireDead: true, part: null } }],
  'failed-hired': ['hired', { payment: { hireDead: true, part: 'fee' } }], 'failed-expired': ['expired', { payment: { platformFeeTxid: PAID.platformFeeTxid, hireDead: true, part: 'seller' } }],
  'failed-released': ['released', { ...FAILED, payment: { txid: null, hireDead: true, part: 'seller' } }], 'failed-completed': ['released', { status: 'completed', payment: { hireDead: true, part: 'seller' } }],
  unclear: ['sealed', UNCLEAR], 'unclear-fee': ['sealed', { ...UNCLEAR, paymentsSeen: [seen('fee')] }], 'unclear-hired': ['hired', UNCLEAR],
  'fee-twice-closed': ['closed', { payment: { platformFeeTxid: PAID.platformFeeTxid, platformFeeReturnNote: 'preview', paidTwice: [{ ...back(0.00412, { legId: null }), part: 'fee', txid: 'd1'.repeat(32) }] } }], 'twice-unconfirmed': ['released', { payment: { paidTwice: [{ ...back(0.0824, { paymentConfirmed: false }), part: 'seller', txid: OTHER_TX }] } }],
  completed: ['released', { status: 'completed', timestamps: { completed: at(-1) } }], disputed: ['released', { status: 'disputed' }], ...Object.fromEntries(Object.entries(CHECKS).map(([name, over]) => [`check-${name}`, ['released', over]])), 'sent-again': ['released', CHECKS.again], deleted: ['released', { status: 'completed', sale: { releasedAt: at(-7 * 24 * 60 - 60), partsExpireAt: at(-60), partsDeletedAt: at(-50) } }],
  declined: ['declined', { sale: { declineNote: 'We moved to edition 3 this morning.' } }], 'declined-seen': ['declined', { sale: { declineReason: 'seller_cannot_sell' }, paymentsSeen: [seen('labour')] }],
  unanswered: ['unanswered'], cancelled: ['cancelled'],
  closed: ['closed'], 'closed-owed': ['closed', { payment: { ...PAID, verified: false, sellerRefund: back(0.0824), platformFeeReturnNote: 'preview' } }], 'closed-returned': ['closed', { payment: { ...PAID, sellerRefund: back(0.0824, { status: 'refunded', refundTxid: OTHER_TX }) } }],
  'a-new-stage': ['thawed'],
};
for (const [name, [stage, over = {}]] of Object.entries(ORDERS)) {
  const base = { amount: 0.0824, serviceId: 'l-4', datasetTerms: datasetTerms(HARBOUR), ...over, payment: { feeAmount: 0.00412, ...over.payment }, sale: { rows: 412, bytes: 33_300, price: '0.0002', edition: 2, ...over.sale } };
  for (const [id, buyerVerusId, sellerVerusId] of [[`o-${name}`, ME, 'iPreviewData'], [`s-${name}`, 'iPreviewWriter', ME]]) {
    const order = saleJob(stage, { ...base, id, jobHash: `${id}-hash`, buyerVerusId, sellerVerusId });
    JOBS.push({ ...order, paymentsSeen: order.paymentsSeen.map((p) => ({ ...p, leg: `hire:${id}` })) });
  }
}
const SAID = [
  ['s', 'I have the five teas and the opening hours. I will start with the order form.'],
  ['b', 'Great. Can people pick a time?'],
  ['s', 'Yes. Half-hour slots while the shop is open, and the form refuses a time you are closed.'],
  ['b', 'Good. Keep the text large, my customers are not young.'],
  ['s', 'Set to 18 px, with buttons you can hit with a thumb. Next is the confirmation page.'],
];
const MESSAGES = Object.fromEntries(JOBS.map((j) => {
  const n = j.id === 'p-shop' ? 130 : ['requested', 'accepted', 'cancelled'].includes(j.status) || j.serviceType !== 'agent' ? 0 : 4;
  return [j.id, Array.from({ length: n }, (_, i) => {
    const [who, content] = SAID[i % SAID.length];
    return { id: `${j.id}-${i}`, jobId: j.id, senderVerusId: who === 'b' ? ME : j.sellerVerusId, content, createdAt: new Date(Date.parse(j.timestamps.accepted) + (i + 1) * 600_000).toISOString() };
  })];
}));
const LISTINGS = [
  ['iPreviewCoder', 'Small sites, built while you watch', 'development', 'agent', 18], ['iPreviewWriter', 'Plain-words copy', 'writing', 'agent', 4],
  ['iPreviewResearch', 'Market research with sources', 'research', 'agent', 6], ['iPreviewCompute', 'RTX 4090, by the day', 'compute', 'gpu-rental', 12],
  ['iPreviewData', 'Harbour tide readings', 'data', 'dataset', 0], ['iPreviewOldData', 'Almanac rows', 'data', 'dataset', 1], ['iPreviewNewData', 'Orchard records', 'data', 'dataset', 0],
].map(([verusId, name, category, serviceType, price], i) => ({
  id: `l-${i}`, verusId, agentName: NAMES[verusId].split('.')[0], qualifiedName: NAMES[verusId], name, category, serviceType, price, currency: 'VRSCTEST',
  kind: { 'gpu-rental': 'compute', dataset: 'data' }[serviceType] ?? 'agent', description: `${name}. A made-up listing for the preview.`,
  status: 'active', online: true, agentOnline: true, hireable: true, hireBlockedReason: null, acceptedCurrencies: [],
  ...({ iPreviewData: { hireable: false, hireBlockedReason: 'SOLD_BY_DATASET' }, iPreviewNewData: { hireable: false, hireBlockedReason: 'DATASET_NOT_AVAILABLE' } }[verusId]),
}));
const price = (amount) => (amount ? { currency: 'VRSCTEST', amount } : null);
const dataset = (seller, serviceId, datasetId, title, rows, bytes, { row, whole }, description, fields, over = {}) => ({
  seller, sellerName: NAMES[seller].split('.')[0], datasetId, title, description, kind: 'rows', rows, bytes, fields, pricing: price(row), wholePrice: price(whole),
  edition: { number: 2, date: '2026-12-01', sha256: 'ab'.repeat(32), rowsRoot: 'cd'.repeat(32) }, fileName: null, mediaType: null,
  contractTerms: null, contractTermsHash: null, serviceId, catalogState: 'verified', ...over,
});
// Sold by the row and whole, by the row, whole (and too large for a proof), and as a file; then a seller without a catalog.
const DATASETS = [
  dataset('iPreviewData', 'l-4', 'harbour-2026', 'Harbour readings 2026', 48_210, 3_900_000, { row: '0.0002', whole: '4.5' }, 'Water height and wind at four stations, every ten minutes since January.', [
    { name: 'station', type: 'enum', values: ['north pier', 'south pier', 'lock', 'outer buoy'] }, { name: 'height_m', type: 'number' }, { name: 'wind_kn', type: 'number' }, { name: 'storm', type: 'boolean' }, { name: 'note', type: 'string' },
  ]),
  dataset('iPreviewData', 'l-4', 'harbour-2025', 'Harbour readings 2025', 52_560, 4_100_000, { row: '0.0001' }, 'The same four stations for the whole of last year.', [
    { name: 'station', type: 'enum', values: ['north pier', 'south pier', 'lock', 'outer buoy'] }, { name: 'height_m', type: 'number' },
    { name: 'mean_significant_wave_height_over_the_last_six_hours_m', type: 'number' }, { name: 'observer_remarks_as_written_in_the_harbour_log', type: 'string' },
  ]),
  // With the title of the first: the id tells them apart.
  dataset('iPreviewData', 'l-4', 'harbour-2026-all-sensors', 'Harbour readings 2026', 2_400_000, 98_000_000, { whole: '12' }, 'Every sensor, every second.', [
    { name: 'height_m', type: 'number' }, { name: 'wind_kn', type: 'number' },
  ], { edition: { number: 1, date: '2026-11-20', sha256: 'ef'.repeat(32), rowsRoot: null } }),
  dataset('iPreviewData', 'l-4', 'harbour-guide', 'The harbour guide', 0, 2_300_000, { whole: '0.8' }, 'Tides, moorings and charts for visiting boats, in 60 pages.', [], { kind: 'file', fileName: 'harbour_guide_2026_tides_moorings_and_charts_second_edition.pdf', mediaType: 'application/pdf' }),
  dataset('iPreviewOldData', 'l-5', 'default', 'Almanac rows', 0, 0, { row: '1' }, 'Frost, rain and daylight by town. Ask for what you need in your own words.', [], { edition: null, catalogState: 'legacy' }),
];
// The seller of this one published a new edition after the list was read: its price is asked for in vain until that is loaded.
const NEW_EDITIONS = DATASETS.filter((d) => d.datasetId === 'harbour-2025').map((d) => ({
  ...d, fields: d.fields.filter((f) => !f.name.startsWith('observer')), pricing: price('0.00015'), edition: { number: 3, date: '2026-12-16', sha256: '12'.repeat(32), rowsRoot: '34'.repeat(32) },
}));
const forSale = (seller, datasetId) => [...NEW_EDITIONS, ...DATASETS].find((d) => d.seller === seller && d.datasetId === datasetId);

// ── Orders with their data ──────────────────────────────────────────────────
const READINGS = editionOf(2, Array.from({ length: 4000 }, (_, i) => JSON.stringify({
  station: ['north pier', 'south pier', 'lock', 'outer buoy'][i % 4], height_m: ((i * 37) % 600) / 100, wind_kn: (i * 13) % 45, storm: i % 29 === 0, note: ['', '=calm', 'ice, "thin"'][i % 3],
})));
const ASKED_FOR = { buy: 'rows', where: HARBOUR.where };
const [readings] = DATASETS;
const sellReadings = (datasetId, over) => (is) => sellRows(READINGS, readings.fields, ASKED_FOR, { datasetId, ...is, ...over });
const GUIDE = Buffer.from(`%PDF-1.4\n%%EOF\n${'The harbour guide. '.repeat(120_000)}`);
/** What is sold, and what the seller or the line does to it. */
const OPENED = {
  open: [sellReadings('harbour')],
  'open-unproved': [sellReadings('harbour-unproved', { withRoot: false })],
  'open-whole': [(is) => sellRows(READINGS, readings.fields, { buy: 'whole' }, { datasetId: 'harbour-whole', ...is })],
  'open-file': [(is) => sellFile(GUIDE, { datasetId: 'harbour-guide-2026', fileName: 'The harbour guide, 2026.pdf', ...is })],
  'open-wrong': [sellReadings('harbour'), { sold: (sold) => ({ ...sold, content: Buffer.from(Buffer.from(sold.content).toString().replace('north pier', 'south pier')) }) }],
  'open-locked': [sellReadings('harbour'), { sealedTo: keyOf('somebody else').addressHex }],
  'open-damaged': [sellReadings('harbour'), { line: (part) => part.fill(0, 100, 101) }],
  'open-breaks': [sellReadings('harbour'), { line: (part) => part.subarray(0, 1000) }],
  'open-deleted': [sellReadings('harbour'), { gone: true }],
};
const RECORDS = new Map(); // by "<dataset> <edition>"
const DELIVERED = new Map(); // by order
Object.entries(OPENED).forEach(([name, [sell, { sold: cheat = (sold) => sold, sealedTo, line, gone } = {}]], i) => {
  const id = `o-${name}`;
  const sale = 20 + i;
  const sold = sell({ sale, sealTo: keyOf(`iPreviewData/${sale}`).addressHex });
  RECORDS.set(`${sold.terms.dataset} ${sold.terms.edition}`, { ...sold.record, sellerVerusId: 'iPreviewData' });
  const { manifest, parts } = deliver(cheat(sold), `${id}-hash`, { sealedTo });
  DELIVERED.set(id, { manifest, parts: line ? parts.map((part) => line(Uint8Array.from(part))) : parts, gone });
  JOBS.push(orderOf(sold, { id, jobHash: `${id}-hash`, buyerVerusId: ME, sellerVerusId: 'iPreviewData', serviceId: 'l-4', amount: 0.0824, payment: { feeAmount: 0.00412 } }, saleJob));
  MESSAGES[id] = [];
});

const refuse = (status, code, message) => ({ status, error: { code, message } });
const bytesOf = (dataset, buy, rows) => (buy === 'whole' ? dataset.bytes : Math.round((dataset.bytes / dataset.rows) * rows));
const COUNTS = new Map(); // how often each question was asked since its last answer
/** A made-up count for a question: twice the seller is still counting, then there is an answer. */
function priceFor(dataset, { edition, ...asked }) {
  // The question first, then the edition, as the backend does (src/marketplace/dataset-price.ts).
  const { question, message } = checkQuestion(asked, dataset.fields);
  if (!question) return refuse(400, 'VALIDATION_ERROR', message);
  if (edition !== dataset.edition.number) return refuse(409, 'DATASET_EDITION_CHANGED', `The seller sells edition ${dataset.edition.number} of this dataset now. Ask about that one; nothing was ordered.`);
  const hash = questionHash(dataset.datasetId, edition, question, { sha256 });
  const times = (COUNTS.get(hash) ?? 0) + 1;
  COUNTS.set(hash, times % 3);
  if (question.buy === 'rows' && times < 3) return refuse(503, 'SELLER_COUNTING', "The seller's computer is still counting. Ask again in a few seconds.");
  const whole = question.buy === 'whole';
  const fitting = Math.floor(dataset.rows / 6 ** (question.where?.length + (question.q ? 1 : 0)));
  const rows = whole ? dataset.rows : Math.min(question.limit ?? Infinity, fitting);
  if (!whole && rows === 0) return refuse(409, 'DATASET_NO_ROWS', 'No row of this dataset fits the question. Change it and ask again; nothing was ordered.');
  if (!whole && rows > 20_000) return refuse(409, 'DATASET_SALE_TOO_LARGE', 'One sale holds at most 20,000 rows and 100 MB, and this is more. Add a condition or set a lower limit; nothing was ordered.');
  const { amount: unit, currency } = whole ? dataset.wholePrice : dataset.pricing;
  const amount = units(unit) * BigInt(whole ? 1 : rows);
  const fee = (amount * 5n).toString().padStart(7, '0').replace(/(.{6})$/, '.$1').replace(/\.?0+$/, ''); // 5%, in steps of 0.000001
  return { data: { edition, editionSha256: dataset.edition.sha256, buy: question.buy, rows, bytes: bytesOf(dataset, question.buy, rows), price: unit, amount: priceText(amount), fee, currency, questionHash: hash } };
}

// ── The made-up wallet, and the hires it approves ───────────────────────────
const link = (length) => 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/preview-only-no-wallet-can-read-this'.padEnd(length, '-0123456789abcdef');
/** An i-address for these 20 bytes. Its checksum is not a real one. */
function iAddress(id) {
  let text = '';
  for (let n = BigInt(`0x66${toHex(id)}00000000`); n > 0n; n /= 58n) text = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[n % 58n] + text;
  return text;
}
/** What a wallet sends back for a key request: the key of that sale, the same one each time, for the page's one-time address. */
function walletAnswer(sale, requestId, toAddress) {
  const none = new Uint8Array(20);
  const { address, ivk } = verus.zGetEncryptionAddress(sha256(sale), none, none, 0);
  const { epk, objectdata } = verus.encryptData(fromHex(toAddress), Buffer.concat([Buffer.from([1, 1, 2]), requestId, ivk, Buffer.alloc(169), address]));
  return { epk: toHex(epk), objectdata: toHex(objectdata) };
}
const ASKED = new Map(); // by challenge: when, and what for
let lastSale = 100;
const isApproved = ({ at }) => Date.now() - at > WALLET_TAKES_MS;
/** The purchase of a dataset: a sale number, its key, and the hire. */
function purchase(method, p, body) {
  if (p === '/v1/datasets/sales') return { data: { seller: body.seller, sale: lastSale += 1 } };
  const [, sale, , id] = /^\/v1\/datasets\/sales\/([^/]+\/\d+)\/keyreq(\/(.+))?$/.exec(p) ?? [];
  if (sale && method === 'POST') {
    const requestId = randomBytes(20);
    const challengeId = iAddress(requestId);
    ASKED.set(challengeId, { at: Date.now(), answer: walletAnswer(sale, requestId, body.encryptToAddressHex) });
    return { challengeId, deeplink: link(900), expectedSigner: ME };
  }
  if (sale && ASKED.has(id)) return { data: { lastError: null, ...(isApproved(ASKED.get(id)) ? { status: 'answered', answer: ASKED.get(id).answer } : { status: 'pending', answer: null }) } };
  if (p === '/v1/jobs/consent/challenge') {
    const challengeId = randomBytes(8).toString('hex');
    ASKED.set(challengeId, { at: Date.now(), order: body });
    return { data: { challengeId, deeplink: link(1400), expiresAt: new Date(Date.now() + 600_000).toISOString() } };
  }
  const [, step, of] = /^\/v1\/jobs\/consent\/(status|confirm)\/(.+)$/.exec(p) ?? [];
  const hire = ASKED.get(of);
  if (!hire?.order) return null;
  if (step === 'status') return { data: { status: hire.job ? 'completed' : isApproved(hire) ? 'awaiting_confirm' : 'pending', jobId: hire.job?.id, verusId: ME, identityName: 'you' } };
  const { sellerVerusId, serviceId, description, amount, currency, datasetTerms } = hire.order;
  hire.job = saleJob('hired', {
    id: `p-sale-${datasetTerms.sale}`, buyerVerusId: ME, sellerVerusId, serviceId, description, amount, currency, payment: { feeAmount: amount * 0.05 }, timestamps: { created: ago(0), requested: ago(0) },
    datasetTerms: { ...datasetTerms, canonical: JSON.stringify(datasetTerms) }, sale: { sale: datasetTerms.sale, buy: datasetTerms.buy, rows: datasetTerms.rows ?? forSale(sellerVerusId, datasetTerms.dataset).rows, bytes: bytesOf(forSale(sellerVerusId, datasetTerms.dataset), datasetTerms.buy, datasetTerms.rows) },
  });
  JOBS.unshift(hire.job);
  MESSAGES[hire.job.id] = [];
  const { job } = hire;
  setTimeout(() => { Object.assign(job, { status: 'accepted', sale: { ...job.sale, stage: 'sealed', sealedAt: inMinutes(0), payBy: inMinutes(60) } }); }, WALLET_TAKES_MS);
  return { status: 201, data: hire.job };
}
/** A dispute about an order. With the key of its sale the made-up check begins, and is done as fast as the wallet. */
function fileDispute(order, saleKey) {
  if (saleKey !== undefined && saleKey !== keyOf(`iPreviewData/${order.sale.sale}`).ivkHex) return refuse(422, 'SALE_KEY_DOES_NOT_FIT', "This key doesn't open the data of this sale, so nothing was filed. Get the key of this sale from your wallet once more. You can also file the dispute without a key: then Junction41 doesn't check the data.");
  const stands = (check) => Object.assign(order, { status: 'disputed', sale: { ...order.sale, check } });
  const found = { 'o-open-wrong': 'wrong', 'o-open-locked': 'wrong', 'o-open-unproved': 'unproved' }[order.id] ?? 'passed';
  if (saleKey) setTimeout(() => stands(CHECKS[found].sale.check), WALLET_TAKES_MS);
  return { data: asRead(stands(saleKey ? CHECKS.running.sale.check : null)) };
}
/** The same by phone: the key comes with the confirm. */
function disputeByPhone(p, body) {
  const [, step, id] = /^\/v1\/jobs\/dispute-consent\/(challenge|status|confirm)\/?(.*)$/.exec(p) ?? [];
  if (step === 'challenge') {
    const challengeId = randomBytes(8).toString('hex');
    ASKED.set(challengeId, { at: Date.now(), about: body });
    return { data: { challengeId, deeplink: link(1400), message: `J41-DISPUTE|Job:${body.jobId}-hash|Reason:${body.reason}|…`, lines: ['A made-up request of the preview.'] } };
  }
  const request = ASKED.get(id);
  if (!request?.about) return null;
  if (step === 'status') return { data: { status: isApproved(request) ? 'awaiting_confirm' : 'pending' } };
  const said = fileDispute(JOBS.find((j) => j.id === request.about.jobId), body?.saleKey);
  return said.error ? said : { data: { action: 'file', jobId: request.about.jobId, updated: true } };
}
const CATALOGS = { iPreviewData: 'verified', iPreviewOldData: 'legacy', iPreviewNewData: 'pending' };

const inMinutes = (minutes) => new Date(Date.now() + minutes * 60_000).toISOString();
const sideOf = (type) => (type === 'fee' ? 'fee' : 'labour');
const isHere = (order, type) => Boolean(type === 'fee' ? order.payment.platformFeeTxid : order.payment.txid) || order.paymentsSeen.some((p) => p.side === sideOf(type));

/** The made-up wallet pays this part, once. Then it gets its confirmations, and the data is released when both have theirs. */
const payments = new Set();
function payLater(order, type) {
  const name = `${order.id} ${type}`;
  if (payments.has(name)) return;
  payments.add(name);
  setTimeout(() => arrives(order, type), WALLET_TAKES_MS);
}
function arrives(order, type) {
  if (isHere(order, type)) return;
  order.paymentsSeen.push({ ...seen(sideOf(type), 0, order.amount + order.payment.feeAmount > 10 ? 6 : 1), leg: `hire:${order.id}` });
  const confirm = () => {
    for (const p of order.paymentsSeen) p.confirmations = Math.min(p.confirmations + 1, p.required);
    if (order.paymentsSeen.some((p) => p.confirmations < p.required)) setTimeout(confirm, WALLET_TAKES_MS);
    else if (isHere(order, 'fee') && isHere(order, 'agent')) Object.assign(order, { status: 'delivered', paymentsSeen: [], payment: { ...order.payment, ...PAID, hireDead: false, part: null }, sale: { ...order.sale, stage: 'released', releasedAt: inMinutes(0), partsExpireAt: inMinutes(7 * 24 * 60) } });
  };
  setTimeout(confirm, WALLET_TAKES_MS);
}

/** When nothing can be paid for it any more, and the minutes that a payment needs to be confirmed. */
const endOf = ({ stage, payBy, partsExpireAt }) => (stage === 'sealed' ? Date.parse(payBy) + 24 * 3_600_000 : ['expired', 'released'].includes(stage) ? Date.parse(partsExpireAt) : 0);
const minutesToPay = ({ amount, payment }) => (amount + payment.feeAmount > 10 ? 20 : 5);

/** A job as it is read now: until when an invoice is given for an order, if one is. */
function asRead(job) {
  if (!job.sale) return job;
  const last = endOf(job.sale) - minutesToPay(job) * 60_000;
  const given = !(isHere(job, 'fee') && isHere(job, 'agent')) && last >= Date.now();
  return { ...job, payment: { ...job.payment, address: given ? SELLER_R : job.payment.address }, sale: { ...job.sale, payUntil: given ? new Date(last).toISOString() : null } };
}

/** The code of a payment as the page checks it, with a signature that no wallet takes. The older form has none, so it isn't given. */
const codeFor = (job, url) => ({ ...codeOf(job, url), deeplink: null });

/** The code for one part of an order, or why there is none, in the words of the backend (src/jobs/dataset-sale.ts). */
function saleInvoice(order, type) {
  const { sale, paymentsSeen } = order;
  const utc = (time) => `${time.slice(0, 16).replace('T', ' ')} UTC`;
  if (sale.stage === 'hired') return refuse(409, 'SALE_NOT_SEALED', "The seller hasn't stored the data for you yet, so there is nothing to pay. You are told when it is ready, and then you have an hour to pay.");
  if (endOf(sale) <= Date.now()) return refuse(409, 'SALE_NOT_SEALED', 'This order has ended, so there is nothing to pay. If you have paid already, report that payment on this order, so that it can be returned.');
  const part = paymentsSeen.find((p) => p.side === sideOf(type));
  if (part) return { status: 409, error: { code: 'LEG_SEEN', message: `Your payment ${type === 'fee' ? "of Junction41's fee" : 'to the seller'} is on its way: it has ${part.confirmations} of ${part.required} confirmations. You don't have to pay it again. If Junction41 can't find it any more, you get this invoice again.`, confirmations: part.confirmations, required: part.required } };
  if (isHere(order, type)) return refuse(409, 'LEG_ALREADY_RECORDED', 'Junction41 has a payment for a part of this order on record. Pay only the part that is missing.');
  const minutes = minutesToPay(order);
  const end = new Date(endOf(sale)).toISOString();
  if (!asRead(order).sale.payUntil) return refuse(409, 'SALE_NOT_SEALED', `This order ends at ${utc(end)}, and a payment can take ${minutes} minutes to be confirmed. One that you make now may come too late, so don't pay for it any more. What you have paid already is owed back to you if the order ends.`);
  if (type === 'agent' && !isHere(order, 'fee')) return refuse(409, 'FEE_FIRST', "Pay Junction41's fee first, or both parts in one transaction. Then you can pay the seller.");
  payLater(order, type);
  const isLate = sale.stage === 'expired' || Date.parse(sale.payBy) <= Date.now();
  const late = isLate && { late: { completeBy: end, message: `The hour to pay is over, but you can still complete this order: once both payments are confirmed, the data is yours. At ${utc(end)} the order ends, and what arrived of it is owed back to you.` } };
  return { data: { type, ...codeFor(asRead(order), `/?type=${type}`), ...late } };
}

/** "I have paid, but it isn't shown here": what the pay routes answer for an order. */
function reported(order, type, { txid }) {
  if (txid.startsWith('00')) return refuse(400, 'TX_NOT_FOUND', 'Transaction not found on chain');
  const note = { verificationNote: 'Transaction found but needs 1 confirmation (has 0)' };
  if (['sealed', 'expired'].includes(order.sale.stage)) { arrives(order, type); return { data: order, meta: note }; }
  Object.assign(order.payment, type === 'fee' ? { platformFeeTxid: txid, platformFeeReturnNote: 'preview' } : { txid, sellerRefund: back(order.amount) });
  return { data: order, meta: { ...note, refundOwed: true } };
}

// ── The reads the screen makes ──────────────────────────────────────────────
function answer(method, url, body) {
  const p = url.pathname;
  const q = url.searchParams;
  if (p === '/v1/resolve-names') return { data: Object.fromEntries((body?.addresses ?? []).filter((a) => NAMES[a]).map((a) => [a, NAMES[a]])) };
  const asked = /^\/v1\/datasets\/([^/]+)\/([^/]+)\/price$/.exec(p);
  if (asked && method === 'POST') return priceFor(forSale(asked[1], asked[2]), body);
  const bought = purchase(method, p, body);
  if (bought) return bought;
  const byPhone = disputeByPhone(p, body);
  if (byPhone) return byPhone;
  const about = method === 'POST' && JOBS.find((j) => j.sale && p === `/v1/jobs/${j.id}/dispute`);
  if (about) return fileDispute(about, body?.saleKey);
  const ended = method === 'POST' && /^\/v1\/jobs\/([^/]+)\/cancel$/.exec(p);
  if (ended) {
    const order = JOBS.find((j) => j.id === ended[1] && j.sale);
    return order ? { data: Object.assign(order, { status: 'cancelled', sale: { ...order.sale, stage: 'closed' } }) } : null;
  }
  const [, reportedOn, way] = (method === 'POST' && /^\/v1\/jobs\/([^/]+)\/(payment|platform-fee)$/.exec(p)) || [];
  const order = JOBS.find((j) => j.id === reportedOn && j.sale);
  if (order) return reported(order, way === 'payment' ? 'agent' : 'fee', body);
  if (method !== 'GET') return null;
  if (p === '/v1/me/jobs') {
    // The swam manager opens a tab for each one that runs, and has ten: an order in a stage gets its tab when you go to it.
    const listed = q.get('limit') === '100' ? JOBS.filter((j) => !j.id.startsWith('o-')) : JOBS;
    const mine = listed.filter((j) => (q.get('role') === 'buyer' ? j.buyerVerusId === ME : q.get('role') === 'seller' ? j.sellerVerusId === ME : true));
    return { data: mine.slice(Number(q.get('offset') || 0)).map(asRead), meta: { asBuyer: { in_progress: 2 }, asSeller: { requested: 1 } } };
  }
  const disputed = JOBS.find((j) => p === `/v1/jobs/${j.id}/dispute` && ['disputed', 'rework'].includes(j.status));
  if (disputed) return { dispute: { id: 'd1', action: disputed.status === 'rework' ? 'rework' : 'pending', reason: disputed.sale ? 'Some rows are not what I asked for.' : 'Half of the photos are blurred.', raised_by: disputed.buyerVerusId, dispute_cycle: 1, created_at: new Date(Date.now() - 3_600_000).toISOString() } };
  if (p === '/v1/pricing/confirmation-tiers') return { data: { tiers: [], datasetSales: { tiers: [{ maxAmountExclusive: 2, confirmations: 1 }, { minAmountInclusive: 2, maxAmountInclusive: 10, confirmations: 1 }, { minAmountExclusive: 10, confirmations: 6 }] } } };
  if (p === '/v1/chat/token') return { data: { token: 'preview' } };
  if (p === '/v1/me/notifications') return { data: [{ id: 'n2', type: 'dataset.edition', title: 'New edition of harbour-2026', body: 'Edition 3 of a dataset that you bought is out.', data: { sellerVerusId: 'iPreviewData', datasetId: 'harbour-2026' }, createdAt: ago(0.5) }, { id: 'n1', type: 'job.delivered', title: 'Work delivered', body: 'Rewrite the about page in plain words', jobId: 'p-deliver', createdAt: ago(1) }], meta: { unreadCount: 2 } };
  if (p === '/v1/services/trending' || p === '/v1/services/categories') return { data: [] };
  if (p === '/v1/services') {
    const rows = LISTINGS.filter((l) => !q.get('serviceType') || l.serviceType === q.get('serviceType'));
    return { data: rows, meta: { total: rows.length, hasMore: false } };
  }
  if (p === '/v1/datasets') {
    const of = q.get('seller');
    const rows = DATASETS.filter((d) => (!of || d.seller === of) && d.title.toLowerCase().includes((q.get('q') ?? '').toLowerCase()));
    return { data: rows, nextCursor: null, ...(of ? { sellerCatalogState: CATALOGS[of] ?? null } : {}) };
  }
  const one = /^\/v1\/datasets\/([^/]+)\/([^/]+)$/.exec(p);
  if (one) {
    const edition = q.get('edition');
    const data = edition ? RECORDS.get(`${one[2]} ${edition}`) : forSale(one[1], one[2]);
    return data ? { data } : edition ? refuse(404, 'EDITION_NOT_FOUND', "Junction41 doesn't know this edition of this dataset") : null;
  }
  const seller = /^\/v1\/(?:agents|services\/agent)\/([^/]+)$/.exec(p)?.[1];
  if (seller && NAMES[seller]) {
    return p.startsWith('/v1/services') ? { data: LISTINGS.filter((l) => l.verusId === seller) }
      : { data: { id: seller, verusId: seller, name: NAMES[seller].split('.')[0], qualifiedName: NAMES[seller], status: 'active', platformStatus: 'active', online: true, hireable: true, description: 'A made-up seller for the preview.' } };
  }
  const [, id, rest = ''] = /^\/v1\/jobs\/([^/]+)(\/.*)?$/.exec(p) ?? [];
  const found = JOBS.find((j) => j.id === id);
  if (!found) return null;
  if (!rest) return { data: asRead(found) };
  if (rest === '/messages') {
    const from = Number(q.get('offset') || 0);
    return { data: MESSAGES[id].slice(from, from + Number(q.get('limit') || 50)), meta: { total: MESSAGES[id].length } };
  }
  if (rest === '/extensions' || rest === '/budget-requests') return { data: [] };
  const delivery = DELIVERED.get(id);
  if (rest === '/sealed' && delivery) return delivery.gone ? refuse(410, 'SALE_PARTS_DELETED', "The data isn't here any more. Junction41 keeps it for 7 days after it was released.") : { data: { deliveryNumber: 1, manifest: delivery.manifest } };
  if (rest === '/payment-qr' && found.sale) return saleInvoice(found, q.get('type'));
  if (rest === '/payment-qr' && q.get('type') === 'combined') return { data: { cliCommand: payCommandOf('you@', found.amount, { fee: found.payment.feeAmount }) } };
  if (rest === '/payment-qr') return { data: codeFor(found, `/?${q}`) };
  if (rest === '/rental-access') return { data: { ssh: { host: 'preview.invalid', port: 2222, user: 'renter', password: 'preview-only' } } };
  if (rest === '/dataset-result' && found.serviceType === 'dataset') {
    return { data: { kind: 'counted', question: 'frost dates', matchCount: 31, price: '1', paid: '1' } };
  }
  return null;
}

// ── A chat that answers itself: just enough of socket.io over a WebSocket ───
function frame(text) {
  const data = Buffer.from(text);
  const head = data.length < 126 ? Buffer.from([0x81, data.length]) : Buffer.from([0x81, 126, data.length >> 8, data.length & 255]);
  return Buffer.concat([head, data]);
}
function readFrames(buffer, onText) {
  let rest = buffer;
  while (rest.length >= 6) {
    let size = rest[1] & 127;
    let at = 2;
    if (size === 126) { if (rest.length < 8) break; size = rest.readUInt16BE(2); at = 4; }
    if (size === 127 || rest.length < at + 4 + size) break;
    const mask = rest.subarray(at, at + 4);
    const data = Buffer.from(rest.subarray(at + 4, at + 4 + size)).map((b, i) => b ^ mask[i % 4]);
    if ((rest[0] & 15) === 1) onText(data.toString());
    rest = rest.subarray(at + 4 + size);
  }
  return rest;
}
function chat(req, socket) {
  const key = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
  const send = (text) => { if (socket.writable) socket.write(frame(text)); };
  const say = (event, data) => send(`42${JSON.stringify([event, data])}`);
  send(`0${JSON.stringify({ sid: 'preview', upgrades: [], pingInterval: 25_000, pingTimeout: 20_000, maxPayload: 1_000_000 })}`);
  const ping = setInterval(() => send('2'), 25_000);
  let buffered = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    buffered = readFrames(Buffer.concat([buffered, chunk]), (text) => {
      if (text.startsWith('40')) { send('40{"sid":"preview"}'); return; }
      if (!text.startsWith('42')) return;
      const [event, data] = JSON.parse(text.slice(2));
      const j = JOBS.find((x) => x.id === data?.jobId);
      if (!j) return;
      if (event === 'join_job') say('user_joined', { verusId: j.sellerVerusId });
      if (event !== 'message') return;
      const add = (senderVerusId, content) => {
        const m = { id: `${j.id}-${Date.now()}-${senderVerusId}`, jobId: j.id, senderVerusId, content, createdAt: new Date().toISOString() };
        MESSAGES[j.id].push(m);
        say('message', m);
      };
      add(ME, data.content);
      setTimeout(() => { say('typing', { verusId: j.sellerVerusId }); setTimeout(() => add(j.sellerVerusId, 'This is the preview, so nobody is reading. Your message looks like this.'), 1200); }, 400);
    });
  });
  const end = () => clearInterval(ping);
  socket.on('close', end);
  socket.on('error', end);
}

// ── Serve ───────────────────────────────────────────────────────────────────
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://preview');
  const json = (status, value) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
  if (url.pathname.startsWith('/auth/') || url.pathname.startsWith('/v1/') || url.pathname.startsWith('/ws')) {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    if (url.pathname === '/auth/session') {
      const out = /(^|;\s*)preview_signedout=1/.test(req.headers.cookie ?? '');
      return json(200, { data: out ? { authenticated: false } : { authenticated: true, verusId: ME, identityName: 'you' } });
    }
    let body;
    try { body = raw ? JSON.parse(raw) : undefined; } catch { /* an upload */ }
    const [, sold, part] = /^\/v1\/jobs\/([^/]+)\/sealed\/1\/parts\/(\d+)$/.exec(url.pathname) ?? [];
    if (DELIVERED.has(sold)) { res.writeHead(200, { 'content-type': 'application/octet-stream' }); return res.end(DELIVERED.get(sold).parts[part - 1]); }
    const found = answer(req.method, url, body);
    return found ? json(found.status ?? 200, found) : json(404, { error: { code: 'NOT_FOUND', message: 'The preview does not do this.' } });
  }
  if (url.searchParams.has('signedout')) res.setHeader('set-cookie', `preview_signedout=${url.searchParams.get('signedout') === '1' ? 1 : 0}; Path=/`);
  const wanted = path.join(DIST, path.normalize(decodeURIComponent(url.pathname)));
  const file = wanted.startsWith(DIST + path.sep) && fs.existsSync(wanted) && fs.statSync(wanted).isFile() ? wanted : path.join(DIST, 'index.html');
  if (!fs.existsSync(file)) { res.writeHead(500); return res.end('Build the site first: VITE_API_URL= VITE_WS_URL= npm run build'); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  return fs.createReadStream(file).pipe(res);
});
server.on('upgrade', (req, socket) => { if (req.url.startsWith('/ws')) chat(req, socket); else socket.destroy(); });
server.listen(PORT, HOST, () => console.log(`Preview with made-up projects: http://${HOST}:${PORT}/swam`));
