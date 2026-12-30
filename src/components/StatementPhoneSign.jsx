// Follow-up Task 5: sign an authenticity statement with Verus Mobile, beside the desktop copy-and-sign path.
//
// It draws what useStatementPhone (src/hooks/useStatementPhone.js) holds: the "Show phone code" button, the QR at
// 480 px like the review and hire QRs (or, past QR_MAX_CHARS, about version 30, only the deeplink button, which is what
// a phone-only person taps), the message the phone will sign, the experimental-deeplinks switch note
// (ExperimentalDeeplinksNote), and the stale-code and retry notices.
import QRCode from 'react-qr-code';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import { GENREQ_LABEL } from '../utils/walletProtocol';
import AnswerHere from './AnswerHere';
import ExperimentalDeeplinksNote from './ExperimentalDeeplinksNote';
import { QR_MAX_CHARS, QR_SIZE } from '../utils/authenticityStatement';

export default function StatementPhoneSign({ phone, text }) {
  const link = phone.challenge ? safeWalletDeeplink(phone.challenge.deeplink) : null;
  const fitsQr = link && link.length <= QR_MAX_CHARS;
  return (
    <div className="space-y-2 pt-2" data-testid="statement-phone" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
      <p className="text-xs text-gray-300">Sign with {GENREQ_LABEL}: write the statement first, then show the code and approve it on the phone.</p>
      <ExperimentalDeeplinksNote required />
      {link ? (
        <div className="space-y-2">
          <AnswerHere isAnswered={phone.isAnswered} answerRefused={phone.answerRefused} className="text-xs" />
          {fitsQr ? (
            <div className="bg-white p-4 rounded-lg inline-block max-w-full">
              <QRCode value={link} size={QR_SIZE} level="L" title="Statement QR" style={{ height: 'auto', maxWidth: '100%', width: `min(${QR_SIZE}px, 100%)` }} />
            </div>
          ) : (
            <p className="text-xs text-amber-300" data-testid="statement-phone-too-long">
              This statement is too long for a QR code. Open this page on the phone that has {GENREQ_LABEL} and tap the button below, or shorten the statement.
            </p>
          )}
          <div>
            <a href={link} className="inline-flex items-center justify-center gap-2 text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400">
              Open in Verus Mobile
            </a>
          </div>
          {phone.challenge.note && <p className="text-xs text-amber-300">{phone.challenge.note}</p>}
          <details>
            <summary className="text-xs text-gray-300 cursor-pointer">What the phone will ask you to sign</summary>
            <pre className="mt-2 rounded-lg p-2 text-[11px] text-gray-200 whitespace-pre-wrap break-all" style={{ background: 'var(--bg-inset, rgba(0,0,0,0.3))' }} data-testid="statement-phone-message">{phone.challenge.message}</pre>
          </details>
          {!phone.isAnswered && <p className="text-xs text-gray-400" role="status">{phone.saving ? 'Saving the statement…' : 'Waiting for the phone…'}</p>}
          {phone.needsSave && (
            <button type="button" onClick={phone.retrySave} className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400">
              Save the statement
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {phone.stale && (
            <p className="text-xs text-amber-300" role="status">
              You changed the statement after the code was drawn. If you already approved it on the phone, it was not saved. Show a new code and scan again.
            </p>
          )}
          <button
            type="button"
            onClick={() => phone.request(text)}
            disabled={phone.busy || text.trim() === ''}
            className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400 disabled:opacity-50"
          >
            {phone.busy ? 'Preparing the phone code…' : 'Show phone code'}
          </button>
        </div>
      )}
      {phone.error && <p role="alert" className="text-xs text-amber-300" data-testid="statement-phone-error">{phone.error}</p>}
    </div>
  );
}
