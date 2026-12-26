/** For a timer of 5 seconds: every time for a minute, then every sixth time. */
export function slowingDown(read) {
  let times = 0;
  return () => { times += 1; if (times <= 12 || times % 6 === 0) read(); };
}
