// That somebody had the key of their hires in this browser: then the next sign-in here asks for it too, with the same scan. It doesn't say who, and nothing of the key.
const MARK = 'j41_had_hire_key';

export function hadKey() {
  try { return localStorage.getItem(MARK) !== null; } catch { return false; }
}
/** `isHere` false: no sign-in asks for it here until somebody has it again. */
export function markKey(isHere) {
  try {
    if (isHere) localStorage.setItem(MARK, '1');
    else localStorage.removeItem(MARK);
  } catch { /* a browser that keeps nothing asks for the key alone */ }
}
