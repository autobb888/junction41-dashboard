// Whether the sovagent owes you an answer, and since when (spec 2026-12-15 §14.6). Sovagents do not report that they
// work, so this is what can be known: you wrote last, or the work started and nobody wrote yet. A delivery is an answer.
import { canWrite } from '../utils/chatReconnect.js';
import { parseDate } from '../utils/date.js';

const timeOf = (value) => parseDate(value)?.getTime() ?? null;
// A machine or a dataset has steps of its own; only a sovagent is expected to speak first.
const SILENT = ['gpu-rental', 'dataset'];

/**
 * `{ since, seen }` while an answer is awaited, else null. `read` is whether the messages were read yet, `receipts` the
 * times each side last read them.
 */
export function waitingOn({ messages, read, receipts, me, job, status, needs }) {
  if (!read || needs || status === 'requested' || !canWrite(status)) return null;
  const last = messages.filter((m) => !m.system).at(-1);
  if (last && (last.pending || last.senderVerusId !== me)) return null;
  if (!last && (status !== 'in_progress' || SILENT.includes(job.serviceType))) return null;
  const since = timeOf(last ? last.createdAt : job.session?.startedAt ?? job.timestamps?.accepted);
  if (since === null || timeOf(job.timestamps?.delivered) > since) return null;
  const seen = Boolean(last) && Object.entries(receipts).some(([who, at]) => who !== me && timeOf(at) >= since);
  return { since, seen };
}

/** "0:42", "5 h 30 min", "2 d 4 h". */
export function elapsedText(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  return `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h`;
}
