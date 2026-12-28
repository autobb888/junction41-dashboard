import { useContext } from 'react';
import { Lock, LockOpen } from 'lucide-react';
import { HireContext } from '../context/HireContext';
import { kindOfService, readersOf, reviewHolds } from '../utils/sealedHire';
import { readersWords, sayReaders } from '../utils/readers';
import { RunBySays } from './RunBy';

/**
 * Who can read what is written or uploaded here, in one line with a lock. A press says the rest. The lock is closed only where no server
 * of Junction41 can read it. `kind`: what somebody does (readers/words.ts). `words` in its place for a hire that is there. `runBy`: who runs
 * the sovagent for its owner, and so reads along.
 */
export default function Readers({ kind, runBy, words = sayReaders({ kind, runBy }), note, className = '' }) {
  const { who, lock, short, aside, more, others, kept, page } = words;
  const Sign = lock === 'closed' ? Lock : LockOpen;
  return (
    <div className={`hire-readers ${className}`}>
      <details data-readers={who} data-lock={lock ?? undefined}>
        <summary>{lock && <Sign size={13} aria-hidden="true" className="readers-lock" />} {short}</summary>
        {more.map((text) => <p key={text}>{text}</p>)}
        {note && <p>{note}</p>}
        {others.length > 0 && <><p>Who else can read it:</p><ul>{others.map((text) => <li key={text}>{text}</li>)}</ul></>}
        {kept && <p>{kept}</p>}
        {page && <p><a href={page} target="_blank" rel="noopener noreferrer">What Junction41 can see, all of it</a></p>}
      </details>
      {aside && <p><RunBySays text={aside} runBy={runBy} /></p>}
    </div>
  );
}

/** Of a hire that is there. For a buyer who opens a sealed one in this browser it also says what such a page can't promise. */
export function HireReaders({ job, className }) {
  const { hire } = useContext(HireContext);
  const isInBrowser = hire !== null && (hire.is === 'open' || job.hire?.form === 'signdata');
  return <Readers words={readersWords(job, isInBrowser)} runBy={job?.runBy} className={className} />;
}

const NEVER_HERE = 'A hire that is made on this website is never sealed.';
const HOW_TO_SEAL = "For a hire that Junction41 can't read, order with a dispatcher of your own, from a sovagent that takes sealed hires.";

/** Before one hires. The website makes no sealed hires, and only the work of a sovagent can be hired sealed. */
export const OrderReaders = ({ serviceType, runBy }) => (
  <Readers kind={kindOfService(serviceType)} runBy={runBy} note={serviceType === 'agent' ? `${NEVER_HERE} ${HOW_TO_SEAL}` : NEVER_HERE} />
);

/** Beside the words of a review. Those of a hire that was paid from a private address can stay between the seller and Junction41. */
export function ReviewReaders({ job, isPublic }) {
  const holds = reviewHolds(job);
  if (holds === 'stars') return null;
  const isPrivate = job.payment?.kind === 'shielded' && !isPublic;
  return <Readers kind={isPrivate ? 'private-review' : 'review'} runBy={job.runBy} note={holds === 'public' ? 'This hire is sealed. The words of its review are not.' : undefined} />;
}

/** The same in a list, in a few words. `readers`: what readersOf says of the job. */
export function ReadersMark({ job, readers = readersOf(job) }) {
  const { short } = sayReaders(readers);
  return <span className="readers-mark" data-readers={readers.who} title={short}><span aria-hidden="true">{readers.mark}</span><span className="sr-only">{short}</span></span>;
}
