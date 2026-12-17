import { useEffect, useRef, useState } from 'react';
import { usePausedRef } from '../context/PausedContext';
import { fetchWithin } from '../utils/fetchWithin';
import { troubleText } from '../utils/saleKey';

const LIMIT_MS = 15_000;
const LOOK_EVERY_MS = 15_000;
const NOTHING = { invoice: null, refusal: null };

/** The order is ahead of this page: the part is paid, or the one before it isn't any more. */
const NEWS = ['LEG_SEEN', 'LEG_ALREADY_RECORDED', 'FEE_FIRST'];

/** Where Junction41's own words would contradict the page, or leave out what becomes of the money. */
const WORDS = {
  FEE_FIRST: "Junction41 doesn't see your platform fee at the moment, so there is no code for this part yet. This page looks again by itself.",
  SELLER_REVOKED: "The seller's VerusID has been revoked, so this order can't be paid. If you have paid the platform fee already, it is owed back to you when the order ends.",
};

function refusalOf({ code, status, says }) {
  const text = WORDS[code] ?? says ?? troubleText(code);
  if (NEWS.includes(code)) return { kind: 'news', text };
  // A refusal that names no code isn't Junction41's: something in between said no, and may not the next time.
  const isFinal = status < 500 && status !== 401 && status !== 429 && code !== `HTTP_${status}`;
  return isFinal ? { kind: 'final', text } : { kind: 'trouble', text: `${troubleText(code)} This page goes on asking.` };
}

/**
 * The invoice for one part of an order for a dataset ('fee' or 'agent'), asked for once in each `stage` of the order, because
 * Junction41 says it with the invoice when the hour to pay is over: { invoice, refusal }, each null or there. A refusal has
 * its `text` and is
 *   news     about a payment. The order is read again (`onRefused`), which should bring the next step; if not, this asks again
 *   final    asked for no more
 *   trouble  no answer, or none of Junction41's rules: it asks again, and an invoice that was there stays
 */
export function useInvoice({ jobId, part, stage, onRefused }) {
  const of = `${jobId}/${part}`;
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
        .then((invoice) => ({ ...NOTHING, of, invoice }), (error) => ({ ...NOTHING, of, refusal: refusalOf(error) }));
      if (stopped) return;
      const kind = now.refusal?.kind;
      if (kind === 'news' || kind === 'trouble') due = 0;
      setAnswer((was) => (kind === 'trouble' && was.of === of ? { ...now, invoice: was.invoice } : now));
      if (kind === 'news' || kind === 'final') tell.current();
    }
    const look = () => { if (Date.now() >= due && !paused.current && document.visibilityState !== 'hidden') ask(); };
    ask();
    const timer = setInterval(look, LOOK_EVERY_MS);
    document.addEventListener('visibilitychange', look);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, [jobId, part, of, stage, paused]);
  return answer.of === of ? answer : NOTHING;
}
