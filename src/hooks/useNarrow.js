import { useSyncExternalStore } from 'react';

// Where src/index.css gives the swam manager its layout for a phone.
const screen = () => window.matchMedia?.('(max-width: 760px)');
const subscribe = (tell) => {
  const watched = screen();
  watched?.addEventListener('change', tell);
  return () => watched?.removeEventListener('change', tell);
};

/** The window is as narrow as a phone. */
export const useNarrow = () => useSyncExternalStore(subscribe, () => screen()?.matches ?? false);
