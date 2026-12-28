import { createContext } from 'react';

/**
 * Around the parts of the page that belong to one sealed hire of whoever is signed in.
 *   hire    what useSealedHire gives; null everywhere else
 *   why     nobody can be paid now, in words, or null (src/hires/agreed.js)
 *   isOwn   this page writes the payment codes itself, from the address and the amount that it held against what the person signed, and asks
 *           Junction41 for none
 */
export const HireContext = createContext({ hire: null, why: null, isOwn: false });
