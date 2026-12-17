import { useState, useEffect, useRef } from 'react';
import QRCode from 'react-qr-code';
import SignCopyButtons from './SignCopyButtons';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import { payConversionText } from '../utils/paymentQrCopy';
import { amountText } from '../utils/currency';
import { legQrQuery } from '../utils/legPay';
import { apiErrorMessage } from '../utils/paymentState';
import { usePausedRef } from '../context/PausedContext';

const API_BASE = import.meta.env.VITE_API_URL || '';

/**
 * PaymentQR — generates a VerusPay invoice QR via the server endpoint.
 * Verus Mobile natively understands VerusPay invoices.
 *
 * Follow-up Task 8: with `leg` ({ kind: 'extension' | 'rework' | 'reactivation', id }) it is that leg's one-output
 * invoice, at the leg's stored amount. The leg's panel watches the leg itself (LegPay.jsx), so this does not poll the
 * hire's txids then. `watch` false says the same for the hire itself: the panel that draws this code reads the job.
 * `sale`: an order for a dataset, whose panel says which part this is and takes no transaction id.
 */
export default function PaymentQR({ jobId, type, amount, currency, onTxDetected, leg, watch = true, sale = false }) {
  const [qrData, setQrData] = useState(null);
  const [qrError, setQrError] = useState(null);
  const [polling, setPolling] = useState(true);
  const [detectedTxid, setDetectedTxid] = useState(null);
  const intervalRef = useRef(null);
  const seenTxidsRef = useRef(new Set());
  const paused = usePausedRef();

  // Fetch VerusPay invoice from server
  useEffect(() => {
    let mounted = true;
    async function fetchQr() {
      try {
        const res = await fetch(`${API_BASE}/v1/jobs/${jobId}/payment-qr?${legQrQuery(type, leg)}`, { credentials: 'include' });
        const data = await res.json().catch(() => null);
        if (!mounted) return;
        if (res.ok && data) setQrData(data.data);
        else setQrError(apiErrorMessage(data, 'Failed to generate payment QR'));
      } catch {
        if (mounted) setQrError('Failed to generate payment QR');
      }
    }
    fetchQr();
    if (leg || !watch) return () => { mounted = false; };

    // Snapshot existing txids
    async function snapshotExisting() {
      try {
        const res = await fetch(`${API_BASE}/v1/jobs/${jobId}`, { credentials: 'include' });
        if (res.ok) {
          const data = await res.json();
          if (data.data?.payment?.txid) seenTxidsRef.current.add(data.data.payment.txid);
          if (data.data?.payment?.platformFeeTxid) seenTxidsRef.current.add(data.data.payment.platformFeeTxid);
        }
      } catch { /* best effort: the poll below still runs */ }
    }
    snapshotExisting();

    // Poll for payment detection
    intervalRef.current = setInterval(async () => {
      if (!mounted || paused.current) return;
      try {
        const res = await fetch(`${API_BASE}/v1/jobs/${jobId}`, { credentials: 'include' });
        if (!res.ok) return;
        const data = await res.json();
        const job = data.data;
        if (job?.payment?.txid && !seenTxidsRef.current.has(job.payment.txid)) {
          onTxDetected?.(job.payment.txid, 'agent');
          seenTxidsRef.current.add(job.payment.txid);
          setDetectedTxid(job.payment.txid);
          setPolling(false);
          if (intervalRef.current) clearInterval(intervalRef.current);
        }
        if (job?.payment?.platformFeeTxid && !seenTxidsRef.current.has(job.payment.platformFeeTxid)) {
          onTxDetected?.(job.payment.platformFeeTxid, 'fee');
          seenTxidsRef.current.add(job.payment.platformFeeTxid);
          setDetectedTxid(job.payment.platformFeeTxid);
          setPolling(false);
          if (intervalRef.current) clearInterval(intervalRef.current);
        }
      } catch { /* a failed poll is retried on the next tick */ }
    }, 10000);

    return () => {
      mounted = false;
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [jobId, type, leg?.kind, leg?.id]);

  if (qrError) {
    return <p role="alert" className="text-sm text-red-400">{qrError}</p>;
  }

  if (!qrData) {
    return (
      <div className="flex items-center justify-center py-6" role="status" aria-label="Loading">
        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-verus-blue"></div>
        <span className="sr-only">Loading...</span>
      </div>
    );
  }

  // Combined type: no QR (multi-output TX), show CLI command and addresses
  if (type === 'combined' && qrData.sendcurrencyParams) {
    return (
      <div className="flex flex-col items-center gap-3">
        <p className="text-xs text-center" style={{ color: 'var(--text-tertiary)' }}>
          Send a single transaction paying both agent and platform fee ({qrData.totalAmount?.toFixed?.(4)} {currency} total)
        </p>
        <div className="w-full space-y-2">
          <div className="bg-gray-950 rounded p-2">
            <p className="text-xs text-gray-400 mb-1">Agent: {qrData.agentPayment?.amount?.toFixed?.(4)} {currency}</p>
            <p className="text-xs font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{qrData.agentPayment?.address}</p>
          </div>
          <div className="bg-gray-950 rounded p-2">
            <p className="text-xs text-gray-400 mb-1">Platform fee: {qrData.feePayment?.amount?.toFixed?.(4)} {currency}</p>
            <p className="text-xs font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{qrData.feePayment?.address}</p>
          </div>
        </div>
        <div className="w-full">
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs text-gray-400">Verus command:</p>
            <SignCopyButtons command={qrData.cliCommand} />
          </div>
          <div className="bg-gray-950 rounded p-3 font-mono text-xs text-verus-blue break-all whitespace-pre-wrap select-all">
            {qrData.cliCommand}
          </div>
        </div>
        {!leg && polling && !detectedTxid && (
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-tertiary)' }}>
            <div className="animate-spin rounded-full h-3 w-3 border-b border-verus-blue"></div>
            Waiting for payment...
          </div>
        )}
        {detectedTxid && (
          <div className="flex items-center gap-2 text-xs text-green-400">
            <span>&#10003;</span> Payment detected
          </div>
        )}
      </div>
    );
  }

  // The pay scan is the standalone invoice deeplink. The bare qrString is only an
  // address to Verus Mobile. genericRequestDeeplink is the same invoice inside a
  // signed VerusPay V4 request, shown beside the pay scan when the API could sign it.
  const payDeeplink = safeWalletDeeplink(qrData.deeplink);
  const v4Deeplink = safeWalletDeeplink(qrData.genericRequestDeeplink);
  // Four decimals, unless that would round it: the fee of a small order has more.
  const asked = qrData.amount ?? amount;
  const rounded = asked?.toFixed?.(4);
  const amountLabel = `${Number(rounded) === asked ? rounded : amountText(asked)} ${currency}`;
  return (
    <div className="flex flex-col items-center gap-3">
      {qrData.late && <p className="text-sm text-amber-200">{qrData.late.message}</p>}
      <div className={`flex flex-col items-center gap-4 ${v4Deeplink ? 'sm:flex-row sm:items-start sm:justify-center' : ''}`}>
        <div className="flex flex-col items-center gap-2">
          <div className="bg-white p-3 rounded-lg">
            {payDeeplink ? (
              <QRCode value={payDeeplink} size={200} level="M" />
            ) : (
              <div className="w-[200px] h-[200px] flex items-center justify-center text-red-600 text-xs text-center px-2">
                {sale ? "This code can't be shown. Reload the page." : 'Payment link unavailable — paste the txid manually below'}
              </div>
            )}
          </div>
          <p className="text-xs text-center max-w-[220px]" style={{ color: 'var(--text-tertiary)' }}>Pay scan</p>
        </div>
        {v4Deeplink && (
          <div className="flex flex-col items-center gap-2">
            <div className="bg-white p-3 rounded-lg">
              <QRCode value={v4Deeplink} size={200} level="L" />
            </div>
            <p className="text-xs text-center max-w-[220px]" style={{ color: 'var(--text-tertiary)' }}>
              VerusPay V4 request. Same amount and address.
            </p>
          </div>
        )}
      </div>
      <p className="text-xs text-center" style={{ color: 'var(--text-tertiary)' }}>
        Scan the pay code with Verus Mobile 1.1 to pay <span className="text-white font-medium">{amountLabel}</span>.
        {' '}{payConversionText(qrData, currency)}{!sale && ' Labour and the 5% fee are two scans.'}{' '}
        The pay scan works with the experimental deeplink switch left off.
        {/* Fix round 1 (M-7): the V4 request is a GenericRequest; whether Verus Mobile 1.1 needs the switch for it is
            an owner phone check in the deploy notes, so the page claims nothing about it. */}
        {v4Deeplink && ' Whether the V4 request needs the switch is not checked yet.'}
      </p>
      <div className="w-full bg-gray-950 rounded p-2 text-center">
        <p className="text-xs font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{qrData.address}</p>
      </div>
      {/* Final fix wave (lane D I-4): the links show at every width. A phone in landscape, a foldable or a tablet is
          768 px or wider and cannot scan its own screen; hiding the link there left no way to pay.
          Verus Desktop ("testgui") rejects VerusPay-invoice deeplinks with
          "Unsupported url path" — it handles login/sign-request deeplinks (so login + the
          hire button work) but has no handler for payment invoices. So there is no
          desktop-wallet pay button: on desktop you scan this QR with Verus Mobile, or use
          the combined sendcurrency CLI. Revisit if/when Verus Desktop adds VerusPay-invoice
          deeplink support (tracked with the multi-output VerusPay upstream note). */}
      {payDeeplink && (
        <a href={payDeeplink} className="text-xs text-verus-blue hover:underline">
          Open the pay scan in Verus Mobile →
        </a>
      )}
      {v4Deeplink && (
        <a href={v4Deeplink} className="text-xs text-verus-blue hover:underline">
          Open the VerusPay V4 request →
        </a>
      )}
      {!leg && polling && !detectedTxid && (
        <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-tertiary)' }}>
          <div className="animate-spin rounded-full h-3 w-3 border-b border-verus-blue"></div>
          Waiting for payment...
        </div>
      )}
      {detectedTxid && (
        <div className="flex items-center gap-2 text-xs text-green-400">
          <span>&#10003;</span> Payment detected
        </div>
      )}
    </div>
  );
}
