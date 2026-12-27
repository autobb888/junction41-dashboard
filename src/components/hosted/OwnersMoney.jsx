import { useId, useState } from 'react';
import rules from '../../rules/defaults.json';
import { NATIVE_CURRENCY } from '../../utils/currency';
import { formatDate, formatDateTime } from '../../utils/date';
import { haveIt, sentBack } from '../../utils/hosted';
import { isTxid, onItsWay, unclearFor } from '../../utils/legPay';
import { coins } from '../../utils/packs';
import CopyButton from '../CopyButton';
import HostName from './HostName';
import DisputeModal from '../DisputeModal';
import RefundOnItsWay from '../RefundOnItsWay';
import RefundPayPanel from '../RefundPayPanel';
import UnclearRefunds from '../UnclearRefunds';
import WarningBadge from '../WarningBadge';

/** So long has a host to pass money on. */
const HOURS = rules.junction41['guest-pass-on'].value;
const inCoins = (amount) => coins(amount, NATIVE_CURRENCY);

/** The hire of a complaint, with what an answer has to name and nothing else: more of it isn't told to its owner. */
const hireOf = (c, guest) => ({
  id: c.jobId, jobHash: c.jobHash, amount: Number(c.amount), currency: c.currency, signedSteps: c.signedSteps, sellerVerusId: guest.sovagent, payment: {}, ...(c.sealed && { sealed: {} }),
});

/** Complaints that nobody has answered. Money back, and more money, are the owner's to say. */
export function Complaints({ guest, host, onDone }) {
  const [open, setOpen] = useState(null);
  return (
    <>
      <p>Only you can give money back or ask for more. <HostName guest={guest} /> can say no, or do the work again for nothing.</p>
      <ul className="pack-rows">
        {guest.hires.complaints.map((c) => (
          <li key={c.jobId}>
            <p><b>{c.raisedBy === 'sovagent' ? 'The sovagent complains about a buyer' : 'A buyer complains'}</b> {`about a hire for ${coins(c.amount, c.currency)}.${c.answerBy ? ` Answer until ${formatDateTime(c.answerBy)}.` : ''}`}</p>
            <p className="dataset-hint">{'Hire '}<span className="dataset-id">{c.jobId}</span></p>
            <button type="button" className="btn-primary" onClick={() => setOpen(c)}>Answer</button>
          </li>
        ))}
      </ul>
      {open && (
        <DisputeModal
          role="seller" owner={{ host, account: guest.host, warning: guest.warnings?.host }} job={hireOf(open, guest)} dispute={{ action: 'pending', raised_by: open.raisedBy === 'sovagent' ? guest.sovagent : 'buyer' }}
          onClose={() => setOpen(null)} onAction={onDone}
        />
      )}
    </>
  );
}

const WHY = {
  agreed: 'You agreed to it.', judged: 'The buyer paid you and didn\'t get what was agreed.', returned: 'The buyer paid you for something that didn\'t come about.',
  declined: 'The sovagent said no to the hire, and the buyer has paid for it.',
  warning: 'Nobody makes you pay it. But buyers see a warning until you do.',
};

/** A payment that came for nothing: Junction41 has no code for it, so it goes by hand. */
function Returned({ refund, onDone }) {
  const id = useId();
  const [txid, setTxid] = useState('');
  const [step, setStep] = useState({});
  async function name() {
    if (step.busy) return;
    if (!isTxid(txid.trim())) { setStep({ says: 'A transaction has 64 letters and digits.' }); return; }
    setStep({ busy: true });
    const { error } = await sentBack(refund.legId, txid.trim());
    if (error) setStep({ says: error.message });
    else onDone();
  }
  return (
    <div className="my-warning-pay">
      <UnclearRefunds list={refund.paymentAmbiguities} leg={`srefund:${refund.legId}`} />
      <p>{`Send ${inCoins(refund.amount)} to`} <code>{refund.to}</code><WarningBadge account={refund.to} name={refund.to} /> <CopyButton text={refund.to} /></p>
      <label htmlFor={id}>Transaction of the payment</label>
      <input id={id} type="text" className="dataset-field font-mono" value={txid} placeholder="64 letters and digits" onChange={(e) => { setTxid(e.target.value); setStep({}); }} />
      <button type="button" className="btn-secondary" aria-disabled={Boolean(step.busy)} onClick={name}>Name the transaction</button>
      {step.says && <p role="alert" className="dataset-problem">{step.says}</p>}
    </div>
  );
}

function Refund({ refund, onDone }) {
  const { paymentAmbiguities, paymentsSeen } = refund;
  const leg = refund.legId ? `srefund:${refund.legId}` : `refund:${refund.jobId}`;
  const seen = onItsWay(paymentsSeen, leg);
  const [isPressed, setIsPressed] = useState(false);
  const isOpen = isPressed || unclearFor(paymentAmbiguities, leg).length > 0; // to be read before they pay again
  return (
    <li>
      <p><b>{`${inCoins(refund.amount)} back to a buyer.`}</b> {WHY[refund.why] ?? ''}{refund.by && ` Pay it until ${formatDateTime(refund.by)}.`}</p>
      <p className="dataset-hint">{'Hire '}<span className="dataset-id">{refund.jobId}</span></p>
      {seen ? <RefundOnItsWay seen={seen} /> : !refund.to ? <p>The buyer hasn&apos;t said yet where to.</p> : !isOpen ? <button type="button" className="btn-primary" onClick={() => setIsPressed(true)}>Pay it back</button>
        : refund.legId ? <Returned refund={refund} onDone={onDone} />
          : <RefundPayPanel job={{ id: refund.jobId, currency: NATIVE_CURRENCY, buyerVerusId: refund.to, paymentAmbiguities }} owed={refund.amount} onRecorded={onDone} />}
    </li>
  );
}
export const Refunds = ({ guest, onDone }) => <ul className="pack-rows">{guest.hires.refunds.map((r) => <Refund key={r.legId ?? `${r.why}:${r.jobId}`} refund={r} onDone={onDone} />)}</ul>;

/** Payments that went to the sovagent itself, where the host has the key. Junction41 sees on the chain that the host passed them on; else the owner says that they have them. */
export function LandedThere({ guest, host, onDone }) {
  const [step, setStep] = useState({});
  async function say(jobId) {
    if (step.busy) return;
    setStep({ of: jobId, busy: true });
    const { error } = await haveIt(jobId);
    if (error) setStep({ of: jobId, says: error.message });
    else onDone();
  }
  return (
    <>
      <p>These buyers paid the sovagent itself and not you. <HostName guest={guest} />{` has the key there. They pass it on, and Junction41 sees that on the chain. Or you say that you have it. If neither happens for ${HOURS} hours, everybody sees a warning that ${host} kept money that belongs to you.`}</p>
      <ul className="pack-rows">
        {guest.waits.map((w) => (
          <li key={`${w.jobId}:${w.paidAt}`}>
            <p>{`${inCoins(w.amount)}, paid on ${formatDate(w.paidAt)}, for the hire `}<span className="dataset-id">{w.jobId}</span></p>
            {step.of !== w.jobId ? <button type="button" className="btn-secondary" onClick={() => !step.busy && setStep({ of: w.jobId })}>I have it</button> : (<>
              <p>{`Do you have these ${inCoins(w.amount)} from ${host}? You can't take it back.`}</p>
              <div className="dataset-check">
                <button type="button" className="btn-primary" aria-disabled={Boolean(step.busy)} onClick={() => say(w.jobId)}>Yes, I have it</button>
                <button type="button" className="btn-secondary" onClick={() => !step.busy && setStep({})}>Not yet</button>
              </div>
            </>)}
          </li>
        ))}
      </ul>
      {step.says && <p role="alert" className="dataset-problem">{step.says}</p>}
    </>
  );
}
