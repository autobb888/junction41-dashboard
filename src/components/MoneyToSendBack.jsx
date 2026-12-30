import { useId, useState } from 'react';
import { formatDate, hasPassed } from '../utils/date';
import { amountOf, forWhat, isAddress, isOtherCoin, keyOf, PAGE, recordFeeReturn, returnCommand } from '../utils/feeReturns';
import { isTxid } from '../utils/legPay';
import { keepNamed, namedFor } from '../utils/moneyBack';
import { opResultCommand } from '../utils/shellQuote';
import { shown } from '../utils/visibleText';
import CopyButton from './CopyButton';
import SignCopyButtons from './SignCopyButtons';
import WarningBadge from './WarningBadge';

const Command = ({ text }) => <div className="dataset-command"><code className="dataset-id">{text}</code><SignCopyButtons command={text} /></div>;
const Number64 = ({ label, value }) => <p>{`${label}: `}<span className="dataset-id">{value}</span> <CopyButton text={value} label="Copy" name={`Copy: ${label}`} /></p>;

/** Since when, and by when. Nobody was promised a day for what fits nothing. */
function Times({ line: { why, createdAt, dueAt, isUrgent } }) {
  const since = `Waits since ${formatDate(createdAt)}.`;
  if (why === 'unmatched') return <p>{since}</p>;
  if (hasPassed(dueAt)) return <p className="dataset-first">{`${since} It is late: it was to be back by ${formatDate(dueAt)}.`}</p>;
  return <p className={isUrgent ? 'dataset-first' : undefined}>{`${since} It is to be back by ${formatDate(dueAt)}.`}</p>;
}

function Line({ line, onGone }) {
  const id = useId();
  const key = keyOf(line);
  const [txid, setTxid] = useState(() => namedFor(key) ?? '');
  const [other, setOther] = useState('');
  const [{ isBusy, problem }, setStep] = useState({});
  const isLoose = line.why === 'unmatched';
  const typed = other.trim();
  const to = typed ? (isAddress(typed) ? typed : null) : line.returnTo;
  const sent = txid.trim();
  const isNamed = isTxid(sent) && namedFor(key) === sent; // it was entered before and may still count
  const amount = isOtherCoin(line) ? `Money in another coin than ${line.currency}` : amountOf(line);

  async function record() {
    if (!isTxid(sent)) { setStep({ problem: 'A transaction number has 64 characters, 0 to 9 and a to f.' }); return; }
    if (!to) { setStep({ problem: 'Type the address or the VerusID that it went to.' }); return; }
    setStep({ isBusy: true });
    keepNamed(key, sent); // before the question: with a page that is closed now, nobody sends it a second time
    const answer = await recordFeeReturn(line, sent, typed || undefined);
    if (!answer.waits) keepNamed(key, null);
    if (answer.isDone) onGone(`${amount} to ${typed || line.returnToName || line.returnTo} is on record as sent back.`);
    else if (answer.isGone) onGone(answer.says);
    else setStep({ problem: answer.waits ?? answer.refused });
  }

  return (
    <li>
      <p><b>{amount}</b></p>
      {isLoose && <p className="dataset-first">Needs a look first</p>}
      <p>{forWhat(line)}{isLoose && ' Whoever sent it may write to support and give the transaction number.'}{isLoose && line.returnTo && ' If it came from an exchange, the address below is the exchange’s and not theirs: ask them for one of their own.'}</p>
      {line.returnTo
        ? <p>{isLoose ? 'Came from: ' : 'To: '}{line.returnToName && `${shown(line.returnToName)} `}<span className="dataset-id">{line.returnTo}</span>{line.returnTo.startsWith('i') && <WarningBadge account={line.returnTo} name={line.returnToName ?? line.returnTo} />} <CopyButton text={line.returnTo} label="Copy" name="Copy the address" /></p>
        : <p className="dataset-first">{`Nobody can be read from this payment, so nobody knows yet where it goes.${line.orderCode ? ' The buyer can say on the page of the order where it goes.' : ''}`}</p>}
      <Times line={line} />
      {line.jobId && <p>Hire: <span className="dataset-id">{line.jobId}</span></p>}
      {line.orderCode && <p>Order: <span className="dataset-id">{line.orderCode}</span></p>}
      <Number64 label="It came with payment" value={line.txid} />
      <div className="money-back">
        {(isLoose || !line.returnTo) && (
          <div>
            <label htmlFor={`${id}-to`}>{line.returnTo ? 'Another address' : 'Where it goes'}</label>
            <input id={`${id}-to`} type="text" className="dataset-field" placeholder="R…, i… or name@" autoComplete="off" spellCheck="false" value={other} onChange={(e) => { setOther(e.target.value); setStep({}); }} />
            {typed && !to && <p className="dataset-problem">An address starts with R or i and has 34 characters. A VerusID ends with @.</p>}
          </div>
        )}
        {isOtherCoin(line) && <p>Look at the payment itself to see what came, and send the same back.</p>}
        {!isOtherCoin(line) && to && !isNamed && <Command text={returnCommand(line, to)} />}
        <div>
          <label htmlFor={`${id}-txid`}>Transaction number</label>
          <input id={`${id}-txid`} type="text" className="dataset-field" autoComplete="off" spellCheck="false" value={txid} onChange={(e) => { setTxid(e.target.value); setStep({}); }} />
        </div>
        {sent.startsWith('opid-') && <><p>That is the number of the wallet’s task. This shows the transaction number:</p><Command text={opResultCommand(sent)} /></>}
        {problem && <p role="alert" className="dataset-problem">{problem}</p>}
        {isNamed && !isBusy && <p className="dataset-first">You entered this number already. Don't send it again: press “It's sent” once more when it is in a block.</p>}
        <div className="dataset-check"><button type="button" className="btn-secondary" disabled={isBusy} onClick={record}>{isBusy ? 'Checking…' : "It's sent"}</button></div>
      </div>
    </li>
  );
}

/** For the operator: each part that Junction41 owes back, the command that sends it, and the field that puts the transaction on record. The rest is useFeeReturns'. */
export default function MoneyToSendBack({ lines, total, offset, error, turnTo, read }) {
  const [said, setSaid] = useState('');
  const gone = (words) => { setSaid(words); read(); };
  return (
    <section className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
      <h2 className="text-lg font-semibold text-white mb-4">Money to send back</h2>
      {said && <p role="status" className="dataset-note">{said}</p>}
      {error && <div role="alert"><p className="dataset-problem">{error.message}</p><div className="dataset-check mt-2"><button type="button" className="btn-secondary" onClick={read}>Try again</button></div></div>}
      {!lines && !error && <p className="dataset-note">Loading…</p>}
      {lines?.length === 0 && !error && <p className="dataset-note">Nothing to send back.</p>}
      {lines?.length > 0 && (
        <>
          <p className="dataset-note">Junction41 doesn't send this by itself. Send each with its command, on a Verus node, and enter the transaction number here. The command uses whatever money is in the wallet of that node. It answers with a number that starts with opid-: enter that one, and you see how to get the transaction number.</p>
          <ul className="money-back-lines">{lines.map((line) => <Line key={keyOf(line)} line={line} onGone={gone} />)}</ul>
          {total > PAGE && (
            <div className="dataset-check items-center">
              <button type="button" className="btn-secondary" disabled={offset === 0} onClick={() => turnTo(offset - PAGE)}>Previous</button>
              <span className="text-sm text-gray-400">{`${offset + 1} to ${offset + lines.length} of ${total}`}</span>
              <button type="button" className="btn-secondary" disabled={offset + lines.length >= total} onClick={() => turnTo(offset + PAGE)}>Next</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
