import { saleView } from '../../utils/saleStage';

/** The colour of a job's status that says the same. An order that wasn't paid in time reads `cancelled`, and isn't over. */
function colourOf({ state, over }, status) {
  if (over) return 'cancelled';
  if (state === 'failed') return 'disputed';
  return ['expired', 'paying'].includes(state) ? 'accepted' : status;
}

/** The name of an order's stage, where other work shows its status. */
export default function SaleBadge({ job, seller }) {
  const view = saleView(job, { seller });
  return <span className={`badge whitespace-nowrap badge-${colourOf(view, job.status)}`}>{view.title}</span>;
}
