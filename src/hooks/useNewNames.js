import { useCallback, useEffect, useRef, useState } from 'react';
import { codeNow, handNow, isOver, namesOf, same, statusQuery } from '../utils/newName';

const API_BASE = import.meta.env.VITE_API_URL || '';
const ASK_MS = 5000; // how often it asks how far a name is
const KEPT = 'j41-new-names';
const MOST = 10; // so many are remembered; Junction41 tells of one for a day

// What this tab remembers of the names that were asked for: { all: [one, …], shown: the id of the one on the page, or null }.
//   one   { id, byHand, name, kind, wanted, identity, names, deeplink, qrDataUrl, expiresAt, hasRunOut, now }
//         id: the number of the code, or of the registration that was signed by hand. now: what came of it (codeNow), null before the first answer.
// It is in sessionStorage, because a code can be approved on the phone and the page be loaded again, or show another code meanwhile, and nobody else tells about
// the names that the phone doesn't show. A code without a number (a server from before gives none) is asked for by its name, and only while it is on the page.
const NOTHING = { all: [], shown: null };
function readKept() {
  try {
    const had = JSON.parse(sessionStorage.getItem(KEPT));
    return Array.isArray(had?.all) ? had : NOTHING;
  } catch { return NOTHING; }
}
function keep({ all, shown }) {
  // Only the picture on the page is needed again.
  const kept = all.filter((one) => one.id).map((one) => (one.id === shown ? one : { ...one, qrDataUrl: undefined }));
  try { sessionStorage.setItem(KEPT, JSON.stringify({ all: kept, shown: kept.some((one) => one.id === shown) ? shown : null })); } catch { /* then the page remembers as long as it is open */ }
}

async function ask(one) {
  const res = await fetch(one.byHand ? `${API_BASE}/v1/onboard/status/${one.id}` : `${API_BASE}/v1/onboard/provision/status?${statusQuery({ ...one, challengeId: one.id })}`);
  const answer = { status: res.status, body: await res.json() };
  return one.byHand ? handNow(answer, one) : codeNow(answer, one);
}

const isLost = ({ now }) => now?.is === 'failed' || now?.is === 'gone';
/** The one on the page has been seen. It is forgotten when nothing came of it, or when nobody could ask for it any more. */
const leftBehind = ({ all, shown }) => all.filter((one) => one.id !== shown || (one.id && !isLost(one)));

/** What one turn of asking brought: `answers` as [one, now], where null is no answer. */
function withAnswers(book, answers) {
  let { shown } = book;
  let all = book.all.map((one) => {
    const [, now] = answers.find(([asked]) => asked.id === one.id) ?? [];
    // A name that is there stays there, whatever the next answer is.
    const next = !now || (one.now?.is === 'registered' && now.is !== 'registered') ? one.now : now;
    const isOpen = !next || (next.is === 'pending' && !next.names.length); // nobody has approved it, as far as anybody knows
    return { ...one, now: next, hasRunOut: isOpen && Boolean(one.expiresAt) && Date.now() > new Date(one.expiresAt).getTime() };
  });
  // An earlier code for the same name was the one that was approved: the page goes on with that one.
  const here = all.find((one) => one.id === shown);
  const first = here && !here.byHand && (!namesOf(here).length || isLost(here)) && all.find((one) => one !== here && same(one.identity, here.identity) && !isLost(one) && namesOf(one).length);
  if (first) { all = all.filter((one) => one !== here); shown = first.id; }
  return { all, shown };
}

/**
 * The names that were asked for in this tab. `shown`: the one on the page. `earlier`: the others. `add(one)` shows a new one; `leave()` shows none; `drop(id)` forgets one, and
 * the last code of the same name is shown again. It asks for the shown one every 5 seconds until nothing more is to come, and beside it for one of the others in turn.
 */
export function useNewNames() {
  const [book, setBook] = useState(readKept);
  const last = useRef(book);
  const hadSome = useRef(book.all.length > 0);
  const change = useCallback((how) => {
    last.current = how(last.current);
    keep(last.current);
    setBook(last.current);
  }, []);
  const isAsking = book.all.some((one) => !isOver(one.now));

  useEffect(() => {
    if (!isAsking) return;
    let hasEnded = false;
    let timer;
    let turn = 0;
    const next = async () => {
      const { all, shown } = last.current;
      const open = all.filter((one) => !isOver(one.now));
      const others = open.filter((one) => one.id !== shown);
      const wanted = [open.find((one) => one.id === shown), others[turn++ % others.length]].filter(Boolean);
      const answers = await Promise.all(wanted.map(async (one) => [one, await ask(one).catch(() => null)]));
      if (hasEnded) return;
      change((now) => withAnswers(now, answers));
      timer = setTimeout(next, ASK_MS);
    };
    // After the page was loaded again nobody waits for what is known already.
    timer = setTimeout(next, hadSome.current ? 0 : ASK_MS);
    hadSome.current = false;
    return () => { hasEnded = true; clearTimeout(timer); };
  }, [isAsking, book.shown, change]);

  return {
    all: book.all,
    shown: book.all.find((one) => one.id === book.shown) ?? null,
    earlier: book.all.filter((one) => one.id !== book.shown),
    add: (one) => change((had) => ({ all: [...leftBehind(had).filter(({ id }) => id !== one.id), { now: null, hasRunOut: false, names: [], ...one }].slice(-MOST), shown: one.id })),
    leave: () => change((had) => ({ all: leftBehind(had), shown: null })),
    drop: (id) => change(({ all }) => {
      const gone = all.find((one) => one.id === id);
      const rest = all.filter((one) => one.id !== id);
      return { all: rest, shown: rest.findLast((one) => !one.byHand && same(one.identity, gone?.identity))?.id ?? null };
    }),
  };
}
