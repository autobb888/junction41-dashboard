// What this browser notes of a sign-in, so that the next one here asks for the key of the person's hires with the same scan. Neither mark says who, and nothing of
// the key. Junction41 decides: it keeps such a key only for a VerusID that has signed in at this browser before, and refuses the request where nobody has.
const HAD_KEY = 'j41_had_hire_key';
const SIGNED_IN = 'j41_signed_in_here';

const has = (mark) => { try { return localStorage.getItem(mark) !== null; } catch { return false; } };
/** A browser that keeps nothing asks for the key alone. */
const note = (mark, is) => { try { if (is) localStorage.setItem(mark, '1'); else localStorage.removeItem(mark); } catch { /* as if it were new */ } };

export const hadKey = () => has(HAD_KEY);
/** `isHere` false: no sign-in asks for it here, unless it begins with a hire, until somebody has it again. */
export const markKey = (isHere) => note(HAD_KEY, isHere);
export const signedInHere = () => has(SIGNED_IN);
export const markSignIn = () => note(SIGNED_IN, true);
