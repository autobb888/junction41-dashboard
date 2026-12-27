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

// The award in the form of before: one text for all winners. It names their i-addresses in order, byte for byte as the backend's
// generateBountyAwardMessage does.
export function buildBountyAwardMessage(bountyId, applicantVerusIds, timestamp) {
  return `J41-BOUNTY-AWARD|Bounty:${bountyId}|Applicants:${[...applicantVerusIds].sort().join(',')}|Ts:${timestamp}|I award this bounty to the listed applicants.`;
}

// J41 1.2b minor: a failed listing fetch must read as a failure, never as "you have no listing".
export const LISTINGS_LOAD_ERROR = "Couldn't load listings";

/**
 * The applicant's own applicable listings, for the picker: { listings, error }. A network error,
 * a non-2xx answer or a body without a data array is { listings: null, error: LISTINGS_LOAD_ERROR }.
 */
export async function loadApplicableListings(fetchFn) {
  try {
    const res = await fetchFn('/v1/me/services');
    if (!res || !res.ok) return { listings: null, error: LISTINGS_LOAD_ERROR };
    const body = await res.json();
    if (!body || !Array.isArray(body.data)) return { listings: null, error: LISTINGS_LOAD_ERROR };
    return { listings: applicableListings(body.data), error: null };
  } catch {
    return { listings: null, error: LISTINGS_LOAD_ERROR };
  }
}

// POST /v1/bounties/:id/apply body: the listing applied with, the optional note, the signature.
export function bountyApplyBody({ serviceId, message, signature, timestamp }) {
  return { serviceId, message: message || undefined, signature: String(signature || '').trim(), timestamp };
}
