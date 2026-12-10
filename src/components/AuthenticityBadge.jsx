// Search results and listing cards: the authenticity score and tier only (Task 9, ruling D1). While loading, or
// when the rating can't be read, it shows nothing rather than a guess: an outage is never a bad rating.
import useAuthenticity from '../hooks/useAuthenticity';
import { TierPill } from './AuthenticityParts';
import { roleSummary } from '../utils/authenticity';

export default function AuthenticityBadge({ identity, role = 'seller', size = 'sm' }) {
  const status = useAuthenticity(identity);
  if (status.state !== 'ok' && status.state !== 'none') return null;
  const sum = roleSummary(status.state === 'ok' ? status.view : null, role);
  return <TierPill tier={sum.tier} score={sum.score === null ? null : Math.round(sum.score)} size={size} />;
}
