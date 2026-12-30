import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { askHires } from '../hires/hireWorker.js';
import { forgetKey, recall, remember } from '../utils/saleKey';

const EMPTY = { text: '', day: '', time: '', helpers: null };
const SAVE_AFTER_MS = 400;

/**
 * What somebody writes before they order: { text, day, time, helpers }. `helpers`: the two sums up to which they let the seller hire some, or null. This tab
 * keeps it for them until they order, close the tab or sign out, and only as the worker locked it, so it can't be read out of the browser's storage. Gives
 * [draft, change, forget].
 */
export default function useLockedDraft(serviceId) {
  const { user } = useAuth();
  const name = `${user.verusId}/draft`;
  const [draft, setDraft] = useState(EMPTY);
  const isTyped = useRef(false); // what is brought back never takes the place of what somebody types
  const isOver = useRef(false);

  useEffect(() => {
    const saved = recall(name);
    if (saved?.serviceId !== serviceId) return;
    askHires('unlock', { kept: saved.kept }).then(({ draft: back }) => { if (back && !isTyped.current) setDraft({ ...EMPTY, ...back }); }, () => {});
  }, [name, serviceId]);

  useEffect(() => {
    if (!isTyped.current) return undefined;
    const timer = setTimeout(() => {
      if (!Object.values(draft).some(Boolean)) { forgetKey(name); return; } // all of it is taken out again
      askHires('lock', { draft }).then(({ kept }) => { if (!isOver.current) remember(name, { serviceId, kept }); }, () => {});
    }, SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [draft, name, serviceId]);

  const change = useCallback((part) => { isTyped.current = true; setDraft((all) => ({ ...all, ...part })); }, []);
  const forget = useCallback(() => { isOver.current = true; forgetKey(name); }, [name]);
  return [draft, change, forget];
}
