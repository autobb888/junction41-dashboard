// What an account says about itself on its VerusID, seller or buyer: its page, and who checks what comes in when it buys.
import { apiFetch } from './api.js';
import { readSoon, said } from './said.js';

/** GET /v1/accounts/:id. `{ data }`: null where the account says nothing. */
export async function readAccount(id) {
  const answer = await readSoon((within) => apiFetch(`/v1/accounts/${encodeURIComponent(id)}`, within));
  return answer.error?.status === 404 ? { data: null } : answer;
}

// The word about SovGuard that was written in this tab. Junction41 answers from its copy of the chain, which is about a minute behind it.
const WRITTEN = 'j41-account-sovguard:';
/** Remembers what the account has just written on its VerusID. */
export function keepWrittenWord(id, word) { try { sessionStorage.setItem(WRITTEN + id, word); } catch { /* then Junction41's copy counts alone */ } }
/** What was written here and isn't in Junction41's copy (`read`) yet, or null. Once it is, the copy counts alone: the word can be changed from elsewhere too. */
export function writtenWord(id, read) {
  try {
    const word = sessionStorage.getItem(WRITTEN + id);
    if (word !== read) return word;
    sessionStorage.removeItem(WRITTEN + id);
  } catch { /* as if there were none */ }
  return null;
}
/** The word that an order is held to: of the one that Junction41 has and the one that was just written the stricter. */
export function stricterWord(id, read) {
  const word = writtenWord(id, read);
  return read === 'junction41' || read === 'unreadable' ? read : word ?? read;
}

/** Has this account asked for Junction41's SovGuard in this tab, and Junction41 doesn't say so yet? The worker of the sealed hires can't know that: it has only what Junction41 says. */
export async function asksForIt(id) {
  if (writtenWord(id, null) !== 'junction41') return false;
  const { data, error } = await readAccount(id);
  return Boolean(error) || writtenWord(id, data?.sovguard ?? null) === 'junction41';
}

/**
 * Why this account can't buy anything here, as a code of src/hires/words.js, or null. Also null where Junction41 doesn't answer: nobody knows then, and whoever makes
 * the order asks once more and makes none without an answer.
 */
export async function whyNoOrders(id) {
  const { data } = await readAccount(id);
  return { junction41: 'ACCOUNT_ASKS_FOR_SOVGUARD', unreadable: 'ACCOUNT_SOVGUARD_UNREADABLE' }[stricterWord(id, data?.sovguard ?? null)] ?? null;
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
