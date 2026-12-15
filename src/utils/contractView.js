// Contract records as the pages show them (stage 1E task 5, map 3.6). Records only: no request or response content.
import { formatDateTime } from './date.js';

/** Every state a contract can be in (map 3.6). */
export const CONTRACT_STATES = ['requested', 'accepted', 'active', 'paused', 'suspended', 'ended', 'refused', 'expired_unpaid'];

const LABELS = {
  requested: 'Requested',
  accepted: 'Accepted, awaiting payment',
  active: 'Active',
  paused: 'Paused',
  suspended_credit: 'Suspended: credit used up',
  suspended_unconfirmed: 'Suspended: payment unconfirmed',
  suspended: 'Suspended',
  ended: 'Settling',
  settled: 'Settled',
  refused: 'Refused',
  expired_unpaid: 'Expired, never paid',
};
const TONE = {
  active: 'text-emerald-400 bg-emerald-400/10', requested: 'text-sky-400 bg-sky-400/10', accepted: 'text-sky-400 bg-sky-400/10',
  paused: 'text-amber-400 bg-amber-400/10', suspended: 'text-amber-400 bg-amber-400/10', suspended_credit: 'text-amber-400 bg-amber-400/10',
  suspended_unconfirmed: 'text-amber-400 bg-amber-400/10', ended: 'text-gray-300 bg-gray-400/10', settled: 'text-gray-300 bg-gray-400/10',
  refused: 'text-red-400 bg-red-400/10', expired_unpaid: 'text-red-400 bg-red-400/10',
};

/** The key a contract's label and colour hang on. An ended contract is settling until settledAt is set. */
export function stateKey(c) {
  const s = c && c.state;
  if (!CONTRACT_STATES.includes(s)) return 'unknown';
  if (s === 'suspended') return c.suspendReason === 'credit' || c.suspendReason === 'unconfirmed' ? `suspended_${c.suspendReason}` : 'suspended';
  if (s === 'ended') return c.settledAt ? 'settled' : 'ended';
  return s;
}
export const stateLabel = (c) => LABELS[stateKey(c)] || 'Unknown state';
export const stateTone = (c) => TONE[stateKey(c)] || 'text-gray-400 bg-gray-400/10';

const MODES = { per_request: 'Per request', metered_term: 'Metered term', pass: 'Pass' };
export const modeLabel = (m) => MODES[m] || (m ? String(m) : '-');
const END = { term: 'Term ran out', buyer: 'Ended by the buyer', seller_revoked: 'Ended by the sovagent', credit_exhausted: 'Credit exhausted' };
export const endReasonLabel = (r) => (r ? END[r] || 'Ended' : null);

/**
 * The unit a contract is counted in (the terms' `unit`), as one and as many: a data contract counts answered queries,
 * a model contract tokens. Unknown units are shown as they are.
 */
const UNITS = {
  query: ['query', 'queries'], token: ['token', 'tokens'], cpu_second: ['CPU second', 'CPU seconds'], gpu_minute: ['GPU minute', 'GPU minutes'],
};
export const unitName = (unit, n = 1) => {
  const u = UNITS[unit];
  if (!u) return unit ? String(unit) : null;
  return n === 1 ? u[0] : u[1];
};
/** The terms' uptime target: a whole percent (1 to 100, default 95), as the backend's terms parser keeps it. */
export const uptime = (v) => (Number.isInteger(v) && v >= 1 && v <= 100 ? `${v}%` : '-');

export const money = (amount, currency) => (amount == null || amount === '' ? null : `${amount} ${currency || ''}`.trim());
export const when = (v) => (v ? formatDateTime(v) : '-');

/** A duration in seconds as "2 h" / "10 min" / "45 s". */
export function duration(seconds) {
  const s = Number(seconds) || 0;
  if (s >= 86400 && s % 86400 === 0) return `${s / 86400} d`;
  if (s >= 3600) return `${Math.round((s / 3600) * 10) / 10} h`;
  if (s >= 60) return `${Math.round(s / 60)} min`;
  return `${s} s`;
}
