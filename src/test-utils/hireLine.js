// Test-only: a sealed hire whose signed line says something of helpers, as GET /v1/jobs/:id gives it.
import { loadModule } from './loadModule.js';
import { OFFER, onChain } from './orders.js';
import { idOf } from './phone.js';

const { buildHireLine } = await loadModule('hireTexts/sealed-hire/format/lines.ts');
const HASH = 'a1'.repeat(32);
/** `{ helpers: true }`: the buyer allows them. */
export const hireLine = (more) => buildHireLine({
  from: idOf('a buyer'), to: idOf('a seller'), service: 'haikus', form: 'offer', termsHash: HASH, hireNonce: HASH, descCommit: HASH, packetHash: HASH, buyerSigKeyHash: HASH, buyerJobKeyId: HASH, wrapHash: HASH,
  amount: '5', fee: '0.25', currency: 'VRSCTEST', payment: 'prepay', payTo: idOf('a seller'), sovguardToBuyer: null, sovguardToSeller: null, deadline: null, ts: 1798459200, ...more,
});

/** What the job says of it. `sums`: the two of the listing on that day, or null: it said none. */
export function saysHelpers({ helpers, sums = { perHire: '3', perDay: '10' } }) {
  const { value, termsHash } = onChain({ ...OFFER, agent: { ...OFFER.agent, ...(sums && { helpers: sums }) } });
  return { terms: { form: 'offer', sha256: termsHash, text: value, helpers: helpers ? sums : null }, hire: { text: hireLine({ helpers, termsHash }), signature: 's', form: 'signdata' } };
}
