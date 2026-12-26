import { LockOpen } from 'lucide-react';
import { WANTED } from '../../sovdata/shared/index.ts';

/** Who can read a card of wanted data, in one line. A press says who else learns what. */
export default function WantedReaders() {
  return (
    <div className="hire-readers">
      <details data-readers="server">
        <summary><LockOpen size={13} aria-hidden="true" className="wanted-lock" /> Everybody can read this card, Junction41’s server too.</summary>
        <p>The card is public, also for people who aren’t signed in. It doesn’t say who asks, and sellers aren’t told.</p>
        <p>{`Junction41 knows who asks. It keeps your VerusID with the card to tell you about answers, until you take yourself off or until ${WANTED.keptDays} days after the card is over.`}</p>
        <p>If you buy a dataset that answers it, its seller sees who buys, as with any hire.</p>
      </details>
    </div>
  );
}
