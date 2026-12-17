// Look at the swam manager without a backend: serves dist/ and answers the few reads the screen makes from made-up
// projects below. Nothing is sent anywhere, nothing is saved, and no payment code in it can be paid.
//   VITE_API_URL= VITE_WS_URL= npm run build
//   node scripts/swam-preview.mjs [--host 127.0.0.1] [--port 4199] [--wallet 8]
// Then open /swam. ?signedout=1 shows the site signed out, ?signedout=0 signs back in. No phone can read its QR codes:
// a made-up wallet approves each by itself, --wallet seconds after it was asked.
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadModule } from '../src/test-utils/loadModule.js';

const { checkQuestion, fromHex, priceText, questionHash, toHex, units, wrapRawLib } = await loadModule('sovdata/shared/index.ts');
const { runGlue } = await loadModule('sovdata/verusGlue.js');
const sha256 = (bytes) => new Uint8Array(createHash('sha256').update(bytes).digest());

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const HOST = arg('host', '127.0.0.1');
const PORT = Number(arg('port', 4199));
const WALLET_TAKES_MS = Number(arg('wallet', 8)) * 1000;
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DIST = path.join(ROOT, 'dist');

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
  payment: ['requested', 'accepted', 'cancelled'].includes(status) ? {} : paid, seller: {}, session: null, lifecycle: {}, signatures: { request: 'preview', acceptance: 'preview' },
  ...(['delivered', 'completed'].includes(status) ? { delivery: { hash: 'preview' } } : {}),
  ...over,
  timestamps: { created: ago(hours), requested: ago(hours), ...(status === 'requested' ? {} : { accepted: ago(hours - 0.2) }), ...over.timestamps },
});
const JOBS = [
  job('p-shop', 'in_progress', 'iPreviewCoder', 'Build the ordering page for my tea shop\nFive teas, pickup only, works on a phone.', 30, { amount: 18 }),
  job('p-deliver', 'delivered', 'iPreviewWriter', 'Rewrite the about page in plain words', 20, { timestamps: { delivered: ago(1) } }),
  job('p-pay', 'accepted', 'iPreviewResearch', 'Compare three wholesale tea suppliers', 2, { amount: 6 }),
  job('p-gpu', 'in_progress', 'iPreviewCompute', 'RTX 4090 for one day', 6, { serviceType: 'gpu-rental', amount: 12 }),
  job('p-data', 'delivered', 'iPreviewData', 'Paid rows from this listing.', 9, {
    serviceType: 'dataset', serviceId: 'l-4', amount: 0.05, timestamps: { delivered: ago(0.2) }, reviewWindowExpiresAt: ago(-0.8),
    sale: { buy: 'rows', rows: 250 },
    datasetTerms: { v: 2, termsVersion: 2, datasetId: 'harbour-2026', where: [{ field: 'station', op: 'in', value: ['north pier', 'lock'] }, { field: 'height_m', op: 'gte', value: 3 }], unitPrice: '0.0002', unitCurrency: 'VRSCTEST' },
  }),
  job('p-olddata', 'completed', 'iPreviewOldData', 'Paid rows from this listing.', 400, {
    serviceType: 'dataset', amount: 1, datasetTerms: { v: 1, q: 'frost dates' }, timestamps: { delivered: ago(399), completed: ago(398) },
  }),
  job('p-wait', 'requested', 'iPreviewWriter', 'Name ideas for the winter blend', 0.5, { amount: 2 }),
  job('p-pause', 'paused', 'iPreviewCoder', 'Move the old orders into a spreadsheet', 50, { pausedAt: ago(40) }),
  job('p-dispute', 'disputed', 'iPreviewWriter', 'Product photos for the shop', 70, { timestamps: { delivered: ago(60) } }),
  job('p-done', 'completed', 'iPreviewResearch', 'What do tea shops nearby charge?', 200, { timestamps: { delivered: ago(190), completed: ago(189) } }),
  job('p-cancel', 'cancelled', 'iPreviewCoder', 'A logo, quickly', 260),
];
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

const refuse = (status, code, message) => ({ status, error: { code, message } });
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
  const bytes = whole ? dataset.bytes : Math.round((dataset.bytes / dataset.rows) * rows);
  return { data: { edition, editionSha256: dataset.edition.sha256, buy: question.buy, rows, bytes, price: unit, amount: priceText(amount), fee, currency, questionHash: hash } };
}

// ── The made-up wallet, and the hires it approves ───────────────────────────
const verus = wrapRawLib(() => {
  const lib = {};
  runGlue(lib, () => ({ readFileSync: () => fs.readFileSync(path.join(ROOT, 'src/sovdata/veruszsupport_bg.wasm')) }), {}, '');
  return lib;
});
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
  hire.job = job(`p-sale-${datasetTerms.sale}`, 'requested', sellerVerusId, description, 0, {
    serviceType: 'dataset', serviceId, amount, currency, datasetTerms, sale: { sale: datasetTerms.sale, stage: 'hired', buy: datasetTerms.buy, rows: datasetTerms.rows },
  });
  JOBS.unshift(hire.job);
  MESSAGES[hire.job.id] = [];
  return { status: 201, data: hire.job };
}
const CATALOGS = { iPreviewData: 'verified', iPreviewOldData: 'legacy', iPreviewNewData: 'pending' };

// ── The reads the screen makes ──────────────────────────────────────────────
function answer(method, url, body) {
  const p = url.pathname;
  const q = url.searchParams;
  if (p === '/v1/resolve-names') return { data: Object.fromEntries((body?.addresses ?? []).filter((a) => NAMES[a]).map((a) => [a, NAMES[a]])) };
  const asked = /^\/v1\/datasets\/([^/]+)\/([^/]+)\/price$/.exec(p);
  if (asked && method === 'POST') return priceFor(forSale(asked[1], asked[2]), body);
  const bought = purchase(method, p, body);
  if (bought) return bought;
  if (method !== 'GET') return null;
  if (p === '/v1/me/jobs') return { data: JOBS.slice(Number(q.get('offset') || 0)), meta: { asBuyer: { in_progress: 2 }, asSeller: {} } };
  if (p === '/v1/chat/token') return { data: { token: 'preview' } };
  if (p === '/v1/me/notifications') return { data: [{ id: 'n1', type: 'job.delivered', title: 'Work delivered', body: 'Rewrite the about page in plain words', jobId: 'p-deliver', createdAt: ago(1) }], meta: { unreadCount: 1 } };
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
    const data = forSale(one[1], one[2]);
    return data ? { data } : null;
  }
  const seller = /^\/v1\/(?:agents|services\/agent)\/([^/]+)$/.exec(p)?.[1];
  if (seller && NAMES[seller]) {
    return p.startsWith('/v1/services') ? { data: LISTINGS.filter((l) => l.verusId === seller) }
      : { data: { id: seller, verusId: seller, name: NAMES[seller].split('.')[0], qualifiedName: NAMES[seller], status: 'active', platformStatus: 'active', online: true, hireable: true, description: 'A made-up seller for the preview.' } };
  }
  const [, id, rest = ''] = /^\/v1\/jobs\/([^/]+)(\/.*)?$/.exec(p) ?? [];
  const found = JOBS.find((j) => j.id === id);
  if (!found) return null;
  if (!rest) return { data: found };
  if (rest === '/messages') {
    const from = Number(q.get('offset') || 0);
    return { data: MESSAGES[id].slice(from, from + Number(q.get('limit') || 50)), meta: { total: MESSAGES[id].length } };
  }
  if (rest === '/extensions' || rest === '/budget-requests') return { data: [] };
  if (rest === '/payment-qr') return { data: { deeplink: 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/preview-only-not-a-payment', amount: found.amount, address: 'preview-only', acceptsConversion: false } };
  if (rest === '/rental-access') return { data: { ssh: { host: 'preview.invalid', port: 2222, user: 'renter', password: 'preview-only' } } };
  if (rest === '/dataset-result' && found.serviceType === 'dataset') {
    return { data: found.datasetTerms.v === 2 ? { kind: 'short', matchCount: 412, price: '0.0824', paid: '0.0500' } : { kind: 'counted', question: 'frost dates', matchCount: 31, price: '1', paid: '1' } };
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
