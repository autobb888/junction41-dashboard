import { useState } from 'react';
import { formatDateTime, shortTime } from '../utils/date';
import { showLinesCommand, whoIs } from '../utils/sealedHire';
import { readersWords } from '../utils/readers';
import { beginningOf, shownOf } from '../utils/shownLines';
import DispatcherCommand from './DispatcherCommand';

const Time = ({ at }) => shortTime(at) && <time dateTime={at} title={formatDateTime(at, '')}>{shortTime(at)}</time>;

/** What somebody wrote, as text and nothing else: no link, no picture, no HTML. */
function Words({ text }) {
  const [isWhole, setWhole] = useState(false);
  const beginning = beginningOf(text);
  return (
    <>
      <p className="shown-words" dir="auto">{beginning === null || isWhole ? text : `${beginning}…`}</p>
      {beginning !== null && <button type="button" className="sealed-more" aria-expanded={isWhole} onClick={() => setWhole(!isWhole)}>{isWhole ? 'Show less' : 'Show all of it'}</button>}
    </>
  );
}

function Shown({ line: { words, storedAt, shownBy, shownAt }, job, me }) {
  const writer = words && (words.by === 'buyer' ? job.buyerVerusId : job.sellerVerusId);
  const side = words && whoIs(writer, job, me);
  const by = whoIs(shownBy, job, me);
  return (
    <li>
      <p className="shown-head">
        {words ? <><b>{side} wrote</b> <small>{words.what}{words.amount && `, ${words.amount}`}, came to Junction41 <Time at={storedAt} /></small></> : <><b>A line that can&apos;t be read here</b> <small>came to Junction41 <Time at={storedAt} /></small></>}
      </p>
      {words ? <Words text={words.text} /> : <p>Junction41 can&apos;t open it now. The program that has the keys of this hire still can.</p>}
      <small>
        Shown by {by === 'You' ? 'you' : by.replace(/^The /, 'the ')}, <Time at={shownAt} />.{words && <> Junction41 says that the proof holds: {side === 'You' ? 'you' : side.replace(/^The /, 'the ')} wrote this.</>}
        {/* A proof says who wrote a line, and not who read it. */}
        {words && shownBy === writer && ' Nobody has checked whether the other side could read it.'}
      </small>
    </li>
  );
}

/** Who can read what wasn't shown. Junction41's SovGuard is named where it reads along. */
function readersSay(job, me) {
  const { who, short } = readersWords(job, me);
  if (who === 'nobody') return 'Only the buyer and the seller can read this hire.';
  return who === 'sovguard' ? `Only the buyer and the seller have the keys of this hire. ${short}.` : `${short}.`;
}

/**
 * The dispute of a sealed hire: the lines that its two sides showed, for the two of them. `shown` is what GET /v1/jobs/:id/dispute has
 * beside the dispute; without it (an older Junction41) nothing is said of it.
 */
export default function ShownLines({ shown, job, me, isOpen }) {
  if (!Array.isArray(shown)) return null;
  const lines = shownOf(shown, job);
  const command = showLinesCommand(job.id);
  const isByPhone = job.hire?.form === 'signdata' && me === job.buyerVerusId; // their keys are in a browser, and no dispatcher has them
  return (
    <section className="shown-lines" aria-label="Lines shown in this dispute">
      {lines.length > 0 && <ol>{lines.map((line) => <Shown key={line.key} line={line} job={job} me={me} />)}</ol>}
      <p>
        {readersSay(job, me)} {lines.length > 0 ? 'Showing these lines made nothing else of it readable.' : 'Neither of them has shown a line of it in this dispute.'}
        {isOpen && isByPhone && " You can't show single lines from this page yet. Ask the seller in the conversation to show the ones that matter: their program can show every line of this hire, also yours. Junction41 can read those from then on, for good."}
        {isOpen && !isByPhone && ' To show single lines, with the proof of who wrote them, run this beside your dispatcher. Junction41 and the other side can read those from then on, for good.'}
        {!isOpen && !isByPhone && lines.length > 0 && ' To check the proofs with your own keys, run this beside your dispatcher:'}
      </p>
      {!isByPhone && (isOpen || lines.length > 0) && <DispatcherCommand command={command} />}
      {!isByPhone && isOpen && lines.length > 0 && <p>That command also checks each proof with your own keys. This page only says what Junction41 says.</p>}
    </section>
  );
}
