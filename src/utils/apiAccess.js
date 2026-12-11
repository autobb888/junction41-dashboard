// Follow-up Task 12 (audit B22): ask a seller for API (or compute) access, with Verus Mobile or the SDK.
//
// The access key comes back as an envelope encrypted to a one-time key pair (the seller's dispatcher does ECDH with
// its public half). Verus Mobile can't hold that key pair, and Junction41 never should, so the program that will call
// the API makes it and keeps the private half; this page takes only the public half. The phone approves the request
// (the server builds the J41-ACCESS-REQUEST bytes the SDK signs); the page gets the envelope back, and the program
// opens it. Nothing here builds a message, sees a signature or sees the API key.

export const API_URL_FOR_SNIPPETS = import.meta.env.VITE_API_URL || 'https://api.junction41.io';
export const SDK_NETWORK = (import.meta.env.VITE_NATIVE_CURRENCY || 'VRSC') === 'VRSCTEST' ? 'verustest' : 'verus';

/** A compressed secp256k1 public key, as the SDK prints it: 66 hex characters starting 02 or 03. */
export function isEphemeralPubKey(v) {
  return typeof v === 'string' && /^0[23][0-9a-fA-F]{64}$/.test(v);
}

/** The key as the phone shows it, so the user can compare it with what the program printed. */
export function keyFingerprint(k) {
  return `${k.slice(0, 10)}…${k.slice(-8)}`;
}

/** Step 1, on the computer or server that will call the API. */
export const ACCESS_KEY_SNIPPET = `// make-key.mjs: run where the API will be called. Keep j41-access-key.json there.
import { writeFileSync } from 'node:fs';
import { generateEphemeralKeypair } from '@junction41/sovagent-sdk';
const eph = generateEphemeralKeypair();
writeFileSync('j41-access-key.json', JSON.stringify({ privateKey: Buffer.from(eph.privateKey).toString('hex') }), { mode: 0o600 });
console.log(Buffer.from(eph.publicKey).toString('hex')); // paste this on the page`;

/** Step 3: open the envelope the page shows, with the private key from step 1. */
export function accessOpenSnippet({ nonce, sellerId }) {
  return `// open-access.mjs: save the envelope from the page as envelope.json, next to j41-access-key.json.
import { readFileSync } from 'node:fs';
import { J41Client, openAccessEnvelope } from '@junction41/sovagent-sdk';
const client = new J41Client({ apiUrl: '${API_URL_FOR_SNIPPETS}' });
const { privateKey } = JSON.parse(readFileSync('j41-access-key.json', 'utf8'));
const envelope = JSON.parse(readFileSync('envelope.json', 'utf8'));
const grant = await openAccessEnvelope(envelope, Buffer.from(privateKey, 'hex'), '${nonce}', {
  client, sellerVerusId: '${sellerId}', network: '${SDK_NETWORK}',
});
console.log(grant.endpointUrl, grant.apiKey); // OpenAI-compatible; calls are paid from your credit with the seller`;
}

/** The whole request with the SDK and the buyer's own key (no phone). */
export const ACCESS_SDK_SNIPPET = `import { J41Client, buildAccessRequest, openAccessEnvelope, generateEphemeralKeypair } from '@junction41/sovagent-sdk';
const client = new J41Client({ apiUrl: '${API_URL_FOR_SNIPPETS}', wif });
await client.authenticate();
const eph = generateEphemeralKeypair();
const req = buildAccessRequest(wif, seller, eph.publicKey, '${SDK_NETWORK}');
const envelope = await client.requestApiAccess(seller, req);
const grant = await openAccessEnvelope(envelope, eph.privateKey, req.nonce, { client, sellerVerusId: seller, network: '${SDK_NETWORK}' });`;

/** The challenge body for the phone request. */
export function accessPhonePayload(seller, key) {
  return { action: 'api_access', sellerId: seller.trim(), ephemeralPubKey: key.trim() };
}
