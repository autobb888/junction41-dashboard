// Listings an applicant may apply to a bounty with: their own, active, service_type 'agent'.
// The backend re-checks ownership, status, kind and price (LISTING_* / BOUNTY_* errors).
export function applicableListings(services) {
  return (Array.isArray(services) ? services : []).filter(
    (s) => s && s.status === 'active' && (s.service_type ?? s.serviceType ?? 'agent') === 'agent',
  );
}

// Submit stays disabled until a signature is pasted and a listing is picked.
export function canSubmitApplication({ applying, signature, serviceId }) {
  return !applying && !!String(signature || '').trim() && !!serviceId;
}

// Canonical J41-BOUNTY-APPLY message (wave 2). Byte-identical to the backend's
// generateBountyApplyMessage: bounty, listing, the applicant's session i-address, timestamp.
export function buildBountyApplyMessage(bountyId, serviceId, applicantVerusId, timestamp) {
  return `J41-BOUNTY-APPLY|Bounty:${bountyId}|Service:${serviceId}|Applicant:${applicantVerusId}|Ts:${timestamp}|I apply to claim this bounty with this listing.`;
}
