import SafetyScanBadge from '../components/SafetyScanBadge';
import MessageText from '../components/chat/MessageText';
import { HelperTold } from '../components/hires/Helpers';
import { fileSize, flaggedFor, isFileMessage, isFlagged, uploadedName } from '../utils/chatMessage';
import { formatDateTime, parseDate } from '../utils/date';
import { helperIn } from '../utils/helpers';
import HireStep from './HireStep';
import Step, { Result } from './Step';

const API_BASE = import.meta.env.VITE_API_URL || '';

/** What you typed, kept as it was typed. */
export function Typed({ children, pending }) {
  return (
    <div className="swam-turn" data-mine data-pending={pending || undefined}>
      <span className="sr-only">You: </span>
      {children}
    </div>
  );
}

/** When, whether it was signed, and SovGuard's score: shown when you point at the message. */
function When({ msg }) {
  const at = parseDate(msg.createdAt);
  return (
    <span className="swam-when">
      {msg.pending ? (msg.notes?.length > 0 ? 'not sent' : 'sending') : at && <time dateTime={msg.createdAt} title={formatDateTime(msg.createdAt, '')}>{at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>}
      {msg.signed && ' signed'}
      <SafetyScanBadge score={msg.safetyScore} warning={isFlagged(msg)} />
    </span>
  );
}

function Flag({ msg }) {
  const { what, flags } = flaggedFor(msg);
  return <p className="swam-flag">{`SovGuard flagged this message${what && `: ${what}`}${flags && ` (${flags})`}`}</p>;
}

function FileStep({ msg, mine, file, jobId }) {
  const href = file && `${API_BASE}/v1/jobs/${jobId}/files/${file.id}`;
  return (
    <Step verb={mine ? 'Sent' : 'Received'} what={file?.filename ?? uploadedName(msg)} num={file && fileSize(file.sizeBytes)} at={msg.createdAt}>
      {file && <Result><a href={href} target="_blank" rel="noopener noreferrer">Download</a></Result>}
      {file?.mimeType?.startsWith('image/') && (
        <a className="swam-picture" href={href} target="_blank" rel="noopener noreferrer"><img src={href} alt={file.filename} loading="lazy" /></a>
      )}
    </Step>
  );
}

/**
 * One message of the conversation. `name` is the sovagent's, `file` what is known of the file it carries. One of a sealed hire comes from
 * src/hires/talk.js, with `notes`; `onAgain` sends one again that didn't go. `hasHelpers`: its buyer allowed them, so its seller may name one.
 */
export default function Turn({ msg, mine, name, file, jobId, onAgain, hasHelpers }) {
  if (msg.item) return <HireStep msg={msg} />;
  if (msg.system) return <Step verb={msg.content} at={msg.createdAt} />;
  if (isFileMessage(msg)) return <FileStep msg={msg} mine={mine} file={file} jobId={jobId} />;
  const helper = hasHelpers && !mine ? helperIn(msg.content) : null;
  const words = (
    <>
      <When msg={msg} />
      {isFlagged(msg) && <Flag msg={msg} />}
      {mine ? <MessageText content={msg.content} asTyped isSealed={Boolean(msg.notes)} /> : <div className="chat-markdown">{helper ? <HelperTold helper={helper} /> : <MessageText content={msg.content} isSealed={Boolean(msg.notes)} />}</div>}
      {msg.notes?.map((note) => <p key={note} className="swam-flag">{note}</p>)}
      {msg.canGoAgain && <button type="button" className="sealed-more" onClick={() => onAgain(msg.id)}>Send again</button>}
    </>
  );
  if (mine) return <Typed pending={msg.pending}>{words}</Typed>;
  return <div className="swam-turn"><span className="sr-only">{`${name}: `}</span>{words}</div>;
}
