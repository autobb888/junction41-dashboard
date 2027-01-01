// A sealed hire that is there, at its buyer's: the seller's answer, what may be paid, the messages, the files and the work. All of it is made anew
// from the person's key and from what Junction41 has, and nothing counts because Junction41 says so (sdk/browser-hire/hire.ts holds it against
// what was signed). What goes out to the page is what the person reads, and never a key.
import { failure, fetchBody, fetchWithin, jsonBody, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';
import { createAccess } from './access.js';
import { codeOf } from './codes.js';
import { fetchFile, sendFile } from './files.js';
import { readKeys } from './keysOf.js';
import { createSales } from './sale.js';
import { keyNumberOf, openBuyerHire, orderKindOf } from './sdk/browser-hire/index.ts';
import { isPaid } from './sdk/hires/view.ts';
import { jobRef } from './sdk/sealed-hire/format/lines.ts';
import { createSteps } from './steps.js';

const KEYS_COUNT_MS = 60_000;
const inPath = encodeURIComponent;

/** What the seller reads when the person ends the session early. A person reads it too, on both sides. */
const END_NOW = 'Please end the session now, and deliver what you have.';

/**
 * `me()`, `derives(number)`, `library()`, `locks` and `now` as in order.js. How a hire stands is one of
 *   { is: 'locked', number, isOther, byProgram }   this browser can't open it: it has no key of that month, or (`isOther`) the hire was made with
 *                                                  another one. `byProgram`: the order wasn't signed on a phone, so no wallet has its key
 *   { is: 'open', … }                              see `shown`
 */
export function createHires({ network, me, derives, library, locks, now }) {
  const seconds = () => Math.floor(now() / 1000);
  const of = (jobId, rest = '') => `/v1/jobs/${inPath(jobId)}${rest}`;

  /** By their number: the hires that this worker has open, with everything that was read of them. */
  const known = new Map();
  /** One thing at a time in one hire. */
  const queues = new Map();
  function alone(jobId, work) {
    const mine = (queues.get(jobId) ?? Promise.resolve()).then(work);
    queues.set(jobId, mine.catch(() => {}));
    return mine;
  }

  const keysRead = new Map();
  async function keysOf(who) {
    const had = keysRead.get(who);
    if (had?.at > now() - KEYS_COUNT_MS) return had.keys;
    const keys = await readKeys(who);
    keysRead.set(who, { keys, at: now() });
    return keys;
  }

  async function jobOf(jobId, person) {
    const job = await fetchWithin(of(jobId), { ms: PRESS_LIMIT_MS }).catch((e) => { throw e.status === 404 ? failure('NOT_YOURS') : e; });
    if (job?.id !== jobId || job.buyerVerusId !== person) throw failure('NOT_YOURS');
    return job;
  }
  const numbers = new Map(); // it never changes: it is the month in which the order was signed
  /** The number of the key that this hire was made with. */
  async function numberOf(jobId) {
    if (!numbers.has(jobId)) numbers.set(jobId, keyNumberOf(await jobOf(jobId, (await me()).person)));
    return numbers.get(jobId);
  }

  /** Opens it with one of the keys of its month, or says why that can't be. */
  async function begin(job, store) {
    const number = keyNumberOf(job);
    const made = await store.get(`made/${job.id}`); // it was ordered in this browser
    if (made && made.ref !== jobRef(job.hire.text)) throw failure('HIRE_VIEW_DIFFERS', { field: 'the order' });
    const locked = { is: 'locked', number, isOther: false, byProgram: job.hire.form !== 'signdata' };
    const all = await derives(number).catch((e) => { if (e.code === 'NO_KEY') return null; throw e; });
    if (!all) return { locked };
    await library();
    for (const derive of all) {
      try {
        const hire = await openBuyerHire({ network, derive, keyNumber: number, job, kind: orderKindOf(job.serviceType), store: store.notes(job.jobHash), lock: (name, work) => locks.request(name, work), now: seconds });
        return { hire, items: [], read: 0 };
      } catch (e) {
        if (e.code !== 'HIRE_OTHER_KEY') throw e;
      }
    }
    return { locked: { ...locked, isOther: true } };
  }

  /** Reads what is new, and sends what still waits here. Gives why that stopped, or null. */
  async function catchUp(at, jobId, keys) {
    const readNew = async () => {
      for (let isMore = true; isMore;) {
        const { data, meta } = await fetchBody(`${of(jobId, '/frames')}?after=${at.read}`, { ms: PRESS_LIMIT_MS });
        at.items.push(...await at.hire.take(data, keys));
        at.read = data.at(-1)?.no ?? at.read;
        isMore = data.length > 0 && meta?.more === true;
      }
    };
    await readNew();
    if ((await at.hire.waiting()).length === 0) return null;
    const { code } = await send(at, jobId);
    await readNew();
    return code;
  }
  async function send(at, jobId) {
    const { code, refused } = await at.hire.flush((frame) => fetchWithin(of(jobId, '/frames'), { method: 'POST', ...jsonBody({ frame }), ms: PRESS_LIMIT_MS }));
    return { code: code && codeOf(code), refused: refused.length };
  }

  /** The hire as it is now, for one who holds its queue. */
  async function fresh(jobId) {
    const { person, store } = await me();
    const job = await jobOf(jobId, person);
    const at = known.get(jobId) ?? await begin(job, store);
    if (at.locked) return { ...at, job };
    known.set(jobId, at);
    const own = await keysOf(person).catch(() => null); // only their own earlier steps are held against it
    const keys = [...await Promise.all([at.hire.facts.to, at.hire.owner].filter(Boolean).map(keysOf)), own];
    const seller = await at.hire.look(job, keys);
    const isTaken = seller === 'taken';
    const isSale = at.hire.kind === 'data';
    const due = isTaken && !isSale && job.status === 'accepted' ? await at.hire.toPay(job, keys).catch((e) => { if (e.code === 'HIRE_PAID') return null; throw e; }) : null;
    const unsentWhy = isTaken && !job.textsRemovedAt ? await catchUp(at, jobId, keys) : null;
    // Of data and skills the seller's list is among the messages, and nothing is paid before it was held against the order.
    return { at, job, keys, seller, due, unsentWhy, ...(isSale && isTaken && await sales.dueOf({ at, job, keys })) };
  }
  const sales = createSales({ me, of });
  /** One that the person can work with. */
  function taken(is) {
    if (is.locked) throw failure('HIRE_OTHER_KEY');
    if (is.seller !== 'taken') throw failure('ACCEPT_PENDING');
    return is;
  }
  const opened = async (jobId) => taken(await fresh(jobId));

  // ── What the page gets ─────────────────────────────────────────────────────

  /** `place` says to openFile which one it is. The key stays here. */
  const filesOf = (item) => (item?.files ?? []).map(({ name, type, size }, i) => ({ name, type, size, place: { no: item.no, i } }));
  /** The words of a delivery that are none for a person: how to get into the computer (access.js), or the list of the sealed parts (sale.js). */
  const NO_WORDS = { computer: { text: '', isAccess: true }, data: { text: '', isData: true } };
  const wordsOf = (hire, { kind, isMine, text }) => (kind === 'delivery' && !isMine && NO_WORDS[hire.kind]) || { text };
  function shownItem(hire, item) {
    const { type, no, at, code } = item;
    if (type === 'unread') return { type, no, at, code };
    const { by, isMine } = item;
    if (type === 'step') return { type, no, at, by, isMine, event: item.event, code };
    return { type, no, at, by, isMine, kind: item.kind, ...wordsOf(hire, item), files: filesOf(item), missing: item.missing, code };
  }

  /** The work that counts now, or why none does. */
  function deliveryOf({ hire, items }, job, keys) {
    if (!job.sealed.delivery) return null;
    try {
      const { no, signedAt, text, files } = hire.delivery(job, keys);
      return { no, signedAt, ...(NO_WORDS[hire.kind] ?? { text }), files: files.length ? filesOf(items.find((m) => m.files === files)) : [] };
    } catch (e) {
      if (!/^DELIVERY_/.test(e.code)) throw e;
      return e.code === 'DELIVERY_AGAIN' && job.status !== 'delivered' ? null : { code: e.code };
    }
  }

  /**
   *   seller     waiting | taken: their answer is there, signed by them and for just this order
   *   agreed     { payTo, amount, fee, currency } of the order's line, once the seller has taken it and Junction41 says the same (toPay of the SDK while
   *              the hire waits for the money). Null: pay nothing. The page writes its payment codes from this alone
   *   items      what was said and done behind `after`, by its number; `last`: up to there it was read
   *   order      its words. Null once Junction41 has removed them, and for data and skills:
   *   sale       of those it is { datasetId, kind, edition, buy, where, q, limit, rows, bytes, lines, fault }; `lines` say all of it in words. `fault`: { code } why it must not be paid
   *   unsent     { count, code }: what this browser couldn't send yet, and why
   *   delivery   the work that the seller signed for, or { code }: why it doesn't count
   */
  async function shown({ jobId, after = 0 }) {
    const is = await fresh(jobId);
    if (is.locked) return is.locked;
    const { at, job, keys, seller, due, fault, unsentWhy } = is;
    const { hire, items } = at;
    const isTaken = seller === 'taken';
    const isSale = hire.kind === 'data';
    const { payTo, amount, fee, currency } = hire.facts;
    return {
      is: 'open', seller, order: isSale ? null : hire.order, owner: hire.owner, status: job.status,
      agreed: isTaken ? due ?? (isSale && !isPaid(job) ? null : { payTo, amount, fee, currency }) : null,
      ...(isSale && { sale: await sales.shown(at, jobId, fault) }),
      items: items.filter(({ no }) => no > after).map((item) => shownItem(hire, item)), last: at.read,
      unsent: { count: isTaken ? (await hire.waiting()).length : 0, code: unsentWhy },
      delivery: isTaken ? deliveryOf(at, job, keys) : null,
      isLostThere: isTaken && hire.isLostThere,
    };
  }

  // ── What the person does ───────────────────────────────────────────────────

  /** Seals a message and sends it. `code`: why it still waits here; it goes later, by itself. */
  const say = ({ jobId, text }) => alone(jobId, async () => {
    const { at } = await opened(jobId);
    await at.hire.say({ kind: 'chat', text });
    return send(at, jobId);
  });

  const putFile = ({ jobId, file }, tell) => alone(jobId, async () => {
    const { at } = await opened(jobId);
    const entry = await sendFile({ hire: at.hire, files: of(jobId, '/sealed-files'), file, tell });
    await at.hire.listFiles([entry]);
    return send(at, jobId);
  });

  /** One that was opened before, as it was read then. */
  const openedAt = async (jobId) => known.get(jobId) ?? (await alone(jobId, () => opened(jobId))).at;
  const access = createAccess({ of, openedAt });

  async function openFile({ jobId, place }) {
    const at = await openedAt(jobId);
    const entry = at.items.find(({ no }) => no === place.no)?.files?.[place.i];
    if (!entry) throw failure('FILE_NOT_FOUND');
    return { name: entry.name, blob: await fetchFile({ hire: at.hire, files: of(jobId, '/sealed-files'), entry }) };
  }

  const openSale = ({ jobId }, tell) => sales.open(jobId, (work) => alone(jobId, async () => work(await opened(jobId))), tell);

  /** Sends the work back, with the reason. If that failed half way, the same words aren't said twice. */
  const sendBack = ({ jobId, text }) => alone(jobId, async () => {
    const { at, job, keys } = await opened(jobId);
    if (at.hire.kind === 'computer' || at.hire.kind === 'model') throw failure('SEND_BACK_RENTED'); // Junction41 would say so too, but only after the seller has the words
    if (!at.hire.can('send_back', job)) throw failure('HIRE_NOT_NOW');
    const { hash } = at.hire.delivery(job, keys);
    const isSaid = at.items.some((m) => m.isMine && m.kind === 'rejection_reason' && m.about.delivery === hash && m.text === text);
    if (!isSaid) await at.hire.say({ kind: 'rejection_reason', text, about: { delivery: hash } });
    const { code } = await send(at, jobId);
    if (code) throw failure(code);
    await fetchWithin(of(jobId, '/reject-delivery'), { method: 'POST', ...jsonBody({}), ms: PRESS_LIMIT_MS });
    await at.hire.sentBack(hash);
    return {};
  });

  /** Asks to end the session early. The seller's program reads it in the hire itself: not every one hears what Junction41 tells it. Once in a round of the work. */
  const end = ({ jobId }) => alone(jobId, async () => {
    const { at, job } = await opened(jobId);
    if (!at.hire.can('end', job)) throw failure('HIRE_NOT_NOW');
    const round = at.items.slice(at.items.findLastIndex((m) => m.isMine && m.kind === 'rejection_reason') + 1);
    if (!round.some((m) => m.isMine && m.kind === 'end_reason')) await at.hire.say({ kind: 'end_reason', text: END_NOW });
    const { code } = await send(at, jobId);
    if (code) throw failure(code);
    await fetchWithin(of(jobId, '/end-session'), { method: 'POST', ...jsonBody({}), ms: PRESS_LIMIT_MS });
    return {};
  });

  const steps = createSteps({ network, me, locks, now, of, alone, fresh, taken, send });

  return { look: (which) => alone(which.jobId, () => shown(which)), numberOf, say, putFile, openFile, access, openSale, sold: sales.sold, sendBack, end, steps };
}
