import { shortTime } from '../../utils/date';
import { OPEN_ROWS_GUIDE, openRowsCommand, rowsNow } from '../../utils/datasetOpen';
import CopyButton from '../CopyButton';

const Guide = () => <a href={OPEN_ROWS_GUIDE} target="_blank" rel="noopener noreferrer">How to open the rows</a>;

/** On the hire form, before anything is signed or paid. */
export function OpenRowsNotice() {
  return (
    <div className="dataset-open" data-notice>
      <p><b>This site cannot open the rows yet.</b> You open them with the Junction41 dispatcher, on your own computer, set up with the same identity that signs this hire.</p>
      <p>You can open them for 60 minutes after the seller delivers, which is usually right after your payment is confirmed. Set up the dispatcher before you hire.</p>
      <p>An identity that is only in your phone wallet cannot open them: the dispatcher needs its key. <Guide /></p>
    </div>
  );
}

/** For the buyer of a dataset hire: how to open the rows and until when. `answer` is the seller's count. */
export default function OpenRows({ job, answer }) {
  const rows = rowsNow(job, answer);
  if (!rows) return null;
  if (rows.state === 'closed') {
    return <p className="dataset-open">The rows of this hire are closed. They could be opened until it was confirmed or its review window ended.</p>;
  }
  const command = openRowsCommand(job.id);
  return (
    <div className="dataset-open">
      <p>
        {rows.state === 'soon'
          ? 'Once the seller marks this hire delivered, open the rows with the Junction41 dispatcher.'
          : <>Open the rows with the Junction41 dispatcher{rows.until && <> before <b>{shortTime(rows.until)}</b></>}.</>}
        {' '}This site cannot open them yet.
      </p>
      <div className="dataset-command"><code>{command}</code><CopyButton text={command} label="Copy" /></div>
      <p>Replace BUYER with your dispatcher’s name for the identity that made this hire: <code>j41-dispatcher buyers</code> lists them. <Guide /></p>
    </div>
  );
}
