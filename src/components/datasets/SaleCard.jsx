import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useConfirmations } from '../../hooks/useConfirmations';
import { saleLines } from '../../sovdata/shared/index.ts';
import { fileSize } from '../../utils/chatMessage';
import { amountText } from '../../utils/currency';
import { rowsText } from '../../utils/listing';
import { orderCardId } from '../../utils/orderCard';
import { AWAY } from '../../utils/paymentState';
import { saleView } from '../../utils/saleStage';
import { escaped, shown } from '../../utils/visibleText';
import CopyButton from '../CopyButton';
import ReportPayment from './ReportPayment';

/** "214 rows, 61.0 KB, for 0.0214 VRSC and 0.00107 VRSC platform fee", as the server has it. */
function orderText({ sale, amount, currency, payment }) {
  const fee = payment?.feeAmount;
  const price = `for ${amountText(amount)} ${currency}${fee ? ` and ${amountText(fee)} ${currency} platform fee` : ''}`;
  if (!sale?.bytes) return `An order ${price}`;
  if (sale.buy !== 'whole') return `${rowsText(sale.rows, sale.bytes)}, ${price}`;
  return sale.rows > 0 ? `The whole dataset (${rowsText(sale.rows, sale.bytes)}) ${price}` : `A file of ${fileSize(sale.bytes)} ${price}`;
}

/** The lines of the terms that the buyer signed, as their wallet showed them: [name, value]. */
function orderLines({ datasetTerms }) {
  try {
    const terms = JSON.parse(datasetTerms.canonical);
    if (!terms.dataset) return [];
    return saleLines(terms).map((line) => { const at = line.indexOf(': '); return [line.slice(0, at), line.slice(at + 2)]; });
  } catch {
    return [];
  }
}

/** Where to order the same dataset again: on the seller's page, with the hire window open. */
function againPath({ sellerVerusId, serviceId, datasetTerms }) {
  const query = new URLSearchParams({ ...(serviceId && { listing: serviceId }), dataset: datasetTerms?.datasetId ?? '', action: 'hire' });
  return `/sovagent/${encodeURIComponent(sellerVerusId)}?${query}`;
}

/**
 * An order for a dataset: what its stage means for the one who looks at it, what became of the money, and what was
 * ordered. The swam manager, the job page and the job list draw this one card. Paying, cancelling, confirming and
 * disputing are beside it, in SaleActions. `onOpen` opens the data here, and `onUpdate` reads the order again; without them
 * the card has no button for that, and no place to report a payment. `away`: no news of the order comes from Junction41.
 */
export default function SaleCard({ job, away, onOpen, onUpdate }) {
  const { user } = useAuth();
  const seller = job.sellerVerusId === user?.verusId;
  const view = saleView(job, { seller, confirmations: useConfirmations(job) });
  const lines = orderLines(job);
  return (
    <div id={orderCardId(job.id)} tabIndex={-1} className="sale-card">
      <div role="status" className="sale-words">{view.words.map((text) => <p key={text}>{text}</p>)}</div>
      {view.note && <p>{`${seller ? 'Your dispatcher' : 'The seller'} wrote: “${escaped(shown(view.note))}”`}</p>}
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
      <details className="sale-order">
        <summary>{orderText(job)}</summary>
        {lines.length > 0 && <dl>{lines.map(([name, value], i) => <div key={i}><dt>{name}</dt> <dd>{value}</dd></div>)}</dl>}
      </details>
      {onUpdate && !seller && <ReportPayment job={job} view={view} onUpdate={onUpdate} />}
      {view.canOpen && onOpen && <button type="button" className="btn-primary" onClick={onOpen}>Open your data</button>}
      {view.askAgain && <Link to={againPath(job)} className="btn-secondary">Ask again</Link>}
    </div>
  );
}
