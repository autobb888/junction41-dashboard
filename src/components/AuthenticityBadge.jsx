// Search results and listing cards: the authenticity score and tier only (Task 9, ruling D1). While loading, or
// when the rating can't be read, it shows nothing rather than a guess: an outage is never a bad rating.
//
// A list page passes `summary`, the { tier, score } its listing row already carries (GET /v1/services
// sellerAuthenticity), and the badge reads nothing (fix round 1, I-1). `summary={null}` (a row without one) shows
// nothing. Without a `summary` prop the badge reads the identity's public view itself.
import useAuthenticity from '../hooks/useAuthenticity';
import { TierPill } from './AuthenticityParts';
import { roleSummary } from '../utils/authenticity';

function Pill({ tier, score, size }) {
  return <TierPill tier={tier} score={typeof score === 'number' ? Math.round(score) : null} size={size} />;
}

function LiveBadge({ identity, role, size }) {
  const status = useAuthenticity(identity);
  if (status.state !== 'ok' && status.state !== 'none') return null;
  const sum = roleSummary(status.state === 'ok' ? status.view : null, role);
  return <Pill tier={sum.tier} score={sum.score} size={size} />;
}

export default function AuthenticityBadge({ identity, role = 'seller', size = 'sm', summary }) {
  if (summary !== undefined) return summary ? <Pill tier={summary.tier} score={summary.score} size={size} /> : null;
  return <LiveBadge identity={identity} role={role} size={size} />;
}
