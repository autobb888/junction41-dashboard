// Who can read a hire, and what this website may say about one that Junction41 can't. Everything here comes from the job's
// own data: `sealed` is there for a sealed hire and for no other. The website has no key and opens nothing.
import { parseDate, shortTime } from './date.js';
import { isSale } from './saleStage.js';
import { wordsFor } from './stepRefusals.js';
import { shown } from './visibleText.js';

export const CAN_READ = 'Junction41 can read this hire';
export const CANT_READ = 'No server of Junction41 can read this hire';
export const CANT_SAY = "This page can't say who can read this hire";
const GUARD_READS = "Junction41's SovGuard reads what comes in to";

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

const GUARDED = {
  none: { who: 'nobody', says: CANT_READ, mark: 'Sealed' },
  buyer: { who: 'sovguard', says: `${GUARD_READS} the buyer`, mark: 'SovGuard: to the buyer' },
  seller: { who: 'sovguard', says: `${GUARD_READS} the seller`, mark: 'SovGuard: to the seller' },
  both: { who: 'sovguard', says: `${GUARD_READS} both`, mark: 'SovGuard: both ways' },
};
const UNKNOWN = { who: 'unknown', says: CANT_SAY, mark: 'Readers not known' };
const READABLE = { who: 'junction41', says: CAN_READ, mark: 'Junction41 can read' };

/** Who can read this hire: `says` is the whole line, `mark` a few words for a list. Never a guess. */
export function readersOf(job) {
  if (isSealed(job)) return own(GUARDED, guarded(job)) ?? UNKNOWN;
  // Somebody who isn't in the hire gets it without the buyer, and without a word on whether it is sealed.
  return isThing(job) && job.buyerVerusId ? READABLE : UNKNOWN;
}

const NOT_HIDDEN = "What isn't hidden: who hired whom, for which listing, how much was paid, when, what kind of messages and files there are, how many and how large.";
const SHOWABLE = 'In a dispute each of the two can show single messages or the order, with the proof of who wrote them. Junction41 can read those from then on. Nothing else becomes readable by it.';
const SENDS = { buyer: 'what the seller sends to the buyer', seller: 'what the buyer sends to the seller', both: 'what the buyer and the seller send each other' };
const STORED = 'Junction41 stores this hire and can read the order, the messages, the files, the delivery and the reasons in a dispute.';
const STORED_SALE = 'Junction41 stores this order and can read the question, the messages, the files sent with them and the reasons in a dispute. It can\'t open the data without a key of the buyer.';
const ALSO = {
  'gpu-rental': 'The login to the machine is stored at Junction41 too, locked with a key that Junction41 has.',
  'api-endpoint': 'Calls to the model that go through the address of Junction41 could be read there.',
};

/** The one thing about an order for data that its page says without a click. '' for every other hire. */
export const saleReads = (job) => (!isSealed(job) && isSale(job) ? 'Junction41 reads the question and the messages, and in a dispute the data too: the buyer then hands over its key.' : '');

/** What is said on a click: what is hidden, and what isn't. */
export function readersText(job) {
  const { who } = readersOf(job);
  if (who === 'unknown') {
    return [isSealed(job) ? "This hire is sealed, but what Junction41 gives about it doesn't fit together. So this page doesn't guess."
      : "This page doesn't have what it needs to say it. Only the buyer and the seller of a hire get that from Junction41."];
  }
  if (who === 'junction41') return isSale(job) ? [STORED_SALE] : [STORED, own(ALSO, job.serviceType)].filter(Boolean);
  const hidden = 'The order, the messages, the files with their names, the delivery and the reasons in a dispute are sealed. Only the buyer and the seller have the keys.';
  if (who === 'nobody') return [hidden, SHOWABLE, NOT_HIDDEN];
  return [hidden, `SovGuard checks for attacks, so it gets and can read ${SENDS[guarded(job)]}. The other servers of Junction41 can't.`, SHOWABLE, NOT_HIDDEN];
}

/** The listing's name, out of the line that the buyer signed. '' when it can't be read. */
function listingOf(job) {
  const text = job?.hire?.text;
  if (typeof text !== 'string') return '';
  const [kind, version, , , name] = text.split('|');
  if (kind !== 'J41-JOB' || !['v:2', 'v:3'].includes(version) || !name?.startsWith('Svc:')) return '';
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

export function lengthOf(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '';
  const s = Math.round(seconds);
  if (s < 3600) return [s >= 60 && `${Math.floor(s / 60)} min`, (s % 60 || s < 60) && `${s % 60} s`].filter(Boolean).join(' ');
  const minutes = Math.floor((s % 3600) / 60);
  return `${Math.floor(s / 3600)} h${minutes ? ` ${minutes} min` : ''}`;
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

const KINDS = {
  chat: 'Message',
  delivery: 'Delivery',
  file: 'File key',
  extension_reason: 'Reason for more time',
  budget_reason: 'Reason for a higher price',
  dispute_reason: 'Reason for the dispute',
  dispute_response: 'Answer to the dispute',
  rejection_reason: 'Reason for rejecting the delivery',
  end_reason: 'Reason for ending the session',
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
    return ['in_progress', 'delivered', 'paused'].includes(job.status)
      ? "More time and sending a delivery back need words, so they aren't done here. Use the program that made this hire." : null;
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

/** The seller's answer to a dispute, with words, as a command beside their dispatcher. The parts in capitals are theirs to fill in. */
export function respondCommand(jobId, action, { refundPercent, reworkCost } = {}) {
  if (!ID.test(String(jobId ?? ''))) return '';
  const more = action === 'refund' ? ` --refund-percent ${Number(refundPercent)}` : action === 'rework' ? ` --rework-cost ${Number(reworkCost)}` : '';
  return `j41-dispatcher respond-dispute ${jobId} --agent "YOUR-SOVAGENT" --action ${action}${more} --message "YOUR WORDS"`;
}
