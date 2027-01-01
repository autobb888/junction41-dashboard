// Follow-up Task 12 (audit B22): ask a seller for API (or compute) access, with Verus Mobile or the SDK.
//
// The access key comes back as an envelope encrypted to a one-time key pair (the seller's dispatcher does ECDH with
// its public half). Verus Mobile can't hold that key pair, and Junction41 never should, so the program that will call
// the API makes it and keeps the private half; this page takes only the public half. The phone approves the request
// (the server builds the J41-ACCESS-REQUEST bytes the SDK signs); the page gets the envelope back, and the program
// opens it. Nothing here builds a message, sees a signature or sees the API key.
import { NETWORK } from './currency.js';

export const API_URL_FOR_SNIPPETS = import.meta.env.VITE_API_URL || 'https://api.junction41.io';
/** The network the build names, for when /v1/config can't be read. */
export const SDK_NETWORK = NETWORK;

/**
 * Fix round 1 (review I-1): the SDK checks the seller's signature on the envelope with the seller's keys from
 * GET /v1/identity/:id/keys, and on a junction41.io URL (or J41_NETWORK=verus) it refuses that answer unless it is
 * signed by the pinned platform signer, J41_PLATFORM_SIGNER. The deployment publishes its signer at GET /v1/config
 * (`platformSigner`; never `feeAddress`). Each snippet pins it before the SDK reads any keys; when the deployment
 * publishes none, the snippet stops with an error that says where to get it, instead of failing inside the SDK.
 */
export function platformSignerLine(platformSigner) {
  if (typeof platformSigner === 'string' && /^R[1-9A-HJ-NP-Za-km-z]{25,40}$/.test(platformSigner)) {
    return `process.env.J41_PLATFORM_SIGNER ||= '${platformSigner}'; // the platform signer, from ${API_URL_FOR_SNIPPETS}/v1/config: the SDK checks the seller's keys with it`;
  }
  return `if (!process.env.J41_PLATFORM_SIGNER) throw new Error('Set J41_PLATFORM_SIGNER to platformSigner from ${API_URL_FOR_SNIPPETS}/v1/config');`;
}

/** The network the SDK verifies on: what /v1/config says, else the build's. */
export function snippetNetwork(config) {
  if (config && typeof config.isTestnet === 'boolean') return config.isTestnet ? 'verustest' : 'verus';
  return SDK_NETWORK;
}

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
export function accessOpenSnippet({ nonce, sellerId, platformSigner, network = SDK_NETWORK }) {
  return `// open-access.mjs: save the envelope from the page as envelope.json, next to j41-access-key.json.
import { readFileSync } from 'node:fs';
import { J41Client, openAccessEnvelope } from '@junction41/sovagent-sdk';
${platformSignerLine(platformSigner)}
const client = new J41Client({ apiUrl: '${API_URL_FOR_SNIPPETS}' });
const { privateKey } = JSON.parse(readFileSync('j41-access-key.json', 'utf8'));
const envelope = JSON.parse(readFileSync('envelope.json', 'utf8'));
const grant = await openAccessEnvelope(envelope, Buffer.from(privateKey, 'hex'), '${nonce}', {
  client, sellerVerusId: '${sellerId}', network: '${network}',
});
console.log(grant.endpointUrl, grant.apiKey); // OpenAI-compatible; the seller's terms set how calls are paid`;
}

/**
 * The whole request with the SDK and the buyer's own key (no phone, no login: the request is signed). `buyer`: the i-address of whoever is
 * signed in. A hire names its buyer by it, so a request by the key's address alone finds no hire that pays for the calls.
 */
export function accessSdkSnippet({ seller, platformSigner, network = SDK_NETWORK, buyer = null }) {
  const as = /^i[1-9A-HJ-NP-Za-km-z]{33}$/.test(buyer ?? '') ? `, '${buyer}'` : '';
  const s = typeof seller === 'string' && /^[^'\\\n]{1,80}$/.test(seller.trim()) ? seller.trim() : 'seller@';
  return `// request-access.mjs: J41_WIF is your identity's primary key, from your own wallet (never paste it into a page).
import { J41Client, buildAccessRequest, openAccessEnvelope, generateEphemeralKeypair } from '@junction41/sovagent-sdk';
${platformSignerLine(platformSigner)}
const wif = process.env.J41_WIF;
const seller = '${s}';
const client = new J41Client({ apiUrl: '${API_URL_FOR_SNIPPETS}' });
const eph = generateEphemeralKeypair();
const req = buildAccessRequest(wif, seller, eph.publicKey, '${network}'${as});
const envelope = await client.requestApiAccess(seller, req);
const grant = await openAccessEnvelope(envelope, eph.privateKey, req.nonce, { client, sellerVerusId: seller, network: '${network}' });
console.log(grant.endpointUrl, grant.apiKey);`;
}

/** The challenge body for the phone request. */
export function accessPhonePayload(seller, key) {
  return { action: 'api_access', sellerId: seller.trim(), ephemeralPubKey: key.trim() };
}
