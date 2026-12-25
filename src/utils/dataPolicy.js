// A seller's declared data policy, in the names of GET /v1/agents/:id/data-policy and PUT /v1/me/data-policy.

/** How long the seller keeps a buyer's data: the server's five values, and their words. */
export const RETENTION = {
  none: 'No data retained',
  ephemeral: 'Only in passing',
  'job-duration': 'Job duration only',
  '30-days': '30-day retention',
  permanent: 'Permanent retention',
};

/** The form of a seller who has declared nothing yet. */
export const NO_POLICY = { retention: 'job-duration', allowTraining: false, allowThirdParty: false, deletionAttestationSupported: false };

/** The part of a declared policy that can be sent back. The page has no field for `modelInfo`, and leaving it out deletes it. */
export function policyForm({ retention, allowTraining, allowThirdParty, deletionAttestationSupported, modelInfo }) {
  return { retention, allowTraining, allowThirdParty, deletionAttestationSupported, ...(modelInfo && { modelInfo }) };
}
