// One project's conversation in time order: the messages, and the record cards between them (spec 2026-12-15 §9.2).
// The order comes from stored times, never from the order the page happened to load.
import { parseDate } from '../utils/date.js';
import { isNotAdded, isTimeComing } from '../utils/rentalTime.js';
import { isReworkExtension } from '../utils/reworkInvoice.js';
import { isSale } from '../utils/saleStage.js';
import { isRental, isSealed } from '../utils/sealedHire.js';

const DISPUTED = ['disputed', 'rework', 'resolved', 'resolved_rejected', 'defaulted', 'attach_failed'];
const ENDED = ['cancelled', 'failed'];
/** The time of a rental goes on while there is a complaint about it, and the key for a sealed one is nowhere but in the hire. */
const RENTAL_OPEN = (job) => ['in_progress', 'delivered', ...(isSealed(job) ? ['disputed', 'rework'] : [])];
const JAILBOX_OPEN = ['in_progress', 'delivered', 'paused'];

/** The record cards a job has earned, in the order they happen. `at: null` means no time is stored: it goes last. */
export function recordCards(job, { review = null, extensions = [] } = {}) {
  const t = job.timestamps || {};
  const cards = [];
  const add = (when, type, at, more) => { if (when) cards.push({ id: type, type, at: at ?? null, ...more }); };
  add(true, 'hired', t.requested ?? t.created);
  const reviewedAt = review?.createdAt ?? review?.created_at;
  if (isSale(job)) {
    // One card says where the order stands now, whatever happened to it before.
    add(review, 'reviewed', reviewedAt);
    add(true, 'sale', null);
    add(DISPUTED.includes(job.status), 'dispute', null);
    return cards;
  }
  add(t.accepted, 'accepted', t.accepted);
  add(job.payment?.txid || job.payment?.platformFeeTxid, 'paid', t.accepted);
  add(job.session?.startedAt, 'started', job.session?.startedAt);
  add(isRental(job) && RENTAL_OPEN(job).includes(job.status), 'machine', t.accepted, isTimeComing(job, extensions) && { isTimeComing: true });
  add(job.serviceType !== 'dataset' && !isSealed(job) && job.seller?.workspaceCapable && JAILBOX_OPEN.includes(job.status), 'jailbox', t.accepted);
  // Only the time it was asked for is stored.
  for (const e of extensions) {
    if (isNotAdded(job, e) || (['approved', 'paid'].includes(e.status) && !isReworkExtension(e))) cards.push({ id: `more-time-${e.id}`, type: 'more-time', at: e.createdAt ?? null, extension: e });
  }
  add(t.delivered, 'delivered', t.delivered);
  add(job.serviceType === 'dataset', 'dataset', t.delivered);
  add(t.completed, 'completed', t.completed);
  add(review, 'reviewed', reviewedAt);
  add(DISPUTED.includes(job.status), 'dispute', null);
  add(ENDED.includes(job.status), 'ended', null);
  return cards;
}

const timeOf = (value) => parseDate(value)?.getTime() ?? null;

/**
 * Messages and cards in one time order. Undated messages follow the dated items, and undated cards come last. A message
 * still being sent counts as undated: its time is this computer's, and its clock may be wrong. At the same time a card
 * precedes a message, and each keeps the order it was given in (Array.prototype.sort is stable).
 */
export function streamItems(messages, cards) {
  const items = [
    ...cards.map((card) => ({ rank: timeOf(card.at) === null ? 2 : 0, time: timeOf(card.at), item: { kind: 'card', key: `c:${card.id}`, card } })),
    ...messages.map((message) => {
      const time = message.pending ? null : timeOf(message.createdAt);
      return { rank: time === null ? 1 : 0, time, item: { kind: 'message', key: `m:${message.id}`, message } };
    }),
  ];
  return items.sort((a, b) => a.rank - b.rank || (a.time ?? 0) - (b.time ?? 0)).map((x) => x.item);
}

const SMALL_STEPS = ['hired', 'accepted', 'paid', 'started'];

/** The small steps of a hire that follow each other with nothing said between them, as the first of them plus `more`. */
export function foldSteps(items) {
  const out = [];
  for (const item of items) {
    const small = item.kind === 'card' && SMALL_STEPS.includes(item.card.type);
    const open = out.at(-1)?.more;
    if (small && open) open.push(item.card);
    else out.push(small ? { ...item, more: [] } : item);
  }
  return out;
}
