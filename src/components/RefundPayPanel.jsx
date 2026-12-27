// Follow-up Task 11b (audit S10): pay the agreed refund (or a fault judgment) from Verus Mobile.
//
// GET /v1/jobs/:id/refund-invoice is a one-output VerusPay invoice to the buyer's i-address for the refund owed, in the
// native coin. Scanning it pays; the payment watcher sees the payment and records it (the same check as a pasted txid:
// funded by you, paying the buyer, within 1% of the refund, confirmed). A transaction it can't place (it fits another
// open refund to this buyer, or a hire or extension between the same two parties, or overpays by more than 1%) is never
// guessed: it is listed here for you to paste. A pasted txid goes to
// POST /v1/jobs/:id/dispute/refund-txid, as before. Nothing here decides that a refund was paid.
//
// The code is shown only if it pays the buyer of this job what the dispute says is owed, so the dispute is read here as well.
import { useEffect, useState } from 'react';
import QRCode from 'react-qr-code';
import { apiFetch } from '../utils/api';
import { usePayLink } from '../hooks/usePayLink';
import { isTxid, AMBIGUOUS_PAYMENT_MESSAGE } from '../utils/legPay';
import { QR_MAX_CHARS, QR_SIZE } from '../utils/actionPhone';
import { amountText } from '../utils/currency';
import { refundDue } from '../utils/disputeNext';
import { codeEnds, NO_RIGHT_CODE, RENEW_MS, toSats, WRONG_CODE } from '../utils/payCode';
import { apiErrorMessage } from '../utils/paymentState';
import { fetchDispute } from '../utils/readDispute';
import OtherWallet from './OtherWallet';
import WarningBadge from './WarningBadge';

/** The ambiguity rows of this job's refund (leg key refund:<jobId>). */
function refundAmbiguities(job) {
  const list = Array.isArray(job?.paymentAmbiguities) ? job.paymentAmbiguities : [];
  return list.filter((a) => a && isTxid(a.txid) && Array.isArray(a.legs) && a.legs.includes(`refund:${job.id}`)).map((a) => a.txid);
}

/** `owed`: what is owed, for the owner of a sovagent that somebody else runs. They can't read the dispute, only what they have to pay. */
export default function RefundPayPanel(props) {
  // Whoever runs the sovagent for its owner was not paid, and can't pay it back.
  if (props.job.runBy && props.owed === undefined) return <p className="text-sm text-gray-300 mt-3">The owner of this sovagent pays this back. It waits for them on their page “Run for you”.</p>;
  return <SendRefund {...props} />;
}

function SendRefund({ job, owed, onRecorded }) {
  const [invoice, setInvoice] = useState(null);
  const [dispute, setDispute] = useState(); // null: it can't be read
  const [error, setError] = useState(null);
  const [txid, setTxid] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let live = true;
    let due = Infinity; // when the code is asked for again: one with an end, while it is shown
    async function ask(isShown) {
      due = Infinity;
      const res = await apiFetch(`/v1/jobs/${encodeURIComponent(job.id)}/refund-invoice`).catch(() => null);
      const body = await res?.json().catch(() => null);
      if (!live) return;
      const isWrong = body?.error?.code === 'PAY_CODE_MISMATCH';
      if (isShown && !isWrong && !(res?.status < 500)) { due = 0; return; } // no answer: the code that is here stays
      const trouble = !res ? 'Could not reach Junction41. Check your connection and try again.' : res.ok && body?.data ? null : apiErrorMessage(body, 'Could not make the refund invoice.');
      setInvoice(trouble ? null : body.data);
      setError(isWrong ? `${NO_RIGHT_CODE} This page asks again by itself.` : trouble);
      if (isWrong || codeEnds(body?.data)) due = Date.now() + (isWrong ? 0 : RENEW_MS);
    }
    if (owed === undefined) fetchDispute(job.id).then((read) => { if (live) setDispute(read); });
    ask(false);
    const timer = setInterval(() => { if (Date.now() >= due && document.visibilityState !== 'hidden') ask(true); }, 30_000);
    return () => { live = false; clearInterval(timer); };
  }, [job.id, owed]);

  async function submit() {
    const t = txid.trim();
    if (!isTxid(t)) { setNotice('A transaction ID is 64 hex characters.'); return; }
    setSending(true);
    setNotice(null);
    try {
      const res = await apiFetch(`/v1/jobs/${encodeURIComponent(job.id)}/dispute/refund-txid`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ txid: t }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok) { onRecorded?.(t); return; }
      const code = body?.error?.code;
      if (code === 'REFUND_UNCONFIRMED') setNotice('The refund is not confirmed yet. Paste it again once it has more confirmations.');
      else setNotice(body?.error?.message || 'The refund was not recorded.');
    } catch {
      setNotice('Could not reach Junction41. Try again.');
    } finally {
      setSending(false);
    }
  }

  const isKnown = owed !== undefined || Boolean(dispute);
  const amountSats = isKnown ? toSats(owed ?? refundDue(job, dispute)) : null;
  const { link, other, wrong } = usePayLink(isKnown ? invoice : null, { address: job.buyerVerusId, amountSats });
  const fitsQr = link && link.length <= QR_MAX_CHARS;
  const ambiguous = refundAmbiguities(job);
  return (
    <div className="rounded-lg p-3 space-y-3 mt-3" style={{ background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)' }} data-testid="refund-pay">
      <p className="text-sm text-white font-medium">Send the refund</p>
      {invoice && isKnown && !wrong && (
        <p className="text-xs text-gray-300" data-testid="refund-amount">
          {amountText(amountSats / 1e8)} {job.currency} to the buyer ({job.buyerVerusId}<WarningBadge account={job.buyerVerusId} name="the buyer" />).
        </p>
      )}
      {wrong && <p role="alert" className="text-xs text-red-400">{WRONG_CODE}</p>}
      {invoice && !isKnown && dispute === null && <p role="alert" className="text-xs text-amber-300">Couldn&apos;t read how much you owe, so there is no code. Reload the page.</p>}
      {error && <p role="alert" className="text-xs text-amber-300">{error}</p>}
      {link && (
        <div className="space-y-2">
          {fitsQr ? (
            <div className="bg-white p-4 rounded-lg inline-block max-w-full">
              <QRCode value={link} size={QR_SIZE} level="L" title="Refund QR" style={{ height: 'auto', maxWidth: '100%', width: `min(${QR_SIZE}px, 100%)` }} />
            </div>
          ) : (
            <p className="text-xs text-amber-300">This invoice is too long for a QR code. Open this page on the phone and tap the button below.</p>
          )}
          <div>
            <a href={link} className="inline-flex items-center justify-center gap-2 text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400">Pay in Verus Mobile</a>
          </div>
          <OtherWallet other={other} />
          <p className="text-xs text-gray-400">
            Pay it from your {owed === undefined && 'sovagent’s '}own addresses. Once it confirms, the refund is recorded by itself, unless it could be
            the payment for something else too (another refund to this buyer, or a job between you of the same amount). Then
            this page lists it and asks you to paste the transaction ID below.
          </p>
        </div>
      )}
      {ambiguous.length > 0 && (
        <div className="text-xs text-amber-300" role="status" data-testid="refund-ambiguous">
          <p>{AMBIGUOUS_PAYMENT_MESSAGE}</p>
          {ambiguous.map((t) => <p key={t} className="font-mono break-all">{t}</p>)}
        </div>
      )}
      <div className="space-y-2">
        <label htmlFor={`refund-txid-${job.id}`} className="block text-xs text-gray-400">Or paste the refund transaction ID</label>
        <input
          id={`refund-txid-${job.id}`}
          aria-label="Refund transaction ID"
          value={txid}
          onChange={(e) => setTxid(e.target.value)}
          className="w-full rounded-lg px-3 py-2 text-white font-mono text-sm"
          style={{ background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)' }}
          placeholder="64 hex characters"
        />
        <button type="button" onClick={submit} disabled={sending || !txid.trim()} className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-emerald-400 disabled:opacity-50">
          {sending ? 'Recording…' : 'Record the refund'}
        </button>
        {notice && <p role="alert" className="text-xs text-amber-300">{notice}</p>}
      </div>
    </div>
  );
}
