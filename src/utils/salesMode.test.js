import { test } from 'node:test';
import assert from 'node:assert/strict';
import { salesModeLabel, isInviteSalesMode, isListingHireable, sellerPicks, SELLER_PICKS } from './salesMode.js';

test('salesModeLabel: invite is Invite-only, not private', () => {
  assert.equal(salesModeLabel('invite'), 'Invite-only');
  assert.equal(salesModeLabel('active'), 'Open');
  assert.equal(salesModeLabel('inactive'), 'Inactive');
  assert.doesNotMatch(salesModeLabel('invite'), /private/i);
});

test('invite listings are hireable; inactive either axis is not', () => {
  assert.equal(isInviteSalesMode('invite'), true);
  assert.equal(isListingHireable({ status: 'invite', platformStatus: 'active', online: true }), true);
  assert.equal(isListingHireable({ status: 'active', platformStatus: 'active', online: true }), true);
  assert.equal(isListingHireable({ status: 'invite', platformStatus: 'inactive', online: true }), false);
  assert.equal(isListingHireable({ status: 'inactive', platformStatus: 'active', online: true }), false);
  assert.equal(isListingHireable({ status: 'active', platformStatus: 'active', online: false }), false);
  assert.equal(isListingHireable({ status: 'active', platformStatus: 'active' }), false);
});

test('the seller picks who can order: a listing says it, the newest answer first', () => {
  assert.equal(sellerPicks({ sellerPicks: true }), true);
  assert.equal(sellerPicks(undefined, { sellerPicks: true }), true, 'it could not be read by itself');
  assert.equal(sellerPicks({ id: 's1' }, { sellerPicks: true }), false, 'open again since the page was loaded');
  assert.equal(sellerPicks({ sellerPicks: 'yes' }), false);
  assert.equal(sellerPicks(undefined, undefined), false);
  assert.equal(SELLER_PICKS, "The seller picks who can order this. If they haven't picked you yet, your order waits for their yes, and you aren't asked to pay before it.");
});
