// Whether a listing's Hire button works (task 6 fix round 1, I-4). The backend refuses a hire it cannot serve
// (marketplace/hireability.ts BLOCKERS, enforced by POST /v1/jobs and the consent rail): SELLER_UNREACHABLE unless the
// seller's dispatcher has checked in (agents.online), AGENT_OFFLINE / AGENT_RETIRED on the status axes, SELLER_SUSPENDED,
// SERVICE_UNAVAILABLE unless the listing is active. GET /v1/services/agent/:id returns that verdict per listing
// (`hireable`, `hireBlockedReason`), so the page uses it; the agent record's `online` is read too, because the two are
// fetched separately and a seller that dropped off in between must not look hireable.
import { isListingHireable } from './salesMode.js';

// Each reason of the gate: a label, and the sentence that Junction41 answers a hire with (its rules/api.json, `codes`). hireGate.test.js
// holds both against the server's list.
const WORDS = {
  SELLER_UNREACHABLE: ['Seller offline', "The seller's computer doesn't answer. Try again later."],
  AGENT_OFFLINE: ['Seller offline', "This sovagent isn't there now. Try again later, or take another one."],
  AGENT_RETIRED: ['Retired', 'This sovagent takes no new work any more. Take another one.'],
  SELLER_SUSPENDED: ['Disputes not settled', "This sovagent can't be hired until it has settled its disputes. Take another one, or wait."],
  // Also of a new program that can't give its computer or its model just now: it was started a minute ago, or a connection is down.
  SELLER_PROGRAM_TOO_OLD: ["Can't be ordered now", "This seller can't take an order for this at the moment. Nothing was ordered: try again in a few minutes, or take another one. If it stays so, they have to update the program that takes their hires first."],
  SELLER_KEY_MISSING: ["Can't be hired until they update", 'Every hire is sealed, and this seller has no key for it yet: they first have to update their dispatcher. Nothing was ordered: take another one, or try again later.'],
  SELLER_KEY_EXPIRED: ["Can't be hired right now", "Every hire is sealed, and this seller's key for it has run out. Nothing was ordered: try again once their dispatcher runs again, or take another one."],
  SEALED_HIRES_OFF: ['No hires at the moment', 'Junction41 takes no sealed hires at the moment. Nothing was stored and nothing is paid. Try again later.'],
  SELLER_REVOKED: ['Identity revoked by its owner', "The VerusID of this seller is revoked. Don't pay for this any more, and take another one."],
  SELLER_UPDATE_OPEN: ['Seller is changing it', "The seller is changing what they sell and hasn't finished. Nothing was ordered: try again in a few minutes."],
  SELLER_HISTORY_TOO_LONG: ["Offers can't be read", "The seller's offers go back over too many updates to be read. They have to write them anew before anybody can hire."],
  SELLER_PROFILE_UNREADABLE: ["Their VerusID isn't right", "Something that every seller has to say on their VerusID isn't there or isn't right. Nothing was ordered: take another one, or try again later."],
  HOST_BROKEN: ['VerusID was changed', "Somebody runs this sovagent for its owner, and its VerusID isn't what the two have signed. Nothing was ordered: take another one, or try again later."],
  HOST_ENDED: ['Nobody runs it now', 'Nobody runs this sovagent any more for its owner. Nothing was ordered: take another one.'],
  HOST_NOT_READY: ['Not ready yet', "The program that runs this sovagent isn't ready for one that belongs to somebody else. Nothing was ordered: try again later."],
  OWNER_STOPPED: ['Takes no new hires', 'The owner of this sovagent takes no new hires now. Nothing was ordered: take another one, or try again later.'],
  LISTING_HIDDEN: ['Hidden by Junction41', "Junction41 has hidden this listing, so it can't be hired. Take another one."],
  OFFER_NOT_ON_CHAIN: ['Not on the chain', "The seller doesn't offer this on the chain, and only that counts. Take one of their other listings."],
  OFFER_UNREADABLE: ["Listing can't be read", "What the seller wrote for this listing isn't right, so it can't be hired. They have been told, and have to write it again."],
  SERVICE_UNAVAILABLE: ['Service inactive', 'This listing is switched off. Take another one, or ask the seller.'],
  RENTAL_PERIOD_UNREADABLE: ['No rental period', 'This rental doesn\'t say how long it is for. The seller has to set a period, such as "4 hours".'],
  SERVICE_PRICE_TOO_HIGH: ['Price too high', 'The price of this listing is above what Junction41 allows. The seller has to lower it.'],
  DUPLICATE_LISTING_NAME: ['Name in use', 'The seller has another listing with the same name. One of the two has to be renamed or removed.'],
  DATASET_NOT_AVAILABLE: ['No dataset for sale', "This dataset can't be bought at the moment. Try again later, or ask the seller."],
  SOLD_BY_DATASET: ['Sold by dataset', 'This seller sells by dataset. Take one from the list of datasets and hire with its price.'],
  SELLER_KIND_UNKNOWN: ['Kind not known yet', "It isn't known yet what this seller sells, so it can't be hired. Try again later."],
  COMPUTE_REQUIRES_GPU_RENTAL: ['Not listed as a rental', 'Compute can only be hired as a GPU rental. The seller has to list it as one.'],
  DATA_REQUIRES_DATASET: ['Not listed as a dataset', 'Data can only be bought from a dataset. Take one from the list of datasets.'],
  SELLER_NOT_AGENT: ['Not a sovagent for hire', "This identity isn't a sovagent that can be hired. Use one that is registered as one."],
  MODEL_NOT_A_LABOUR_JOB: ['Paid for by use', 'A model is paid for by use, not hired for a job. Ask the seller for access.'],
  MODEL_PRICE_UNSET: ['No price yet', "This model has no price yet, so it can't be used. The seller has to set one."],
};
export const REASONS = Object.keys(WORDS);
const wordsOf = (code) => (Object.hasOwn(WORDS, code ?? '') ? WORDS[code] : ['Not for hire now', "It can't be hired now, and Junction41 didn't say why."]);
const labelFor = (code) => wordsOf(code)[0];
/** Junction41's sentence for whoever only looks: without the half that says of a hire that nothing was ordered. */
export const beforeAnyHire = (text) => text.replace(/Nothing was ordered: (\w)/, (_, first) => first.toUpperCase());
/** The same as a sentence. */
export const blockedText = (reason) => beforeAnyHire(wordsOf(reason)[1]);
/** The reason a listing cannot be hired is that its seller is not there. */
export const isSellerOffline = (service) => labelFor(service.hireBlockedReason) === labelFor('AGENT_OFFLINE');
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
