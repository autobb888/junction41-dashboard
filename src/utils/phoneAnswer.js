// An answer from a phone that Junction41 had to keep, because its Verus node was away or a block behind, and that turned out wrong. The request itself
// stands: anybody who sees a code can send an answer to it, so a wrong one takes nothing from the person who asked.
const WHY = {
  INVALID_SIGNATURE: "because its signature isn't valid",
  SIGNER_MISMATCH: 'because another identity signed it',
  BUYER_MISMATCH: 'because another identity signed it',
  IDENTITY_REVOKED: 'because the identity that signed it is revoked',
};

/** `code`: what Junction41 gives as `answerRefused`. */
export const refusedAnswerText = (code) => `An answer that came for this code didn't count, ${WHY[code] ?? 'because Junction41 could not accept it'}.`;

/** `text` says that a request is over. With a `code`, it says first why the answer to it didn't count. */
export const afterRefused = (code, text) => (code ? `${refusedAnswerText(code)} ${text}` : text);
