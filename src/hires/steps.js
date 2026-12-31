// What comes after the order in a sealed hire that is open at its buyer's: more time, a higher price, the work accepted, a complaint and its answer. What
// Junction41 says of any of it is held against what the seller wrote and signed (sdk/browser-hire/hire.ts), and what costs something or ends the hire is
// signed on the phone (phone.js).
import { failure, fetchBody, fetchWithin, jsonBody, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';
import { codeOf } from './codes.js';
import { createPhone } from './phone.js';
import { checkStepRequest, orderKindOf, stepWithoutKey } from './sdk/browser-hire/index.ts';
import { canStep } from './sdk/hires/places.ts';
import { hireAmount } from './sdk/sealed-hire/format/fields.ts';
import { listingTermsHash } from './sdk/sealed-hire/format/listing.ts';
import { hireFee } from './sdk/signing/hire-v1.ts';
import { readMoreV1 } from './sdk/signing/steps-v1.ts';

/** In these states of a hire somebody can ask for more or pay for it, and in these a complaint is open. */
const MORE = ['in_progress', 'paused', 'rework', 'delivered'];
const COMPLAINT = ['disputed', 'rework'];

/** Whether it was asked as time or as a higher price: one that was agreed to stands among the rows for time. */
function whatOf(row) {
  if (row.kind === 'rework') return 'rework';
  try { return readMoreV1(row.signed.text).what; } catch { return 'time'; }
}

/** What the person asked for and nobody has answered. */
function mineOf({ extensions, budgets }, me) {
  const rows = [...extensions.filter((r) => r.requester === me).map((r) => [r, 'time']), ...budgets.filter((r) => r.requester === 'buyer').map((r) => [r, 'budget'])];
  return rows.filter(([r]) => r.status === 'pending').map(([{ id, amount }, what]) => ({ id, what, amount: hireAmount(amount) }));
}

/** What going on after a pause costs, in the listing whose terms the person signed. Null: this isn't that listing any more. */
function pauseFeeIn(facts, termsHash) {
  try {
    const entry = JSON.parse(facts.value);
    return listingTermsHash(entry) === termsHash ? hireAmount(entry.reactivationFee ?? 0) : null;
  } catch { return null; }
}

/** The steps that go also when nobody can open the hire any more. */
const WITHOUT_KEY = ['complete', 'dispute', 'dispute_withdraw', 'keys_lost'];
/** Data and skills have none of these: there is no work that takes time or that is done again. */
const NOT_OF_A_SALE = ['time', 'rework_accept'];
const DONE = 'done';
/** A review that goes along with the yes to the work, as Junction41 takes it. Its words are for everybody. */
const reviewBody = ({ rating, words }) => ({ rating, ...(words && { message: words, prosePublic: true }) });
/** What became of it. Only Junction41's word that it is stored counts: an answer without one is about a yes that was given before. */
const savedAs = (given) => ({ isSaved: given?.state === 'recorded', ...(given?.code && { code: codeOf(given.code) }) });

/** `me`, `locks` and `now` as in order.js; `of`, `alone`, `fresh`, `taken` and `send` are those of hire.js. */
export function createSteps({ network, me, locks, now, of, alone, fresh, taken, send }) {
  const get = (jobId, rest) => fetchWithin(of(jobId, rest), { ms: PRESS_LIMIT_MS });
  const seconds = () => Math.floor(now() / 1000);
  const phone = createPhone({ locks, now });
  /** One of them waits at a time in a hire. */
  const kept = (jobId) => `step/${jobId}`;
  const saidFor = (jobId) => `said/${jobId}`;
  /** Only a complaint of their own that nobody has answered can be taken back. */
  const isOpenOwn = (job, dispute) => dispute?.action === 'pending' && dispute.raised_by !== job.sellerVerusId;
  const canNow = (job, dispute, step) => canStep(step, job, { dispute, seller: job.sellerVerusId, now: seconds(), kind: orderKindOf(job.serviceType) }) && (step !== 'dispute_withdraw' || isOpenOwn(job, dispute));
  async function disputeOf(jobId) {
    const { dispute, deadline_at: until, deadline_owner: whose } = await fetchBody(of(jobId, '/dispute'), { ms: PRESS_LIMIT_MS }).catch((e) => { if (e.status === 404) return {}; throw e; });
    return dispute ? { ...dispute, deadline_at: until, deadline_owner: whose } : null;
  }
  /** What Junction41 has of it. Nothing of this is believed by itself. `asks` false: without the requests of either side, for a step that is about none. */
  async function listsOf({ id, status }, { asks = true } = {}) {
    const [isMore, isComplaint] = [asks && MORE.includes(status), COMPLAINT.includes(status)];
    const [extensions, budgets, dispute] = await Promise.all([isMore ? get(id, '/extensions') : [], isMore ? get(id, '/budget-requests') : [], isComplaint ? disputeOf(id) : null]);
    return { extensions, budgets, dispute };
  }

  const isSale = (job) => orderKindOf(job.serviceType) === 'data';

  /** What both can still do with it, and what waits for the phone. `words`: those of the step, which nothing that is kept has. */
  async function standsAt(job, dispute, steps, items) {
    const waits = await phone.waiting((await me()).store, kept(job.id));
    return {
      can: Object.fromEntries(steps.map((step) => [step, canNow(job, dispute, step) && !(isSale(job) && NOT_OF_A_SALE.includes(step))])),
      asked: waits && { ...waits.shown, words: items.find((m) => m.isMine && m.commit === waits.commit)?.text ?? null },
    };
  }

  /**
   *   can     which steps can be taken now: { complete, dispute, … }
   *   asked   the step that waits for the phone, as phone.js says, with its `action` and `words`; or null
   *   asks    what the seller asks for: { id, what, amount, fee, currency, tokens, text, code }, in their own words. With a `code` nobody may agree to it
   *   mine    what the person asked for and the seller hasn't answered: { id, what, amount }
   *   answer  the seller's to a complaint: { action, refundPercent, reworkCost, fee, currency, code }, or null
   *   toPay   what both agreed to and isn't paid: { id, what: 'time' | 'budget' | 'rework', payTo, amount, fee, currency, paid: { agent, fee } }, all but
   *           `paid` by the seller's or the person's own words and the order's address. With { id, what, code } in its place it must not be paid
   *   extensions  the list of requests for more time as Junction41 gave it, so that the page doesn't ask for it too; null: in this state of a hire it isn't asked for here
   */
  const look = ({ jobId }) => alone(jobId, async () => {
    const is = await fresh(jobId);
    if (is.locked) {
      const dispute = COMPLAINT.includes(is.job.status) ? await disputeOf(jobId) : null;
      return { ...await standsAt(is.job, dispute, ['complete', 'dispute', 'dispute_withdraw'], []), toPay: [], asks: [], mine: [], answer: null };
    }
    const { at: { hire, items }, job } = taken(is);
    const isAsked = !isSale(job);
    const lists = await listsOf(job, { asks: isAsked });
    const toPay = [];
    for (const row of lists.extensions.filter((r) => r.status === 'approved')) {
      const { id, agentTxid, feeTxid } = row;
      const is = { id, what: whatOf(row) };
      try {
        toPay.push({ ...is, ...await hire.toPayMore(job, id, lists), paid: { agent: Boolean(agentTxid), fee: Boolean(feeTxid) } });
      } catch (e) {
        toPay.push({ ...is, code: codeOf(e.code) });
      }
    }
    const answer = lists.dispute && hire.answer(lists.dispute);
    return {
      ...await standsAt(job, lists.dispute, ['complete', 'dispute', 'dispute_withdraw', 'rework_accept', 'time'], items),
      asks: hire.asks(lists).map((ask) => ({ ...ask, fee: hireFee(ask.amount) })),
      mine: mineOf(lists, job.buyerVerusId),
      answer: answer && { action: answer.action, refundPercent: answer.refundPercent, reworkCost: answer.reworkCost, fee: answer.reworkCost && hireFee(answer.reworkCost), currency: answer.currency, code: answer.code },
      toPay, extensions: isAsked && MORE.includes(job.status) ? lists.extensions : null,
    };
  });

  // ── The steps ──────────────────────────────────────────────────────────────

  /** Whether the phone is needed: `text`. What goes beside it to Junction41: `more`. What the person wrote for it: `commit`. */
  const MAKE = {
    complete: ({ at: { hire }, job, keys }) => hire.complete(job, keys),
    dispute_withdraw({ at: { hire }, job, lists }) {
      if (!canNow(job, lists.dispute, 'dispute_withdraw')) throw failure('HIRE_NOT_NOW');
      return hire.withdrawDispute(job);
    },
    rework_accept: ({ at: { hire }, job, lists }) => hire.acceptRework(job, lists.dispute),
    more_yes: ({ at: { hire }, job, keys, lists }, { askId }) => hire.sayYes(job, askId, lists, keys),
    async dispute(is, { text, withProof }) {
      const { at: { hire }, job, keys, lists } = is;
      if (!canNow(job, lists.dispute, 'dispute')) throw failure('HIRE_NOT_NOW');
      // Whether it can be made and is needed is known before the words go out. It isn't sent and not kept: it is made again once the phone has signed (`at`).
      const proof = withProof ? await hire.saleProof(job, keys) : null;
      hire.dispute(job, { commit: null, dispute: lists.dispute, proof });
      const commit = await words(is, 'dispute_reason', text);
      return { ...hire.dispute(job, { commit, dispute: lists.dispute, proof }), commit };
    },
    async more(is, { text, amount: given }) {
      const { at: { hire }, job } = is;
      if (!canNow(job, null, 'time')) throw failure('HIRE_NOT_NOW');
      const amount = hireAmount(given);
      const { minutes = null } = await get(job.id, `/extension-invoice?amount=${amount}`);
      const commit = await words(is, 'extension_reason', text, { amount, currency: hire.facts.currency });
      return { ...hire.askMore(job, { what: 'time', commit, minutes }), commit };
    },
  };
  /** What Junction41 takes beside the text of a step, and where the step goes in a hire that has no signed ones. */
  const BESIDE = { more_yes: ({ requestId, what }) => ({ requestId, what }) };
  const PLAIN = {
    more_yes: ({ requestId, what }) => [`/${what === 'time' ? 'extensions' : 'budget-request'}/${requestId}/approve`, {}],
    more: ({ amount }) => ['/extensions', { amount: Number(amount) }],
  };

  /**
   * Says the words of a step to the seller, sealed, and gives what names them in the step. They go first, and the phone is asked after that: so they aren't said
   * twice where it didn't come to its end.
   */
  async function words({ at, job }, kind, text, about) {
    const { store } = await me();
    const last = (await store.get(saidFor(job.id)))?.commit;
    const isSaid = at.items.some((m) => m.isMine && m.commit === last && m.kind === kind && m.text === text && m.about?.amount === about?.amount);
    const commit = isSaid ? last : (await at.hire.say({ kind, text, about })).commit;
    await store.put(saidFor(job.id), { commit });
    const { code, refused } = await send(at, job.id);
    if (refused > 0) throw failure('FRAMES_FULL');
    if (code && code !== 'SESSION_PAUSED') throw failure(code); // in a hire that is paused a message has to wait, and no step
    return commit;
  }

  /**
   * Asks the phone for a step. `text`, `amount`: what the person wrote; `askId`: the request that they say yes to; `review`: { rating, words }, which goes along with
   * a yes to the work and is signed with the same scan. `withProof`: with a complaint about data the person shows Junction41 this one sale, so that it is checked.
   */
  const ask = ({ jobId, action, ...wish }) => alone(jobId, async () => {
    const { person, store } = await me();
    const is = await fresh(jobId);
    const { job } = is;
    const { review, withProof } = wish;
    const step = is.locked ? await withoutKey(is, person, action, wish) : await withKey(taken(is), action, wish);
    const done = { is: DONE, action, ...(review && { review: savedAs() }) };
    if (step.text === null) {
      const [where, body] = PLAIN[action](step.more);
      await fetchWithin(of(jobId, where), { method: 'POST', ...jsonBody(body), ms: PRESS_LIMIT_MS });
      await store.drop(saidFor(jobId));
      return done;
    }
    const asked = await phone.ask(store, kept(jobId), {
      body: { action, jobId, text: step.text, ...BESIDE[action]?.(step.more), ...(review && { review: reviewBody(review) }) },
      kind: is.locked ? orderKindOf(job.serviceType) : is.at.hire.kind,
      check: (deeplink, about) => checkStepRequest(deeplink, step.text, job.hire.text, network, about, review && { ...review, isPublic: job.payment?.kind !== 'shielded' }),
      page: { action, ...(review && { review }), ...(withProof && { withProof }) }, rest: { commit: step.commit },
    });
    return asked ? { ...asked, words: step.commit ? wish.text : null } : done;
  });
  async function withKey(is, action, wish) {
    if (!MAKE[action]) throw failure('HIRE_NOT_NOW'); // that the keys are lost is never said by a browser that has them
    return MAKE[action]({ ...is, lists: await listsOf(is.job, { asks: action === 'more_yes' }) }, wish);
  }
  /** Nobody has the key here: so there are no words, and only these steps. */
  async function withoutKey({ job }, person, action, { text, withProof }) {
    if (text || withProof || !WITHOUT_KEY.includes(action)) throw failure('HIRE_OTHER_KEY');
    return stepWithoutKey(action, { job, person, now: seconds(), dispute: COMPLAINT.includes(job.status) ? await disputeOf(job.id) : null });
  }

  /** How the step stands that was asked for. Once the phone has approved it, this does it. */
  async function at({ jobId }) {
    const { store } = await me();
    return phone.at(store, kept(jobId), async ({ page: { action, review } }, made) => { await store.drop(saidFor(jobId)); return { is: DONE, action, ...(review && { review: savedAs(made.review) }) }; }, proofFor(jobId));
  }
  /** What the person said yes to showing goes with the signature of the phone, and Junction41 never has it before. */
  const proofFor = (jobId) => ({ page: { withProof } }) => (withProof ? alone(jobId, async () => {
    const { at: { hire }, job, keys } = taken(await fresh(jobId));
    return { proof: await hire.saleProof(job, keys) };
  }) : null);
  const drop = async ({ jobId }) => phone.drop((await me()).store, kept(jobId));

  /** What is paid to go on after a pause. `billed`: what Junction41 asks for, which has to be the fee of the signed listing. */
  const pauseFee = ({ jobId, billed }) => alone(jobId, async () => {
    const { at: { hire: { facts } }, job } = taken(await fresh(jobId));
    if (job.status !== 'paused') throw failure('HIRE_NOT_NOW');
    const listing = await fetchWithin(`/v1/services/${encodeURIComponent(job.serviceId)}/order`, { ms: PRESS_LIMIT_MS }).catch((e) => { if (e.status >= 400 && e.status < 500 && e.status !== 429) return null; throw e; });
    const amount = pauseFeeIn(listing, facts.termsHash);
    if (amount === null) throw failure('PAUSE_FEE_UNKNOWN');
    if (amount === '0' || amount !== hireAmount(billed)) throw failure('PAUSE_FEE_OTHER');
    return { payTo: facts.payTo, amount, fee: hireFee(amount), currency: facts.currency };
  });

  return { look, ask, at, drop, pauseFee };
}
