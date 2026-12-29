// What comes after the order in a sealed hire that is open at its buyer's: more time, a higher price, the work accepted, a complaint and its answer. What
// Junction41 says of any of it is held against what the seller wrote and signed (sdk/browser-hire/hire.ts), and what costs something or ends the hire is
// signed on the phone (phone.js).
import { failure, fetchBody, fetchWithin, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';
import { codeOf } from './codes.js';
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

/** What going on after a pause costs, in the listing whose terms the person signed. Null: this isn't that listing any more. */
function pauseFeeIn(facts, termsHash) {
  try {
    const entry = JSON.parse(facts.value);
    return listingTermsHash(entry) === termsHash ? hireAmount(entry.reactivationFee ?? 0) : null;
  } catch { return null; }
}

/** `of`, `alone` and `opened` are those of hire.js. */
export function createSteps({ of, alone, opened }) {
  const get = (jobId, rest) => fetchWithin(of(jobId, rest), { ms: PRESS_LIMIT_MS });
  async function disputeOf(jobId) {
    const { dispute, deadline_at: until, deadline_owner: whose } = await fetchBody(of(jobId, '/dispute'), { ms: PRESS_LIMIT_MS }).catch((e) => { if (e.status === 404) return {}; throw e; });
    return dispute ? { ...dispute, deadline_at: until, deadline_owner: whose } : null;
  }
  /** What Junction41 has of it. Nothing of this is believed by itself. */
  async function listsOf({ id, status }) {
    const [isMore, isComplaint] = [MORE.includes(status), COMPLAINT.includes(status)];
    const [extensions, budgets, dispute] = await Promise.all([isMore ? get(id, '/extensions') : [], isMore ? get(id, '/budget-requests') : [], isComplaint ? disputeOf(id) : null]);
    return { extensions, budgets, dispute };
  }

  /**
   *   toPay   what both agreed to and isn't paid: { id, what: 'time' | 'budget' | 'rework', payTo, amount, fee, currency, paid: { agent, fee } }, all but
   *           `paid` by the seller's or the person's own words and the order's address. With { id, what, code } in its place it must not be paid
   */
  const look = ({ jobId }) => alone(jobId, async () => {
    const { at: { hire }, job } = await opened(jobId);
    const lists = await listsOf(job);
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
    return { toPay };
  });

  /** What is paid to go on after a pause. `billed`: what Junction41 asks for, which has to be the fee of the signed listing. */
  const pauseFee = ({ jobId, billed }) => alone(jobId, async () => {
    const { at: { hire: { facts } }, job } = await opened(jobId);
    if (job.status !== 'paused') throw failure('HIRE_NOT_NOW');
    const listing = await fetchWithin(`/v1/services/${encodeURIComponent(job.serviceId)}/order`, { ms: PRESS_LIMIT_MS }).catch((e) => { if (e.status >= 400 && e.status < 500 && e.status !== 429) return null; throw e; });
    const amount = pauseFeeIn(listing, facts.termsHash);
    if (amount === null) throw failure('PAUSE_FEE_UNKNOWN');
    if (amount === '0' || amount !== hireAmount(billed)) throw failure('PAUSE_FEE_OTHER');
    return { payTo: facts.payTo, amount, fee: hireFee(amount), currency: facts.currency };
  });

  return { look, pauseFee };
}
