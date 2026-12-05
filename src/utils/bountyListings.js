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
