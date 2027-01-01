import { useContext } from 'react';
import { Lock, LockOpen } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { HireContext } from '../context/HireContext';
import { readersOf, reviewHolds } from '../utils/sealedHire';
import { readersWords, sayReaders } from '../utils/readers';
import { RunBySays } from './RunBy';

/**
 * Who can read what is written or uploaded here, in one line with a lock. A press says the rest. The lock is closed only where no server
 * of Junction41 can read it. `kind`: what somebody does (readers/words.ts). `words` in its place for a hire that is there. `runBy`: who runs
 * the sovagent for its owner, and so reads along. `helpers`: the buyer allows them, and they read parts of it.
 */
export default function Readers({ kind, runBy, helpers, words = sayReaders({ kind, runBy, helpers }), note, className = '' }) {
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

/** Of a hire that is there, for its side that is signed in. For a buyer who opens a sealed one in this browser it also says what such a page can't promise. */
export function HireReaders({ job, className }) {
  const { user } = useAuth();
  const { hire } = useContext(HireContext);
  const isInBrowser = hire !== null && (hire.is === 'open' || job.hire?.form === 'signdata');
  return <Readers words={readersWords(job, user?.verusId, isInBrowser)} runBy={job?.runBy} className={className} />;
}

/** Beside the words of a review. Those of a hire that was paid from a private address can stay between the seller and Junction41. */
export function ReviewReaders({ job, isPublic }) {
  const holds = reviewHolds(job);
  if (holds === 'stars') return null;
  const isPrivate = job.payment?.kind === 'shielded' && !isPublic;
  return <Readers kind={isPrivate ? 'private-review' : 'review'} runBy={job.runBy} note={holds === 'public' ? 'This hire is sealed. The words of its review are not.' : undefined} />;
}

/** The same in a list, in a few words. `readers`: what readersOf says of the job. */
export function ReadersMark({ job, readers = readersOf(job) }) {
  const { user } = useAuth();
  const { short } = sayReaders(readers, user?.verusId);
  return <span className="readers-mark" data-readers={readers.who} title={short}><span aria-hidden="true">{readers.mark}</span><span className="sr-only">{short}</span></span>;
}
