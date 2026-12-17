import { useDialog } from '../../hooks/useDialog';
import { canPayIn, NATIVE_CURRENCY } from '../../utils/currency';
import { OPEN_ROWS_GUIDE } from '../../utils/datasetOpen';
import CopyButton from '../CopyButton';

/**
 * Instead of the hire form, for a seller without a catalog. Its dataset is sold by the question: every row that matches, at
 * one price each, and a payment for fewer opens none of them. The site cannot ask how many match, so a hire from here could
 * be paid for and open nothing. The dispatcher asks first: `hire` with another amount than the exact price is refused, with
 * that price in the answer, before anything is signed.
 */
export default function PricedByMatches({ service, sellerId, onClose }) {
  const ref = useDialog(onClose);
  const price = Number(service.price);
  const command = `j41-dispatcher hire BUYER ${sellerId} --q "red delicious" --amount ${price}`;
  const [start, ...options] = command.split(/ (?=--)/); // a line breaks before an option, not inside it
  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-50 sm:p-4" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="How to hire this dataset" className="bg-gray-800 rounded-t-xl sm:rounded-xl max-w-2xl w-full max-h-[95vh] sm:max-h-[90vh] overflow-y-auto overscroll-contain" onClick={(e) => e.stopPropagation()}>
        <div className="p-6 border-b border-gray-700 flex justify-between items-start">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-white">How to hire this dataset</h2>
            <p className="text-gray-400 mt-1 break-words">{service.name}</p>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-white text-2xl" aria-label="Close">×</button>
        </div>
        <div className="dataset-open p-6" style={{ maxWidth: 'none' }}>
          <p><b>This dataset cannot be hired on this site.</b> {`It is priced by the number of rows that match your question: ${price} ${service.currency} per row. This site cannot ask the seller how many match yet, so it cannot tell you what a hire costs.`}</p>
          {canPayIn(service.currency) ? (
            <>
              <p>The Junction41 dispatcher asks the seller for the exact price first, before you sign or pay anything:</p>
              <div className="dataset-command"><code>{start}{options.map((o) => <span key={o}> <span className="whitespace-nowrap">{o}</span></span>)}</code><CopyButton text={command} label="Copy" /></div>
              <p>Put your own question in place of red delicious. If more than one row matches, the dispatcher hires nothing and names the exact price: run it again with that amount. With <code className="whitespace-nowrap">--pay</code> it also pays; without it, it only makes the hire.</p>
              <p>Replace BUYER with your dispatcher’s name for your identity: <code>j41-dispatcher buyers</code> lists them. <a href={OPEN_ROWS_GUIDE} target="_blank" rel="noopener noreferrer">How to hire a dataset and open its rows</a></p>
            </>
          ) : <p>{`It is priced in ${service.currency}. Only ${NATIVE_CURRENCY} can be paid on Junction41.`}</p>}
        </div>
      </div>
    </div>
  );
}
