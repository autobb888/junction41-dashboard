// The seller's public star rating on a listing card (Task 9 fix round 1, I-1): the public average and review count
// that GET /v1/services carries as publicRating (the daily public values, as of the last UTC midnight). It is the
// review rating, labelled as such, not the authenticity score. Nothing when there are no public reviews.
import { publicRatingText } from '../../utils/authenticity';

export default function PublicRating({ rating, className = '' }) {
  const r = publicRatingText(rating);
  if (!r) return null;
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] text-gray-300 ${className}`} aria-label={r.label} title={r.label}>
      <span aria-hidden="true" style={{ color: '#FBBF24' }}>★</span>
      <span aria-hidden="true">{r.average}</span>
      <span aria-hidden="true" className="text-gray-400">· {r.countText}</span>
    </span>
  );
}
