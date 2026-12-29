import { useContext, useState, useEffect, useRef } from 'react';
import QRCode from 'react-qr-code';
import AddressUnknown from './AddressUnknown';
import OtherWallet from './OtherWallet';
import SignCopyButtons from './SignCopyButtons';
import { HireContext } from '../context/HireContext';
import { usePayLink } from '../hooks/usePayLink';
import { payConversionText } from '../utils/paymentQrCopy';
import { coinsText } from '../utils/currency';
import { legQrQuery } from '../utils/legPay';
import { makePayCodes } from '../utils/makePayCode';
import { codeEnds, NO_RIGHT_CODE, RENEW_MS, toSats, WRONG_CODE } from '../utils/payCode';
import { ownPayCommand, payCommand } from '../utils/payCommand';
import { payeeText, upperFirst } from '../utils/payee';
import { apiErrorMessage } from '../utils/paymentState';
import { slowingDown } from '../utils/slowingDown';
import { usePausedRef } from '../context/PausedContext';

const API_BASE = import.meta.env.VITE_API_URL || '';
const NO_CODE_YET = 'There is no code for this payment at the moment. This page asks again by itself.';

/**
 * PaymentQR — generates a VerusPay invoice QR via the server endpoint.
 * Verus Mobile natively understands VerusPay invoices.
 *
 * Follow-up Task 8: with `leg` ({ kind: 'extension' | 'rework' | 'reactivation', id }) it is that leg's one-output
 * invoice, at the leg's stored amount. The leg's panel watches the leg itself (LegPay.jsx), so this does not poll the
 * hire's txids then. `watch` false says the same for the hire itself: the panel that draws this code reads the job.
 * An order for a dataset is paid in a panel of its own (datasets/PaySalePanel.jsx).
 *
 * `address` and `amount` are what the hire says (utils/payCode.js payTo): a code that pays anything else isn't shown. While the
 * address is null, nobody can be paid, and no code is asked for. When Junction41 has no answer (the node may be away for a moment), the
 * code is asked for again until there is one, or a refusal. A code with an end is asked for again while it is shown, and stays until
 * the next one is there.
 * One transaction for both parts (type "combined") has no code but a wallet command, held against the same, the
 * `fee` { address, amount } and the `buyer` who is signed in (utils/payCommand.js).
 * For a sealed hire that is open here (HireContext, `isOwn`) this page writes code and command itself, and asks Junction41 for neither.
 */
export default function PaymentQR({ jobId, type, address, payee = payeeText(), amount, fee, buyer, currency, onTxDetected, leg, watch = true }) {
  const [answer, setAnswer] = useState(null);
  const [polling, setPolling] = useState(true);
  const [detectedTxid, setDetectedTxid] = useState(null);
  const intervalRef = useRef(null);
  const seenTxidsRef = useRef(new Set());
  const paused = usePausedRef();
  const query = legQrQuery(type, leg);
  const of = `${jobId} ${query} ${address} ${amount}`; // the payment that an answer is for: a hire can get another address
  const amountSats = toSats(amount);
  const { isOwn } = useContext(HireContext);
  const { qrData = null, qrError = null, isAskedAgain = false, notRight = false } = isOwn ? { qrData: makePayCodes({ address, amountSats }, currency) ?? {} } : answer?.of === of ? answer : {};
  const { link, other, wrong } = usePayLink(qrData, { address, amountSats });

  // Fetch VerusPay invoice from server
  useEffect(() => {
    if (address === null || isOwn) return undefined;
    let mounted = true;
    let asking = false;
    let timer = null;
    let renewal = null;
    const look = () => { if (!asking && !paused.current && document.visibilityState !== 'hidden') fetchQr(); };
    async function fetchQr() {
      asking = true;
      const res = await fetch(`${API_BASE}/v1/jobs/${jobId}/payment-qr?${query}`, { credentials: 'include' }).catch(() => null);
      const data = await res?.json().catch(() => null);
      asking = false;
      if (!mounted) return;
      clearInterval(renewal);
      if (!res || res.status >= 500) {
        const isWrong = data?.error?.code === 'PAY_CODE_MISMATCH';
        setAnswer((was) => (was?.of === of && was.qrData && !isWrong ? was : { of, isAskedAgain: true, notRight: isWrong }));
        timer ??= setInterval(slowingDown(look), 5000);
        return;
      }
      clearInterval(timer);
      timer = null;
      setAnswer(res.ok && data ? { of, qrData: data.data } : { of, qrError: apiErrorMessage(data, 'Failed to generate payment QR') });
      if (!codeEnds(data?.data)) return;
      const due = Date.now() + RENEW_MS;
      renewal = setInterval(() => { if (Date.now() >= due) look(); }, 30_000);
    }
    fetchQr();
    return () => { mounted = false; clearInterval(timer); clearInterval(renewal); };
  }, [jobId, query, of, address, paused, isOwn]);

  useEffect(() => {
    if (leg || !watch) return undefined;
    let mounted = true;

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

  if (address === null) return <AddressUnknown />;

  if (notRight) return <p role="alert" className="text-sm text-red-400">{NO_RIGHT_CODE} This page asks again by itself.</p>;
  if (isAskedAgain) return <p role="status" className="text-sm text-amber-400">{NO_CODE_YET}</p>;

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

  const shown = (coins) => `${coinsText(coins)} ${currency}`;

  // Combined type: no QR (multi-output TX), show CLI command and addresses
  if (type === 'combined') {
    const payment = { buyer, payTo: { agent: address, fee: fee?.address }, amount, fee: fee?.amount };
    const command = isOwn ? ownPayCommand(payment, currency) : payCommand(qrData.cliCommand, payment);
    if (!command) return <p role="alert" className="text-sm text-red-400">{WRONG_CODE}</p>;
    return (
      <div className="flex flex-col items-center gap-3">
        <p className="text-xs text-center" style={{ color: 'var(--text-tertiary)' }}>
          Send a single transaction paying both {payee} and Junction41's fee ({shown(Number(amount) + Number(fee.amount))} total)
        </p>
        <div className="w-full space-y-2">
          <div className="bg-gray-950 rounded p-2">
            <p className="text-xs text-gray-400 mb-1">{`${upperFirst(payee)}: ${shown(amount)}`}</p>
            <p className="text-xs font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{address}</p>
          </div>
          <div className="bg-gray-950 rounded p-2">
            <p className="text-xs text-gray-400 mb-1">Junction41's fee: {shown(fee.amount)}</p>
            <p className="text-xs font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{fee.address}</p>
          </div>
        </div>
        <div className="w-full">
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs text-gray-400">Verus command:</p>
            <SignCopyButtons command={command} />
          </div>
          <code className="block bg-gray-950 rounded p-3 font-mono text-xs text-verus-blue break-all whitespace-pre-wrap select-all">
            {command}
          </code>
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

  if (wrong) return <p role="alert" className="text-sm text-red-400">{WRONG_CODE}</p>;

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="bg-white p-3 rounded-lg max-w-full">
        {link ? (
          <QRCode value={link} size={300} level="L" title="Payment QR" style={{ height: 'auto', maxWidth: '100%' }} />
        ) : (
          <div className="w-[200px] h-[200px] flex items-center justify-center text-red-600 text-xs text-center px-2">
            Payment link unavailable — paste the txid manually below
          </div>
        )}
      </div>
      <p className="text-xs text-center" style={{ color: 'var(--text-tertiary)' }}>
        Scan the code with Verus Mobile to pay <span className="text-white font-medium">{shown(amount)}</span>.
        {' '}{payConversionText(qrData, currency)} Labour and the 5% fee are two scans.
        It works with the experimental deeplink switch left off.
      </p>
      <p className="text-xs text-center text-amber-400">
        Pay from the VerusID you're signed in with. A payment from another wallet isn't recognised yet.
      </p>
      <div className="w-full bg-gray-950 rounded p-2 text-center">
        <p className="text-xs font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{address}</p>
      </div>
      {/* Final fix wave (lane D I-4): the link shows at every width. A phone in landscape, a foldable or a tablet is
          768 px or wider and cannot scan its own screen; hiding the link there left no way to pay.
          Verus Desktop has no handler for a payment request ("Unsupported url path"), so there is no button for it: on a
          desktop you scan this code with the phone, or use the command of the combined payment. */}
      {link && <a href={link} className="text-xs text-verus-blue hover:underline">Open in Verus Mobile →</a>}
      <OtherWallet other={other} />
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
