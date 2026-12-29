// Test-only.
import { Buffer } from 'node:buffer';

/** Whether a word is anywhere in this: as text, as bytes, or in base64. */
export function holds(all, word) {
  const text = JSON.stringify(all, (_, v) => (v instanceof Map ? [...v] : ArrayBuffer.isView(v) ? Buffer.from(v).toString('latin1') : v));
  return text.includes(word) || [...text.matchAll(/[\w+/-]{12,}/g)].some(([run]) => [0, 1, 2, 3].some((at) => Buffer.from(run.slice(at), 'base64').toString('latin1').includes(word)));
}
