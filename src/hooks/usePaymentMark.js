import { useSyncExternalStore } from 'react';

// What this tab remembers of paying one part ('fee' or 'agent') of an order for a dataset. It is in sessionStorage, because a
// phone may load the page again when somebody comes back from the wallet. A browser that keeps nothing there remembers nothing.
//   went   somebody left this page while it asked for the part, and the part isn't here yet
//   had    the part was here
const listeners = new Set();
const subscribe = (tell) => { listeners.add(tell); return () => listeners.delete(tell); };

const nameOf = (mark, jobId, part) => `j41-payment-${mark}:${jobId}:${part}`;
const isSet = (name) => { try { return sessionStorage.getItem(name) !== null; } catch { return false; } };

export function setPaymentMark(mark, jobId, part, on) {
  const name = nameOf(mark, jobId, part);
  if (isSet(name) === on) return;
  try {
    if (on) sessionStorage.setItem(name, '1');
    else sessionStorage.removeItem(name);
  } catch { return; }
  for (const tell of listeners) tell();
}

export const usePaymentMark = (mark, jobId, part) => useSyncExternalStore(subscribe, () => isSet(nameOf(mark, jobId, part)));
