// Test-only: what GET /v1/me/guests?as=owner says of a sovagent that somebody runs for its owner. Nothing of a hire but numbers, dates and ids.
import { onChain, OFFER } from './orders.js';
import { testId } from './payCodes.js';

export const OWNER = testId('the owner');
export const HOST = testId('the host');
export const HOSTED = testId('the hosted one');
export const HOSTED_BUYER = testId('a buyer of the hosted one');
const { value: LISTING, termsHash } = onChain({ ...OFFER, terms: { refundPercent: 50 } });
export const HOSTED_LISTING = LISTING;
const NAME = 'haikus.agentplatform@';

/** The text that both sign, as the server writes it (backend: src/guest-form/form.ts). */
export const guestText = ({ host = HOST, owner = OWNER, name = NAME, listing = termsHash } = {}) => ['J41-GUEST', 'v:1', 'Net:verustest', `Host:${host}`, `Owner:${owner}`, `Name:${name}`,
  `Key:${testId('a key', 60)}`, `Listing:${listing}`, `Nonce:${'0e'.repeat(32)}`, 'Ts:1798300000', 'The host runs this sovagent and can read every hire. Buyers pay the owner, and only the owner can take it back.'].join('|');

const DAY = '2099-01-05T10:00:00.000Z';
const row = (more) => ({
  id: 'g1', state: 'live', host: HOST, hostName: 'harbor.agentplatform@', owner: OWNER, ownerName: 'mia@', name: NAME, key: testId('a key', 60), sovagent: HOSTED,
  text: guestText(), listing: LISTING, hostSignature: 'AhostSig=', ownerSignature: 'AownerSig=', endedBy: null,
  createdAt: '2026-12-20T10:00:00.000Z', agreedAt: '2026-12-20T11:00:00.000Z', endedAt: null, openUntil: null, onChain: 'ok', waits: [], stoppedAt: null,
  hires: { open: 2, done: 7, paid: '41.5', complaints: [], refunds: [] }, warnings: { sovagent: null, host: null }, ...more,
});
export const live = (more) => row(more);
export const asked = (more) => row({ state: 'asked', sovagent: null, ownerSignature: null, agreedAt: null, onChain: null, openUntil: DAY, hires: { open: 0, done: 0, paid: '0', complaints: [], refunds: [] }, ...more });
export const complaint = (more) => ({ jobId: 'j-bad', raisedBy: 'buyer', jobHash: 'a1'.repeat(32), amount: '10', currency: 'VRSCTEST', signedSteps: false, sealed: false, answerBy: DAY, ...more });
export const refund = (more) => ({ jobId: 'j-back', why: 'judged', amount: '2.5', to: HOSTED_BUYER, legId: null, by: null, paidWith: ['cd'.repeat(32)], ...more });
