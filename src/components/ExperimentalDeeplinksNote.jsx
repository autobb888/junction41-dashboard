import { EXPERIMENTAL_DEEPLINKS_PATH } from '../utils/walletProtocol';

/**
 * The phone setting every Verus Mobile 1.1 signing screen names (Task 6). A request that asks the wallet to sign
 * text (hire, review: a DataPacket) stays behind this switch, so there it is `required`. Sign-in and name claim work
 * without it, and the note says so while still naming the switch, because the next step (a hire or a review) needs it.
 * `why` replaces the reason (an identity update is behind the same switch: follow-up Task 10).
 */
export default function ExperimentalDeeplinksNote({ required = false, why = null, className = '' }) {
  return (
    <p data-testid="experimental-deeplinks-note" className={`text-amber-400/90 text-xs max-w-sm mx-auto leading-relaxed ${className}`}>
      On the phone, turn on <strong>{EXPERIMENTAL_DEEPLINKS_PATH}</strong>.{' '}
      {why || (required
        ? 'This request asks the wallet to sign text, and Verus Mobile 1.1 keeps that behind the switch.'
        : 'This step works without it, but hiring and reviews need it.')}
    </p>
  );
}
