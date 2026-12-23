import { awayLine } from '../utils/sealedHire';

/** From when to when Junction41's SovGuard was away, and by how much it moved the times of this hire. */
export default function SovguardAway({ job, className }) {
  const away = awayLine(job);
  return away && <p role="status" className={className} data-tone={away.isNow ? 'warn' : 'note'}>{away.text}</p>;
}
