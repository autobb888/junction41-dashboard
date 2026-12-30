import { useEffect, useState, useSyncExternalStore } from 'react';
import { isSoon, letGo, onWaiting, whatWaits } from '../utils/away';

const quoted = (names) => names.map((name) => `“${name}”`).join(' and ');

/**
 * What a scan does besides the sign-in of somebody who was away (utils/away.js), said before it: whoever pressed it may be somebody else. `isAnswered`: the
 * phone has answered, so the time stands still. `onLetGo`: the button is gone, and with it the focus.
 */
export default function AfterTheScan({ isAnswered, onLetGo }) {
  const pressed = useSyncExternalStore(onWaiting, whatWaits).filter(({ isRead }) => !isRead);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (isAnswered) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isAnswered]);
  if (pressed.length === 0) return null;

  const isDone = (one) => isSoon(one, Math.max(now, one.at));
  const namesOf = (some) => [...new Set(some.map(({ name }) => name))];
  const [done, late] = [namesOf(pressed.filter(isDone)), namesOf(pressed.filter((one) => !isDone(one)))];
  return (
    <div className="px-6 py-3 text-sm text-gray-200 break-words">
      {late.length > 0 && <p role="status">{`${late.includes(null) ? 'What was pressed here was' : `${quoted(late)} ${late.length > 1 ? 'were' : 'was'} pressed`} a while ago, so the scan doesn't do it. Press it again if you still want it.`}</p>}
      {done.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p role="status" className="min-w-0">{done.includes(null) ? 'After the scan, what you pressed is done.' : `After the scan this is done: ${quoted(done)}.`}</p>
          <button type="button" className="btn-secondary py-1 px-3" onClick={() => { letGo(); onLetGo(); }}>Don&apos;t do it</button>
        </div>
      )}
    </div>
  );
}
