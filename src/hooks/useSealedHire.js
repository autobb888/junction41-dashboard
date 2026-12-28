import { useEffect, useRef, useState } from 'react';
import { useAlarm } from '../context/AlarmContext';
import { useAuth } from '../context/AuthContext';
import { askHires, hireProblem } from '../hires/hireWorker.js';
import { codeText, hireWords, isAboutWho, isAlarm } from '../hires/words.js';
import { isSealed } from '../utils/sealedHire';

const AGAIN_MS = 15_000;
/** Junction41 or the way to it is away for a moment. What was held against the signed order before stays true. */
const passes = ({ code }) => code === 'UNREACHABLE' || code === 'RATE_LIMITED' || /^HTTP_5/.test(code);
const start = (of) => ({ of, last: 0, running: null, isAsked: false, alarmed: null });
const LOOKING = { is: 'looking', agreed: null };

/** What came is there: the person's own words that waited for it aren't shown twice. */
function withoutCome(sending, items) {
  const came = items.filter((i) => i.isMine && i.kind === 'chat').map((i) => i.text);
  return sending.filter(({ text }) => {
    const at = came.indexOf(text);
    if (at === -1) return true;
    came.splice(at, 1);
    return false;
  });
}

/**
 * A sealed hire of whoever is signed in, opened in this browser (src/hires/hire.js, `look`). Null for any other hire.
 *
 *   is        looking → open, locked or failed; removed: 90 days after its end its texts are gone. Once open it stays open, with `problem` when
 *             the last look failed
 *   items     all that was said and done, from the first on
 *   agreed    what may be paid and to whom, or null: then nobody is paid
 *   sending   own words that Junction41 doesn't have yet: { id, text, at, is: 'sending' | 'waits' | 'failed', code }
 *   upload    { name, sent, of } while a file goes; `trouble`: why the last one didn't, an error with a code
 *   look(), say(text), again(id), sendFile(file), openFile(place), sendBack(text)
 *
 * It looks again when `news` counts up, when the job changes, and while something waits. `active` false is a project in a background tab: nothing is asked.
 */
export function useSealedHire(job, { news = 0, active = true } = {}) {
  const { user, refreshUser } = useAuth();
  const alarm = useAlarm();
  const isMine = isSealed(job) && Boolean(user?.verusId) && job.buyerVerusId === user.verusId;
  const of = isMine ? `${user.verusId} ${job.id}` : null;
  const jobId = job?.id;
  const [state, setState] = useState(LOOKING);
  const [sending, setSending] = useState([]);
  const [upload, setUpload] = useState(null);
  const [trouble, setTrouble] = useState(null);
  const now = useRef(null);
  const count = useRef(0);

  function failed(at, problem) {
    if (isAlarm(problem) && at.alarmed !== codeText(problem)) {
      at.alarmed = codeText(problem);
      alarm(hireWords(problem), codeText(problem));
    }
    if (isAboutWho(problem)) refreshUser();
  }

  async function readNew(at) {
    do {
      at.isAsked = false;
      try {
        const next = await askHires('hire', { jobId, after: at.last });
        if (now.current !== at) return;
        const isOpen = next.is === 'open';
        at.last = isOpen ? next.last : 0;
        setState((was) => ({ ...next, of, agreed: next.agreed ?? null, items: isOpen && was.of === of && was.is === 'open' ? [...was.items, ...next.items] : next.items }));
        if (isOpen) setSending((all) => withoutCome(next.unsent.count > 0 ? all : all.filter((one) => one.is !== 'waits'), next.items));
      } catch (problem) {
        if (now.current !== at) return;
        setState((was) => {
          const had = was.of === of ? was : LOOKING;
          return { ...had, of, is: had.is === 'open' ? 'open' : 'failed', agreed: passes(problem) ? had.agreed : null, problem };
        });
        failed(at, problem);
      }
    } while (at.isAsked);
  }
  /** One look at a time. Whoever asks during one gets what comes after it. */
  function look() {
    const at = now.current;
    if (!at) return Promise.resolve();
    at.isAsked = true;
    at.running ??= readNew(at).finally(() => { at.running = null; });
    return at.running;
  }

  const lacks = hireProblem();
  const changed = isMine ? `${job.status} ${job.sealed?.last} ${Boolean(job.sealed?.accept)} ${job.payment?.address} ${job.amount}` : '';
  const isRemoved = Boolean(job?.textsRemovedAt);
  const isAsking = isMine && active && !lacks && !isRemoved;
  useEffect(() => () => { now.current = null; }, [of]);
  useEffect(() => {
    if (!isAsking) return;
    if (now.current?.of !== of) now.current = start(of);
    look();
  }, [of, isAsking, news, changed]); // eslint-disable-line react-hooks/exhaustive-deps

  const hire = state.of === of ? state : LOOKING;
  const isWaiting = isAsking && Boolean(hire.unsent?.count > 0 || (hire.problem && !isAlarm(hire.problem)));
  useEffect(() => {
    if (!isWaiting) return undefined;
    const timer = setInterval(look, AGAIN_MS);
    return () => clearInterval(timer);
  }, [isWaiting]); // eslint-disable-line react-hooks/exhaustive-deps

  async function deliver(id, text) {
    const at = now.current;
    const put = (what) => setSending((all) => all.map((one) => (one.id === id ? { id, text, at: one.at, ...what } : one)));
    put({ is: 'sending' });
    try {
      const { code, refused } = await askHires('say', { jobId, text });
      if (refused > 0) put({ is: 'failed', code: 'FRAMES_FULL' });
      else if (code) put({ is: 'waits', code });
    } catch (problem) {
      put({ is: 'failed', code: problem.code, field: problem.field });
      if (at) failed(at, problem);
    }
    if (now.current === at) await look();
  }
  /** False when there is nothing to send. */
  function say(text) {
    const words = text.trim();
    if (!words) return false;
    const id = `sending-${count.current += 1}`;
    setSending((all) => [...all, { id, text: words, at: new Date().toISOString(), is: 'sending' }]);
    deliver(id, words);
    return true;
  }
  const again = (id) => { const one = sending.find((s) => s.id === id); if (one?.is === 'failed') deliver(id, one.text); };

  /** Resolves to whether it went, or waits here to go. */
  async function sendFile(file) {
    const at = now.current;
    setTrouble(null);
    setUpload({ name: file.name, sent: 0, of: 0 });
    try {
      const { code, refused } = await askHires('sendFile', { jobId, file }, (progress) => setUpload({ name: file.name, ...progress }));
      if (refused > 0) throw Object.assign(new Error('FRAMES_FULL'), { code: 'FRAMES_FULL' });
      if (code) setTrouble({ code, isWaiting: true });
      return true;
    } catch (problem) {
      setTrouble(problem);
      if (at) failed(at, problem);
      return false;
    } finally {
      setUpload(null);
      if (now.current === at) look();
    }
  }

  async function sendBack(text) {
    try {
      await askHires('sendBack', { jobId, text });
    } finally {
      look();
    }
  }
  const openFile = (place) => askHires('openFile', { jobId, place });

  if (!isMine) return null;
  const shown = isRemoved ? { is: 'removed', agreed: null } : lacks ? { is: 'failed', agreed: null, problem: { code: lacks } } : hire;
  return { ...shown, sending, upload, trouble, look, say, again, sendFile, openFile, sendBack };
}
