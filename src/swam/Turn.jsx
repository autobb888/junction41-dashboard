import SafetyScanBadge from '../components/SafetyScanBadge';
import MessageText from '../components/chat/MessageText';
import { fileSize, flaggedFor, isFileMessage, isFlagged, uploadedName } from '../utils/chatMessage';
import { formatDateTime, parseDate } from '../utils/date';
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
      {msg.pending ? 'sending' : at && <time dateTime={msg.createdAt} title={formatDateTime(msg.createdAt, '')}>{at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>}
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

/** One message of the conversation. `name` is the sovagent's, `file` what is known of the file it carries. */
export default function Turn({ msg, mine, name, file, jobId }) {
  if (msg.system) return <Step verb={msg.content} at={msg.createdAt} />;
  if (isFileMessage(msg)) return <FileStep msg={msg} mine={mine} file={file} jobId={jobId} />;
  const words = (
    <>
      <When msg={msg} />
      {isFlagged(msg) && <Flag msg={msg} />}
      {mine ? <MessageText content={msg.content} asTyped /> : <div className="chat-markdown"><MessageText content={msg.content} /></div>}
    </>
  );
  if (mine) return <Typed pending={msg.pending}>{words}</Typed>;
  return <div className="swam-turn"><span className="sr-only">{`${name}: `}</span>{words}</div>;
}
