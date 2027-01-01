// Task 12 fix round 1 (review I-1): the API access page's snippets RUN against the SDK, at the page's default API URL.
//
// The SDK treats any junction41.io URL as mainnet, where getIdentityKeys refuses (PLATFORM_SIGNER_REQUIRED) unless
// J41_PLATFORM_SIGNER pins the platform signer; openAccessEnvelope then fails with "Could not resolve seller primary
// R-addresses". This test takes the snippets the page shows (utils/apiAccess.js, bundled the way Vite does, with no
// VITE_API_URL so the default https://api.junction41.io is used), bundles each one against the SDK's source
// (@junction41/sovagent-sdk → <sdk>/src/index.ts) and runs it in a child node with fetch stubbed (no network):
//  - the key snippet makes j41-access-key.json and prints the public key;
//  - a stand-in seller dispatcher mints an envelope to that key (the SDK's own mintAccessEnvelope);
//  - the open snippet opens it: the platform-signed keys answer is checked against the pinned signer, the envelope's
//    seller signature against the seller's keys, and it prints the endpoint and the key;
//  - the SDK snippet does the whole request (buildAccessRequest → POST /v1/proxy/access → open) the same way.
// The SDK checkout is found at $J41_SDK_DIR, ../wt-sdk-ar or ../j41-sovagent-sdk; without one the test is skipped.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SDK = [process.env.J41_SDK_DIR, path.resolve(REPO, '../wt-sdk-ar'), path.resolve(REPO, '../j41-sovagent-sdk')]
  .find((d) => d && fs.existsSync(path.join(d, 'src/crypto/envelope.ts')) && fs.existsSync(path.join(d, 'node_modules/@noble')));
const skip = SDK ? false : 'no SDK checkout with node_modules (set J41_SDK_DIR)';

const SELLER = 'iKtoihpBbpnHp6kZdwPtSbX4ETJUaKRG1z';
const NET = 'verustest';
// What npm's package has and this bundle of the source hasn't: `require`, and the folder of the SDK's own files.
const REQUIRE_BANNER = `import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url); const __dirname = ${JSON.stringify(SDK ? path.join(SDK, 'src') : '')};`;

let dir;
let snippets;
let keys;

async function bundle(entry, outfile, alias = {}) {
  await esbuild.build({
    entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'esm', target: 'node20', logLevel: 'silent',
    nodePaths: SDK ? [path.join(SDK, 'node_modules')] : [],
    alias, banner: { js: REQUIRE_BANNER },
  });
}

const HARNESS = (sdk) => `
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { canonicalize } from 'json-canonicalize';
import { mintAccessEnvelope } from ${JSON.stringify(path.join(sdk, 'src/crypto/envelope.ts'))};
import { signMessage } from ${JSON.stringify(path.join(sdk, 'src/identity/signer.ts'))};
import { generateKeypair } from ${JSON.stringify(path.join(sdk, 'src/identity/verus-sign.ts'))};
const H = process.env.HARNESS_CONF ? JSON.parse(readFileSync(process.env.HARNESS_CONF, 'utf8')) : null;
const payload = () => ({ endpointUrl: 'https://seller.example/j41/proxy/v1', apiKey: 'sk-test-123', expiresAt: new Date(Date.now() + 3600e3).toISOString(), sessionId: 's1' });
if (process.env.HARNESS_MODE === 'keys') {
  const k = (n) => generateKeypair(n);
  const [p, s, b] = [k(H.network), k(H.network), k(H.network)];
  writeFileSync('keys.json', JSON.stringify({ platformWif: p.wif, platformR: p.address, sellerWif: s.wif, sellerR: s.address, buyerWif: b.wif }));
} else if (process.env.HARNESS_MODE === 'mint') {
  writeFileSync('envelope.json', JSON.stringify(mintAccessEnvelope({ ephemeralPubKey: H.ephPub, nonce: H.nonce }, H.sellerWif, payload(), H.network)));
} else if (H) {
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    appendFileSync('calls.log', (init.method || 'GET') + ' ' + u.href + '\\n');
    if (u.origin !== H.apiOrigin) throw new Error('unexpected origin ' + u.origin);
    if (u.pathname === '/v1/identity/' + encodeURIComponent(H.sellerId) + '/keys') {
      const data = { iaddress: H.sellerId, name: 'seller', primaryAddresses: [H.sellerR], minimumSignatures: 1, cachedAt: new Date().toISOString() };
      return Response.json({ data: { ...data, platformSignature: signMessage(H.platformWif, canonicalize(data), H.network) } });
    }
    if ((init.method || 'GET') === 'POST' && u.pathname === '/v1/proxy/access/' + encodeURIComponent(H.sellerId)) {
      writeFileSync('asked.json', init.body);
      return Response.json({ data: mintAccessEnvelope(JSON.parse(init.body), H.sellerWif, payload(), H.network) });
    }
    throw new Error('unexpected request ' + u.href);
  };
}
`;

function run(file, env = {}) {
  const clean = { ...process.env };
  delete clean.J41_PLATFORM_SIGNER;
  delete clean.J41_NETWORK;
  const r = spawnSync(process.execPath, ['--import', pathToFileURL(path.join(dir, 'harness.mjs')).href, file], {
    cwd: dir, encoding: 'utf8', timeout: 60_000, env: { ...clean, HARNESS_CONF: path.join(dir, 'conf.json'), ...env },
  });
  return { code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}

async function runSnippet(name, text, env) {
  fs.writeFileSync(path.join(dir, `${name}.src.mjs`), text);
  await bundle(path.join(dir, `${name}.src.mjs`), path.join(dir, `${name}.mjs`), { '@junction41/sovagent-sdk': path.join(SDK, 'src/index.ts') });
  return run(`${name}.mjs`, env);
}

before(async () => {
  if (skip) return;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'j41-snippets-'));
  // The page's module, bundled as Vite does for a build with no VITE_API_URL (the default API URL).
  await esbuild.build({
    entryPoints: [path.join(REPO, 'src/utils/apiAccess.js')], outfile: path.join(dir, 'apiAccess.mjs'), bundle: true,
    platform: 'node', format: 'esm', logLevel: 'silent', define: { 'import.meta.env': '{"VITE_API_URL":""}' },
  });
  snippets = await import(pathToFileURL(path.join(dir, 'apiAccess.mjs')).href);
  fs.writeFileSync(path.join(dir, 'harness.src.mjs'), HARNESS(SDK));
  await bundle(path.join(dir, 'harness.src.mjs'), path.join(dir, 'harness.mjs'));
  fs.writeFileSync(path.join(dir, 'noop.mjs'), '');
  fs.writeFileSync(path.join(dir, 'conf.json'), JSON.stringify({ network: NET }));
  const k = run('noop.mjs', { HARNESS_MODE: 'keys' });
  assert.equal(k.code, 0, k.err);
  keys = JSON.parse(fs.readFileSync(path.join(dir, 'keys.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'conf.json'), JSON.stringify({ ...keys, network: NET, sellerId: SELLER, apiOrigin: 'https://api.junction41.io' }));
});
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

test('the page default API URL is the one the SDK treats as mainnet (the case that needs the pin)', { skip }, () => {
  assert.equal(snippets.API_URL_FOR_SNIPPETS, 'https://api.junction41.io');
});

test('key snippet → mint → open snippet: prints the endpoint and the key; the keys answer was checked against the pin', { skip }, async () => {
  const made = await runSnippet('make-key', snippets.ACCESS_KEY_SNIPPET);
  assert.equal(made.code, 0, made.err);
  assert.match(made.out, /^0[23][0-9a-f]{64}$/, 'the public key');
  const nonce = 'ab'.repeat(16);
  const conf = JSON.parse(fs.readFileSync(path.join(dir, 'conf.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'conf.json'), JSON.stringify({ ...conf, ephPub: made.out, nonce }));
  const m = run('noop.mjs', { HARNESS_MODE: 'mint' });
  assert.equal(m.code, 0, m.err);
  fs.rmSync(path.join(dir, 'calls.log'), { force: true });
  const open = await runSnippet('open-access', snippets.accessOpenSnippet({ nonce, sellerId: SELLER, platformSigner: keys.platformR, network: NET }));
  assert.doesNotMatch(open.err, /PLATFORM_SIGNER_REQUIRED|Could not resolve seller primary R-addresses/);
  assert.equal(open.code, 0, open.err);
  assert.equal(open.out, 'https://seller.example/j41/proxy/v1 sk-test-123');
  assert.match(fs.readFileSync(path.join(dir, 'calls.log'), 'utf8'), new RegExp(`GET https://api\\.junction41\\.io/v1/identity/${SELLER}/keys`));
});

test('the SDK snippet: request, then open, with no login; prints the endpoint and the key', { skip }, async () => {
  const r = await runSnippet('sdk-access', snippets.accessSdkSnippet({ seller: SELLER, platformSigner: keys.platformR, network: NET }), { J41_WIF: keys.buyerWif });
  assert.doesNotMatch(r.err, /PLATFORM_SIGNER_REQUIRED|Could not resolve seller primary R-addresses/);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, 'https://seller.example/j41/proxy/v1 sk-test-123');
});

test('whoever is signed in asks as their VerusID, by which the seller finds the hire that pays for the calls', { skip }, async () => {
  const buyer = 'iBfPu8MpFUCwtxPrQHvkLWGbfE6eQaMKdg';
  const asked = async (more) => {
    const r = await runSnippet('sdk-access-as', snippets.accessSdkSnippet({ seller: SELLER, platformSigner: keys.platformR, network: NET, ...more }), { J41_WIF: keys.buyerWif });
    assert.equal(r.code, 0, r.err);
    return JSON.parse(fs.readFileSync(path.join(dir, 'asked.json'), 'utf8')).buyerVerusId;
  };
  assert.equal(await asked({ buyer }), buyer);
  for (const none of [undefined, null, "i'); process.exit(3); ('"]) assert.match(await asked({ buyer: none }), /^R/);
});

test('without a published signer the snippets stop before the SDK, naming /v1/config', { skip }, async () => {
  const r = await runSnippet('no-signer', snippets.accessSdkSnippet({ seller: SELLER, platformSigner: null, network: NET }), { J41_WIF: keys.buyerWif });
  assert.notEqual(r.code, 0);
  assert.match(r.err, /Set J41_PLATFORM_SIGNER to platformSigner from https:\/\/api\.junction41\.io\/v1\/config/);
});
