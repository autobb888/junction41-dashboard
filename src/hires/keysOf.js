import { failure, fetchWithin, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';

/** What a VerusID signs with now, as Junction41 reads it from the chain. A revoked one has nothing that counts. */
export const readKeys = (who) => fetchWithin(`/v1/identity/${encodeURIComponent(who)}/keys`, { ms: PRESS_LIMIT_MS })
  .catch((e) => { throw e.code === 'IDENTITY_REVOKED' ? failure('SELLER_REVOKED') : e; });
