// Final fix wave (lane C I2): bring a job's chat back after the server cut it.
//
// The backend disconnects a job chat socket at the session's end + grace (session-expiry.ts), and
// on its own timers. socket.io-client never retries a server disconnect by itself, and Chat
// connects once per page load. So when a paid extension moved the end, or a late payment reopened
// a hire the clock had closed, the open tab could not send until it was reloaded.
//
// The rule: after a server disconnect, reconnect when the job is open AGAIN. Open is in_progress,
// or accepted with its clock started (a free hire). Again means its status or session end changed
// since the cut. A cut at the end + grace with nothing changed does not reconnect (the close is
// due), and a socket the server keeps cutting is not hammered.

/** Is this job one whose chat should be live (in_progress, or accepted with its clock started)? */
export function chatJobOpen(job) {
  return job?.status === 'in_progress' || (job?.status === 'accepted' && Boolean(job?.session?.startedAt));
}

/** What a change of the job is measured by: its status and its session end. */
export function chatSessionKey(job) {
  return `${job?.status ?? ''}|${job?.session?.endsAt ?? ''}`;
}

/**
 * The server cut the chat when the job read `dropKey` (chatSessionKey then). Now it reads `job`:
 * `{ reconnect: true }` when it is open again, else `{ reconnect: false, dropKey }` with the key to
 * keep. The key follows the job while it is not open, so a hire that leaves the open states and
 * comes back (a pause and resume, a close and reopen) counts as changed.
 */
export function chatAfterServerDrop(job, dropKey) {
  if (!chatJobOpen(job)) return { reconnect: false, dropKey: chatSessionKey(job) };
  if (chatSessionKey(job) !== dropKey) return { reconnect: true };
  return { reconnect: false, dropKey };
}

/**
 * Reconnect a socket the server disconnected, keeping its listeners: a fresh one-time chat token
 * (the old one was spent on connect), then connect(). Nothing happens without a token or when the
 * socket is no longer the page's (`isCurrent`). Returns whether it connected.
 */
export async function reconnectChatSocket(socket, { fetchToken, isCurrent = () => true }) {
  let token = null;
  try {
    token = await fetchToken();
  } catch {
    token = null;
  }
  if (!token || !isCurrent()) return false;
  socket.auth = { ...(socket.auth || {}), token };
  socket.connect();
  return true;
}

const LIVE_STATUSES = ['requested', 'accepted', 'in_progress', 'delivered', 'paused', 'rework', 'disputed'];

/** Can this job's chat still carry a new message or a status change? A finished job needs no connection. */
export function chatIsLive(status) {
  return LIVE_STATUSES.includes(status);
}

/** Does the chat take a new message now? A paused session has to be resumed first. */
export function canWrite(status) {
  return chatIsLive(status) && status !== 'paused';
}
