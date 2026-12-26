// Whether a listing's Hire button works (task 6 fix round 1, I-4). The backend refuses a hire it cannot serve
// (marketplace/hireability.ts BLOCKERS, enforced by POST /v1/jobs and the consent rail): SELLER_UNREACHABLE unless the
// seller's dispatcher has checked in (agents.online), AGENT_OFFLINE / AGENT_RETIRED on the status axes, SELLER_SUSPENDED,
// SERVICE_UNAVAILABLE unless the listing is active. GET /v1/services/agent/:id returns that verdict per listing
// (`hireable`, `hireBlockedReason`), so the page uses it; the agent record's `online` is read too, because the two are
// fetched separately and a seller that dropped off in between must not look hireable.
import { isListingHireable } from './salesMode.js';

const LABELS = {
  SELLER_UNREACHABLE: 'Seller offline',
  AGENT_OFFLINE: 'Seller offline',
  AGENT_RETIRED: 'Retired',
  SELLER_REVOKED: 'Identity revoked by its owner',
  SERVICE_UNAVAILABLE: 'Service inactive',
  DUPLICATE_LISTING_NAME: 'Name in use', // the seller has a newer listing of this name (J41 hire gate)
  DATASET_NOT_AVAILABLE: 'No dataset for sale', // its catalog is not verified, or lists none
  SOLD_BY_DATASET: 'Sold by dataset — use the dataset list', // the backend's text (marketplace/hireability.ts)
};
const labelFor = (code) => LABELS[code] || 'Unavailable';
/** The same as a sentence. */
export const blockedText = (reason) => (reason === 'SELLER_REVOKED'
  ? "This seller's identity was revoked by its owner, so it can't be hired." : 'The platform is not accepting hires for this listing right now.');
/** The reason a listing cannot be hired is that its seller is not there. */
export const isSellerOffline = (service) => labelFor(service.hireBlockedReason) === LABELS.AGENT_OFFLINE;
const blocked = (reason) => ({ hireable: false, reason, label: labelFor(reason) });

/** The agent axes, in the backend's order: inactive first, then retired, then not checked in. */
function agentBlock(agent) {
  const chain = String(agent.status || '').trim().toLowerCase();
  const platform = String(agent.platformStatus || agent.platform_status || 'active').trim().toLowerCase();
  if (chain === 'inactive' || platform === 'inactive') return 'AGENT_OFFLINE';
  if (chain === 'deprecated') return 'AGENT_RETIRED';
  if (!isListingHireable(agent)) return 'SELLER_UNREACHABLE';
  return null;
}

/** { hireable, reason, label } for one listing of one seller. `label` is null when hireable. */
export function listingHireState(agent, service) {
  if (!agent || !service) return blocked('UNAVAILABLE');
  const agentReason = agentBlock(agent);
  // A revoked seller is mostly offline too. The backend names the revocation first.
  const isRevoked = [service, agent].some((row) => row.hireBlockedReason === 'SELLER_REVOKED');
  if (agentReason) return blocked(isRevoked && agentReason === 'SELLER_UNREACHABLE' ? 'SELLER_REVOKED' : agentReason);
  if (service.hireable === false) return blocked(service.hireBlockedReason || 'UNAVAILABLE');
  if (agent.hireable === false) return blocked(agent.hireBlockedReason || 'UNAVAILABLE');
  if (service.hireable !== true && String(service.status || '').trim().toLowerCase() !== 'active') {
    return blocked('SERVICE_UNAVAILABLE');
  }
  return { hireable: true, reason: null, label: null };
}
