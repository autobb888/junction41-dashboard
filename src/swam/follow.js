const NEAR_END_PX = 80;

/**
 * Should a new message scroll into view? Yes while the reader is at the end (or close to it), and from then on until
 * they scroll up: when something above loads late, the end moves and the reader did not. `before` is `{ following, top }`
 * as of the last scroll.
 */
export function shouldFollow({ scrollTop, clientHeight, scrollHeight }, before) {
  return scrollHeight - clientHeight - scrollTop <= NEAR_END_PX || Boolean(before?.following && scrollTop >= before.top);
}
