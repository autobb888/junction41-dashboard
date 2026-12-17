import { useLayoutEffect, useRef } from 'react';

const FIELDS = ['INPUT', 'SELECT', 'TEXTAREA'];

/**
 * One step of a purchase; the answer goes on its element. When `state` changes the step comes into view, unless somebody is
 * in a field, or the state is null. And when what had the focus in it goes with an answer, the step takes the focus.
 */
export function useStep(state) {
  const ref = useRef(null);
  const inside = useRef(false);
  useLayoutEffect(() => {
    if (inside.current && document.activeElement === document.body) ref.current?.focus();
  });
  useLayoutEffect(() => {
    if (state !== null && !FIELDS.includes(document.activeElement?.tagName)) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [state]);
  // React tells of no blur while it draws, so an element that it takes away leaves `inside` as it was.
  return { ref, tabIndex: -1, onFocus: () => { inside.current = true; }, onBlur: () => { inside.current = false; } };
}
