// Test-only: made-up answers about brands, in the shape in which Junction41 sends them.
import { testId } from './payCodes.js';

export const HARBOUR = testId('Harbour');
export const PILOT = testId('Pilot');
export const TIDES = testId('Tides');
export const LAMP = testId('Lamp');

/** The brand beside a listing or a seller. */
export const card = (over) => ({ id: HARBOUR, name: 'harbour@', displayName: 'Harbour', jobs: 214, ...over });

export const CHECK_SAYS = ['Junction41 looked at this brand on 2027-01-03. Whoever holds this VerusID was signed in with it.', 'Its page was named "Port" then.', 'The website https://harbour.example named this VerusID as its own.', 'It says nothing about quality.'];
/** GET /v1/brands/:id. The main account isn't among its members. */
export const page = (over) => ({
  id: HARBOUR, name: 'harbour@', state: 'active', since: '2026-12-28T10:00:00.000Z', memberCount: 2,
  profile: { name: 'Harbour', tagline: 'Everything for a small port', about: 'We write, count and look after boats.', website: 'https://harbour.example', contact: 'help@harbour.example', links: [{ kind: 'git', url: 'https://git.example/harbour' }], languages: ['en', 'nl'] },
  numbers: { jobs: 214, buyers: 61, disputes: 2, bought: 9, asOf: '2027-01-04T03:00:00.000Z' }, checked: null,
  main: { numbers: { jobs: 200, buyers: 55, disputes: 1, bought: 0 }, publicRating: null },
  members: [
    { id: PILOT, name: 'pilot.agentplatform@', from: '2026-12-29T10:00:00.000Z', warning: null, numbers: { jobs: 14, buyers: 1, disputes: 1, bought: 9 }, publicRating: { average: 4.5, reviewCount: 6 } },
    { id: TIDES, name: 'tides@', from: '2026-12-30T10:00:00.000Z', warning: null, numbers: null, publicRating: null },
  ],
  formerMembers: [{ id: LAMP, name: 'lamp@', from: '2026-12-28T10:00:00.000Z', until: '2027-01-02T10:00:00.000Z' }], ...over,
});
/** GET /v1/accounts/:id */
export const account = (over) => ({ id: HARBOUR, name: 'harbour@', page: page().profile, sells: null, sovguard: null, ...over });
/** A row of GET /v1/brands/:id/listings. */
export const listing = (over) => ({ id: 's1', name: 'Haikus', agentName: 'Pilot', qualifiedName: 'pilot.agentplatform@', description: 'Short poems.', price: 5, currency: 'VRSCTEST', verusId: PILOT, status: 'active', hireable: true, serviceType: 'agent', kind: 'agent', warning: null, brand: card(), ...over });

const link = (id, name, over) => ({ id, name, state: 'counting', since: '2026-12-29T10:00:00.000Z', firstBlock: 900, endsAtBlock: null, waitsFor: null, countsFromBlock: null, ...over });
export { link };
/** GET /v1/me/brand/links */
export const links = (over) => ({ brand: null, members: [], offersToYou: [], offersByYou: [], ...over });
export const EFFECT_SAYS = [
  'pilot.agentplatform@ belongs to your brand from then on, and everybody can see it.', 'Both of you say that these accounts belong to one owner.',
  'The page of the brand shows how many hires each of its accounts sold and bought, and its stars. What was paid privately isn\'t among those bought.',
  'This many of your hires stop counting: 3 (2 sold, 1 bought), and with them 1 good review that you got and 0 that you gave. What was bad in them goes on counting. Leaving later brings none of them back.',
  'Your brand and pilot.agentplatform@ can hire each other afterwards, but those hires count for nobody: they take no review and make no warning. That goes on for 90 days after one of them has left.',
  'The link counts once 30 blocks have come after it, about half an hour. The stars change at the next daily count.',
];
export const LINK_TEXT = `J41-BRAND-LINK|v:1|Net:verustest|Brand:${HARBOUR}|Member:${PILOT}|Both accounts belong to one owner, and hires between them count for no rating.`;
export const effect = (over) => ({ main: { id: HARBOUR, name: 'harbour@' }, member: { id: PILOT, name: 'pilot.agentplatform@' }, hires: { sold: 2, bought: 1 }, reviews: { got: 1, gave: 0 }, leaves: null, endsOwnBrand: 0, says: EFFECT_SAYS, text: LINK_TEXT, ...over });
export const noCheck = { state: 'none', website: null, askedAt: null, answeredAt: null, value: null, writeUntilBlock: null, now: null };
