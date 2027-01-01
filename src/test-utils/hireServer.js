// Test-only: as much of Junction41's server as the worker of the hires asks. Each question is kept, so that a test can search all of them.
import { Buffer } from 'node:buffer';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { idOf, keyLink, signInLink, signLink } from './phone.js';
import { FEE_R } from './payCodes.js';
import { person as signer, sellerKit } from './hireSeller.js';
import { verusLib } from './hireTab.js';
import { saleRoutes } from './saleRoutes.js';
import { doStep, isDone, stepRefused, stepRoutes, stepsOf } from './hireSteps.js';

const refusal = (status, code) => ({ status, body: { error: { code, message: `the server's words for ${code}` } } });

const RAIL = '/v1/jobs/sealed-consent';
const PART = 8 * 1024 * 1024;
const PAGE = 100;

/**
 * `person`: who is signed in; `known`: who has signed in at this browser before; `now`: the clock, in ms. Give `fetch` to the worker. `listings`: { [service id]: a seller of hireSeller.js }.
 * `buyer.keys`: what the chain says of the person, once their phone signed something.
 * `change['POST /v1/…']` answers in place of a route, or changes something and gives nothing. `invoice`: what Junction41 says that more time costs. `accounts`: { [i-address]: what the account says of itself }. `features`: what it can do. `review`: what it says of one that was signed with a yes, in place of storing it.
 */
export function hireServer({ person, now, listings = {}, known = [] }) {
  const server = {
    known: new Set(known), person, buyer: { keys: null }, listings, bounties: new Map(), asked: [], requests: new Map(), signIns: new Map(), orders: new Map(), hires: new Map(), change: {}, about: {}, invoice: {}, accounts: {}, features: ['account-sovguard.v1'],
    /** The wallet's answer to the request `requestId`, or a word about one that didn't count. */
    answer(requestId, sealed) { server.requests.get(requestId).sealed = sealed; },
    /** The phone of `person` approves the last sign-in. `sealed`: the wallet's key, if it gives one. */
    signsIn(person, sealed) { Object.assign([...server.signIns.values()].at(-1), { person, sealed }); },
    /** The phone of `name`, whose i-address is idOf(name), approves the request `id`, or the last one. */
    async phoneSigns(name, id = [...server.orders.keys()].at(-1)) {
      const [order, kit] = [server.orders.get(id), await sellerKit()];
      const by = signer(name, kit);
      if (by.id === server.person) server.buyer.keys ??= by.keys;
      Object.assign(order, { status: 'signed', signature: by.phone(order.text), ...(!order.jobId && { ref: kit.jobRef(order.text) }) });
    },
    async fetch(url, { method = 'GET', body, headers: sent, credentials, isQuiet } = {}) {
      const headers = Object.fromEntries(Object.entries(sent ?? {}).map(([name, value]) => [name.toLowerCase(), value])); // as every server reads them
      const path = String(url);
      server.asked.push({ method, path, body: body ?? null, headers: sent ?? {}, credentials, isQuiet });
      const route = `${method} ${path}`;
      const own = Object.entries(server.change).find(([start]) => route.startsWith(start))?.[1];
      const isJson = typeof body === 'string';
      const { status = 200, body: answer, bytes } = (own && await own(isJson ? JSON.parse(body) : body, path)) ?? await files(route, body, headers) ?? await handle(route, isJson ? JSON.parse(body) : undefined, headers ?? {});
      return bytes ? new Response(bytes, { status }) : new Response(JSON.stringify(answer), { status });
    },
  };
  let made = 0;

  async function handle(route, body, headers) {
    if (route === 'GET /auth/session') return { body: { data: server.person ? { authenticated: true, verusId: server.person, identityName: 'a person' } : { authenticated: false } } };
    if (route === 'GET /v1/version') return { body: { version: '1', features: server.features } };
    const signIn = signIns(route, body);
    if (signIn) return signIn;
    if (!server.person) return refusal(401, 'UNAUTHORIZED');
    if (route === 'POST /v1/me/hire-key') {
      const requestId = idOf(`request ${made += 1}`);
      const expiresAt = now() + 30 * 60_000;
      const deeplink = keyLink({ requestId, person: server.person, address: body.encryptToAddressHex, number: body.number });
      server.requests.set(requestId, { person: server.person, address: body.encryptToAddressHex, number: body.number, expiresAt, deeplink });
      return { body: { challengeId: requestId, deeplink, qrDataUrl: 'data:', expiresAt, expectedSigner: server.person, derivationNumber: body.number, isTestnet: true } }; // without `data` around it
    }
    const [, method, challengeId] = route.match(/^(GET|DELETE) \/v1\/me\/hire-key\/(\w+)$/) ?? [];
    if (challengeId) {
      const request = server.requests.get(challengeId);
      const isThere = request && request.person === server.person && request.expiresAt > now();
      if (method === 'DELETE') server.requests.delete(challengeId);
      if (!isThere || method === 'DELETE') return { body: { data: { challengeId, status: 'gone' } } };
      const { sealed, lastError, phoneAnswered } = request;
      return { body: { data: { challengeId, status: sealed ? 'answered' : 'pending', expiresAt: request.expiresAt, ...(sealed && { sealed }), ...(lastError && { lastError }), ...(phoneAnswered && !sealed && { phoneAnswered }) } } };
    }
    const account = /^GET \/v1\/accounts\/(\w+)$/.exec(route)?.[1];
    if (account) return server.accounts[account] ? { body: { data: server.accounts[account] } } : refusal(404, 'NOT_FOUND');
    const reviewOf = /^GET \/v1\/reviews\/job\/(\w+)$/.exec(route)?.[1];
    if (reviewOf) { const { review } = [...server.hires.values()].find((hire) => hire.ref === reviewOf); return review ? { body: { data: review } } : refusal(404, 'NOT_FOUND'); }
    return await bountyRoutes(route, headers) ?? await orders(route, body, headers) ?? await saleRoutes(server, { route, body, refusal, mine, viewOf }) ?? hires(route, body) ?? listing(route) ?? refusal(404, 'NOT_FOUND');
  }

  /** The sign-in: its code, how it stands, and "Continue as". */
  function signIns(route, body) {
    if (/^(GET|POST) \/auth\/consent\/challenge/.test(route)) {
      if (body && server.known.size === 0) return refusal(409, 'BROWSER_NOT_KNOWN');
      const [challengeId, expiresAt] = [idOf(`sign-in ${made += 1}`), now() + 5 * 60_000];
      const asked = body && { address: body.encryptToAddressHex, number: body.number };
      const deeplink = signInLink({ requestId: challengeId, ...asked });
      server.signIns.set(challengeId, { ...asked, challengeId, expiresAt, deeplink, knownHere: [...server.known] });
      return { body: { data: { challengeId, protocol: 'genreq', deeplink, challengeHash: 'a'.repeat(64), qrDataUrl: 'data:image/png;base64,AAAA', isTestnet: true, expiresAt: new Date(expiresAt).toISOString() } } };
    }
    const [, step, id] = route.match(/^\w+ \/auth\/consent\/(status|confirm)\/(\w+)$/) ?? [];
    const one = server.signIns.get(id);
    if (!one) return null;
    const isNewHere = Boolean(one.address) && !one.knownHere.includes(one.person);
    if (step === 'status') return { body: { data: one.expiresAt <= now() ? { status: 'expired' } : one.person ? { status: 'awaiting_confirm', verusId: one.person, identityName: 'a person', ...(isNewHere && { isNewHere }) } : { status: 'pending' } } };
    if (!one.person) return refusal(409, 'NOT_READY');
    server.person = one.person;
    server.known.add(one.person);
    if (one.sealed && !isNewHere) server.requests.set(id, { ...one, expiresAt: one.expiresAt + 60_000 });
    return { body: { data: { success: true, verusId: one.person, identityName: 'a person' } } };
  }

  /** What everybody can read of a seller. */
  function listing(route) {
    const [, kind, id] = route.match(/^GET \/v1\/(services|identity|keys\/bindings)\/(\w+)(?:\/(?:order|keys))?$/) ?? [];
    if (!kind) return null;
    const asRead = (keys) => keys && { cachedAt: new Date(now()).toISOString(), ...keys }; // by Junction41's clock, not by the page's
    if (kind === 'identity' && id === server.person) return { body: { data: asRead(server.buyer.keys) } };
    const seller = kind === 'services' ? server.listings[id] : Object.values(server.listings).find((s) => s.id === id || s.owner?.id === id);
    if (!seller) return null;
    if (kind === 'services') return { body: { data: seller.order() } };
    if (kind === 'identity') return { body: { data: asRead((seller.id === id ? seller : seller.owner).keys) } };
    const binding = seller.binding();
    return binding ? { body: { data: binding } } : refusal(404, 'KEY_BINDING_NOT_FOUND');
  }

  /** Who the two are, as the phone's lines say it. `server.about` changes it. */
  const aboutOf = ({ name, owner, kind }) => ({
    sellerName: `${name}@`, buyerName: idOf('a buyer') === server.person ? 'a buyer@' : null, warning: null, kind,
    runBy: owner ? { host: idOf('harbor'), hostName: 'harbor@', owner: owner.id, ownerName: `${owner.name}@`, says: 'harbor@ runs this sovagent.', warning: null, ownerWarning: null } : null, ...server.about,
  });

  /** What is kept of the listing on the day of the order, with the two sums where the order allows helpers. */
  async function termsOf(seller, line) {
    const [kit, { form, termsHash: sha256, value: text }] = [await sellerKit(), seller.listing()];
    return { form, sha256, text, helpers: form === 'offer' && line.includes('|Helpers:yes|') ? kit.helperLimits(kit.readOffer(text).offer) : null };
  }

  /** A bounty: as its poster reads it, who of the applicants can be awarded, and closing it. */
  async function bountyRoutes(route, headers) {
    const [, method, id, query] = route.match(/^(GET|DELETE) \/v1\/bounties\/(\w+)(?:\/orders\?applicantIds=(\w+))?$/) ?? [];
    const bounty = server.bounties.get(id);
    if (!bounty) return null;
    const { applications } = bounty;
    if (method === 'DELETE') { bounty.status = applications.some((one) => one.selected) ? 'awarded' : 'cancelled'; return { body: { data: { id, status: bounty.status } } }; }
    if (!query) return { body: { data: structuredClone(bounty) } };
    if (!headers['x-j41-reads']?.split(' ').includes('job-4')) return refusal(410, 'FORM_OVER');
    const { service_id: service, applicant_verus_id: applicant } = applications.find((one) => one.id === query);
    const order = server.listings[service].order();
    const why = server.unfit?.(query) ?? (order.reads.includes('job-4') ? null : 'FORM_NOT_READ');
    return { body: { data: { line: bounty.line, winners: why ? [] : [{ applicantId: query, applicant, serviceId: service, order }], refused: why ? [{ applicantId: query, applicant, code: why, message: `the server's words for ${why}` }] : [] } } };
  }
  /** One more winner. What the server says of it. */
  function awardTo({ bountyId, applicantId }, hire) {
    const bounty = server.bounties.get(bountyId);
    bounty.applications.find((one) => one.id === applicantId).selected = true;
    if (bounty.applications.filter((one) => one.selected).length >= bounty.max_claimants) bounty.status = 'awarded';
    return { bountyId, status: bounty.status, jobsCreated: [hire.id] };
  }

  /** The order of a sealed hire by phone, also the one of a bounty's winner. */
  async function orders(route, body, headers) {
    const isAward = body?.action === 'award';
    if (route === `POST ${RAIL}/challenge` && isAward && !headers['x-j41-reads']?.split(' ').includes('job-4')) return refusal(410, 'FORM_OVER');
    if (route === `POST ${RAIL}/challenge` && (isAward || body.action === 'order')) {
      const [id, text, seller] = [idOf(`order ${made += 1}`), body.line, Object.values(server.listings).find((s) => body.line.includes(`|To:${s.id}|`))];
      if (Number(text.match(/\|Ts:(\d+)/)[1]) > now() / 1000 + 300) return refusal(400, 'INVALID_TIMESTAMP');
      const terms = await termsOf(seller, text);
      if (text.includes('|Helpers:yes|') && !(terms.helpers && ['helpers-1', 'job-4'].every((word) => seller.reads.includes(word)))) return refusal(400, 'HELPERS_NOT_OFFERED');
      const { action, ...parts } = body;
      const about = aboutOf(seller);
      const lines = (await sellerKit()).phoneLinesOfOrder(text, 'verustest', about);
      const deeplink = signLink({ requestId: id, person: server.person, texts: [text], lines });
      const expiresAt = now() + 585_000;
      server.orders.set(id, { person: server.person, action, body: parts, text, status: 'pending', expiresAt, seller, terms });
      return { body: { data: { challengeId: id, deeplink, expiresAt: new Date(expiresAt).toISOString(), action, timestamp: Math.floor(now() / 1000), message: text, lines, about } } };
    }
    if (route === `POST ${RAIL}/challenge` && body.jobId) return askStep(body);
    const [, step, id] = route.match(/^(?:GET|POST) \/v1\/jobs\/sealed-consent\/(status|confirm)\/(\w+)$/) ?? [];
    if (!step) return null;
    const order = server.orders.get(id);
    if (order?.person !== server.person) return refusal(404, 'NOT_FOUND');
    const { action, jobId, code } = order;
    if (['pending', 'signed'].includes(order.status) && order.expiresAt <= now()) order.status = 'expired';
    if (step === 'status') return { body: { data: { status: order.status === 'signed' ? 'awaiting_confirm' : order.status, action, ...(jobId && { jobId }), ...(code && { code }), ...(order.phoneAnswered && order.status === 'pending' && { phoneAnswered: true }), ...(order.answerRefused && ['pending', 'expired'].includes(order.status) && { answerRefused: order.answerRefused }), ...(order.status === 'completed' && reviewed(order)) } } };
    if (order.status === 'completed') return { body: { data: { action, jobId, updated: false, ...reviewed(order) } } };
    if (order.status === 'expired') return refusal(400, 'EXPIRED');
    if (order.status !== 'signed') return refusal(409, order.status === 'pending' ? 'NOT_READY' : 'CHALLENGE_USED');
    if (order.jobId) {
      const wrong = await proofRefused(server.hires.get(jobId), order, body);
      if (wrong) return refusal(400, wrong);
      await doStep(server.hires.get(jobId), order);
      order.status = 'completed';
      return { body: { data: { action, jobId, updated: true, ...reviewed(order), result: { data: {} } } } };
    }
    const hire = newHire(order);
    Object.assign(order, { status: 'completed', jobId: hire.id });
    if (action === 'award') return { body: { data: { action, jobId: hire.id, updated: true, result: { data: awardTo(order.body, hire) } } } };
    return { body: { data: { action, jobId: hire.id, updated: true, result: { data: { id: hire.id, jobHash: hire.ref, status: hire.status } } } } };
  }

  /** The proof of a complaint about data comes with the confirmation. The code why it isn't taken, or null. What it shows stays in `hire.shown`. */
  async function proofRefused(hire, { action, text }, { proof } = {}) {
    if (!proof) return action === 'dispute' && hire.sale?.deliveryNumber > 1 ? 'SALE_PROOF_NEEDED' : null;
    if (action !== 'dispute' || !hire.sale) return 'VALIDATION_ERROR';
    const kit = await sellerKit();
    const lib = await verusLib();
    try {
      hire.shown = kit.checkSaleProof(proof, { line: hire.body.line, deliver: hire.delivered.text, isNeeded: true, fits: (sealTo, saleKey) => kit.keyFitsAddress(lib, kit.fromHex(sealTo), kit.fromHex(saleKey)) }, { ref: hire.ref, buyerSigKey: hire.body.buyerSigKey, sellerSigKey: hire.accept.sellerSigKey });
    } catch (e) { return e.code; }
    hire.proof = { ...proof, text };
    return null;
  }

  /** Stores the review that was signed with a yes, whenever it is asked about it. `server.review`: what it says in place of that. */
  function reviewed({ jobId, body: { review } }) {
    const hire = server.hires.get(jobId);
    if (!review) return {};
    if (!server.review) hire.review ??= { rating: review.rating, message: review.message ?? '', buyerVerusId: hire.buyer };
    return { review: server.review ?? { state: 'recorded' } };
  }

  /** A later step of a hire by phone. */
  async function askStep({ action, jobId, ...body }) {
    const hire = mine(jobId);
    if (!hire) return refusal(404, 'NOT_FOUND');
    const refused = stepRefused(hire, { action, ...body });
    if (refused) return refusal(409, refused);
    if (isDone(hire, { action })) return { body: { data: { no: 1 } } };
    const [id, about] = [idOf(`step ${made += 1}`), aboutOf(hire.seller)];
    const kit = await sellerKit();
    const review = body.review && { rating: body.review.rating, words: body.review.message ?? '', isPublic: hire.view.payment?.kind !== 'shielded' };
    const lines = kit.phoneLinesOfStep(body.text, hire.body.line, 'verustest', about, review);
    const deeplink = signLink({ requestId: id, person: server.person, texts: [body.text, ...(review ? [kit.reviewOfStep(body.text, hire.body.line, review)] : [])], lines });
    const expiresAt = now() + 585_000;
    server.orders.set(id, { person: server.person, action, jobId, body, text: body.text, status: 'pending', expiresAt });
    return { body: { data: { challengeId: id, deeplink, expiresAt: new Date(expiresAt).toISOString(), action, message: body.text, lines, about, jobId } } };
  }

  function newHire({ body, ref, signature, seller, terms, person }) {
    const hire = {
      id: `job-${server.hires.size + 1}`, ref, body, signature, seller, terms, buyer: person, log: [], stored: new Map(), uploads: new Map(), said: [], view: {}, times: {},
      get status() { return hire.is; },
      set status(is) { hire.is = is; hire.times[is] = new Date(now()).toISOString(); },
      paid() { hire.isPaid = true; hire.status = 'in_progress'; },
      /** One entry of the log: `{ frame }` or `{ event }`. Gives where it stands. */
      add(by, what) {
        const no = hire.log.length + 1;
        hire.log.push({ no, by, at: new Date(now()).toISOString(), ...what });
        return { no };
      },
    };
    stepsOf(hire, now);
    hire.status = 'requested';
    if (seller.serviceType === 'dataset') hire.sale = { stage: 'hired', deliveryNumber: 1, answerBy: new Date(now() + 24 * 3_600_000).toISOString() };
    server.hires.set(hire.id, hire);
    return hire;
  }

  /** GET /v1/jobs/:id. `hire.view` lies about it. */
  function viewOf(hire) {
    const { line, packet, wrap, buyerJobKey, buyerSigKey } = hire.body;
    const field = (name) => line.match(new RegExp(`\\|${name}:([^|]*)`))[1];
    const [amount, currency] = field('Amt').split(' ');
    const { payment, ...more } = hire.view;
    return structuredClone({
      id: hire.id, jobHash: hire.ref, buyerVerusId: hire.buyer, sellerVerusId: hire.seller.id, amount: Number(amount), currency, serviceType: hire.seller.serviceType, status: hire.status, signedSteps: true,
      deadline: field('Deadline') === '-' ? null : new Date(Number(field('Deadline')) * 1000).toISOString(),
      terms: hire.terms, hire: { text: line, signature: hire.signature, form: 'signdata' }, signatures: { completion: hire.yes ?? null }, timestamps: { created: hire.times.requested, requested: hire.times.requested, accepted: hire.times.accepted ?? null, delivered: hire.status === 'delivered' ? hire.times.delivered : null },
      ...(hire.sale && { sale: { kind: null, sale: null, sealTo: null, edition: null, editionSha256: null, buy: null, rows: null, bytes: null, price: null, hire: null, ...hire.sale } }),
      // A rented computer runs until its time to complain is over.
      ...(hire.seller.serviceType === 'gpu-rental' && hire.status === 'delivered' && { reviewWindowExpiresAt: new Date(Date.parse(hire.times.delivered) + 24 * 3_600_000).toISOString() }),
      payment: { address: hire.accept ? field('PayTo') : null, feeAmount: Number(field('Fee').split(' ')[0]), platformFeeAddress: FEE_R, verified: Boolean(hire.isPaid), status: hire.isPaid ? 'confirmed' : null, ...payment },
      sealed: { v: 2, sovguard: { toBuyer: null, toSeller: null }, last: hire.log.length, order: { packet, wrap, buyerJobKey, buyerSigKey }, accept: hire.accept ?? null, delivery: hire.delivered ?? null }, ...more,
    });
  }

  const mine = (id) => { const hire = server.hires.get(id); return hire && [hire.buyer, hire.seller.id].includes(server.person) ? hire : null; };

  /** The hire that is there: its view, its messages and sending the work back. */
  function hires(route, body) {
    const [, method, id, rest = ''] = route.match(/^(GET|POST) \/v1\/jobs\/(job-\d+)(\/[^?]*)?(?:\?.*)?$/) ?? [];
    if (!method) return null;
    const hire = mine(id);
    if (!hire) return refusal(404, 'NOT_FOUND');
    const step = stepRoutes(hire, method, rest, new URL(route.split(' ')[1], 'http://x').searchParams, { body, refusal, invoice: server.invoice });
    if (step) return step;
    if (`${method} ${rest}` === 'GET ') return { body: { data: viewOf(hire) } };
    if (`${method} ${rest}` === 'GET /frames') {
      const after = Number(new URL(route.split(' ')[1], 'http://x').searchParams.get('after') ?? 0);
      const data = hire.log.filter((e) => e.no > after).slice(0, PAGE);
      const next = data.at(-1)?.no ?? after;
      return { body: { data: structuredClone(data), meta: { next, more: data.length > 0 && next < hire.log.length, last: hire.log.length } } };
    }
    if (`${method} ${rest}` === 'POST /frames') {
      if (!hire.accept) return refusal(409, 'ACCEPT_PENDING');
      const [device, seq, kind] = placeOf(body.frame);
      if (hire.status === 'paused' && kind === 'chat') return refusal(409, 'SESSION_PAUSED');
      const there = hire.log.find((e) => e.by === server.person && e.frame && String(placeOf(e.frame).slice(0, 2)) === String([device, seq]));
      if (there) return there.frame === body.frame ? { body: { data: { no: there.no } } } : refusal(409, 'FRAME_NUMBER_TAKEN');
      return { status: 201, body: { data: hire.add(server.person, { frame: body.frame }) } };
    }
    if (`${method} ${rest}` === 'POST /compute-edge/attach') return hire.relay ? { body: { ...hire.relay } } : refusal(409, 'COMPUTE_EDGE_NOT_OPEN'); // without `data` around it
    if (`${method} ${rest}` === 'POST /end-session') return hire.status === 'in_progress' ? { body: { data: { jobId: hire.id, status: 'end_session_requested' } } } : refusal(400, 'INVALID_STATUS');
    if (`${method} ${rest}` === 'POST /reject-delivery') {
      if (hire.status !== 'delivered') return refusal(400, 'INVALID_STATUS');
      hire.status = 'in_progress';
      hire.add(server.person, { event: 'delivery_rejected' });
      return { body: { data: { status: hire.status } } };
    }
    return null;
  }

  /** The files of a hire, in parts. */
  async function files(route, body, headers) {
    const [, method, id, stored, no] = route.match(/^(GET|POST|PUT) \/v1\/jobs\/(job-\d+)\/sealed-files(?:\/([0-9a-f]{32}))?(?:\/parts\/(\d+))?$/) ?? [];
    const hire = method && server.person && mine(id);
    if (!hire) return null;
    if (method === 'POST') {
      const about = JSON.parse(body);
      if (hire.status === 'accepted') return refusal(409, 'HIRE_NOT_PAID');
      if (!hire.uploads.has(about.stored)) hire.uploads.set(about.stored, { ...about, parts: new Map() });
      return { status: 201, body: { data: view(hire, about.stored) } };
    }
    if (method === 'PUT') {
      const [one, bytes] = [hire.uploads.get(stored), new Uint8Array(await new Response(body).arrayBuffer())];
      if (bytesToHex(sha256(bytes)) !== headers['x-part-sha256']) return refusal(400, 'PART_HASH');
      one.parts.set(Number(no), bytes);
      if (one.parts.size === Math.ceil(one.bytes / PART)) {
        const all = Buffer.concat([...one.parts].sort(([a], [b]) => a - b).map(([, part]) => part));
        if (all.length !== one.bytes || bytesToHex(sha256(all)) !== one.sha256) return refusal(409, 'FILE_HASH');
        hire.stored.set(stored, new Uint8Array(all));
      }
      return { status: 201, body: { data: view(hire, stored) } };
    }
    if (!stored) return { body: { data: [...hire.stored.keys()].map((name) => ({ stored: name, complete: true })) } };
    return hire.stored.has(stored) ? { bytes: hire.stored.get(stored) } : refusal(404, 'FILE_NOT_FOUND');
  }
  function view(hire, stored) {
    const { bytes, sha256: hash, parts } = hire.uploads.get(stored);
    return { stored, bytes, sha256: hash, by: server.person, complete: hire.stored.has(stored), partBytes: PART, parts: Math.ceil(bytes / PART), have: [...parts.keys()] };
  }
  /** `person` posted this, and the sellers of these listings applied: `{ [application id]: service id }`. */
  server.posts = async ({ id = 'b1', title = 'A tide table', description = 'For one year.', amount = 5, winners = 1, applicants }) => {
    const [kit, nonce] = [await sellerKit(), 'ab'.repeat(32)];
    const line = kit.buildBountyV1({ from: server.person, nonce, titleHash: kit.wordsHash(nonce, title), wordsHash: kit.wordsHash(nonce, description), amount, currency: 'VRSCTEST', winners, endsAt: null, ts: Math.floor(now() / 1000) });
    const applications = Object.entries(applicants).map(([one, service]) => ({ id: one, applicant_verus_id: listings[service].id, service_id: service, message: null, selected: false, created_at: new Date(now()).toISOString() }));
    const bounty = { id, title, description, amount, currency: 'VRSCTEST', status: 'open', poster_verus_id: server.person, max_claimants: winners, line, applications, created_at: new Date(now()).toISOString() };
    server.bounties.set(id, bounty);
    return bounty;
  };
  return server;
}

/** Device, number and kind of a message, as everybody at Junction41 can read them. */
function placeOf(frame) {
  const { device, seq, kind } = JSON.parse(frame).h;
  return [device, seq, kind];
}

/** Web Locks for Node, which has none before version 24. */
export function tinyLocks() {
  const queues = new Map();
  return {
    request(name, work) {
      const mine = (queues.get(name) ?? Promise.resolve()).then(work);
      queues.set(name, mine.catch(() => {}));
      return mine;
    },
  };
}
