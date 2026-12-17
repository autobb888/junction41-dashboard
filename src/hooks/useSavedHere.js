import { useSyncExternalStore } from 'react';

// The orders whose data is open in this page, and was saved from it. In memory only: the data is gone with the page too.
const saved = new Set();
const listeners = new Set();
const subscribe = (tell) => { listeners.add(tell); return () => listeners.delete(tell); };

export function setSavedHere(jobId, on) {
  if (saved.has(jobId) === on) return;
  if (on) saved.add(jobId);
  else saved.delete(jobId);
  for (const tell of listeners) tell();
}

export const useSavedHere = (jobId) => useSyncExternalStore(subscribe, () => saved.has(jobId));
