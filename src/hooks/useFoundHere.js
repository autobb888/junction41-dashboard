import { useSyncExternalStore } from 'react';

// What this page's own check found in the data of an order that is open here: { ok, complete, says }, for the window of a
// dispute, which is drawn somewhere else. `complete`: nothing was left that couldn't be compared. In memory only, and nothing
// of the data or the key is in it.
const found = new Map();
const listeners = new Set();
const subscribe = (tell) => { listeners.add(tell); return () => listeners.delete(tell); };

/** Null: nothing is open here any more. */
export function setFoundHere(jobId, what) {
  if (what) found.set(jobId, what);
  else if (!found.delete(jobId)) return;
  for (const tell of listeners) tell();
}

export function useFoundHere(jobId) {
  const read = () => found.get(jobId) ?? null;
  return useSyncExternalStore(subscribe, read, read);
}
