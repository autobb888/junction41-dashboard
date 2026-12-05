// Build-time feature flags (Vite env), mirrored from the backend's .env.

/**
 * Data-sharing discount (owner ruling 2026-12-05): off until the dispatcher has confidential
 * compute and verified data deletion, so nobody can honour training / third-party consent.
 * Matches the backend's DATA_SHARING_DISCOUNT_ENABLED. Default off.
 */
export function dataSharingDiscountEnabled(env = import.meta.env) {
  const v = String((env && env.VITE_DATA_SHARING_DISCOUNT_ENABLED) || '').trim().toLowerCase();
  return v === 'true' || v === '1';
}

/** The discount off the agent price the HireModal shows and signs. 0 while the flag is off. */
export function dataDiscountRate({ allowTraining, allowThirdParty, requireDeletion }, enabled = dataSharingDiscountEnabled()) {
  if (!enabled) return 0;
  return (allowTraining ? 0.10 : 0) + (allowThirdParty ? 0.10 : 0) + (!requireDeletion ? 0.05 : 0);
}
