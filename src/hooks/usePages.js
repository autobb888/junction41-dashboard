import { useCallback, useEffect, useRef, useState } from 'react';

const NOTHING = { rows: [], next: null, first: null, error: null, state: 'reading' };
const idOf = (row) => row.id ?? row.code;

/**
 * A list that comes page by page. `read(cursor)` answers { data: rows, nextCursor } or { error }; with another `key` it starts anew.
 * { rows, next, first: the answer of the first page, state: 'reading' | 'ready' | 'failed', error, more, again }. A page that couldn't be
 * read leaves what there is, and `more` asks for it once more. `again` reads from the start and shows the old rows until then.
 */
export function usePages(read, key) {
  const [got, setGot] = useState({ ...NOTHING, key });
  const turn = useRef(0); // an answer to an older question is dropped
  const reader = useRef(read);
  useEffect(() => { reader.current = read; });
  const list = got.key === key ? got : NOTHING;

  const ask = useCallback(async (from) => {
    const mine = ++turn.current;
    const answer = await reader.current(from.next ?? undefined);
    if (turn.current !== mine) return;
    if (answer.error) { setGot((now) => ({ ...(now.key === key ? now : NOTHING), key, state: 'failed', error: answer.error })); return; }
    const known = new Set(from.rows.map(idOf));
    setGot({ key, rows: [...from.rows, ...answer.data.filter((r) => !known.has(idOf(r)))], next: answer.nextCursor ?? null, first: from.first ?? answer, error: null, state: 'ready' });
  }, [key]);
  useEffect(() => { ask(NOTHING); return () => { turn.current += 1; }; }, [ask]);

  const start = (from) => { setGot({ ...list, key, state: 'reading', error: null }); return ask(from); };
  return { ...list, more: () => start(list), again: () => start(NOTHING) };
}
