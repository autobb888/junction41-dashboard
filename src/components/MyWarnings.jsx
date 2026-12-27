import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { I_ADDRESS } from '../offers/form.ts';
import rules from '../rules/defaults.json';
import { amountText } from '../utils/currency';
import { formatDate } from '../utils/date';
import { fetchWithin, jsonBody, PRESS_LIMIT_MS } from '../utils/fetchWithin';
import { isTxid, onItsWay } from '../utils/legPay';
import CopyButton from './CopyButton';
import Readers from './Readers';
import RefundOnItsWay from './RefundOnItsWay';
import UnclearRefunds from './UnclearRefunds';
import WarningBadge from './WarningBadge';

const MAX_SAYS = rules.junction41['warning-text'].value;
const NO_ANSWER = 'There was no answer from Junction41. Try again.';

/** The seller's sentence beside a warning. */
function Says({ warning }) {
  const id = useId();
  const [text, setText] = useState(warning.sellerSays ?? '');
  const [saved, setSaved] = useState(warning.sellerSays ?? '');
  const [step, setStep] = useState({});
  async function save() {
    if (step.busy) return;
    setStep({ busy: true });
    try {
      const { sellerSays } = await fetchWithin(`/v1/me/warnings/${encodeURIComponent(warning.id)}`, { method: 'PUT', ms: PRESS_LIMIT_MS, ...jsonBody({ says: text.trim() || null }) });
      setText(sellerSays ?? '');
      setSaved(sellerSays ?? '');
      setStep({ done: true });
    } catch (err) { setStep({ says: err.says ?? NO_ANSWER }); }
  }
  return (
    <div className="my-warning-says">
      <label htmlFor={id}>{`One sentence of yours beside it (at most ${MAX_SAYS} characters, without names or addresses)`}</label>
      <textarea id={id} className="dataset-field" rows={2} maxLength={MAX_SAYS} value={text} onChange={(e) => { setText(e.target.value); setStep({}); }} />
      <Readers kind="public-words" />
      <div className="dataset-check">
        <button type="button" className="btn-secondary" aria-disabled={Boolean(step.busy) || text.trim() === saved} onClick={text.trim() === saved ? undefined : save}>Save the sentence</button>
        <span role="status">{step.done ? 'Saved.' : ''}</span>
      </div>
      {step.says && <p role="alert" className="dataset-problem">{step.says}</p>}
    </div>
  );
}

/** Money that goes back after the hire is over: the seller sends it with a wallet and names the transaction. */
function PayBack({ warning, onPaid }) {
  const id = useId();
  const [job, setJob] = useState(); // null: it can't be read
  const [txid, setTxid] = useState('');
  const [step, setStep] = useState({});
  const { jobId, payBack } = warning;
  useEffect(() => {
    let stopped = false;
    fetchWithin(`/v1/jobs/${encodeURIComponent(jobId)}`, { ms: PRESS_LIMIT_MS }).catch(() => null)
      .then((read) => { if (!stopped) setJob(read?.id === jobId && I_ADDRESS.test(read.buyerVerusId) ? read : null); });
    return () => { stopped = true; };
  }, [jobId]);
  async function name() {
    if (step.busy) return;
    if (!isTxid(txid.trim())) { setStep({ says: 'A transaction has 64 letters and digits.' }); return; }
    setStep({ busy: true });
    try {
      await fetchWithin(`/v1/jobs/${encodeURIComponent(jobId)}/dispute/refund-txid`, { method: 'POST', ms: PRESS_LIMIT_MS, ...jsonBody({ txid: txid.trim() }) });
      onPaid();
    } catch (err) { setStep({ says: err.says ?? NO_ANSWER }); }
  }
  if (job === undefined) return <p role="status">Reading whom this pays…</p>;
  if (!job) return <p role="alert" className="dataset-problem">This page couldn&apos;t read whom this pays. Open the hire.</p>;
  const seen = onItsWay(job.refundsSeen, `refund:${jobId}`);
  if (seen) return <RefundOnItsWay seen={seen} />;
  return (
    <div className="my-warning-pay">
      <UnclearRefunds list={job.paymentAmbiguities} leg={`refund:${jobId}`} />
      <p>{`Send ${amountText(payBack)} ${job.currency} to the buyer's VerusID:`} <code>{job.buyerVerusId}</code><WarningBadge account={job.buyerVerusId} name="the buyer" /> <CopyButton text={job.buyerVerusId} /></p>
      <p>Send it from your sovagent&apos;s own addresses. Junction41 holds the payment against the chain, and then the warning goes.</p>
      <label htmlFor={id}>Transaction of the payment</label>
      <input id={id} type="text" className="dataset-field font-mono" value={txid} placeholder="64 letters and digits" onChange={(e) => { setTxid(e.target.value); setStep({}); }} />
      <button type="button" className="btn-secondary" aria-disabled={Boolean(step.busy)} onClick={name}>Name the transaction</button>
      {step.says && <p role="alert" className="dataset-problem">{step.says}</p>}
    </div>
  );
}

function Warning({ warning, onPaid }) {
  const [isPaying, setIsPaying] = useState(false);
  return (
    <li className="my-warning">
      <p><b>{warning.what}</b> {`Noted on ${formatDate(warning.notedAt)}.`} {warning.jobId && <Link to={`/jobs/${encodeURIComponent(warning.jobId)}`}>Open the hire</Link>}</p>
      <p>{warning.goesWhen}</p>
      {warning.jobId && warning.payBack > 0 && (isPaying ? <PayBack warning={warning} onPaid={onPaid} />
        : <button type="button" className="btn-secondary" onClick={() => setIsPaying(true)}>I pay it back</button>)}
      {warning.id && <Says warning={warning} />}
    </li>
  );
}

/**
 * On one's own page: what others are warned of, and what makes it go. What is about the account and not about one hire has no id
 * (there is one of its kind at most for the account itself, and one for it `as` a host and `as` an owner), and takes no sentence. Nothing where there is none, or where Junction41 doesn't know the address.
 */
export default function MyWarnings() {
  const [read, setRead] = useState({ state: 'reading', rows: [] });
  const turn = useRef(0);
  function load() {
    const mine = ++turn.current;
    fetchWithin('/v1/me/warnings', { ms: PRESS_LIMIT_MS })
      .then((rows) => ({ state: 'ready', rows: Array.isArray(rows) ? rows : [] }), (err) => ({ state: err.status === 404 ? 'ready' : 'failed', rows: [] })) // an older Junction41 doesn't know the address
      .then((next) => { if (turn.current === mine) setRead(next); });
  }
  useEffect(() => { load(); return () => { turn.current += 1; }; }, []);
  if (read.state === 'failed') return <p role="alert" className="seller-warnings-unread">This page couldn&apos;t look whether there is a warning about you. <button type="button" onClick={load}>Try again</button></p>;
  if (read.rows.length === 0) return null;
  return (
    <section className="seller-warnings my-warnings" aria-label="Others see a warning about you">
      <h2><AlertTriangle size={16} aria-hidden="true" /> Others see a warning about you</h2>
      <p>It says what happened, how often and when the last time was, never who.</p>
      <ul>{read.rows.map((warning) => <Warning key={warning.id ?? `${warning.as}:${warning.kind}`} warning={warning} onPaid={load} />)}</ul>
    </section>
  );
}
