/** Are these the same two sums for helpers, { perHire, perDay }? Two times none is the same too. By itself, because the worker of the hires asks it as well. */
export const isSameSums = (a, b) => a?.perHire === b?.perHire && a?.perDay === b?.perDay;
