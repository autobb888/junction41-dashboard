// What an account says about itself on its VerusID, seller or buyer: its page, and who checks what comes in when it buys.
import { apiFetch } from './api.js';
import { readSoon, said } from './said.js';

/** GET /v1/accounts/:id. `{ data }`: null where the account says nothing. */
export async function readAccount(id) {
  const answer = await readSoon((within) => apiFetch(`/v1/accounts/${encodeURIComponent(id)}`, within));
  return answer.error?.status === 404 ? { data: null } : answer;
}

/** Does somebody sell here? The list of sellers says it. `{ data }`: true or false. */
export async function readIsSeller(id) {
  const answer = await readSoon((within) => apiFetch(`/v1/agents/${encodeURIComponent(id)}`, within));
  return answer.error ? (answer.error.status === 404 ? { data: false } : answer) : { data: true };
}

/** Whether one's own VerusID still has Junction41's old key names, by what stands on it now. They are the ones without the chain in the name of their owner, and only testnet has them. */
export async function readHasOldNames() {
  const { data, error } = await said(apiFetch('/v1/me/identity', { retry429: false }));
  return error ? { error } : { data: Object.keys(data.decoded?.contentmultimap ?? {}).some((label) => /^[^.:\s]+::/.test(label)) };
}
