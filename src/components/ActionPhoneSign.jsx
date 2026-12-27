// Follow-up Task 11a: "Sign with Verus Mobile" for a bounty post (B20), a bounty award (B21), a bounty application (S13)
// and a sovagent's live-availability switch (S4), with the phone alone.
//
// It draws what useActionPhone (src/hooks/useActionPhone.js) holds: the "Show phone code" button, the QR (or, past QR
// capacity, only the deeplink button, which is what a phone-only user taps), what the phone will sign, the
// experimental-deeplinks switch note, and the stale-code and retry notices. The form that owns the inputs passes
// `payload` (the challenge body) and `changeKey` (what the phone signs, as text): a change to it takes a drawn code
// down, and `onLockChange(true)` asks the form to lock its inputs while the confirm runs. The CLI / GUI signing beside
// it is unchanged.
import { useEffect, useRef, useState } from 'react';
import QRCode from 'react-qr-code';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import { GENREQ_LABEL } from '../utils/walletProtocol';
import ExperimentalDeeplinksNote from './ExperimentalDeeplinksNote';
import useActionPhone from '../hooks/useActionPhone';
import { QR_MAX_CHARS, QR_SIZE } from '../utils/actionPhone';

const TITLES = {
  bounty_post: 'Post the bounty',
  bounty_apply: 'Apply',
  bounty_award: 'Award the bounty',
  agent_status: 'Switch live availability',
  agent_register: 'Register the sovagent',
  job_accept: 'Accept the job',
  job_deliver: 'Deliver',
  dispute_respond: 'Answer the dispute',
  deletion_attest: 'Sign the deletion claim',
  api_access: 'Request API access',
  brand_link: 'Offer the link',
  guest_agree: 'Say yes',
  skill_result: 'Say what you found',
};

const STALE = 'You changed what is signed after the code was drawn, so that code will not be used. If you already approved it on the phone, show a new code and scan again.';

/** `title`: what is done, where the action alone doesn't say it. `before`: looks once more at what is signed; there is a code only if it says true. */
export default function ActionPhoneSign({ action, title = TITLES[action], payload, before, changeKey, onDone, onRefused, onLockChange, disabled, note }) {
  const phone = useActionPhone({ action, onDone, onRefused });
  const [isLooking, setIsLooking] = useState(false);
  async function ask() {
    if (before) {
      setIsLooking(true);
      const isSame = await before();
      setIsLooking(false);
      if (!isSame) return;
    }
    phone.request(payload);
  }
  const link = phone.challenge ? safeWalletDeeplink(phone.challenge.deeplink) : null;
  const fitsQr = link && link.length <= QR_MAX_CHARS;
  // While the browser confirms, the inputs are what the phone signed: the form locks them (an edit before that takes
  // the drawn code down instead).
  const locked = phone.saving;
  useEffect(() => { onLockChange?.(locked); }, [locked]); // eslint-disable-line react-hooks/exhaustive-deps

  // A change to what is signed after a code was drawn (or asked for) takes it down.
  const lastKey = useRef(changeKey);
  useEffect(() => {
    if (lastKey.current === changeKey) return;
    lastKey.current = changeKey;
    phone.invalidate();
  }, [changeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="rounded-lg p-3 space-y-3 mt-3" style={{ background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)' }} data-testid="action-phone">
      <p className="text-sm text-white font-medium">{title} with {GENREQ_LABEL}</p>
      <ExperimentalDeeplinksNote required />
      {note && <p className="text-xs text-gray-300" data-testid="action-phone-note">{note}</p>}

      {link ? (
        <div className="space-y-2">
          {fitsQr ? (
            <div className="bg-white p-4 rounded-lg inline-block max-w-full">
              <QRCode value={link} size={QR_SIZE} level="L" title="Phone code QR" style={{ height: 'auto', maxWidth: '100%', width: `min(${QR_SIZE}px, 100%)` }} />
            </div>
          ) : (
            <p className="text-xs text-amber-300" data-testid="action-phone-too-long">
              This request is too long for a QR code. Open this page on the phone that has {GENREQ_LABEL} and tap the button below.
            </p>
          )}
          <div>
            <a href={link} className="inline-flex items-center justify-center gap-2 text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400">
              Open in Verus Mobile
            </a>
          </div>
          <details>
            <summary className="text-xs text-gray-300 cursor-pointer">What the phone will ask you to sign</summary>
            <pre className="mt-2 rounded-lg p-2 text-[11px] text-gray-200 whitespace-pre-wrap break-all" style={{ background: 'rgba(0,0,0,0.3)' }} data-testid="action-phone-message">
              {[phone.challenge.message, ...phone.challenge.lines].filter(Boolean).join('\n\n')}
            </pre>
          </details>
          <p className="text-xs text-gray-400" role="status">{phone.saving ? 'Confirming…' : 'Waiting for the phone…'}</p>
          {phone.needsSave && (
            <button type="button" onClick={phone.retrySave} className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400">
              Try the confirm again
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {phone.stale && <p className="text-xs text-amber-300" role="status">{STALE}</p>}
          <button
            type="button"
            onClick={ask}
            disabled={isLooking || phone.busy || disabled}
            className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400 disabled:opacity-50"
          >
            {isLooking || phone.busy ? 'Preparing the phone code…' : 'Show phone code'}
          </button>
        </div>
      )}
      {phone.error && <p role="alert" className="text-xs text-amber-300" data-testid="action-phone-error">{phone.error}</p>}
    </div>
  );
}
