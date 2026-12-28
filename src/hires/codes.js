const CODE = /^[A-Z][A-Z0-9_]{1,60}$/;
const FIELD = /^[\w .'-]{1,40}$/;

/** A code, whoever it comes from. Anything else is no code, and isn't passed on. */
export const codeOf = (value) => (CODE.test(value) ? value : 'OTHER');

/** What the worker says of an error: its code and the name of a field, never its text, which could hold something of a hire. */
export function errorOut({ code, field }) {
  if (typeof code !== 'string') return { code: 'WORKER_FAULT' };
  return { code: codeOf(code), ...(typeof field === 'string' && FIELD.test(field) && { field }) };
}
