// The sovagents that somebody runs for the person who is signed in: GET /v1/me/guests?as=owner, and what an owner can do there.
import { offerHash, readOffer } from '../offers/index.ts';
import { apiFetch } from './api';
import { said } from './said';

const headers = { 'Content-Type': 'application/json' };
export const readHosted = () => said(apiFetch('/v1/me/guests?as=owner'));
/** The owner's yes, signed with a wallet on a computer. */
export const agreeToHost = (id, signature) => said(apiFetch(`/v1/guests/${encodeURIComponent(id)}/agree`, { method: 'POST', retry429: false, headers, body: JSON.stringify({ signature }) }));
/** A no to one that was asked for, and the end of one that runs. */
export const endHosting = (id) => said(apiFetch(`/v1/guests/${encodeURIComponent(id)}/end`, { method: 'POST', retry429: false }));
/** "I have it": what a buyer paid to the sovagent itself is with its owner now. */
export const haveIt = (jobId) => said(apiFetch(`/v1/jobs/${encodeURIComponent(jobId)}/settled`, { method: 'POST', retry429: false }));
/** The transaction that sent back a payment that came for nothing. */
export const sentBack = (legId, txid) => said(apiFetch('/v1/me/stranded-refunds/refund-txid', { method: 'POST', retry429: false, headers, body: JSON.stringify({ legId, txid }) }));

/** Those that say something to their owner. One that was turned down, or ended before it had a VerusID, doesn't. */
export const worthShowing = (rows) => (Array.isArray(rows) ? rows.filter((g) => ['asked', 'agreed'].includes(g.state) || (g.sovagent && g.hires)) : []);

/**
 * The listing that both sign to begin with, as { hex, sha256, offer, says }. The text that they sign has only its hash, so this page takes no other than the
 * one of that hash, and none if the text names another host, owner, name or key than stands here. `says`: the sentence that the text ends with. Null: then
 * nothing is signed.
 */
export function listingToSign({ text, listing, host, owner, name, key }) {
  const parts = String(text).split('|');
  const says = (what, value) => parts.filter((part) => part.startsWith(`${what}:`)).join() === `${what}:${value}`;
  try {
    const sha256 = offerHash(listing);
    const read = readOffer(listing);
    // The two words that it begins with, eight fields and one sentence.
    const isWhole = parts.length === 11 && parts[0] === 'J41-GUEST' && parts[1] === 'v:1';
    return isWhole && says('Host', host) && says('Owner', owner) && says('Name', name) && says('Key', key) && says('Listing', sha256) && read.ok ? { hex: listing, sha256, offer: read.offer, says: parts[10] } : null;
  } catch { return null; }
}
