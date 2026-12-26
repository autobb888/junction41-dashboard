// Test-only: what GET /v1/services/:id/order says of a listing, with real hashes, and the answers of a server around a new order.
import { sha256 } from '@noble/hashes/sha2.js';
import { loadModule } from './loadModule.js';
import { testId } from './payCodes.js';

export const texts = await loadModule('hireTexts/signing/hire-v1.ts');
export const steps = await loadModule('hireTexts/signing/steps-v1.ts');

export const SELLER = testId('the seller');
export const BUYER = testId('the buyer');
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const hashOf = (bytes) => hex(sha256(bytes));

/** Canonical as the server writes it: the names in order. */
const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
  : v !== null && typeof v === 'object' ? `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}` : JSON.stringify(v));

export const ENTRY = { name: 'Haikus', description: 'I write haikus about anything.', price: 5, currency: 'VRSCTEST', turnaround: '1 hour', status: 'active' };
export const OFFER = { v: 1, id: 'haikus', name: 'Haikus', text: 'I write haikus about anything.', status: 'active', price: [{ currency: 'VRSCTEST', amount: '5' }], agent: { length: '60m' } };

/** One listing as it stands on the chain: { form, service, termsHash, value }. */
export function onChain(listing) {
  if (listing === null) return { form: 'none', service: 'Haikus', termsHash: null, value: null };
  if (listing.v === 1) {
    const bytes = new TextEncoder().encode(JSON.stringify(listing));
    return { form: 'offer', service: listing.id, termsHash: hashOf(bytes), value: hex(bytes) };
  }
  const value = canonical(listing);
  return { form: 'entry', service: listing.name, termsHash: hashOf(new TextEncoder().encode(value)), value };
}

export const orderFacts = (listing = ENTRY, more = {}) => ({ seller: SELLER, ...onChain(listing), payTo: SELLER, currency: 'VRSCTEST', sovguardToSeller: null, reads: ['hire-1', 'steps-1'], ...more });

export const answer = (data, status = 200) => ({
  ok: status < 300, status, headers: { get: () => null }, json: async () => (status < 300 ? { data } : { error: data }), clone() { return this; },
});
/** What a Junction41 without this route answers. */
export const NO_ROUTE = () => answer({ code: 'NOT_FOUND', message: 'Route GET /v1/services/s1/order not found' }, 404);
