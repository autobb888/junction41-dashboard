import { useCallback, useEffect, useRef, useState } from 'react';
import { PAGE, readFeeReturns } from '../utils/feeReturns';

const AGAIN_MS = 60_000;

/** What Junction41 owes back, one page of it, read again every minute: { lines, total, offset, error, turnTo, read }. An error leaves the lines that were there. */
export function useFeeReturns() {
  const [offset, turnTo] = useState(0);
  const [got, setGot] = useState({});
  const turn = useRef(0); // an answer to an older question is dropped
  const read = useCallback(async () => {
    const mine = ++turn.current;
    const { data, total = data?.length, error } = await readFeeReturns(offset);
    if (turn.current !== mine) return;
    if (error) setGot((now) => ({ ...now, error }));
    else if (data.length === 0 && offset > 0) turnTo(Math.max(0, Math.ceil(total / PAGE) - 1) * PAGE); // the last line of the last page went back
    else setGot({ lines: data, total });
  }, [offset]);
  useEffect(() => {
    read();
    const again = setInterval(read, AGAIN_MS);
    return () => { turn.current += 1; clearInterval(again); };
  }, [read]);
  return { ...got, offset, turnTo, read };
}
