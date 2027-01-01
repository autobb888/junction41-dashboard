import { secondsAgo } from './date.js';
import { isRental } from './sealedHire.js';

/** An order that waits for a yes: is the seller there? Of a computer that says little: it may be rented out, and Junction41 doesn't know. */
export function acceptText(job) {
  const ago = secondsAgo(job.seller?.lastSeenAt);
  const span = ago < 3600 ? `${Math.floor(ago / 60)} min` : ago < 86400 ? `${Math.floor(ago / 3600)} h` : `${Math.floor(ago / 86400)} days`;
  const seen = ago === null ? 'It has not been online yet.' : ago < 60 ? 'It is online.' : `Last seen ${span} ago.`;
  if (!isRental(job)) return `Waiting for it to accept. ${seen}`;
  return `Waiting for the seller to accept. ${ago !== null && ago < 60 ? '' : `${ago === null ? 'Their program has not been online yet.' : seen} `}If all of their computers are rented out, your order waits until one is free. Nothing is paid yet, and you can cancel the order.`;
}
