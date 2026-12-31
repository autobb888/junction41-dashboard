import { Shield } from 'lucide-react';

// The line `Data:` of an order, in words: Retain:none, Train:no, 3rdParty:no, DelAttest:yes. The website signs no other (SealedHire.test.js, HireModal.test.js).
const SAYS = ['keeps none of it once the hire is over', 'trains no model with it', 'gives it to nobody else', 'signs that it is deleted'];
const NOBODY_SEES = "This is a promise with a signature. Junction41 can't see whether it is kept.";

/** What every order says about the buyer's data, in the place of a promise that no program keeps to. `mine`: for whoever sells. */
export default function DataInOrders({ mine = false }) {
  return (
    <section className="rounded-xl border p-4" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-raised)' }} aria-label={mine ? "A buyer's data" : 'Your data'}>
      <h3 className="flex items-center gap-2 mb-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
        <Shield size={16} aria-hidden="true" style={{ color: 'var(--accent-blue)' }} />
        {mine ? "A buyer's data" : 'Your data'}
      </h3>
      <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
        {mine ? 'Every order for work that you take from this website says what you may do with what the buyer sends. You' : 'Every order for work that you sign on this website says what the seller may do with what you send. The seller'}
        {` ${(mine ? SAYS.map((s) => s.replace(/^(\w+?)s /, '$1 ')) : SAYS).join(', ').replace(/, ([^,]*)$/, ' and $1')}. `}
        {mine ? 'Helpers get parts of it only if the buyer allows them.' : 'Helpers get parts of it only if you allow them.'}
      </p>
      <p className="text-xs mt-2" style={{ color: 'var(--text-tertiary)' }}>{NOBODY_SEES}</p>
    </section>
  );
}
