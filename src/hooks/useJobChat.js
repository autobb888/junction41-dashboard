import { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { apiFetch } from '../utils/api';
import { chatSessionKey, chatAfterServerDrop, reconnectChatSocket } from '../utils/chatReconnect';
import { EMPTY_LOG, PAGE, addLive, addPage, earlierPage, newestPages } from '../utils/messageLog';
import { NATIVE_CURRENCY } from '../utils/currency';
import { parseDate } from '../utils/date';
import { isSale } from '../utils/saleStage';
import { isSealed } from '../utils/sealedHire';
import { useToast } from '../components/Toast';

const API_BASE = import.meta.env.VITE_API_URL || '';

const sentAt = (m) => parseDate(m.createdAt)?.getTime() ?? 0;

/** A one-time chat token for the socket (each connect spends one), or null. */
async function fetchChatToken() {
  const tokenRes = await fetch(`${API_BASE}/v1/chat/token`, { credentials: 'include' });
  if (!tokenRes.ok) return null;
  const tokenData = await tokenRes.json();
  return tokenData.data?.token || null;
}

/**
 * One job's chat: its connection, its messages and what arrives over it. Shared by the job page and the swam manager
 * (spec 2026-12-15 §9.2a).
 *
 * `live` false is a finished job: its messages are read, no connection is opened. `visible` false is a project in a
 * background tab: it stays connected and counts what is new (`unread`), but reads nothing and never tells the other
 * side a message was read. `onReconnected` runs when the connection comes back after a drop: status changes sent
 * meanwhile were missed, so the caller reads the job again.
 *
 * A sealed hire has no messages that this website can read: none is asked for, and nothing is sent. `news` counts what came in.
 */
export function useJobChat({ jobId, job, user, live = true, visible = true, onJobStatusChanged, onJobAccepted, onReconnected }) {
  const addToast = useToast();
  const [log, setLog] = useState(EMPTY_LOG);
  const [unreadIds, setUnreadIds] = useState([]);
  const [connected, setConnected] = useState(false);
  const [typingUser, setTypingUser] = useState(null);
  const [readReceipts, setReadReceipts] = useState({});
  const [heldMessages, setHeldMessages] = useState([]);
  const [peerOnline, setPeerOnline] = useState(false);
  const [sessionWarning, setSessionWarning] = useState(null);
  const [jobStatus, setJobStatus] = useState(job?.status);
  // { requestedBy, reason } — from WS event
  const [sessionEnding, setSessionEnding] = useState(null);
  // null | 'deliver' | 'extend' | 'done'
  const [endPanel, setEndPanel] = useState(null);
  // Budget requests, and the payment one of them (or an extension asked for in the action bar) opened
  const [budgetRequests, setBudgetRequests] = useState([]);
  const [budgetPayment, setBudgetPayment] = useState(null);
  const [budgetPayError, setBudgetPayError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [news, setNews] = useState(0); // of a sealed hire

  const socketRef = useRef(null);
  // Final fix wave (lane C I2): the job's session key when the server last cut the socket (null:
  // not cut), and the newest job for the socket handlers, which are attached once.
  const serverDropKeyRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const lastTypingSentRef = useRef(0);
  // The newest values, for the socket handlers and for answers that arrive late.
  const nowRef = useRef({});
  useEffect(() => { nowRef.current = { job, jobId, visible, log, onJobStatusChanged, onJobAccepted, onReconnected }; });
  // Messages may be missing: none were read yet, reading failed, or the connection dropped since.
  const behindRef = useRef(true);

  const isBuyer = job?.buyerVerusId === user?.verusId;
  const sealed = isSealed(job);

  // Sync job status from prop
  useEffect(() => {
    if (job?.status) setJobStatus(job.status);
  }, [job?.status]);

  async function readPage(offset, limit = PAGE) {
    const res = await apiFetch(`/v1/jobs/${jobId}/messages?limit=${limit}${offset > 0 ? `&offset=${offset}` : ''}`);
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data.data) ? { offset, rows: data.data, total: data.meta?.total ?? data.data.length } : null;
  }

  /** Read the newest messages and merge them in. The route pages from the oldest, so the first answer says where the end is. */
  async function loadNewest() {
    behindRef.current = false;
    if (isSealed(nowRef.current.job)) return [];
    try {
      const first = await readPage(0);
      const pages = [];
      for (const offset of first ? newestPages(first.total) : []) pages.push(offset === 0 ? first : await readPage(offset));
      if (nowRef.current.jobId !== jobId) return [];
      if (pages.length === 0 || pages.includes(null)) { behindRef.current = true; return []; }
      setLog((prev) => pages.reduce((l, p) => addPage(l, p.offset, p.rows), prev));
      return pages.flatMap((p) => p.rows);
    } catch {
      behindRef.current = true;
      return [];
    }
  }

  async function loadEarlier() {
    const page = earlierPage(log);
    if (!page) return;
    try {
      const got = await readPage(page.offset, page.limit);
      if (got && nowRef.current.jobId === jobId) setLog((prev) => addPage(prev, got.offset, got.rows));
    } catch { /* the button stays */ }
  }

  function countUnread(msgs) {
    if (nowRef.current.visible) return;
    const ids = msgs.filter((m) => m.senderVerusId !== user?.verusId).map((m) => m.id);
    if (ids.length > 0) setUnreadIds((prev) => [...new Set([...prev, ...ids])]);
  }

  useEffect(() => {
    behindRef.current = true;
    setLog(EMPTY_LOG);
    setUnreadIds([]);
  }, [jobId]);

  // Read the messages when the project is shown, unless everything is already here.
  useEffect(() => {
    if (!visible) return;
    setUnreadIds([]);
    if (behindRef.current) loadNewest();
  }, [jobId, visible]);

  // Socket.IO connection (get chat token first, then connect)
  useEffect(() => {
    if (!live) return undefined;
    let socket;
    let cancelled = false;
    let connectedBefore = false;
    let firstConnectedAt = 0;

    async function connectChat() {
      // Get one-time chat token via REST API
      try {
        const chatToken = await fetchChatToken();
        if (!chatToken || cancelled) return;

        // forceNew: each open project has a connection of its own. The server's expiry timer is one per connection.
        socket = io(import.meta.env.VITE_WS_URL || window.location.origin, {
          path: '/ws',
          auth: { token: chatToken },
          withCredentials: true,
          transports: ['websocket', 'polling'],
          forceNew: true,
        });
      } catch {
        // Chat token error
        return;
      }
      if (cancelled) { socket?.disconnect(); return; }
      socketRef.current = socket;
      serverDropKeyRef.current = null;

      socket.on('connect', () => {
        setConnected(true);
        socket.emit('join_job', { jobId });
        // Nothing sent while the connection was down is replayed: read it.
        if (connectedBefore) {
          const known = new Set(nowRef.current.log.messages.map((m) => m.id));
          // New is what came after the newest message here. The drop itself may have been noticed long after it happened:
          // a laptop notices when it wakes.
          const newest = Math.max(...nowRef.current.log.messages.map(sentAt));
          const since = known.size > 0 ? newest : firstConnectedAt;
          if (isSealed(nowRef.current.job)) setNews((n) => n + 1);
          loadNewest().then((rows) => countUnread(rows.filter((m) => !known.has(m.id) && sentAt(m) >= since)));
          nowRef.current.onReconnected?.();
        }
        if (!connectedBefore) firstConnectedAt = Date.now();
        connectedBefore = true;
        // Hydrate pending budget requests (Bug B): the budget_request WS event is not
        // replayed on reconnect/reload, so re-fetch the current pending ones — otherwise
        // a buyer who reloads sees no approve control for a pending request.
        fetch(`${API_BASE}/v1/jobs/${jobId}/budget-requests`, { credentials: 'include' })
          .then(r => (r.ok ? r.json() : null))
          .then(res => {
            const pending = res?.data;
            if (Array.isArray(pending) && pending.length) {
              setBudgetRequests(prev => {
                const seen = new Set(prev.map(r => r.id));
                return [...prev, ...pending.filter(p => !seen.has(p.id))];
              });
            }
          })
          .catch(() => {});
      });

      socket.on('disconnect', (reason) => {
        setConnected(false);
        behindRef.current = true;
        // Final fix wave (lane C I2): socket.io never retries a server disconnect (the backend cuts
        // the chat at the session's end + grace). Remember the job as it was; the effect below
        // reconnects once the job is open again.
        if (reason === 'io server disconnect') serverDropKeyRef.current = chatSessionKey(nowRef.current.job);
      });

      socket.on('message', (msg) => {
        setLog(prev => addLive(prev, msg));
        if (msg.senderVerusId !== user?.verusId) setTypingUser(null); // this is what it was writing
        countUnread([msg]);
      });

      // Something was stored in a sealed hire: which kind and by whom, and nothing of what it says.
      socket.on('hire_message', (data) => {
        setNews((n) => n + 1);
        countUnread([{ id: `hire-${data?.no}`, senderVerusId: data?.by }]);
      });

      socket.on('typing', (data) => {
        if (data.verusId !== user?.verusId) {
          setTypingUser(data.verusId);
          // Clear after 3s
          if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
          typingTimeoutRef.current = setTimeout(() => setTypingUser(null), 3000);
        }
      });

      socket.on('message_held', (data) => {
        // A `code`: nobody can let this one through, and the message says why.
        setHeldMessages(prev => [...prev, { id: data.id || Date.now(), why: data.code ? data.message : null }]);
      });

      socket.on('read', (data) => {
        setReadReceipts(prev => ({ ...prev, [data.verusId]: data.readAt }));
      });

      socket.on('error', (err) => {
        // Surface server-side rejections (paused session, rate/flood pause, blocked
        // message) instead of swallowing them — otherwise a rejected send looks like
        // a silent no-op (P1). Connection drops are still reflected by `connected`.
        const msg = typeof err === 'string' ? err : err?.message;
        if (msg) addToast?.(msg, 'error');
      });

      socket.on('user_joined', (data) => {
        if (data.verusId !== user?.verusId) {
          setPeerOnline(true);
        }
      });

      socket.on('user_left', (data) => {
        if (data.verusId !== user?.verusId) {
          setPeerOnline(false);
        }
      });

      socket.on('session_expiring', (data) => {
        setSessionWarning(`Session expires in ${data.remainingSeconds}s`);
        setTimeout(() => setSessionWarning(null), 30000);
      });

      // End-session WS listeners
      socket.on('session_ending', (data) => {
        setSessionEnding({ requestedBy: data.requestedBy, reason: data.reason });
      });

      socket.on('file_uploaded', (data) => {
        // Server creates the chat message via REST, not socket, so add it here
        // One that has no line in the chat at Junction41 comes without a message id: then it goes by its own.
        const id = data.messageId ?? `file-${data.id}`;
        const file = { fileId: data.id, fileName: data.filename, fileMimeType: data.mimeType, fileSizeBytes: data.sizeBytes };
        setLog(prev => {
          // If message already exists (e.g. arrived via 'message' event), enrich it
          if (prev.messages.some(m => m.id === id)) {
            return { ...prev, messages: prev.messages.map(m => (m.id === id ? { ...m, ...file } : m)) };
          }
          // Otherwise add as new message with file metadata
          return addLive(prev, {
            id,
            senderVerusId: data.uploaderVerusId,
            content: `📎 Uploaded file: ${data.filename}`,
            createdAt: new Date().toISOString(),
            ...file,
          });
        });
        countUnread([{ id, senderVerusId: data.uploaderVerusId }]);
      });

      socket.on('job_status_changed', (data) => {
        // Without a status: something about the hire changed, like one part of a payment that was seen, and the page reads it again.
        if (data.status) setJobStatus(data.status);
        nowRef.current.onJobStatusChanged?.();
        // Auto-open payment for buyer when agent accepts. (An order for a dataset opens its own, once it is read again.)
        if (data.status === 'accepted' && !isSale(nowRef.current.job) && nowRef.current.job?.buyerVerusId === user?.verusId) {
          nowRef.current.onJobAccepted?.();
        }
        // Delivery no longer closes a panel. The review lives in the page
        // window, and clearing this bar used to throw away the review they
        // were writing.
        if (data.status === 'completed') {
          setEndPanel('done');
        }
      });

      // Neither is a change of the hire. But the code of a payment that waits for its first block has to go, and one that fits two things has to be asked about.
      for (const news of ['payment_seen', 'payment_ambiguous']) socket.on(news, () => nowRef.current.onJobStatusChanged?.());

      // Budget request events
      socket.on('budget_request', (data) => {
        const myRole = nowRef.current.job?.buyerVerusId === user?.verusId ? 'buyer' : 'agent';
        if (data.requester === myRole) return; // don't show to requester
        setBudgetRequests(prev => [...prev, { ...data, status: 'pending' }]);
      });

      socket.on('budget_approved', (data) => {
        setBudgetRequests(prev => prev.map(r => r.id === data.id ? { ...r, status: 'approved' } : r));
      });

      socket.on('budget_declined', (data) => {
        setBudgetRequests(prev => prev.map(r => r.id === data.id ? { ...r, status: 'declined' } : r));
      });

      socket.on('budget_added', (data) => {
        setLog(prev => ({
          ...prev,
          messages: [...prev.messages, {
            id: `budget-${Date.now()}`,
            senderVerusId: 'system',
            content: `Budget increased by ${data.amount} ${data.currency || NATIVE_CURRENCY}`,
            createdAt: new Date().toISOString(),
            system: true,
          }],
        }));
      });
    } // end connectChat

    connectChat();

    return () => {
      cancelled = true;
      if (socketRef.current) {
        socketRef.current.emit('leave_job', { jobId });
        socketRef.current.disconnect();
      }
      socketRef.current = null;
      serverDropKeyRef.current = null;
      setConnected(false);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, [jobId, user?.verusId, live]);

  // Final fix wave (lane C I2): after a server cut, reconnect the same socket (its listeners kept,
  // a fresh one-time token) once the job is open again: a paid extension moved the end, or a late
  // payment reopened a hire the clock closed (chatReconnect.js). Runs on every new job object (the
  // page refetches it); a token that cannot be fetched is tried again on the next one.
  useEffect(() => {
    const socket = socketRef.current;
    const dropKey = serverDropKeyRef.current;
    if (!socket || dropKey === null) return;
    const next = chatAfterServerDrop(job, dropKey);
    if (!next.reconnect) { serverDropKeyRef.current = next.dropKey; return; }
    serverDropKeyRef.current = null;
    reconnectChatSocket(socket, { fetchToken: fetchChatToken, isCurrent: () => socketRef.current === socket })
      .then((ok) => { if (!ok && socketRef.current === socket && serverDropKeyRef.current === null) serverDropKeyRef.current = dropKey; });
  }, [job]);

  // Send read receipt when viewing messages (never from a background tab)
  useEffect(() => {
    if (!sealed && visible && connected && log.messages.length > 0 && socketRef.current) {
      socketRef.current.emit('read', { jobId });
    }
  }, [log.messages.length, connected, jobId, visible, sealed]);

  /** Send a message. False when there is nothing to send or no connection: keep the text. */
  function send(text) {
    const content = text.trim();
    if (sealed || !content || !socketRef.current || !connected) return false;

    // Optimistic: show message immediately at reduced opacity
    const optimisticId = `pending-${Date.now()}-${Math.random()}`;
    setLog(prev => ({
      ...prev,
      messages: [...prev.messages, {
        id: optimisticId,
        senderVerusId: user?.verusId,
        content,
        createdAt: new Date().toISOString(),
        pending: true,
      }],
    }));

    socketRef.current.emit('message', { jobId, content });
    return true;
  }

  /** Send a typing indicator (throttled to once per 2s). */
  function notifyTyping() {
    const now = Date.now();
    if (!sealed && socketRef.current && connected && now - lastTypingSentRef.current > 2000) {
      socketRef.current.emit('typing', { jobId });
      lastTypingSentRef.current = now;
    }
  }

  /** Upload a file into the chat. Resolves to whether it went. */
  async function sendFile(file) {
    if (sealed) return false;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiFetch(`/v1/jobs/${jobId}/files`, {
        method: 'POST',
        body: formData,
      });
      if (res.status === 401) return false;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        addToast?.(data.error?.message || 'Upload failed', 'error');
        return false;
      }
      return true;
    } catch (err) {
      addToast?.('Upload failed: ' + err.message, 'error');
      return false;
    } finally {
      setUploading(false);
    }
  }

  return {
    jobId, isBuyer,
    messages: log.messages, messagesRead: log.first !== null, hasEarlier: earlierPage(log) !== null, loadEarlier, reread: loadNewest,
    connected, peerOnline, typingUser, readReceipts, heldMessages, sessionWarning,
    jobStatus, sessionEnding, setSessionEnding, endPanel, setEndPanel,
    budgetRequests, setBudgetRequests, budgetPayment, setBudgetPayment, budgetPayError, setBudgetPayError,
    unread: unreadIds.length, news,
    send, notifyTyping, sendFile, uploading,
  };
}
