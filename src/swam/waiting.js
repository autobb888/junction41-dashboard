// Whether the sovagent owes you an answer, and since when (spec 2026-12-15 §14.6). Sovagents do not report that they
// work, so this is what can be known: you wrote last, or the work started and nobody wrote yet. A delivery is an answer.
import { canWrite } from '../utils/chatReconnect.js';
import { parseDate } from '../utils/date.js';

const timeOf = (value) => parseDate(value)?.getTime() ?? null;
// A machine or a dataset has steps of its own; only a sovagent is expected to speak first.
const SILENT = ['gpu-rental', 'dataset'];
// The words of a request (hires/talk.js): a yes or a no ends it and not a message, and until then hires/SealedSteps.jsx says that there is no answer yet.
const REQUESTS = ['extension_reason', 'budget_reason'];

/**
 * `{ since, seen }` while an answer is awaited, else null. `read` is whether the messages were read yet, `receipts` the
 * times each side last read them. Since the first message that nothing came after: writing again doesn't start the wait anew.
 * `seen` is said of the newest one.
 */
export function waitingOn({ messages, read, receipts, me, job, status, needs }) {
  if (!read || needs || status === 'requested' || !canWrite(status)) return null;
  const said = messages.filter((m) => !m.system && !(m.senderVerusId === me && REQUESTS.includes(m.item?.kind)));
  const delivered = timeOf(job.timestamps?.delivered);
  if (said.length === 0) {
    if (status !== 'in_progress' || SILENT.includes(job.serviceType)) return null;
    const began = timeOf(job.session?.startedAt ?? job.timestamps?.accepted);
    return began === null || delivered > began ? null : { since: began, seen: false };
  }
  const mine = said.slice(said.findLastIndex((m) => m.senderVerusId !== me) + 1).filter((m) => !m.pending)
    .map((m) => timeOf(m.createdAt)).filter((at) => at !== null && !(delivered > at));
  if (mine.length === 0) return null;
  const newest = Math.max(...mine);
  return { since: Math.min(...mine), seen: Object.entries(receipts).some(([who, at]) => who !== me && timeOf(at) >= newest) };
}

/** "0:42", "5 h 30 min", "2 d 4 h". */
export function elapsedText(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  return `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h`;
}
