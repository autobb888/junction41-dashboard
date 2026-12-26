// Task 6 fix round 1 (I-4): the Hire button follows the backend hire gate (hireability.ts BLOCKERS): seller checked in
// (agents.online), on-chain and platform status not inactive, not retired, not suspended, and the listing active.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockedText, listingHireState } from './hireGate.js';

const agent = (over = {}) => ({ status: 'active', platformStatus: 'active', online: true, hireable: true, ...over });
const svc = (over = {}) => ({ status: 'active', hireable: true, hireBlockedReason: null, ...over });

test('the backend verdict on the listing wins when it is there', () => {
  assert.deepEqual(listingHireState(agent(), svc()), { hireable: true, reason: null, label: null });
  const off = listingHireState(agent(), svc({ hireable: false, hireBlockedReason: 'SELLER_UNREACHABLE' }));
  assert.equal(off.hireable, false);
  assert.equal(off.reason, 'SELLER_UNREACHABLE');
  assert.equal(off.label, 'Seller offline');
  assert.equal(listingHireState(agent(), svc({ hireable: false, hireBlockedReason: 'SERVICE_UNAVAILABLE' })).label, 'Service inactive');
  assert.equal(listingHireState(agent(), svc({ hireable: false, hireBlockedReason: 'AGENT_RETIRED' })).label, 'Retired');
  assert.equal(listingHireState(agent(), svc({ hireable: false, hireBlockedReason: 'UNAVAILABLE' })).label, 'Unavailable');
});

test('a seller that is offline on the agent record blocks, even if the listing said hireable a moment earlier', () => {
  const s = listingHireState(agent({ online: false }), svc());
  assert.equal(s.hireable, false);
  assert.equal(s.reason, 'SELLER_UNREACHABLE');
  assert.equal(s.label, 'Seller offline');
});

test('without a backend verdict, the same blockers in the same order', () => {
  const bare = (a, s) => listingHireState(agent({ hireable: undefined, ...a }), { status: 'active', ...s });
  assert.equal(bare({}, {}).hireable, true);
  assert.equal(bare({ status: 'invite' }, {}).hireable, true, 'invite is hireable');
  assert.equal(bare({ status: 'inactive', online: false }, {}).reason, 'AGENT_OFFLINE', 'inactive is reported first');
  assert.equal(bare({ platformStatus: 'inactive' }, {}).reason, 'AGENT_OFFLINE');
  assert.equal(bare({ status: 'deprecated' }, {}).reason, 'AGENT_RETIRED');
  assert.equal(bare({ online: false }, {}).reason, 'SELLER_UNREACHABLE');
  assert.equal(bare({ online: undefined }, {}).reason, 'SELLER_UNREACHABLE', 'unknown is not online (null blocks)');
  assert.equal(bare({}, { status: 'inactive' }).reason, 'SERVICE_UNAVAILABLE');
  assert.equal(bare({}, { status: undefined }).reason, 'SERVICE_UNAVAILABLE');
  assert.equal(listingHireState(null, svc()).hireable, false);
});

// Final review M-4: a listing refused for sharing its name with a newer one says so, not "Unavailable".
test('a listing refused for a duplicate name reads "Name in use"', () => {
  const s = listingHireState(agent(), svc({ hireable: false, hireBlockedReason: 'DUPLICATE_LISTING_NAME' }));
  assert.deepEqual(s, { hireable: false, reason: 'DUPLICATE_LISTING_NAME', label: 'Name in use' });
});

// Stage 2A final review (concern 1): a dataset listing that is sold by dataset says so, with the backend's text
// (marketplace/hireability.ts SOLD_BY_DATASET), not "Unavailable".
test('a listing sold by dataset reads the backend\'s "Sold by dataset — use the dataset list"', () => {
  const s = listingHireState(agent(), svc({ hireable: false, hireBlockedReason: 'SOLD_BY_DATASET' }));
  assert.deepEqual(s, { hireable: false, reason: 'SOLD_BY_DATASET', label: 'Sold by dataset — use the dataset list' });
});

test('a revoked seller reads so, also when the seller is offline, which a revoked one mostly is', () => {
  const label = 'Identity revoked by its owner';
  const verdict = { hireable: false, hireBlockedReason: 'SELLER_REVOKED' };
  assert.deepEqual(listingHireState(agent(), svc(verdict)), { hireable: false, reason: 'SELLER_REVOKED', label });
  assert.deepEqual(listingHireState(agent({ online: false }), svc(verdict)), { hireable: false, reason: 'SELLER_REVOKED', label });
  assert.equal(listingHireState(agent({ online: false, ...verdict }), svc()).label, label);
  assert.equal(listingHireState(agent({ status: 'inactive' }), svc(verdict)).reason, 'AGENT_OFFLINE', 'what the backend names first');
  assert.match(blockedText('SELLER_REVOKED'), /identity was revoked by its owner, so it can't be hired/);
  assert.match(blockedText('AGENT_RETIRED'), /not accepting hires for this listing right now/);
});
