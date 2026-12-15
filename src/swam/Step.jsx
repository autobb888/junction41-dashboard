import { formatDateTime, shortTime } from '../utils/date';

/** What came of a step, under it. */
export function Result({ children, ...rest }) {
  return <p className="swam-result" {...rest}>{children}</p>;
}

/**
 * Something that was done: a verb, what it was done to, and at the end of the line a price or a size, or else when.
 * What came of it goes under it.
 */
export default function Step({ verb, what, num, at, tone, children, ...rest }) {
  return (
    <section className="swam-step" data-tone={tone} {...rest}>
      <h2>
        <b>{verb}</b>
        {what && <span className="swam-step-what">{what}</span>}
        {num ? <span className="swam-step-end" title={formatDateTime(at, '') || undefined}>{num}</span>
          : at && <time className="swam-step-end" dateTime={at} title={formatDateTime(at, '')}>{shortTime(at)}</time>}
      </h2>
      {children}
    </section>
  );
}
