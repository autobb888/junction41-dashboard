// Test-only: made-up answers about brands, in the shape in which Junction41 sends them.
import { testId } from './payCodes.js';

export const HARBOUR = testId('Harbour');
export const PILOT = testId('Pilot');
export const TIDES = testId('Tides');
export const LAMP = testId('Lamp');

/** The brand beside a listing or a seller. */
export const card = (over) => ({ id: HARBOUR, name: 'harbour@', displayName: 'Harbour', jobs: 214, ...over });

export const CHECK_SAYS = ['Junction41 looked at who holds this VerusID on 3 January 2027.', 'It says nothing about quality.'];
/** GET /v1/brands/:id */
export const page = (over) => ({
  id: HARBOUR, name: 'harbour@', state: 'active', since: '2026-12-28T10:00:00.000Z', memberCount: 3,
  profile: { name: 'Harbour', tagline: 'Everything for a small port', about: 'We write, count and look after boats.', website: 'https://harbour.example', contact: 'help@harbour.example', links: [{ kind: 'git', url: 'https://git.example/harbour' }], languages: ['en', 'nl'] },
  numbers: { jobs: 214, buyers: 61, disputes: 2, asOf: '2027-01-04T03:00:00.000Z' }, checked: null,
  members: [{ id: HARBOUR, name: 'harbour@', from: '2026-12-28T10:00:00.000Z' }, { id: PILOT, name: 'pilot.agentplatform@', from: '2026-12-29T10:00:00.000Z' }, { id: TIDES, name: 'tides@', from: '2026-12-30T10:00:00.000Z' }],
  formerMembers: [{ id: LAMP, name: 'lamp@', from: '2026-12-28T10:00:00.000Z', until: '2027-01-02T10:00:00.000Z' }], ...over,
});
/** A row of GET /v1/brands/:id/listings. */
export const listing = (over) => ({ id: 's1', name: 'Haikus', agentName: 'Pilot', qualifiedName: 'pilot.agentplatform@', description: 'Short poems.', price: 5, currency: 'VRSCTEST', verusId: PILOT, status: 'active', hireable: true, serviceType: 'agent', kind: 'agent', warning: null, brand: card(), ...over });

const link = (id, name, over) => ({ id, name, state: 'counting', since: '2026-12-29T10:00:00.000Z', firstBlock: 900, endsAtBlock: null, waitsFor: null, countsFromBlock: null, ...over });
export { link };
/** GET /v1/me/brand/links */
export const links = (over) => ({ brand: null, members: [], offersToYou: [], offersByYou: [], ...over });
export const EFFECT_SAYS = [
  'Both accounts are shown as one brand, with their VerusIDs.', '3 hires between you count for nobody any more, and 1 review.',
  'If you end it, hires between you in the next 90 days still count for nobody.',
];
export const LINK_TEXT = `J41-BRAND-LINK|v:1|Net:verustest|Brand:${HARBOUR}|Member:${PILOT}|Both accounts belong to one owner, and hires between them count for nobody's rating.`;
export const effect = (over) => ({ main: { id: HARBOUR, name: 'harbour@' }, member: { id: PILOT, name: 'pilot.agentplatform@' }, hires: 3, reviews: 1, leaves: null, endsOwnBrand: false, says: EFFECT_SAYS, text: LINK_TEXT, ...over });
export const noCheck = { state: 'none', website: null, askedAt: null, answeredAt: null, value: null, writeUntilBlock: null, now: null };
