// Follow-up Task 12 (audit B22): "Request access" on the API access page: ask a seller for an API key with Verus
// Mobile, or with the SDK.
//
// The page takes the seller and the PUBLIC half of a one-time key pair that the user's program made (utils/apiAccess.js
// says why the phone can't hold it). ActionPhoneSign draws the phone code for { action: 'api_access', sellerId,
// ephemeralPubKey }; a change to either takes a drawn code down, and both are locked while the confirm runs. When the
// confirm says the access is granted, the page shows the envelope the seller's dispatcher sent (encrypted to the
// program's key) with the nonce, and how the program opens it. A seller whose dispatcher can't check a phone signature
// yet is refused before the phone signs; the SDK path below always works.
import { useEffect, useState } from 'react';
import AccountBars from './AccountBars';
import ActionPhoneSign from './ActionPhoneSign';
import Readers from './Readers';
import { apiFetch } from '../utils/api';
import { BY_HAND, useCopy } from '../hooks/useCopy';
import useNoOrders from '../hooks/useNoOrders';
import {
  isEphemeralPubKey, keyFingerprint, accessPhonePayload, accessOpenSnippet, accessSdkSnippet, snippetNetwork, ACCESS_KEY_SNIPPET,
} from '../utils/apiAccess';

const PHONE_NOTE = "The seller's dispatcher checks your phone signature itself. If it can't yet, you are told before you sign: then use the SDK below.";

function Code({ children, testId }) {
  return (
    <pre className="rounded-lg p-3 text-[11px] text-gray-200 whitespace-pre-wrap break-all overflow-x-auto" style={{ background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)' }} data-testid={testId}>
      {children}
    </pre>
  );
}

export default function ApiAccessRequest({ initialSeller = '', buyer = null, onGranted }) {
  const [seller, setSeller] = useState(initialSeller);
  const [key, setKey] = useState('');
  const [locked, setLocked] = useState(false);
  const [granted, setGranted] = useState(null);
  const [outcome, copy] = useCopy();
  // The deployment's platform signer and network (GET /v1/config), which the snippets pin for the SDK (fix round 1, I-1).
  const [config, setConfig] = useState(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await apiFetch('/v1/config');
        const body = res.ok ? await res.json() : null;
        if (live && body && body.data) setConfig(body.data);
      } catch { /* the snippets then say where to get the signer */ }
    })();
    return () => { live = false; };
  }, []);
  const platformSigner = config ? config.platformSigner : null;
  const network = snippetNetwork(config);

  // The answers of a model go past Junction41, so whoever's account asks for its SovGuard can have none.
  const account = useNoOrders(buyer);
  const isOpen = !account.isReading && !account.problem;
  const trimmedKey = key.trim();
  const keyOk = isEphemeralPubKey(trimmedKey);
  const ready = seller.trim() !== '' && keyOk;

  function onDone(data) {
    setGranted(data || {});
    onGranted?.();
  }

  function reset() {
    setGranted(null);
    setKey('');
  }

  const result = granted && granted.result && granted.result.envelope ? granted.result : null;

  return (
    <section className="card space-y-4" aria-labelledby="api-access-request-title" data-testid="api-access-request">
      {account.problem && !granted && <AccountBars problem={account.problem} onAgain={account.again} />}
      <div>
        <h2 id="api-access-request-title" className="text-lg font-semibold text-white">Request access</h2>
        <p className="text-sm text-gray-400 mt-1">
          Ask a seller for an API key. The key is made for a program on your computer or server, which then calls the
          seller's OpenAI-compatible endpoint. You can approve the request with Verus Mobile; the program still needs
          its own one-time key, because only it may open the API key.
        </p>
        {!account.problem && <Readers kind="sealed-model" />}
      </div>

      {granted ? (
        <div className="space-y-3" role="status">
          {result ? (
            <>
              <p className="text-sm text-emerald-300">
                Access granted. The API key is inside this envelope, which only your program with the key {keyFingerprint(trimmedKey)} can open.
              </p>
              <Code testId="api-access-envelope">{JSON.stringify(result.envelope, null, 2)}</Code>
              <div className="flex gap-2 flex-wrap">
                <button type="button" onClick={() => copy(JSON.stringify(result.envelope))} className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400">
                  {{ copied: 'Copied', failed: BY_HAND }[outcome] ?? 'Copy envelope'}
                </button>
                <button type="button" onClick={reset} className="text-xs px-3 py-1.5 rounded-lg font-medium text-white bg-white/[0.06]">
                  Request another
                </button>
              </div>
              <p className="text-xs text-gray-300">Then open it on the computer that has <code>j41-access-key.json</code>:</p>
              <Code testId="api-access-open">{accessOpenSnippet({ nonce: result.nonce, sellerId: result.sellerId, platformSigner, network })}</Code>
            </>
          ) : (
            <>
              <p className="text-sm text-amber-300" data-testid="api-access-no-envelope">
                Access was granted, but this page did not get the envelope back, and only that envelope holds the key, so
                that grant can't be used. Request again with a new key pair.
              </p>
              <button type="button" onClick={reset} className="text-xs px-3 py-1.5 rounded-lg font-medium text-white bg-white/[0.06]">
                Request again
              </button>
            </>
          )}
        </div>
      ) : isOpen && (
        <>
          <div className="space-y-2">
            <p className="text-sm text-white font-medium">1. Make a one-time key pair where the API will be called</p>
            <p className="text-xs text-gray-400">Node.js with <code>@junction41/sovagent-sdk</code>. The private key stays on that computer.</p>
            <Code testId="api-access-key-snippet">{ACCESS_KEY_SNIPPET}</Code>
          </div>

          <div className="space-y-2">
            <p className="text-sm text-white font-medium">2. Name the seller and paste the public key</p>
            <label htmlFor="api-access-seller" className="block text-xs text-gray-300">Seller (name@ or i-address)</label>
            <input
              id="api-access-seller"
              value={seller}
              onChange={(e) => setSeller(e.target.value)}
              disabled={locked}
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-lg px-3 py-2 text-sm text-white bg-black/30 border border-white/10 font-mono disabled:opacity-60"
            />
            <label htmlFor="api-access-key" className="block text-xs text-gray-300">Your program's public key</label>
            <input
              id="api-access-key"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              disabled={locked}
              autoComplete="off"
              spellCheck={false}
              placeholder="02… or 03…, 66 characters"
              aria-invalid={trimmedKey !== '' && !keyOk}
              aria-describedby="api-access-key-help"
              className="w-full rounded-lg px-3 py-2 text-sm text-white bg-black/30 border border-white/10 font-mono disabled:opacity-60"
            />
            <p id="api-access-key-help" className={`text-xs ${trimmedKey !== '' && !keyOk ? 'text-amber-300' : 'text-gray-500'}`}>
              {trimmedKey !== '' && !keyOk
                ? 'That is not a public key from step 1: 66 hex characters starting 02 or 03.'
                : keyOk ? `Key ${keyFingerprint(trimmedKey)}: the phone shows the same.` : 'What make-key.mjs printed.'}
            </p>
          </div>

          <div>
            <p className="text-sm text-white font-medium">3. Approve with Verus Mobile</p>
            <ActionPhoneSign
              action="api_access"
              payload={accessPhonePayload(seller, key)}
              changeKey={`${seller.trim()}|${trimmedKey}`}
              disabled={!ready}
              onLockChange={setLocked}
              onDone={onDone}
              note={PHONE_NOTE}
            />
          </div>
        </>
      )}

      {isOpen && (
        <details>
          <summary className="text-xs text-gray-300 cursor-pointer">Or request it with the SDK and your own key (no phone)</summary>
          <Code testId="api-access-sdk-snippet">{accessSdkSnippet({ seller, platformSigner, network, buyer })}</Code>
        </details>
      )}
    </section>
  );
}
