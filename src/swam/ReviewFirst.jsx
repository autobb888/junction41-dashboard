import Panel from './Panel';
import { useSellerName } from './useSellerName';
import WarningBadge from '../components/WarningBadge';

/** You pressed close on a project whose review you still owe. It stays open, and this says why. */
export default function ReviewFirst({ project, onReview, onClose }) {
  const { short } = useSellerName(project.root);
  return (
    <Panel title="Your review comes first" onClose={onClose}>
      <p className="swam-pick-note">
        {short}<WarningBadge account={project.root.verusId} name={short} /> has delivered <b>{project.title}</b>. The tab stays open until you send your review.
      </p>
      <div className="flex gap-2">
        <button type="button" className="btn-primary text-sm" onClick={onReview}>Leave a review</button>
        <button type="button" className="btn-secondary text-sm" onClick={onClose}>Not now</button>
      </div>
    </Panel>
  );
}
