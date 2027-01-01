import { useContext } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { HireContext } from '../../context/HireContext';
import { useConfirmations } from '../../hooks/useConfirmations';
import { useKeepMarks } from '../../hooks/usePaymentMark';
import { saleLines } from '../../sovdata/shared/index.ts';
import { fileSize } from '../../utils/chatMessage';
import { amountText } from '../../utils/currency';
import { isSkill, saidOf, toBuyer } from '../../utils/goods';
import { rowsText } from '../../utils/listing';
import { orderCardId } from '../../utils/orderCard';
import { AWAY } from '../../utils/paymentState';
import { saleView } from '../../utils/saleStage';
import { isSealed } from '../../utils/sealedHire';
import { escaped, shown } from '../../utils/visibleText';
import CopyButton from '../CopyButton';
import OpenSale from './OpenSale';
import OpenSealedSale from './OpenSealedSale';
import ReportPayment from './ReportPayment';

/** "214 rows, 61.0 KB, for 0.0214 VRSC and Junction41's fee of 0.00107 VRSC", as the server has it. */
function orderText({ sale, amount, currency, payment }) {
  const fee = payment?.feeAmount;
  const price = `for ${amountText(amount)} ${currency}${fee ? ` and Junction41's fee of ${amountText(fee)} ${currency}` : ''}`;
  if (!sale?.bytes) return `An order ${price}`;
  if (sale.buy !== 'whole') return `${rowsText(sale.rows, sale.bytes)}, ${price}`;
  return sale.rows > 0 ? `The whole dataset (${rowsText(sale.rows, sale.bytes)}) ${price}` : `A ${isSkill(sale) ? 'skill' : 'file'} of ${fileSize(sale.bytes)} ${price}`;
}

/** The lines of the terms that the buyer signed, as their wallet showed them. */
function signedLines({ datasetTerms, sale }) {
  try {
    const terms = JSON.parse(datasetTerms.canonical);
    return terms.dataset ? saleLines(terms, sale?.kind) : [];
  } catch {
    return [];
  }
}

/** What was ordered: [name, value]. `sealed`: the order as this browser has opened it, of a hire that Junction41 can't read (src/hires/sale.js). */
const orderLines = (job, sealed) => (sealed?.lines ?? signedLines(job)).map((line) => { const at = line.indexOf(': '); return [line.slice(0, at), line.slice(at + 2)]; });

/** Where to order the same dataset again: on the seller's page, with the hire window open. A skill has its card there, which leads to its own page. Without knowing which it was, the page alone. */
function againPath({ sellerVerusId, serviceId, datasetTerms }, sealed) {
  const dataset = sealed?.datasetId ?? datasetTerms?.datasetId;
  const query = new URLSearchParams({ ...(serviceId && { listing: serviceId }), ...(dataset && { dataset, action: 'hire' }) });
  return `/sovagent/${encodeURIComponent(sellerVerusId)}?${query}`;
}

/** In place of opening it, where the buyer's order isn't open here. */
const opensWhere = (hire) => (hire?.byProgram ? 'The program that made this hire opens it.' : 'It opens here once this hire is open in this browser.');

/**
 * An order for a dataset: what its stage means for the one who looks at it, what became of the money, and what was
 * ordered. The swam manager, the job page and the job list draw this one card. Paying, cancelling, confirming and
 * disputing are beside it, in SaleActions. `onUpdate` reads the order again; without it the data isn't opened here, and no
 * payment is reported. `onDispute` opens the window of a dispute. `onUnsaved` hears whether data is open here that isn't saved.
 * `away`: no news of the order comes from Junction41.
 */
export default function SaleCard({ job, away, onUpdate, onDispute, onUnsaved }) {
  const { user } = useAuth();
  const seller = job.sellerVerusId === user?.verusId;
  const view = saleView(job, { seller, confirmations: useConfirmations(job) });
  const { hire } = useContext(HireContext);
  const sealed = isSealed(job);
  const lines = orderLines(job, hire?.sale);
  const Open = sealed ? OpenSealedSale : OpenSale;
  const isReleased = Boolean(onUpdate) && job.sale?.stage === 'released';
  useKeepMarks(job.id, seller ? {} : view.parts); // here: a buyer always has this card, and not always the payment open
  return (
    <div id={orderCardId(job.id)} tabIndex={-1} className="sale-card">
      <div role="status" className="sale-words">{view.words.map((text) => <p key={text}>{text}</p>)}</div>
      {view.note && <p>{`${seller ? 'The buyer reads this note' : 'The seller wrote'}: “${escaped(shown(view.note))}”`}</p>}
      {/* Read out note by note: in one piece, every change would bring all the transactions again. */}
      <div role="status" aria-atomic="false" className="sale-notes">
        {away && <p className="sale-warning">{view.step ? AWAY.paying : AWAY.else}</p>}
        {view.money.map(({ text, txids }) => (
          <div key={text + txids} className="sale-money">
            <p>{text}</p>
            {txids.map((txid) => <p key={txid}>Transaction <code>{txid}</code></p>)}
          </div>
        ))}
      </div>
      {view.command && (<>
        <div className="dataset-command"><code>{view.command}</code><CopyButton text={view.command} label="Copy" /></div>
        <p>Replace BUYER with your dispatcher&apos;s name for this identity: <code>j41-dispatcher buyers</code> lists them.</p>
      </>)}
      {/* Before the data is ready, and before it is paid. Afterwards the words of a dispute count. */}
      {!view.over && job.sale?.ifBad && job.sale.stage !== 'released' && (view.payable || !['sealed', 'expired'].includes(view.state)) && <p className="dataset-hint">{(seller ? saidOf : toBuyer)(job.sale, job.sale.ifBad.text)}</p>}
      <details className="sale-order">
        <summary>{orderText(job)}</summary>
        {lines.length > 0 && <dl>{lines.map(([name, value], i) => <div key={i}><dt>{name}</dt> <dd>{value}</dd></div>)}</dl>}
      </details>
      {onUpdate && !seller && <ReportPayment job={job} view={view} onUpdate={onUpdate} />}
      {isReleased && sealed && !seller && !job.sale.isOpenHere && !job.sale.partsDeletedAt && <p>{opensWhere(hire)}</p>}
      {isReleased && <Open job={job} canOpen={view.canOpen} onUpdate={onUpdate} onDispute={onDispute} onUnsaved={onUnsaved} />}
      {view.askAgain && <Link to={againPath(job, hire?.sale)} className="btn-secondary">Ask again</Link>}
    </div>
  );
}
