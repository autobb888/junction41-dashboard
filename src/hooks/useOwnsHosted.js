import { useEffect, useState } from 'react';
import { readHosted, worthShowing } from '../utils/hosted';
import { takesGuests } from '../utils/takesGuests';
import { useServer } from './useServer';

const MAX_AGE_MS = 10 * 60_000; // both menus ask, on every page
let kept = null; // { who, at, answer }

/** Does somebody run a sovagent for this account, or ask to? For the menu: nothing is asked where Junction41 has no such thing. */
export function useOwnsHosted(user) {
  const who = user?.verusId;
  const isOn = takesGuests(useServer()?.features);
  const [found, setFound] = useState(null);
  useEffect(() => {
    if (!who || !isOn) return undefined;
    let stopped = false;
    if (kept?.who !== who || Date.now() - kept.at > MAX_AGE_MS) {
      const mine = { who, at: Date.now() };
      mine.answer = readHosted().then(({ data, error }) => { if (error && kept === mine) kept = null; return worthShowing(data).length > 0; });
      kept = mine;
    }
    kept.answer.then((owns) => { if (!stopped) setFound({ who, owns }); });
    return () => { stopped = true; };
  }, [who, isOn]);
  return Boolean(isOn && found?.who === who && found?.owns);
}
