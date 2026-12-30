// Follow-up Task 9: "Sign with Verus Mobile" for a dispute action — file a dispute (B14), accept a rework offer (B15),
// withdraw a dispute (B17) — with the phone alone.
//
// It draws what useDisputePhone (src/hooks/useDisputePhone.js) holds: the "Show phone code" button, the QR (or, past QR
// capacity, only the deeplink button, which is what a phone-only buyer taps), what the phone will sign, the
// experimental-deeplinks switch note, and the stale-code and retry notices. The reason (filing) lives in DisputeModal:
// it passes `reason`, any change to it takes a drawn code down, and `onLockChange(true)` asks it to lock the reason
// while the confirm runs. The CLI / GUI signing beside it is unchanged. `keyToSend`: see useDisputePhone.
import { useEffect, useRef } from 'react';
import QRCode from 'react-qr-code';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import { GENREQ_LABEL } from '../utils/walletProtocol';
import AnswerHere from './AnswerHere';
import ExperimentalDeeplinksNote from './ExperimentalDeeplinksNote';
import RequestGone from './RequestGone';
import useDisputePhone from '../hooks/useDisputePhone';
import { useHold } from '../hooks/useHeldWindow';
import { useStep } from '../hooks/useStep';
import { QR_MAX_CHARS, QR_SIZE } from '../utils/disputePhone';

const TITLES = {
  file: 'File the dispute',
  rework_accept: 'Accept this rework offer',
  withdraw: 'Withdraw the dispute',
};

const STALE = {
  file: 'You changed the reason after the code was drawn, so that code will not be used. If you already approved it on the phone, show a new code and scan again.',
  rework_accept: 'That code was taken down, so it will not be used. Show a new code and scan again.',
  withdraw: 'That code was taken down, so it will not be used. Show a new code and scan again.',
};

export default function DisputePhoneSign({ jobId, action, reason, onDone, onLockChange, keyToSend, disabled }) {
  const phone = useDisputePhone({ jobId, action, onDone, keyToSend });
  const link = phone.challenge ? safeWalletDeeplink(phone.challenge.deeplink) : null;
  const fitsQr = link && link.length <= QR_MAX_CHARS;
  useHold(link ? phone.takeBack : null);
  const step = useStep(link ? 'code' : 'start'); // it opens under what was pressed, and its code takes more room
  // While the browser confirms, the reason is what the phone signed: DisputeModal locks it (an edit before that takes
  // the drawn code down instead).
  const locked = phone.saving;
  useEffect(() => { onLockChange?.(locked); }, [locked]); // eslint-disable-line react-hooks/exhaustive-deps

  // An edit to the reason after a code was drawn (or asked for) takes it down.
  const lastReason = useRef(reason);
  useEffect(() => {
    if (lastReason.current === reason) return;
    lastReason.current = reason;
    phone.invalidate();
  }, [reason]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div {...step} className="rounded-lg p-3 space-y-3 mt-3 outline-none" style={{ background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)' }} data-testid="dispute-phone">
      <p className="text-sm text-white font-medium">{TITLES[action]} with {GENREQ_LABEL}</p>
      <ExperimentalDeeplinksNote required />

      {link ? (
        <div className="space-y-2">
          <AnswerHere isAnswered={phone.isAnswered} answerRefused={phone.answerRefused} className="text-xs" />
          {fitsQr ? (
            <div className="bg-white p-4 rounded-lg inline-block max-w-full">
              <QRCode value={link} size={QR_SIZE} level="L" title="Dispute phone code QR" style={{ height: 'auto', maxWidth: '100%', width: `min(${QR_SIZE}px, 100%)` }} />
            </div>
          ) : (
            <p className="text-xs text-amber-300" data-testid="dispute-phone-too-long">
              This request is too long for a QR code. Open this page on the phone that has {GENREQ_LABEL} and tap the button below, or shorten the reason.
            </p>
          )}
          <div>
            <a href={link} className="inline-flex items-center justify-center gap-2 text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400">
              Open in Verus Mobile
            </a>
          </div>
          <details>
            <summary className="text-xs text-gray-300 cursor-pointer">What the phone will ask you to sign</summary>
            <pre className="mt-2 rounded-lg p-2 text-[11px] text-gray-200 whitespace-pre-wrap break-all" style={{ background: 'rgba(0,0,0,0.3)' }} data-testid="dispute-phone-message">
              {[phone.challenge.message, ...phone.challenge.lines].filter(Boolean).join('\n\n')}
            </pre>
          </details>
          {!phone.isAnswered && <p className="text-xs text-gray-400" role="status">{phone.saving ? 'Confirming…' : 'Waiting for the phone…'}</p>}
          {phone.needsSave && (
            <button type="button" onClick={phone.retrySave} className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400">
              Try the confirm again
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {phone.stale === 'back' && <RequestGone className="text-xs text-amber-300" />}
          {phone.stale === true && <p className="text-xs text-amber-300" role="status">{STALE[action]}</p>}
          <button
            type="button"
            onClick={() => phone.request(reason)}
            disabled={phone.busy || disabled}
            className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400 disabled:opacity-50"
          >
            {phone.busy ? 'Preparing the phone code…' : 'Show phone code'}
          </button>
        </div>
      )}
      {phone.error && <p role="alert" className="text-xs text-amber-300" data-testid="dispute-phone-error">{phone.error}</p>}
    </div>
  );
}
