import { memo, useLayoutEffect, useRef } from 'react';
import { useSealedContents } from '../hooks/useSealedContents';
import { fileSize } from '../utils/chatMessage';
import { formatDateTime, shortTime } from '../utils/date';
import { counted, inOrder, sealedCommand, whoIs } from '../utils/sealedHire';
import { TEXTS_REMOVED } from '../utils/textsRemoved';
import DispatcherCommand from './DispatcherCommand';

/** Drawn again only when it changed: a long hire has thousands. */
const Line = memo(function Line({ what, who, at, size }) {
  return (
    <li>
      <b>{what}</b>
      <small>{who}{shortTime(at) && <>, <time dateTime={at} title={formatDateTime(at, '')}>{shortTime(at)}</time></>}</small>
      <span>{Number.isFinite(size) && fileSize(size)}</span>
    </li>
  );
});

const partsText = ({ have, parts }) => (Array.isArray(have) && Number.isFinite(parts) ? `: ${have.length} of ${counted(parts, 'part')}` : '');

/** What lies in a sealed hire, entries and files. The names of the files are sealed too. */
export const SealedLines = ({ lines, job, me }) => lines.map((l) => (
  <Line key={l.stored ?? l.no} what={l.what ?? (l.complete === false ? `File, not here wholly yet${partsText(l)}` : 'File')} who={whoIs(l.by, job, me)} at={l.at} size={l.size ?? l.bytes} />
));

/** Where its texts can be read. This website has no key. */
export function WhereToRead({ job, me }) {
  return (
    <>
      <p>
        This page can&apos;t open them. {job.sellerVerusId === me ? 'Your dispatcher reads and answers them. To see them yourself, run this beside it:'
          : 'Read and answer them with the program that made this hire. With a dispatcher, this shows them:'}
      </p>
      <DispatcherCommand command={sealedCommand('show', job.id)} />
    </>
  );
}

function howMuch({ entries, files }) {
  const texts = entries.filter((e) => e.isSealed).length;
  return texts > 0 || files.length > 0 ? `${counted(texts, 'sealed text')}${files.length > 0 ? ` and ${counted(files.length, 'file')}` : ''}` : entries.length > 0 ? 'No sealed texts yet' : 'Nothing has been sent yet';
}

/**
 * In place of the conversation of a sealed hire: that it is sealed, what lies in it with time and size, and where to read
 * it. Everybody at Junction41 can see this much. `news` counts up when something came in. `opener` is what opens it here, for the buyer.
 */
export default function SealedContents({ job, me, news = 0, opener = null }) {
  const contents = useSealedContents(job, { news });
  const { entries, files, isRead, hasFailed, readAgain } = contents;
  const lines = inOrder(entries, files);
  const list = useRef(null);
  const isAtEnd = useRef(true);
  // The newest stands last, so that is what is seen, until somebody scrolls up.
  useLayoutEffect(() => { if (list.current && isAtEnd.current) list.current.scrollTop = list.current.scrollHeight; }, [lines.length]);
  if (job.textsRemovedAt) return <div className="sealed-contents"><p>{TEXTS_REMOVED}</p></div>;
  return (
    <div className="sealed-contents">
      <p>The order, the messages, the files and the delivery of this hire are sealed.</p>
      {opener ?? <WhereToRead job={job} me={me} />}
      {!isRead && !hasFailed && <p role="status">Reading what is in it…</p>}
      {hasFailed && <p role="alert">Couldn&apos;t read what is in this hire just now. <button type="button" className="sealed-more" onClick={readAgain}>Try again</button></p>}
      {isRead && <p role="status">{howMuch(contents)}</p>}
      {lines.length > 0 && (
        <ol
          ref={list} className="sealed-list" tabIndex={0} aria-label="What is in this hire"
          onScroll={({ currentTarget: l }) => { isAtEnd.current = l.scrollHeight - l.scrollTop - l.clientHeight < 8; }}
        >
          <SealedLines lines={lines} job={job} me={me} />
        </ol>
      )}
    </div>
  );
}
