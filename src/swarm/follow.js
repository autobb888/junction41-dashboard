const NEAR_END_PX = 80;

/** Is the reader at the end of the conversation (or close to it), so that a new message should scroll into view? */
export function shouldFollow({ scrollTop, clientHeight, scrollHeight }) {
  return scrollHeight - clientHeight - scrollTop <= NEAR_END_PX;
}
