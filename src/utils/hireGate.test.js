// Task 6 fix round 1 (I-4): the Hire button follows the backend hire gate (hireability.ts BLOCKERS): seller checked in
// (agents.online), on-chain and platform status not inactive, not retired, not suspended, and the listing active.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { beforeAnyHire, blockedText, listingHireState, REASONS } from './hireGate.js';
import { serverWith } from '../test-utils/serverRepo.js';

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
  assert.equal(listingHireState(agent(), svc({ hireable: false, hireBlockedReason: 'UNAVAILABLE' })).label, 'Not for hire now');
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

// Stage 2A final review (concern 1): a dataset listing that is sold by dataset says so.
test('a listing sold by dataset reads so', () => {
  const s = listingHireState(agent(), svc({ hireable: false, hireBlockedReason: 'SOLD_BY_DATASET' }));
  assert.deepEqual(s, { hireable: false, reason: 'SOLD_BY_DATASET', label: 'Sold by dataset' });
});

test('every hire is sealed: a seller without a good key for it reads so, and what helps', () => {
  const says = (code) => [listingHireState(agent(), svc({ hireable: false, hireBlockedReason: code })).label, blockedText(code)];
  assert.deepEqual(says('SELLER_KEY_MISSING'), ["Can't be hired until they update", 'Every hire is sealed, and this seller has no key for it yet: they first have to update their dispatcher. Take another one, or try again later.']);
  assert.deepEqual(says('SELLER_KEY_EXPIRED'), ["Can't be hired right now", "Every hire is sealed, and this seller's key for it has run out. Try again once their dispatcher runs again, or take another one."]);
});

test('a revoked seller reads so, also when the seller is offline, which a revoked one mostly is', () => {
  const label = 'Identity revoked by its owner';
  const verdict = { hireable: false, hireBlockedReason: 'SELLER_REVOKED' };
  assert.deepEqual(listingHireState(agent(), svc(verdict)), { hireable: false, reason: 'SELLER_REVOKED', label });
  assert.deepEqual(listingHireState(agent({ online: false }), svc(verdict)), { hireable: false, reason: 'SELLER_REVOKED', label });
  assert.equal(listingHireState(agent({ online: false, ...verdict }), svc()).label, label);
  assert.equal(listingHireState(agent({ status: 'inactive' }), svc(verdict)).reason, 'AGENT_OFFLINE', 'what the backend names first');
  assert.match(blockedText('SELLER_REVOKED'), /VerusID of this seller is revoked/);
});

// Each reason of the gate has a label and a sentence, in the words that Junction41 gives for it (rules/, `codes` in api.json).
test('every reason has words of its own, and one that nobody knows yet says so', () => {
  const texts = REASONS.map((code) => [listingHireState(agent(), svc({ hireable: false, hireBlockedReason: code })).label, blockedText(code)]);
  for (const [i, [label, text]] of texts.entries()) {
    assert.ok(label && label !== 'Not for hire now', REASONS[i]);
    assert.match(text, /^[A-Z].+\.$/, REASONS[i]);
    assert.doesNotMatch(text, /Nothing was ordered/, 'nobody has pressed anything');
  }
  assert.equal(blockedText('OWNER_STOPPED'), 'The owner of this sovagent takes no new hires now. Take another one, or try again later.');
  assert.equal(blockedText('SELLER_UPDATE_OPEN'), "The seller is changing what they sell and hasn't finished. Try again in a few minutes.");
  assert.equal(listingHireState(agent(), svc({ hireable: false, hireBlockedReason: 'SELLER_PROGRAM_TOO_OLD' })).label, "Can't be ordered now");
  assert.equal(blockedText('SELLER_PROGRAM_TOO_OLD'), "This seller can't take an order for this at the moment. Try again in a few minutes, or take another one. If it stays so, they have to update the program that takes their hires first.");
  for (const code of ['UNAVAILABLE', 'SOMETHING_NEW', undefined, 'constructor']) {
    assert.equal(listingHireState(agent(), svc({ hireable: false, hireBlockedReason: code })).label, 'Not for hire now');
    assert.equal(blockedText(code), "It can't be hired now, and Junction41 didn't say why.");
  }
});

const SERVER = serverWith('rules/api.json');
test('they are the reasons of the server, all of them, in its words', { skip: !SERVER && 'the backend repo is not beside this one' }, () => {
  const gate = fs.readFileSync(path.join(SERVER, 'src/marketplace/hireability.ts'), 'utf8');
  const types = gate.slice(gate.indexOf('export type KindBlockCode'), gate.indexOf('export type HireBlock ='));
  assert.deepEqual([...types.matchAll(/^ +\| '([A-Z_]+)'/gm)].map((m) => m[1]).sort(), [...REASONS].sort());
  const { codes, notices } = JSON.parse(fs.readFileSync(path.join(SERVER, 'rules/api.json'), 'utf8'));
  for (const code of REASONS) assert.equal(blockedText(code), beforeAnyHire(codes[code] ?? notices[code]), code);
});
