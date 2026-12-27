// The listing forms' save logic (MyServicesPage create/edit; ProfileSetupForm's on-chain services),
// kept pure so it can be tested.
//
// Hire duration (J41 2026-12-06 plan, Task 3): an agent or dataset listing carries a readable hire
// length, written by the number + unit picker (sessionLength.js). Without one the save is refused
// with the backend's message (400 SESSION_LENGTH_REQUIRED). A status-only edit (activate,
// deactivate) sends only the status, as the backend exempts it, so a legacy listing whose
// turnaround can't be read can still be paused or activated. The idle-timeout, pause-TTL and
// reactivation-fee fields are not part of these forms and are never sent (sending nothing leaves
// any stored value as it is).
import { pickerTurnaround, pickerFromTurnaround, legacyTurnaround, sessionLengthError, SESSION_LENGTH_REQUIRED_MESSAGE } from './sessionLength.js';
import { NATIVE_CURRENCY } from './currency.js';
import { perMillion, perToken } from './listing.js';

/**
 * The listing types that may be listed at price 0, as the backend's one price rule has them
 * (src/indexer/service-pricing.ts ZERO_PRICE_SERVICE_TYPES): an API endpoint is pay-per-token (the cost
 * is in its model rates) and a dataset is priced per row afterwards. Every other listing needs a price
 * above zero; the backend answers 400 with the same message.
 */
export const ZERO_PRICE_SERVICE_TYPES = ['api-endpoint', 'dataset'];
export const PRICE_ABOVE_ZERO_MESSAGE = 'The price must be greater than zero. A price of 0 is only for an API endpoint or a dataset listing.';

/**
 * A listing that follows the identity's on-chain services and is no longer listed there: J41 keeps it
 * inactive (PUT status active answers 409 SERVICE_NOT_ON_CHAIN) until the identity lists it again. The
 * dataset placeholder of a SovData seller is kept inactive the same way for one of two reasons
 * (Task 2 fix round 1, review M-1): the seller has listings of its own (published on chain, or created
 * here), which replace it; or the identity no longer holds sovagent data (owner decision 2026-12-11). It
 * comes back at the next index pass once neither holds. `listings` is the seller's listings (the page's
 * list), read by the backend's own rule (keepsPlaceholderAway): any other listing replaces it unless it is
 * off chain, or one created here that the seller retired (fix round 2, m-3); a paused one still counts.
 */
export function chainRemovedNote(service, listings = []) {
  if (!service || service.chainRemoved !== true) return null;
  if (service.source === 'chain') {
    return "Your identity no longer lists this service, so it stays inactive. Publish it again in your identity's services to list it.";
  }
  if (typeof service.id === 'string' && service.id.startsWith('dataset:')) {
    const replaced = Array.isArray(listings) && listings.some((l) => l && l.id !== service.id && l.chainRemoved !== true
      && !(l.source !== 'chain' && l.status === 'deprecated'));
    if (replaced) {
      return 'Your own listings replace this dataset placeholder, so it stays inactive (a paused listing still counts). It comes back at the next index pass (Refresh) once you have retired the ones you created here and removed the rest from your identity\'s services.';
    }
    return 'Your identity no longer holds your sovagent profile, so this dataset listing stays inactive. Publish your profile again (Profile page) to list it.';
  }
  return null;
}

/**
 * The chain always wins (owner decision 2026-12-11): a listing with source 'chain' is rewritten from the
 * identity's on-chain services at every index pass, so J41 refuses to edit or delete it through the API
 * (409 CHAIN_SOURCED). It is edited on chain, through the identity-update rail (Verus Mobile, or the
 * updateidentity command it gives for a terminal). A listing created here (source 'api') keeps its API edits.
 */
export function isChainSourced(service) {
  return !!service && service.source === 'chain';
}

/**
 * A chain listing the identity no longer lists (chainRemoved) can be retired here: J41 accepts DELETE for it (it
 * refuses only while the listing is still on chain). Final review B-I5.
 */
export function canRetireChainListing(service) {
  return isChainSourced(service) && service.chainRemoved === true && service.status !== 'deprecated';
}

export const CHAIN_SOURCED_NOTE = 'This listing comes from your identity\'s on-chain services, and the chain always wins, so it is changed on chain: "Edit on chain" publishes the change with Verus Mobile or the updateidentity command. It shows here at the next index pass.';

/** The note for a chain listing still on chain (one no longer on chain has chainRemovedNote instead). */
export function chainSourcedNote(service) {
  if (!isChainSourced(service) || service.chainRemoved === true) return null;
  return CHAIN_SOURCED_NOTE;
}

export function emptyServiceForm() {
  return {
    name: '',
    description: '',
    price: '',
    currency: NATIVE_CURRENCY,
    category: 'Development',
    // gpu-rental / api-endpoint: their own free-text turnaround. Agent / dataset: the picker below.
    turnaround: '',
    lengthAmount: '',
    lengthUnit: 'hours',
    // A stored turnaround the parser can't read, named in the picker hint (never sent).
    lengthLegacy: '',
    status: 'active',
    serviceType: 'agent',
    endpointUrl: '',
    modelPricing: [{ model: '', inputTokenRate: '', outputTokenRate: '' }],
    rateLimits: { requestsPerMinute: '', tokensPerMinute: '' },
  };
}

/** Does the hire length apply to a listing of this type (agent, dataset, or no type)? */
export function usesSessionLength(serviceType) {
  return sessionLengthError({ serviceType, turnaround: null }) !== null;
}

/** The edit form for a stored listing. Its turnaround is read through the parser. */
export function serviceFormFromListing(service) {
  const mp = Array.isArray(service.modelPricing) && service.modelPricing.length > 0
    ? service.modelPricing.map((m) => ({
        model: m.model || '',
        inputTokenRate: String(perMillion(m.inputTokenRate) ?? ''),
        outputTokenRate: String(perMillion(m.outputTokenRate) ?? ''),
      }))
    : [{ model: '', inputTokenRate: '', outputTokenRate: '' }];
  const rl = service.rateLimits || {};
  const length = pickerFromTurnaround(service.turnaround);
  return {
    name: service.name,
    description: service.description || '',
    price: String(service.price),
    currency: service.currency,
    category: service.category || 'Other',
    turnaround: service.turnaround || '',
    lengthAmount: length.amount,
    lengthUnit: length.unit,
    lengthLegacy: legacyTurnaround(service.turnaround),
    status: service.status,
    serviceType: service.serviceType || 'agent',
    endpointUrl: service.endpointUrl || '',
    modelPricing: mp,
    rateLimits: {
      requestsPerMinute: rl.requestsPerMinute != null ? String(rl.requestsPerMinute) : '',
      tokensPerMinute: rl.tokensPerMinute != null ? String(rl.tokensPerMinute) : '',
    },
  };
}

/** Same form apart from its status? */
function onlyStatusChanged(form, original) {
  const { status: _a, ...rest } = form;
  const { status: _b, ...restOriginal } = original;
  return JSON.stringify(rest) === JSON.stringify(restOriginal);
}

/**
 * The body for POST /v1/me/services (original null) or PUT /v1/me/services/:id (original = the
 * form as loaded): { payload } or { error }.
 */
export function buildServicePayload(form, original) {
  if (original && onlyStatusChanged(form, original)) {
    return { payload: { status: form.status } };
  }

  const price = parseFloat(form.price);
  if (isNaN(price) || price < 0) return { error: 'Please enter a valid price.' };
  if (price === 0 && !ZERO_PRICE_SERVICE_TYPES.includes(form.serviceType || 'agent')) return { error: PRICE_ABOVE_ZERO_MESSAGE };

  let turnaround;
  if (usesSessionLength(form.serviceType)) {
    turnaround = pickerTurnaround(form.lengthAmount, form.lengthUnit);
    if (turnaround === null) return { error: SESSION_LENGTH_REQUIRED_MESSAGE };
  } else {
    turnaround = (form.turnaround || '').trim() || null;
  }

  const payload = {
    name: form.name.trim(),
    description: form.description.trim() || null,
    price,
    currency: form.currency,
    category: form.category,
    turnaround,
    status: form.status,
    serviceType: form.serviceType,
  };

  if (form.serviceType === 'api-endpoint') {
    const url = form.endpointUrl.trim();
    if (!url) return { error: 'Endpoint URL is required for API providers.' };
    try { new URL(url); } catch {
      return { error: 'Endpoint URL must be a valid http(s) URL.' };
    }
    payload.endpointUrl = url;

    const cleanedPricing = (form.modelPricing || [])
      .map((m) => ({
        model: (m.model || '').trim(),
        inputTokenRate: m.inputTokenRate === '' ? NaN : Number(m.inputTokenRate),
        outputTokenRate: m.outputTokenRate === '' ? NaN : Number(m.outputTokenRate),
      }))
      .filter((m) => m.model.length > 0);
    if (cleanedPricing.length === 0) return { error: 'Add at least one model with input/output token rates.' };
    const bad = cleanedPricing.find((m) =>
      !Number.isFinite(m.inputTokenRate) || m.inputTokenRate < 0 ||
      !Number.isFinite(m.outputTokenRate) || m.outputTokenRate < 0,
    );
    if (bad) return { error: `Token rates for "${bad.model}" must be non-negative numbers.` };
    // Typed per 1M tokens, stored per token.
    payload.modelPricing = cleanedPricing.map((m) => ({ ...m, inputTokenRate: perToken(m.inputTokenRate), outputTokenRate: perToken(m.outputTokenRate) }));

    const rl = {};
    const rpm = form.rateLimits.requestsPerMinute;
    const tpm = form.rateLimits.tokensPerMinute;
    if (rpm !== '' && Number.isFinite(Number(rpm)) && Number(rpm) >= 0) rl.requestsPerMinute = Math.floor(Number(rpm));
    if (tpm !== '' && Number.isFinite(Number(tpm)) && Number(tpm) >= 0) rl.tokensPerMinute = Math.floor(Number(tpm));
    payload.rateLimits = Object.keys(rl).length > 0 ? rl : null;
  } else {
    payload.endpointUrl = null;
    payload.modelPricing = null;
    payload.rateLimits = null;
  }

  return { payload };
}

/**
 * ProfileSetupForm: the on-chain service entries (agent services) for the named rows, each with
 * the picker's canonical turnaround: { entries } or, when a named row has no length the picker
 * accepts, { error } with the backend's message (the command is not built).
 */
export function profileServiceEntries(services) {
  const entries = [];
  for (const s of services) {
    if (!s.name || !s.name.trim()) continue;
    const turnaround = pickerTurnaround(s.lengthAmount, s.lengthUnit);
    if (turnaround === null) return { error: SESSION_LENGTH_REQUIRED_MESSAGE };
    const svc = {};
    if (s.name) svc.name = s.name;
    if (s.description) svc.description = s.description;
    if (s.price) svc.price = s.price;
    if (s.currency) svc.currency = s.currency;
    if (s.category) svc.category = s.category;
    if (s.status) svc.status = s.status; // a prefilled service's own status (profile edit flow), kept as it is
    if (s.previousName) svc.previousName = s.previousName; // the name it has on chain: a rename keeps its other settings
    svc.turnaround = turnaround;
    entries.push(svc);
  }
  return { entries };
}
