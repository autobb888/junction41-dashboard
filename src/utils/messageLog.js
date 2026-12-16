// The messages one chat has in hand: `{ first, messages }`. `first` is the position in the whole conversation of the
// oldest message shown (null until a page was read). Pages come over HTTP, oldest first and at most PAGE at a time;
// live messages come over the socket. Both are merged by id and kept in time order.
import { parseDate } from './date.js';

export const PAGE = 100;
export const EMPTY_LOG = { first: null, messages: [] };

const timeOf = (m) => parseDate(m.createdAt)?.getTime() ?? Infinity;
/** Stored by the server: not a message still being sent, and not a local notice. */
const stored = (m) => !m.pending && !m.system;
const sameText = (a, b) => a.senderVerusId === b.senderVerusId && a.content === b.content;
const inOrder = (messages) => [...messages].sort((a, b) => (timeOf(a) < timeOf(b) ? -1 : timeOf(a) > timeOf(b) ? 1 : 0));

/** The offsets to read so the newest messages are shown without a gap, given how many there are. */
export function newestPages(total) {
  if (total <= PAGE) return [0];
  const last = total - PAGE;
  return last <= PAGE ? [0, last] : [last];
}

/** A message from the socket. It replaces the copy shown while it was being sent. */
export function addLive(log, msg) {
  if (log.messages.some((m) => m.id === msg.id)) return log;
  const i = log.messages.findIndex((m) => m.pending && sameText(m, msg));
  if (i === -1) return { ...log, messages: [...log.messages, msg] };
  const messages = [...log.messages];
  messages[i] = msg;
  return { ...log, messages };
}

/** A page read at `offset`. A page that does not touch what is shown replaces it, so there is never a hidden gap. */
export function addPage(log, offset, rows) {
  const known = new Map(log.messages.map((m) => [m.id, m]));
  const touches = log.first === null
    || (offset <= log.first + log.messages.filter(stored).length && offset + rows.length >= log.first);
  const lastTime = rows.length > 0 ? timeOf(rows[rows.length - 1]) : -Infinity;
  const rowIds = new Set(rows.map((r) => r.id));
  const news = rows.filter((r) => !known.has(r.id));
  const kept = log.messages.filter((m) => {
    if (rowIds.has(m.id)) return false;
    if (m.pending) return !news.some((r) => sameText(m, r));
    return touches || timeOf(m) > lastTime;
  });
  return {
    first: touches && log.first !== null ? Math.min(log.first, offset) : offset,
    messages: inOrder([...kept, ...rows.map((r) => ({ ...known.get(r.id), ...r }))]),
  };
}

/** The page before what is shown, or null when it starts at the first message (or nothing was read yet). */
export function earlierPage(log) {
  if (!log.first) return null;
  const offset = Math.max(0, log.first - PAGE);
  return { offset, limit: log.first - offset };
}
