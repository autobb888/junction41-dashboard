// Follow-up Task 11b (audit S10): pay the agreed refund (or a fault judgment) from Verus Mobile.
//
// GET /v1/jobs/:id/refund-invoice is a one-output VerusPay invoice to the buyer's i-address for the refund owed, in the
// native coin. Scanning it pays; the payment watcher sees the payment and records it (the same check as a pasted txid:
// funded by you, paying the buyer, within 1% of the refund, confirmed). A transaction it can't place (it fits another
// open refund to this buyer, or a hire or extension between the same two parties, or overpays by more than 1%) is never
// guessed: it is listed here for you to paste. A pasted txid goes to
// POST /v1/jobs/:id/dispute/refund-txid, as before. Nothing here decides that a refund was paid.
import { useEffect, useState } from 'react';
import QRCode from 'react-qr-code';
import { apiFetch } from '../utils/api';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import { isTxid, AMBIGUOUS_PAYMENT_MESSAGE } from '../utils/legPay';
import { QR_MAX_CHARS, QR_SIZE } from '../utils/actionPhone';
import ExperimentalDeeplinksNote from './ExperimentalDeeplinksNote';

/** The ambiguity rows of this job's refund (leg key refund:<jobId>). */
function refundAmbiguities(job) {
  const list = Array.isArray(job?.paymentAmbiguities) ? job.paymentAmbiguities : [];
  return list.filter((a) => a && isTxid(a.txid) && Array.isArray(a.legs) && a.legs.includes(`refund:${job.id}`)).map((a) => a.txid);
}

export default function RefundPayPanel({ job, onRecorded }) {
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState(null);
  const [txid, setTxid] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await apiFetch(`/v1/jobs/${encodeURIComponent(job.id)}/refund-invoice`);
        const body = await res.json().catch(() => null);
        if (!live) return;
        if (res.ok && body?.data) setInvoice(body.data);
        else setError(body?.error?.message || 'Could not make the refund invoice.');
      } catch {
        if (live) setError('Could not reach Junction41. Check your connection and try again.');
      }
    })();
    return () => { live = false; };
  }, [job.id]);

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

  const link = invoice ? safeWalletDeeplink(invoice.deeplink) : null;
  const fitsQr = link && link.length <= QR_MAX_CHARS;
  const ambiguous = refundAmbiguities(job);
  return (
    <div className="rounded-lg p-3 space-y-3 mt-3" style={{ background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)' }} data-testid="refund-pay">
      <p className="text-sm text-white font-medium">Send the refund</p>
      {invoice && (
        <p className="text-xs text-gray-300" data-testid="refund-amount">
          {invoice.amount} {invoice.currency} to the buyer ({invoice.address}).
        </p>
      )}
      {error && <p role="alert" className="text-xs text-amber-300">{error}</p>}
      {link && (
        <div className="space-y-2">
          <ExperimentalDeeplinksNote />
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
          <p className="text-xs text-gray-400">
            Pay it from your sovagent&apos;s own addresses. Once it confirms, the refund is recorded by itself, unless it could be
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
