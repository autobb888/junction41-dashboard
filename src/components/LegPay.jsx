import { useContext, useState } from 'react';
import AddressUnknown from './AddressUnknown';
import PaymentQR from './PaymentQR';
import SignCopyButtons from './SignCopyButtons';
import { opResultCommand } from '../utils/shellQuote';
import { usePaidParts } from '../hooks/usePaidParts';
import { useTimeOver } from '../hooks/useTimeOver';
import { takesExtensionPay } from '../utils/extensionFlow';
import { COMES_BACK, IF_MEANT, legFee, legPayBody, LEG_COPY, missingLegText, NOTHING_LEFT, seenText, twoCodesText } from '../utils/legPay';
import { WRONG_CODE } from '../utils/payCode';
import { HireContext } from '../context/HireContext';
import { ownPayCommand, payCommand } from '../utils/payCommand';
import { payeeText, upperFirst } from '../utils/payee';
import { isRental } from '../utils/sealedHire';

/** One of the two parts: its code (`children`), or what became of it. `seen`: it was seen and waits for its confirmations. */
export function PartToPay({ title, side, isHere, seen, children }) {
  return (
    <div className="rounded-lg border p-3" style={{ borderColor: isHere ? 'rgba(52,211,153,0.4)' : 'rgba(255,255,255,0.08)' }}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium text-white">{title}</span>
        {isHere ? <span className="text-xs text-green-400">✓ received</span> : !seen && <span className="text-xs text-gray-400">waiting…</span>}
      </div>
      {!isHere && (seen ? <p className="text-xs text-amber-400" role="status" data-testid={`seen-${side}`}>{seenText(seen)}</p> : children)}
    </div>
  );
}

const TOO_LATE = `The time of this rental is over, so no more time can be paid for. If you have paid one part of it already, it ${COMES_BACK}`;
const GONE = `This can't be paid any more. If you have paid one part of it already, it ${COMES_BACK}`;
const IN_DISPUTE = "There is a dispute, so this can't be paid now. Don't send anything for it.";

/**
 * Follow-up Task 8: pay an extension, budget top-up, rework or paid reactivation from Verus Mobile.
 *
 * The hire's two-scan panel (PayBothPanel), for a leg: one one-output VerusPay invoice per open side (the sovagent's
 * labour, then the 5% platform fee), each at the leg's stored amount. The payment watcher records each leg as it
 * lands; this panel reads the leg (`readState`) every few seconds and calls onDone once it is paid. The CLI's one
 * combined transaction stays (`cliCommand`), and a txid can be pasted by hand, saying which leg it paid.
 *
 * Props:
 *   job                        as the page has it now (hooks/usePaidParts.js)
 *   leg { kind: 'extension' | 'rework' | 'reactivation', id }, currency
 *   amount, payTo              what the buyer agreed to pay, and to whom (utils/payCode.js payTo): the codes are held against both
 *   fee                        Junction41's part; without it, 5% of the amount
 *   payee                      the same person in words (utils/payee.js)
 *   open { agent, fee }        the legs unpaid when the panel opened (a recorded leg gets no scan and no box)
 *   above                      what says how to pay in another way. It stands above the codes, until one of the two is on its way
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
export default function LegPayPanel({ job, leg, amount, payTo, fee = legFee(amount), payee = payeeText(), currency, open, cliCommand, buyer, readState, onSubmit, onDone, closeWhenRecorded, submitting, submitLabel, above }) {
  const first = { agent: open?.agent ?? true, fee: open?.fee ?? true };
  // A part that was seen has no code, no command and no field any more, so that nobody pays it twice.
  const { recorded, seen, left, unclear, isGone, setRecorded, finish } = usePaidParts({ job, jobId: job.id, leg, recorded: { agent: !first.agent, fee: !first.fee }, readRecorded: readState, onDone });
  const [mode, setMode] = useState('separate');
  const [agentTxid, setAgentTxid] = useState('');
  const [feeTxid, setFeeTxid] = useState('');
  const [txid, setTxid] = useState('');
  const [entryError, setEntryError] = useState(null);

  const bothOpen = left.agent && left.fee;
  const legCount = (left.agent ? 1 : 0) + (left.fee ? 1 : 0);
  const isUntouched = left.agent === first.agent && left.fee === first.fee;

  const submit = async () => {
    setEntryError(null);
    const r = legPayBody({ mode: bothOpen ? mode : 'separate', agentTxid, feeTxid, txid }, left);
    if (r.error) { setEntryError(r.error); return; }
    const taken = await onSubmit?.(r.body);
    if (!taken) return;
    setAgentTxid(''); setFeeTxid(''); setTxid('');
    // Fix round 1 (I4): what was just taken is recorded; the panel stays on whatever is still owed.
    const now = {
      agent: recorded.agent || 'agentTxid' in r.body || 'txid' in r.body,
      fee: recorded.fee || 'feeTxid' in r.body || 'txid' in r.body,
    };
    setRecorded(now);
    if (closeWhenRecorded && now.agent && now.fee) finish();
  };
  const stillNeeded = unclear.agent && left.fee ? `${IF_MEANT}.` : missingLegText({ agent: !left.agent, fee: !left.fee }, payee);
  const { isOwn } = useContext(HireContext);
  const command = isOwn ? ownPayCommand({ buyer, payTo, amount, fee }, currency) : payCommand(cliCommand, { buyer, payTo, amount });
  const hasCommand = isOwn ? Boolean(buyer) : cliCommand !== undefined;
  const isMore = leg?.kind === 'extension';
  const isLate = useTimeOver(job) && isRental(job) && isMore; // what is paid from now on buys no time, and goes back
  /** Why nothing can be paid here any more, or null. */
  const ended = isLate ? TOO_LATE : isMore && job.status === 'disputed' ? IN_DISPUTE : isGone || (isMore && !takesExtensionPay(job)) ? GONE : null;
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
      {isUntouched && !ended && above}
      {ended ? legCount > 0 && <p className="text-amber-400 text-xs" role="status">{ended}</p> : unknown ? legCount > 0 && <AddressUnknown /> : leg && legCount > 1 && <p className="text-gray-400 text-xs">{twoCodesText(payee)}</p>}
      {stillNeeded && !ended && <p className="text-amber-400 text-xs" role="status">{stillNeeded}</p>}
      <PartToPay title={`1. ${upperFirst(payee)} — ${amount} ${currency}`} side="agent" isHere={recorded.agent} seen={seen.agent}>
        {leg && !unknown && !ended && <PaymentQR jobId={job.id} type="agent" address={payTo?.agent} amount={amount} currency={currency} leg={leg} />}
      </PartToPay>
      <PartToPay title={`2. Junction41's fee — ${fee} ${currency}`} side="fee" isHere={recorded.fee} seen={seen.fee}>
        {leg && !unknown && !ended && <PaymentQR jobId={job.id} type="fee" address={payTo?.fee} amount={fee} currency={currency} leg={leg} />}
      </PartToPay>
      {legCount === 0 && !unclear.agent && !unclear.fee && <p className="text-gray-400 text-xs" role="status">{NOTHING_LEFT}</p>}

      {bothOpen && hasCommand && !unknown && !ended && (command ? (
        <div>
          <p className="text-xs text-gray-400 mb-1">Or send both in one transaction from your wallet:</p>
          <div className="bg-gray-950 p-2 rounded mb-2">
            <code className="text-xs font-mono text-white break-all">{command}</code>
          </div>
          <SignCopyButtons command={command} />
        </div>
      ) : <p role="alert" className="text-xs text-red-400">{WRONG_CODE}</p>)}

      {legCount > 0 && (!ended || isLate) && ( // one from before the end of the time can still be named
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
                {left.agent && txidBox(`Txid of the payment to ${payee}`, agentTxid, setAgentTxid, 'txid-agent')}
                {left.fee && txidBox("Junction41's fee txid", feeTxid, setFeeTxid, 'txid-fee')}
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
