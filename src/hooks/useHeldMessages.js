import { useContext, useEffect, useRef, useState } from 'react';
import { PausedContext } from '../context/PausedContext';
import { AWAY_WORDS } from '../utils/away';
import { chatIsLive } from '../utils/chatReconnect';
import { fetchBody, fetchWithin, PRESS_LIMIT_MS } from '../utils/fetchWithin';
import { isSealed } from '../utils/sealedHire';

const EVERY_MS = 10_000;
const NOTE_MS = 30_000;

const LET_THROUGH = 'You let the message through. It stands in the conversation now.';
const REFUSED = 'You refused the message. It was not delivered. Junction41 doesn\'t tell the sovagent, so write to it if you still need an answer.';
const GONE = 'A message of the sovagent doesn\'t wait for you any more: it was decided already, or its time was over.';

function troubleWords({ code, status }) {
  if (code === 'UNREACHABLE') return 'Junction41 didn\'t answer. Look at your connection and press again.';
  if (Object.hasOwn(AWAY_WORDS, code)) return AWAY_WORDS[code];
  if (status === 429) return 'That was too fast for Junction41. Wait a minute and press again.';
  return 'That didn\'t work, and the message still waits for you. Press again in a minute.';
}

/**
 * The messages of the sovagent that SovGuard stopped and that wait for the buyer's yes or no. Junction41 sends the buyer's
 * page no word when one is stopped, decided in another window or run out, so it is asked: while the hire goes on, or a
 * message waits, and somebody looks. `chat.reread` reads the conversation again, where a message that was let through stands.
 * Of a sealed hire Junction41 stops and holds nothing: the buyer's own program asks SovGuard and decides.
 */
export function useHeldMessages({ chat, job, status }) {
  const { jobId, isBuyer, connected } = chat;
  const paused = useContext(PausedContext);
  const [held, setHeld] = useState([]);
  const [busy, setBusy] = useState(null); // { id, action } of the press under way
  const [trouble, setTrouble] = useState(null); // { id, text }
  const [note, setNote] = useState(null); // { text, at }
  const now = useRef({ held: [], asked: 0, answered: 0, decided: new Set(), pressed: false });
  const reread = useRef(chat.reread);
  useEffect(() => { reread.current = chat.reread; });

  function draw(rows) {
    now.current.held = rows;
    setHeld(rows);
  }
  const say = (text) => setNote({ text, at: Date.now() });

  async function read() {
    const no = ++now.current.asked;
    const rows = await fetchWithin(`/v1/jobs/${jobId}/held-messages`, { ms: PRESS_LIMIT_MS }).catch(() => null);
    const { held: had, answered, decided } = now.current;
    if (!Array.isArray(rows) || no < answered) return; // no answer changes nothing, nor does one that a newer one overtook
    now.current.answered = no;
    // Junction41 before December 2026 answers the rows of who asks, without the time that they run out.
    const rest = rows.filter((h) => h.expiresAt && !decided.has(h.id)).reverse();
    if (had.some(({ id }) => !rest.some((h) => h.id === id))) {
      say(GONE);
      reread.current();
    }
    draw(rest);
  }

  const asks = isBuyer && !isSealed(job) && job.sovguardEnabled !== false && !paused;
  const goesOn = chatIsLive(status) || held.length > 0;
  useEffect(() => { if (asks) read(); }, [jobId, asks, connected]);
  useEffect(() => {
    if (!asks || !goesOn) return undefined;
    const look = () => { if (document.visibilityState !== 'hidden') read(); };
    const interval = setInterval(() => {
      setNote((n) => (n && Date.now() - n.at >= NOTE_MS ? null : n));
      look();
    }, EVERY_MS);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', look); };
  }, [jobId, asks, goesOn]);

  /** The card goes: the message is decided. */
  function settle(id, text) {
    now.current.decided.add(id);
    draw(now.current.held.filter((h) => h.id !== id));
    say(text);
    reread.current();
  }

  async function decide(id, action) {
    if (now.current.pressed) return;
    now.current.pressed = true;
    setBusy({ id, action });
    setTrouble(null);
    setNote(null);
    try {
      if (action === 'release') await fetchBody(`/v1/jobs/${jobId}/held-messages/${id}/release`, { ms: PRESS_LIMIT_MS, method: 'POST' });
      else await fetchBody(`/v1/jobs/${jobId}/held-messages/${id}/reject`, { ms: PRESS_LIMIT_MS, method: 'POST' });
      settle(id, action === 'release' ? LET_THROUGH : REFUSED);
    } catch (err) {
      if (err.status === 404) settle(id, GONE);
      else {
        setTrouble({ id, text: troubleWords(err) });
        read(); // it may have been decided all the same
      }
    } finally {
      now.current.pressed = false;
      setBusy(null);
    }
  }

  return { held, busy, trouble, note: note?.text ?? null, decide };
}
