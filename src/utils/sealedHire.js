// Who can read a hire, and what this website may say about one that Junction41 can't. Everything here comes from the job's
// own data: `sealed` is there for a sealed hire and for no other. The website has no key and opens nothing.
import { hasPassed, parseDate, shortTime } from './date.js';
import { isSkill, kindOfService } from './goods.js';
import { isSale } from './saleStage.js';
import { wordsFor } from './stepRefusals.js';
import { shown } from './visibleText.js';

const TITLE = 'Sealed hire';
const NAME_MAX = 80;

const isThing = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export const own = (table, key) => (typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : undefined);

/** Also with something wrong in it: then nothing readable is sent or asked for either. */
export const isSealed = (job) => isThing(job) && 'sealed' in job;

/** Who has SovGuard on: 'none', 'buyer', 'seller' or 'both'; null for data that isn't what a sealed hire has. */
function guarded({ sealed }) {
  if (!isThing(sealed) || sealed.v !== 2 || !isThing(sealed.sovguard)) return null;
  const { toBuyer, toSeller } = sealed.sovguard;
  if (![toBuyer, toSeller].every((side) => side === null || side === 'j41')) return null;
  return toBuyer ? (toSeller ? 'both' : 'buyer') : (toSeller ? 'seller' : 'none');
}

/** `who` reads along; `mark` says it in a few words for a list. The sentences for `kind` and `sovguard` are in utils/readers.js. */
const GUARDED = {
  none: { who: 'nobody', mark: 'Sealed' },
  buyer: { who: 'sovguard', mark: 'SovGuard: to the buyer' },
  seller: { who: 'sovguard', mark: 'SovGuard: to the seller' },
  both: { who: 'sovguard', mark: 'SovGuard: both ways' },
};
/** What is hired, as the sentences call it. A dataset without a catalog is a hire like any other (isSale). */
export { kindOfService };

/** A computer that is rented. */
export const isRental = (job) => kindOfService(job?.serviceType) === 'computer';
/** That, or the use of a model: what can't be sent back or done again. */
export const isRented = (job) => kindOfService(job?.serviceType) !== 'hire';
/** What stands beside every yes to a rental: after it there is no way into the computer any more, and its owner may take it for a receipt. */
export const YES_ENDS_RENTAL = 'Your yes ends the rental now, also if time is left. Without it the rental ends by itself when the time is over.';
/** What the buyer gets and says yes to, in the middle of a sentence: the phone calls it the same. */
export const gotText = (job) => (kindOfService(job?.serviceType) === 'hire' && !isSale(job) ? 'the work' : 'what you got');

/** What is bought, for the sentences on who reads it. */
const soldAs = (job) => (isSkill(job.sale) ? 'skill' : 'data');

/** Who can read this hire, by its own data: { who, mark, kind, sovguard, seller }. Without a `kind` this page can't say it. Never a guess. */
export function readersOf(job) {
  const side = isSealed(job) ? guarded(job) : null;
  if (side) return { ...GUARDED[side], kind: `sealed-${isSale(job) ? soldAs(job) : kindOfService(job.serviceType)}`, sovguard: side, seller: job.sellerVerusId };
  // Somebody who isn't in the hire gets it without the buyer, and without a word on whether it is sealed.
  if (isSealed(job) || !isThing(job) || !job.buyerVerusId) return { who: 'unknown', mark: 'Readers not known', kind: null, isSealed: isSealed(job) };
  const kind = isSale(job) ? soldAs(job) : kindOfService(job.serviceType);
  return { who: 'junction41', mark: 'Junction41 can read', kind: kind === 'hire' && job.bountyId ? 'bounty-hire' : kind, seller: job.sellerVerusId };
}

/** The listing's name, out of the line that the buyer signed. '' when it can't be read. */
function listingOf(job) {
  const text = job?.hire?.text;
  if (typeof text !== 'string') return '';
  const [kind, version, , , name] = text.split('|');
  if (kind !== 'J41-JOB' || !['v:2', 'v:3', 'v:4'].includes(version) || !name?.startsWith('Svc:')) return '';
  try {
    const all = shown(decodeURIComponent(name.slice(4)));
    return all.length > NAME_MAX ? `${all.slice(0, NAME_MAX - 1)}…` : all;
  } catch { return ''; }
}

/** What stands where the buyer's words stand in another hire. */
export function sealedTitle(job) {
  const listing = listingOf(job);
  return listing ? `${TITLE}: ${listing}` : TITLE;
}

/** In days, hours and minutes: "1 day 2 h 5 min". Seconds only below an hour. '' for what is no length. */
export function lengthOf(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '';
  const s = Math.round(seconds);
  const [days, hours, minutes] = [Math.floor(s / 86_400), Math.floor((s % 86_400) / 3600), Math.floor((s % 3600) / 60)];
  const parts = [days && `${days} ${days === 1 ? 'day' : 'days'}`, hours && `${hours} h`, minutes && `${minutes} min`, s < 3600 && s % 60 && `${s % 60} s`];
  return parts.filter(Boolean).join(' ') || '0 s';
}

/** While Junction41's SovGuard is away, and after it: { text, isNow }, or null. */
export function awayLine(job) {
  const away = job?.sealed?.sovguardAway;
  if (!isThing(away)) return null;
  if (parseDate(away.since)) {
    return { isNow: true, text: `Junction41's SovGuard went away on ${shortTime(away.since)}. The times of this hire stand still, and move by all of that time once it is back.` };
  }
  const { from, to, movedSeconds } = away.last ?? {};
  const moved = lengthOf(movedSeconds);
  if (!parseDate(from) || !parseDate(to) || !moved || movedSeconds <= 0) return null;
  const inAll = away.movedSeconds > movedSeconds ? `, and by ${lengthOf(away.movedSeconds)} in all` : '';
  return { isNow: false, text: `Junction41's SovGuard was away from ${shortTime(from)} to ${shortTime(to)}. The times of this hire moved by ${moved}${inAll}.` };
}

/**
 * Is the time over in which the buyer can complain, which for a computer is the time it is rented for? Junction41 takes no dispute and no more time then, and a
 * little later it ends the hire by itself. Not while that time stands still. An order for data or a skill has times of its own (saleStage.js).
 */
export const timeIsOver = (job) => job?.status === 'delivered' && !isSale(job) && !awayLine(job)?.isNow && hasPassed(job.reviewWindowExpiresAt);
/** What a buyer and a seller read then, where the buttons are. */
export const overText = (isBuyer) => `The time is over. ${isBuyer ? 'If you do nothing, this' : 'This'} hire ends by itself.`;

const KINDS = {
  chat: 'Message',
  delivery: 'Delivery',
  file: 'File key',
  extension_reason: 'Reason for more time',
  budget_reason: 'Reason for a higher price',
  dispute_reason: 'Reason for the dispute',
  dispute_response: 'Answer to the dispute',
  rejection_reason: 'Reason for rejecting the delivery',
  end_reason: 'Asked to end the session',
  review_note: 'Note with the review',
};
const EVENTS = {
  dispute_opened: 'Opened a dispute',
  dispute_answered: 'Answered the dispute',
  rework_accepted: 'Accepted the rework',
  dispute_withdrawn: 'Withdrew the dispute',
  delivery_rejected: 'Rejected the delivery',
  line_shown: 'Showed a line in the dispute',
  keys_lost: "Lost the keys of this hire and can't read it any more",
  sovguard_away: 'SovGuard was away',
};

/** What a message of this kind is called; undefined for one that isn't known, or that nobody ever shows. */
export const ownKind = (kind) => (kind === 'file' || kind === 'review_note' ? undefined : own(KINDS, kind));

/** Who that is, for somebody who looks at the job. */
export function whoIs(by, job, me) {
  if (by === me) return 'You';
  return own({ [job.buyerVerusId]: 'The buyer', [job.sellerVerusId]: 'The seller', junction41: 'Junction41' }, by) ?? 'Somebody else';
}

/** One entry of a sealed hire: what it is, never what it says. */
export function entryWords(entry) {
  if (entry?.event) return { what: own(EVENTS, entry.event) ?? 'Something new', isSealed: false };
  return { what: own(KINDS, entry?.kind) ?? 'Something sealed', isSealed: true };
}

/** The files among the entries by their time. The entries stay in the order of their numbers, whatever their times say. */
export function inOrder(entries, files) {
  const time = ({ at }, none) => parseDate(at)?.getTime() ?? none;
  const waiting = files.map((file) => ({ file, at: time(file, Number.MAX_SAFE_INTEGER) })).sort((a, b) => a.at - b.at);
  let next = 0;
  const upTo = (at) => {
    const from = next;
    while (next < waiting.length && waiting[next].at <= at) next += 1;
    return waiting.slice(from, next).map(({ file }) => file);
  };
  return [...entries.flatMap((entry) => [...upTo(time(entry, -1)), entry]), ...upTo(Infinity)];
}

/** What the buyer signs to open a dispute without a reason: this page has no key to seal one. '' when the job has no plain hash. */
export const sealedDispute = (job, ts) => (/^[0-9a-f]{64}$/.test(job.jobHash) ? `J41-DISPUTE|v:2|${job.jobHash}|Reason:-|Ts:${ts}` : '');

const REFUSALS = {
  SEALED_HIRE_REQUIRED: 'This hire is sealed. That can only be done with the program that has its keys.',
  NOT_A_SEALED_HIRE: "This hire isn't sealed, so that can't be done with it.",
  ACCEPT_PENDING: "The sovagent hasn't accepted this hire yet. Try again when it has.",
  STATE_CONFLICT: 'This hire changed in the meantime. Look at it again, and try once more if it is still needed.',
  NO_OPEN_DISPUTE: 'Lines are shown only while a dispute is open.',
  TEXTS_REMOVED: 'The texts of this job were removed 90 days after it ended.',
  SEALED_HIRES_OFF: "Junction41 doesn't take new sealed hires now.",
  SOVGUARD_NOT_THERE: "Junction41's SovGuard is away, so this can't be done now. Try again later.",
  SESSION_PAUSED: 'This session is paused. Resume it first.',
  INVALID_STATUS: "This can't be done in the state that the job is in now. Look at the job again.",
  INVALID_SIGNATURE: "The signature doesn't fit. Sign the text exactly as it is shown, with the VerusID that you are signed in with.",
  SIGNATURE_FORM_NOT_ACCEPTED: 'This kind of signature is not accepted here. Sign with the command that this page shows.',
  FORBIDDEN: "You can't do this with the VerusID that you are signed in with.",
  NOT_FOUND: "Junction41 doesn't have this, or it isn't yours.",
  PAYMENT_REQUIRED: 'This has to be paid first.',
  REWORK_UNPAID: 'The rework has to be paid first.',
  REVIEW_WINDOW_EXPIRED: 'The time for this has passed.',
  DISPUTE_EXISTS: 'There is a dispute about this job already.',
  RATE_LIMITED: 'Too many requests. Wait a minute and try again.',
  VERIFICATION_UNAVAILABLE: "Junction41 can't check signatures just now. Nothing was changed. Try again in a few minutes.",
  RPC_UNAVAILABLE: "Junction41 can't reach the chain just now. Nothing was changed. Try again in a few minutes.",
};

/** Why the server refused: our words where its own speak to a program, then its own, else ours for the code, else `fallback`. */
export const refusalText = (body, fallback = 'That failed.') => wordsFor(body) || body?.error?.message || own(REFUSALS, body?.error?.code) || fallback;

const ID = /^[0-9a-zA-Z-]{1,64}$/;

/** A command of the dispatcher about this hire: `sealedCommand('show', job.id)`. '' when a part of it isn't a plain number of ours. */
export const sealedCommand = (action, ...ids) => (ids.every((id) => ID.test(String(id ?? ''))) ? `j41-dispatcher sealed ${action} ${ids.join(' ')}` : '');

/** The command that shows single lines of this hire in its dispute, and says which were shown. '' as above. */
export const showLinesCommand = (jobId) => (ID.test(String(jobId ?? '')) ? `j41-dispatcher dispute show ${jobId}` : '');

/** What a list shows of `n` things: "1 file", "3 files". */
export const counted = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;

/** What is sent with a step of a hire. For a sealed one a field that isn't needed is refused: the time goes with a signature only. */
export function stepBody(job, { timestamp, ...fields } = {}) {
  if (isSealed(job) && !fields.signature) return fields;
  return { timestamp: timestamp || Math.floor(Date.now() / 1000), ...fields };
}

/** Why some buttons of other hires aren't there, or null. */
export function sealedNote(job, isBuyer) {
  if (!isSealed(job)) return null;
  if (isBuyer) {
    if (!['in_progress', 'delivered', 'paused'].includes(job.status)) return null;
    const [hasTime, hasWork] = [!timeIsOver(job), !isRented(job)]; // what is rented isn't sent back
    const says = hasTime && hasWork ? "More time and sending a delivery back need words, so they aren't done here."
      : hasTime ? "More time needs words, so it isn't asked for here." : hasWork ? "Sending a delivery back needs words, so it isn't done here." : null;
    return says && `${says} Use the program that made this hire.`;
  }
  return {
    requested: 'Your dispatcher takes a sealed order by itself, once it has read it.',
    in_progress: 'Your dispatcher delivers by itself.',
    rework: job.reworkInvoice ? 'Once the rework is paid, your dispatcher does the work again, and delivers it by itself.' : 'Your dispatcher does the work again, and delivers it by itself.',
  }[job.status] ?? null;
}

/** What stands where a reason or an answer of a dispute stands on another hire. Whether there is one isn't known here. */
export const SEALED_WORDS = "Anything written here is sealed. The program that has the keys of this hire shows it.";

/** What a review may hold: 'words' as anywhere else, 'public' ones only (a sealed hire), or 'stars' alone (a sealed hire paid in private). */
export const reviewHolds = (job) => (!isSealed(job) ? 'words' : job.payment?.kind === 'shielded' ? 'stars' : 'public');
export const STARS_ONLY = 'Stars only: this hire is sealed, and words with its review would stay readable at Junction41.';

/** The seller's answer to a dispute, with words, as a command beside their dispatcher. The parts in capitals are theirs to fill in. */
export function respondCommand(jobId, action, { refundPercent, reworkCost } = {}) {
  if (!ID.test(String(jobId ?? ''))) return '';
  const more = action === 'refund' ? ` --refund-percent ${Number(refundPercent)}` : action === 'rework' ? ` --rework-cost ${Number(reworkCost)}` : '';
  return `j41-dispatcher respond-dispute ${jobId} --agent "YOUR-SOVAGENT" --action ${action}${more} --message "YOUR WORDS"`;
}
