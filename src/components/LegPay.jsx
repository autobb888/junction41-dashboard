import { useContext, useState, useEffect, useRef } from 'react';
import AddressUnknown from './AddressUnknown';
import PaymentQR from './PaymentQR';
import SignCopyButtons from './SignCopyButtons';
import { opResultCommand } from '../utils/shellQuote';
import { legFee, legPayBody, LEG_COPY, missingLegText, scansText, legKey, seenForLeg, seenText } from '../utils/legPay';
import { WRONG_CODE } from '../utils/payCode';
import { HireContext } from '../context/HireContext';
import { ownPayCommand, payCommand } from '../utils/payCommand';
import { payeeText, upperFirst } from '../utils/payee';
import { usePausedRef } from '../context/PausedContext';

const API_BASE = import.meta.env.VITE_API_URL || '';

/**
 * Follow-up Task 8: pay an extension, budget top-up, rework or paid reactivation from Verus Mobile.
 *
 * The hire's two-scan panel (PayBothPanel), for a leg: one one-output VerusPay invoice per open side (the sovagent's
 * labour, then the 5% platform fee), each at the leg's stored amount. The payment watcher records each leg as it
 * lands; this panel reads the leg (`readState`) every few seconds and calls onDone once it is paid. The CLI's one
 * combined transaction stays (`cliCommand`), and a txid can be pasted by hand, saying which leg it paid.
 *
 * Props:
 *   jobId, leg { kind: 'extension' | 'rework' | 'reactivation', id }, currency
 *   amount, payTo              what the buyer agreed to pay, and to whom (utils/payCode.js payTo): the codes are held against both
 *   fee                        Junction41's part; without it, 5% of the amount
 *   payee                      the same person in words (utils/payee.js)
 *   open { agent, fee }        the legs unpaid when the panel opened (a recorded leg gets no scan and no box)
 *   cliCommand, buyer          the server's sendcurrency command for both outputs (shown only while both are open, and only if
 *                              it is the one for this amount and payTo), and who is signed in (utils/payCommand.js). For a sealed
 *                              hire that is open here the page writes the command itself, and the server's counts for nothing
 *   readState()                async → { agent, fee, done } from the server
 *   onSubmit(body)             posts a pasted txid body ({ txid } | { agentTxid?, feeTxid? }); returns true when taken
 *   onDone()                   the leg is paid (or the job resumed)
 *   closeWhenRecorded          call onDone once both legs are recorded by pasted txids (extensions, top-ups). A
 *                              one-leg paste keeps the panel open on the other leg (fix round 1, I4).
 *   submitting, submitLabel
 */
export default function LegPayPanel({ jobId, leg, amount, payTo, fee = legFee(amount), payee = payeeText(), currency, open, cliCommand, buyer, readState, onSubmit, onDone, closeWhenRecorded, submitting, submitLabel }) {
  const [legs, setLegs] = useState({ agent: !(open?.agent ?? true), fee: !(open?.fee ?? true) });
  const [mode, setMode] = useState('separate');
  const [agentTxid, setAgentTxid] = useState('');
  const [feeTxid, setFeeTxid] = useState('');
  const [txid, setTxid] = useState('');
  const [entryError, setEntryError] = useState(null);
  const doneRef = useRef(false);
  // Final fix wave (lane A I-4): a payment the watcher has seen for this leg that is still waiting for confirmations
  // (the job view's paymentsSeen). While a part is seen its QR is taken down, so it is not scanned and paid twice.
  const [seen, setSeen] = useState({ agent: null, fee: null });
  const paused = usePausedRef();

  useEffect(() => {
    if (!leg) return undefined;
    let cancelled = false;
    const read = async () => {
      try {
        const r = await fetch(`${API_BASE}/v1/jobs/${jobId}`, { credentials: 'include' });
        if (!r.ok) return;
        const d = await r.json();
        if (!cancelled) setSeen(seenForLeg(d.data, legKey(jobId, leg)));
      } catch { /* keep polling */ }
    };
    read();
    const id = setInterval(() => { if (!paused.current) read(); }, 6000);
    return () => { cancelled = true; clearInterval(id); };
  }, [jobId, leg?.kind, leg?.id]);

  useEffect(() => {
    if (!readState) return undefined;
    let cancelled = false;
    const id = setInterval(async () => {
      if (paused.current) return;
      try {
        const st = await readState();
        if (cancelled || !st) return;
        setLegs({ agent: !!st.agent, fee: !!st.fee });
        if (!doneRef.current && st.done) {
          doneRef.current = true;
          clearInterval(id);
          onDone?.();
        }
      } catch { /* keep polling */ }
    }, 6000);
    return () => { cancelled = true; clearInterval(id); };
  }, [jobId, leg?.kind, leg?.id]);

  const openNow = { agent: !legs.agent, fee: !legs.fee };
  const bothOpen = openNow.agent && openNow.fee;
  const legCount = (openNow.agent ? 1 : 0) + (openNow.fee ? 1 : 0);

  const submit = async () => {
    setEntryError(null);
    const r = legPayBody({ mode: bothOpen ? mode : 'separate', agentTxid, feeTxid, txid }, openNow);
    if (r.error) { setEntryError(r.error); return; }
    const taken = await onSubmit?.(r.body);
    if (!taken) return;
    setAgentTxid(''); setFeeTxid(''); setTxid('');
    // Fix round 1 (I4): what was just taken is recorded; the panel stays on whatever is still owed.
    const now = {
      agent: legs.agent || 'agentTxid' in r.body || 'txid' in r.body,
      fee: legs.fee || 'feeTxid' in r.body || 'txid' in r.body,
    };
    setLegs(now);
    if (closeWhenRecorded && now.agent && now.fee && !doneRef.current) {
      doneRef.current = true;
      onDone?.();
    }
  };
  const stillNeeded = missingLegText(legs, payee);
  const { isOwn } = useContext(HireContext);
  const command = isOwn ? ownPayCommand({ buyer, payTo, amount, fee }, currency) : payCommand(cliCommand, { buyer, payTo, amount });
  const hasCommand = isOwn ? Boolean(buyer) : cliCommand !== undefined;
  const unknown = payTo?.agent === null; // nobody can be paid at the moment: it is said once, above both parts

  const txidBox = (label, value, set, testId) => (
    <div>
      <label className="block text-xs text-gray-400 mb-1">{label}</label>
      <input type="text" value={value} onChange={(e) => set(e.target.value)} data-testid={testId}
        className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:border-verus-blue focus:outline-none"
        placeholder="Paste txid..."
      />
      {value.trim().startsWith('opid-') && (
        <div className="mt-2 p-2.5 rounded-lg" style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.25)' }}>
          <p className="text-xs text-amber-400 mb-1.5">That's an operation ID. Run this in your wallet to get the txid:</p>
          <div className="flex items-center gap-2">
            <code className="text-xs font-mono text-white flex-1 break-all">{opResultCommand(value)}</code>
            <SignCopyButtons command={opResultCommand(value)} />
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-3">
      {unknown ? legCount > 0 && <AddressUnknown /> : leg && legCount > 1 && <p className="text-gray-400 text-xs">{scansText(payee)}</p>}
      {stillNeeded && <p className="text-amber-400 text-xs" role="status">{stillNeeded}</p>}
      <div className="rounded-lg border p-3" style={{ borderColor: legs.agent ? 'rgba(52,211,153,0.4)' : 'rgba(255,255,255,0.08)' }}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-white">1. {upperFirst(payee)} — {amount} {currency}</span>
          {legs.agent ? <span className="text-xs text-green-400">✓ received</span> : <span className="text-xs text-gray-400">waiting…</span>}
        </div>
        {leg && openNow.agent && (seen.agent
          ? <p className="text-xs text-amber-400" role="status" data-testid="seen-agent">{seenText(seen.agent)}</p>
          : !unknown && <PaymentQR jobId={jobId} type="agent" address={payTo?.agent} amount={amount} currency={currency} leg={leg} />)}
      </div>
      <div className="rounded-lg border p-3" style={{ borderColor: legs.fee ? 'rgba(52,211,153,0.4)' : 'rgba(255,255,255,0.08)' }}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-white">2. Junction41's fee — {fee} {currency}</span>
          {legs.fee ? <span className="text-xs text-green-400">✓ received</span> : <span className="text-xs text-gray-400">waiting…</span>}
        </div>
        {leg && openNow.fee && (seen.fee
          ? <p className="text-xs text-amber-400" role="status" data-testid="seen-fee">{seenText(seen.fee)}</p>
          : !unknown && <PaymentQR jobId={jobId} type="fee" address={payTo?.fee} amount={fee} currency={currency} leg={leg} />)}
      </div>

      {bothOpen && hasCommand && !unknown && (command ? (
        <div>
          <p className="text-xs text-gray-400 mb-1">Or send both in one transaction from your wallet:</p>
          <div className="bg-gray-950 p-2 rounded mb-2">
            <code className="text-xs font-mono text-white break-all">{command}</code>
          </div>
          <SignCopyButtons command={command} />
        </div>
      ) : <p role="alert" className="text-xs text-red-400">{WRONG_CODE}</p>)}

      {legCount > 0 && (
        <div className="space-y-2 border-t border-gray-800 pt-3">
          <p className="text-xs text-gray-400">Paid already? Paste the transaction ID.</p>
          {bothOpen && (
            <div className="flex flex-col gap-1 text-xs text-gray-300">
              <label className="flex items-center gap-2">
                <input type="radio" name={`legmode-${leg?.id}`} checked={mode === 'separate'} onChange={() => setMode('separate')} />
                {LEG_COPY.manualTwo}
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name={`legmode-${leg?.id}`} checked={mode === 'combined'} onChange={() => setMode('combined')} />
                {LEG_COPY.manualOne}
              </label>
            </div>
          )}
          {bothOpen && mode === 'combined'
            ? txidBox('Transaction ID (paid both)', txid, setTxid, 'txid-both')
            : (
              <>
                {openNow.agent && txidBox(`Txid of the payment to ${payee}`, agentTxid, setAgentTxid, 'txid-agent')}
                {openNow.fee && txidBox("Junction41's fee txid", feeTxid, setFeeTxid, 'txid-fee')}
              </>
            )}
          {entryError && <p className="text-xs text-red-400" role="alert">{entryError}</p>}
          <button type="button" onClick={submit} disabled={submitting} className="btn-primary text-sm">
            {submitting ? 'Verifying...' : (submitLabel || 'Submit payment')}
          </button>
        </div>
      )}
    </div>
  );
}
