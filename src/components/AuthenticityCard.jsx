// The authenticity score card for one identity and role (Task 9, ruling D1): seller and buyer profiles, the hire
// modal (the seller's card) and the incoming-job view (the buyer's card). It reads the public view
// (GET /v1/identity/:id/authenticity) and never blocks anything around it.
import useAuthenticity from '../hooks/useAuthenticity';
import AuthenticityCardView from './AuthenticityCardView';

export default function AuthenticityCard({ identity, role = 'seller', compact = false }) {
  const status = useAuthenticity(identity);
  if (status.state === 'absent') return null; // no identity yet: no claim, not even "New"
  return <AuthenticityCardView status={status} role={role} compact={compact} />;
}
