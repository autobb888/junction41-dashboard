// For the key test page: does this wallet give the same key when it is asked again? It is asked for exactly the key that a hire of this month has (key.js), and a
// made-up order that was sealed with the first answer is opened with the next one, as a hire is after a new scan. All of it is in the memory of this
// worker: nothing is ordered, and nothing is kept.
import { createKeys } from './key.js';
import { enter } from './keep.js';
import { makeOrder, openBuyerHire, personKeyNumber, personKeyPlace } from './sdk/browser-hire/index.ts';
import { generateSealKeys } from './sdk/crypto/seal-v2/keys.ts';
import { parseHireLine } from './sdk/sealed-hire/format/lines.ts';
import { NATIVE_CURRENCY } from '../utils/currency.js';

const TEXT = 'A made-up order. Nobody gets it.';

/** `me()`, `library()`, `locks` and `now` as in key.js. */
export function createTry({ network, me, library, locks, now }) {
  const seconds = () => Math.floor(now() / 1000);
  let run = null; // from the first request until the page is left: { number, store, keys, isAsked, marks, order, opens }

  function begin() {
    const store = me().then(({ person }) => enter(person, { idb: null, now }));
    const keys = createKeys({ network, me: async () => ({ ...(await me()), store: await store }), library, locks, now });
    return { number: personKeyNumber(seconds()), store, keys, isAsked: false, marks: [], order: null, opens: null };
  }

  /** The job of a made-up order to a made-up seller, as Junction41 would show it. */
  async function order({ keys, number }) {
    const { person } = await me();
    const nobody = personKeyPlace(network, number).derivationId; // an address that no VerusID has
    const { pub } = await generateSealKeys(crypto.getRandomValues(new Uint8Array(32)), { fromIAddr: nobody, toIAddr: nobody, index: 0 });
    const from = { seller: nobody, service: 'A made-up listing', form: 'entry', termsHash: '0'.repeat(64), amount: '1', currency: NATIVE_CURRENCY, payTo: nobody, readsForm: true, readsMore: false, intakeKey: pub, sovguard: 'off', readAt: seconds() };
    const [derive] = await keys.derives(number);
    const { ref, line, body } = await makeOrder({ derive, keyNumber: number, buyer: person, from, text: TEXT, deadline: null, sovguardToBuyer: null, sovguardToSeller: null, now: seconds() });
    const { amount, fee, currency } = parseHireLine(line);
    const { packet, wrap, buyerJobKey, buyerSigKey } = body;
    return {
      id: 'made-up', jobHash: ref, buyerVerusId: person, sellerVerusId: nobody, amount: Number(amount), currency, status: 'requested', deadline: null, hire: { text: line, form: 'signdata' },
      payment: { address: null, feeAmount: Number(fee) }, sealed: { v: 2, sovguard: { toBuyer: null, toSeller: null }, last: 0, order: { packet, wrap, buyerJobKey, buyerSigKey }, accept: null, delivery: null },
    };
  }

  /** Does the last key open it? */
  async function opens({ keys, number, store, order: job, marks }) {
    const [derive] = await keys.derives(number);
    try {
      const hire = await openBuyerHire({ network, derive, keyNumber: number, job, store: (await store).notes(`${job.jobHash}/${marks.length}`), lock: (name, work) => locks.request(name, work), now: seconds });
      return hire.order === TEXT;
    } catch (e) {
      if (e.code === 'HIRE_OTHER_KEY') return false;
      throw e;
    }
  }

  const shown = ({ marks, opens: isOpened }, is) => ({ ...is, marks: [...marks], opens: isOpened });

  /** How it stands, as `look` of key.js. `marks`: of each answer, the short sign that tells one key from another. `opens`: did the last one open the order? */
  async function look() {
    if (!run) return { is: 'none', number: personKeyNumber(seconds()), marks: [], opens: null };
    const is = await run.keys.look(run.number);
    if (is.is === 'here' && run.isAsked) {
      run.isAsked = false;
      run.marks.push((await run.keys.marks(run.number))[0]);
      if (run.order) run.opens = await opens(run); else run.order = await order(run);
    }
    return shown(run, is);
  }

  async function ask() {
    run ??= begin();
    const is = await run.keys.ask(run.number, { isAnother: true });
    run.isAsked = true;
    return shown(run, is);
  }

  return { look, ask };
}
