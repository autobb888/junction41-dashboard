import { useEffect, useRef, useState } from 'react';
import { usePausedRef } from '../context/PausedContext';
import { fetchWithin } from '../utils/fetchWithin';
import { troubleText } from '../utils/saleKey';

const LIMIT_MS = 15_000;
const LOOK_EVERY_MS = 15_000;
const LATE_EVERY_MS = 60_000;
const NOTHING = { invoice: null, refusal: null };

/** The order is ahead of this page: the part is paid, or the one before it isn't any more. */
const NEWS = ['LEG_SEEN', 'LEG_ALREADY_RECORDED', 'FEE_FIRST'];

function refusalOf({ code, status, says }) {
  if (NEWS.includes(code)) return { kind: 'news', text: says };
  const isFinal = status < 500 && status !== 401 && status !== 429;
  return isFinal ? { kind: 'final', text: says ?? troubleText(code) } : { kind: 'trouble', text: `${troubleText(code)} This page goes on asking.` };
}

/**
 * The invoice for one part of an order for a dataset ('fee' or 'agent'), asked for once: { invoice, refusal }, each null or
 * there. A refusal has its `text` and is
 *   news     about a payment. The order is read again (`onRefused`), which should bring the next step; if not, this asks again
 *   final    asked for no more
 *   trouble  no answer, or none of Junction41's rules: it asks again, and an invoice that was there stays
 * `late`: the hour to pay is over. Then Junction41 says so with the invoice, and some minutes before the end it gives none any
 * more, so it is asked once a minute.
 */
export function useInvoice({ jobId, part, late, onRefused }) {
  const [answer, setAnswer] = useState(NOTHING);
  const paused = usePausedRef();
  const tell = useRef(onRefused);
  useEffect(() => { tell.current = onRefused; });

  useEffect(() => {
    let stopped = false;
    let due; // when to ask again
    async function ask() {
      due = Infinity;
      const now = await fetchWithin(`/v1/jobs/${jobId}/payment-qr?type=${part}`, { ms: LIMIT_MS })
        .then((invoice) => ({ ...NOTHING, part, invoice }), (error) => ({ ...NOTHING, part, refusal: refusalOf(error) }));
      if (stopped) return;
      const kind = now.refusal?.kind;
      if (kind === 'news' || kind === 'trouble') due = 0;
      else if (!kind && late) due = Date.now() + LATE_EVERY_MS;
      setAnswer((was) => (kind === 'trouble' && was.part === part ? { ...now, invoice: was.invoice } : now));
      if (kind === 'news' || kind === 'final') tell.current();
    }
    const look = () => { if (Date.now() >= due && !paused.current && document.visibilityState !== 'hidden') ask(); };
    ask();
    const timer = setInterval(look, LOOK_EVERY_MS);
    document.addEventListener('visibilitychange', look);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, [jobId, part, late, paused]);
  return answer.part === part ? answer : NOTHING;
}
