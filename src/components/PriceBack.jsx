import { amountText } from '../utils/currency';
import { refundTime } from '../utils/declined';
import { payeeUnnamed } from '../utils/payee';
import WarningBadge from './WarningBadge';

/** What goes back to the buyer after the seller's no: who owes it, how much, to whom and until when. For the seller, or whoever runs the sovagent. Ends a sentence that has named the buyer. */
export default function PriceBack({ job }) {
  return (
    <>
      {`${job.runBy ? `${payeeUnnamed(job.runBy)} owes` : 'you owe'} them the whole price back: `}
      <b>{`${amountText(job.amount)} ${job.currency}`}</b>, to <code>{job.buyerVerusId}</code><WarningBadge account={job.buyerVerusId} name="the buyer" />
      {`, ${refundTime(job)} once their payment is confirmed. `}
      {job.runBy ? 'It waits for the owner on their page “Run for you”.' : "Your dispatcher asks you to approve that, so don't send it by hand."}
    </>
  );
}
