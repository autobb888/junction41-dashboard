import { useCallback, useRef, useState } from 'react';

/** What a button says when the browser copied nothing. */
export const BY_HAND = 'Copy it by hand';

/** For a browser that has no clipboard, or doesn't let this page use it. */
function copyThroughField(text) {
  const field = document.createElement('textarea');
  field.value = text;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  const isDone = document.execCommand('copy');
  document.body.removeChild(field);
  return isDone;
}

async function copied(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try { return copyThroughField(text); } catch { return false; }
  }
}

/** [outcome, copy]: `outcome` is 'copied' or 'failed' for some seconds after copy(text), and null else. */
export function useCopy() {
  const [outcome, setOutcome] = useState(null);
  const timer = useRef(null);
  const copy = useCallback(async (text) => {
    const isDone = await copied(text);
    setOutcome(isDone ? 'copied' : 'failed');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOutcome(null), isDone ? 2000 : 4000);
  }, []);
  return [outcome, copy];
}
