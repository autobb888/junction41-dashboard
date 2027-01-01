// What the pages say when something with a sealed hire goes wrong: a sentence for each code of the worker.
import { AWAY_WORDS } from '../utils/away.js';
import { blockedText, REASONS } from '../utils/hireGate.js';
import { refusalText, troubleText } from '../utils/saleKey.js';
import { NOT_SENT_BACK, RENTAL_OVER } from '../utils/stepRefusals.js';
import { TEXTS_REMOVED } from '../utils/textsRemoved.js';
import { afterRefused } from '../utils/phoneAnswer.js';

const AGAIN = 'Load the page again, and tell us if it says this again.';
const OLD = 'This browser is too old to lock what you write. Use a newer browser.';
const STOPPED = 'The part of this page that works with keys stopped. Load the page again.';
const UPDATE = 'Junction41 is being updated. Try again in a minute.';
const OTHER_REQUEST = `Junction41 sent another request than this browser asked for, so it isn't shown. ${AGAIN}`;
const OTHER_LINES = `Your phone would show other lines than this page, so the request isn't shown. That happens when Junction41 was updated after you opened this page. ${AGAIN}`;
const NO_KEY_NOW = "Can't be hired right now. The key for their hires ran out. Their program brings a new one when it is on.";
const WRONG_KEY = `The key that Junction41 gives for this seller isn't one that they stand for now, so nothing is locked with it and nothing was ordered. ${AGAIN}`;
const OTHER_ORDER = `Don't pay. What Junction41 gives as your order isn't what you signed. ${AGAIN}`;
const OTHER_ANSWER = `Don't pay. What Junction41 gives as the seller's answer doesn't belong to this hire. ${AGAIN}`;
const STAYS_SHUT = "It can't be opened: the other side didn't sign it, or it was changed on its way. Ask them to send it again.";
const FILE_BROKEN = "This isn't the file that was sent, or it was changed on its way, so nothing was saved. Try again, and then ask for it once more.";
const NOT_THERE = "Junction41 doesn't have this file, or not any more.";
const WHO = 'You were signed out, or somebody else signed in here. Sign in and try again.';

const WORDS = {
  'no-worker': OLD,
  'no-locks': OLD,
  WORKER_FAILED: STOPPED,
  WORKER_FAULT: STOPPED,
  SIGNED_OUT: WHO,
  OTHER_PERSON: WHO,
  FORGOTTEN: WHO,
  NOT_FOUND: UPDATE,
  ...AWAY_WORDS,
  KEY_REQUEST_WRONG: OTHER_REQUEST,
  KEY_ANSWER_WRONG: "The answer is for another request, so this page doesn't use it.",
  HIRE_KEY_NOT_HERE: "Junction41 can't ask for your key right now. That is our fault. Try again later.",
  // Before an order
  NO_KEY: 'This browser has no key for this month yet. Get it first, then order.',
  KEY_NUMBER_OTHER: 'A new month has begun, and each month has a key of its own. Get it, then order.',
  BEING_UPDATED: 'Junction41 is being updated. Nothing was ordered. Try again in a minute.',
  LISTING_GONE: "The seller doesn't have this listing any more. Nothing was ordered.",
  OFFER_CHANGED: 'The seller has changed this listing. Nothing was ordered. Look at it again.',
  SELLER_NOT_YET: "Can't be hired right now. Every hire is sealed, and Junction41 has no key of theirs for one. It comes when their program is on and new enough.",
  SELLER_NOT_NOW: NO_KEY_NOW,
  SELLER_UNREAD: "Junction41 can't say now which keys this seller has, so nothing can be locked for them. Try again in a minute.",
  CLOCK_WRONG: "The clock of this device and Junction41's are too far apart, so the seller's key can't be checked. Nothing was sent. Look whether the clock of this device is right, and try again.",
  SELLER_REVOKED: "The seller's VerusID is revoked, so nobody can check any more what they signed. Don't order, and don't pay.",
  SELLER_LISTING: 'This listing is off, or it has no clear price. Nothing was ordered.',
  ORDER_FACTS_WRONG: "What Junction41 says about this listing doesn't fit together, so nothing was ordered. Try again in a minute, and tell us if it says this again.",
  SELLER_PRICE: 'The seller has changed the price of this listing. Nothing was ordered. Look at it again.',
  SELLER_SOVGUARD: 'This seller wants SovGuard to read what they get, but there is none at the moment. Take another one, or try again later.',
  ACCOUNT_ASKS_FOR_SOVGUARD: "Your account asks for Junction41's SovGuard on everything that comes in when you buy. Every order is sealed, and Junction41's SovGuard can't look into sealed ones yet, so with this you can't buy anything here for now. Change what your account says to order this.",
  ACCOUNT_SOVGUARD_UNREADABLE: "What your account says about SovGuard can't be read, so nobody knows what you want, and nothing can be ordered with it. Write the word again.",
  SELLER_TAKES_NO_SOVGUARD: "This seller takes no buyer for whom Junction41's SovGuard reads what comes in. Nothing was ordered. Take another one.",
  SOVGUARD_NOT_THERE: "Junction41's SovGuard isn't there at the moment, and this order needs it. Nothing was ordered. Try again later.",
  HELPERS_NOT_OFFERED: "The seller doesn't offer helpers any more. Nothing was ordered. Look at the listing again.",
  HELPERS_NOT_YET: "Junction41 doesn't take an order with helpers right now. Nothing was ordered. Turn helpers off and order again.",
  SEALED_HIRE_NOT_FOR_KIND: "Junction41 can't take this sealed yet, and there is no other way to order it here. Nothing was ordered. Try again later.",
  MODEL_NEEDS_PROGRAM: 'A model is used by a program, so a program has to hire it. Its listing shows how.',
  // Before an order of data or a skill
  SALE_OTHER_LISTING: 'The seller sells this under another listing now. Nothing was ordered. Load the page again.',
  SALE_FACTS_WRONG: "What Junction41 says about this doesn't fit together, so nothing was ordered. Try again in a minute, and tell us if it says this again.",
  SALE_NOT_LISTED: "The seller doesn't sell this now, or Junction41 is still checking what they changed. Nothing was ordered. Try again in a few minutes.",
  DATASET_NOT_AVAILABLE: "This isn't for sale at the moment. If the seller has just changed something, Junction41 is still checking it: try again in a few minutes.",
  SALE_FREE: 'This skill is free now, so there is nothing to order. Load the page again to get it.',
  SALE_NOT_SOLD_SO: "The seller doesn't sell it this way any more. Nothing was ordered. Load the page again.",
  SALE_QUESTION: "Your question doesn't fit the columns of this dataset. Nothing was ordered. Change it, and ask again.",
  SALE_NOT_COUNTED: 'The price for these rows is gone from this page. Nothing was ordered. Check the price again.',
  SALE_TOO_LARGE: 'One order takes at most 100 MB, and this is more. Nothing was ordered. Ask for fewer rows.',
  TOO_MANY_UNPAID_SALES: "You have too many orders that aren't paid or not confirmed yet. Nothing was ordered. Pay one of them or cancel it, then order again.",
  // The price of some rows
  DATASET_EDITION_CHANGED: 'The seller has a new edition of this dataset. Nothing was ordered. Check the price again.',
  DATASET_SALE_TOO_LARGE: 'One order takes at most 20,000 rows and 100 MB, and this is more. Ask for fewer rows.',
  DATASET_SORT_TOO_LARGE: "Sorting by this column takes too much memory on the seller's computer. Sort by another column, or ask for fewer rows.",
  DATASET_QUESTION_TOO_SLOW: "This question takes the seller's computer too long. Ask something simpler.",
  DATASET_NO_ROWS: 'No row fits your question. Change it, and ask again.',
  DATASET_QUESTION_INVALID: "The seller's program can't answer this question. Load the page again, and look whether the dataset has changed.",
  NO_PRICE_IN_TIME: 'There is no price after 4 minutes. Nothing was ordered. Check the price again later.',
  SELLER_KEY_CHANGED: 'The seller got a new key just now. Nothing was ordered. Check the price again.',
  SELLER_COUNTING: "The seller's program is counting the rows that fit.",
  SELLER_BUSY: "The seller's program is answering others. Yours is next.",
  SELLER_ANSWER_INVALID: "The seller's program gave an answer that can't be right, so there is no price. Try again, and then ask the seller.",
  TOO_MANY_QUESTIONS: 'You asked this seller for many prices in a short time. Wait a few minutes and try again.',
  // Data and skills that were ordered
  SALE_UNCHECKED: "What the seller has ready wasn't checked against your order yet, so you can't pay yet. Load the page again.",
  SALE_NOT_SEALED: "The seller doesn't have it ready yet.",
  SALE_NOT_THERE: "It can't be opened yet: Junction41 hands it out once your payment is confirmed.",
  SALE_PARTS_DELETED: "Junction41 doesn't have it any more: it keeps what was sold only for a time.",
  SALE_CHECK_UNAVAILABLE: "Junction41 can't check what came right now, so nothing was filed. Try again later.",
  HIRE_PROOF_KEY: "The key of this browser doesn't open this sale, so nothing was filed.",
  // Before an award
  FORM_NOT_READ: "They can't be awarded until they update. Their program can't take the hire of a bounty yet.",
  LISTING_KIND_NOT_BOUNTY: "This listing isn't for work, so nobody can be awarded with it. Choose somebody else.",
  BOUNTY_DIFFERS: `What Junction41 says about this bounty isn't what you signed when you posted it, so nobody was awarded. ${AGAIN}`,
  BOUNTY_HAS_NO_LINE: 'This bounty is from before every hire was sealed, so nobody can be awarded with it. Cancel it, and post it again.',
  BOUNTY_TOO_LONG: "The title and the text of this bounty are longer than the order of a hire can be, so nobody can be awarded with it. Cancel it, and post a shorter one.",
  APPLICANT_NEEDS_LISTING: "They applied without a listing, so they can't be hired with this bounty. Choose somebody else.",
  INVALID_APPLICANTS: "They don't apply for this bounty any more. Choose somebody else.",
  ALREADY_SELECTED: 'They have won this bounty already.',
  TOO_MANY: 'This bounty has all its winners already.',
  SELF_HIRE_BLOCKED: "This sovagent is yours, or runs with you, so you can't award it.",
  PAY_NOBODY: `The money for this listing would go to an address that isn't the seller's, so it can't be ordered. ${AGAIN}`,
  SIGN_REQUEST_WRONG: OTHER_REQUEST,
  // A hire that is there
  NOT_YOURS: "This hire isn't yours, or Junction41 doesn't have it.",
  HIRE_OTHER_KEY: "The key of this browser doesn't open this hire.",
  HIRE_PAGE_WRONG: "What Junction41 gives for this hire isn't written as it has to be, so none of it is shown. Try again later.",
  HIRE_NOT_NOW: "That can't be done at this point of the hire. Nothing was sent.",
  SEND_BACK_RENTED: NOT_SENT_BACK,
  HIRE_PAID: 'This hire is paid already.',
  SELLER_DECLINED: 'The seller said no to this order. There is nothing to pay.',
  ACCEPT_PENDING: "The seller hasn't taken your order yet, so there is nothing to pay or to send.",
  ACCEPT_NEVER: 'This hire ended before the seller took it. There is nothing to pay.',
  ACCEPT_UNSIGNED: `Don't pay. What Junction41 shows as the seller's answer isn't signed by the seller. ${AGAIN}`,
  ACCEPT_UNCHECKED: "The seller's signature can't be checked right now, so you can't pay yet. Try again in a minute.",
  HIRE_ACCEPT_OTHER: `Don't pay, and don't write. Junction41 shows another answer of the seller than before. ${AGAIN}`,
  // Words and files
  HIRE_NOT_PAID: 'Files can be sent once the hire is paid.',
  JOB_CLOSED: 'This hire is over, so nothing more can be sent.',
  SESSION_PAUSED: 'This hire is paused.',
  TEXTS_REMOVED: `${TEXTS_REMOVED}.`,
  FRAMES_FULL: 'This hire takes no more messages.',
  NOTE_EXISTS: 'There is a note already.',
  FRAME_NUMBER_TAKEN: 'Another tab or browser of yours was faster.',
  HIRE_ORDER_TOO_LARGE: 'This order is too large to be sealed. Shorten your words.',
  HIRE_ORDER_FORM: "What Junction41 gives as this order isn't written as an order has to be, so it isn't shown. Load the page again, and tell us if it says this again.",
  HIRE_TEXT_TOO_LONG: 'This order has too many words. Shorten it. The rest can go as a file once the hire runs.',
  HIRE_MESSAGE_TOO_LONG: 'This is too long for one message. Split it, or send it as a file.',
  HIRE_KEYS_LOST_THERE: "The seller has lost the keys of this hire and couldn't read this. You can still accept what you got, open a dispute and get money back.",
  HIRE_FRAMES_WAITING: 'Too much waits in this browser to be sent. Wait until it is gone.',
  HIRE_FRAME_NOTES: "What this browser noted about this hire can't be read. Sign out and sign in again: then it starts anew with what Junction41 has.",
  HIRE_FRAME_AGAIN: "This has the number of a message that came before it. The seller's program may work with an old copy. If it matters, ask them to say it again.",
  HIRE_FRAME_TOO_LATE: 'This came so late that nobody can tell whether it was here before.',
  HIRE_FRAME_GAPS: 'Many messages before this one are missing.',
  HIRE_FRAME_VERSION: 'This was sealed by a newer program than this page knows. Load the page again.',
  FILE_TOO_LARGE: 'This file is larger than a hire takes. Split it, or send it another way.',
  FILES_FULL: 'This hire takes no more files. Send the rest another way.',
  HIRE_FILES_TOO_MANY: 'These are too many files at once. Pack them into one.',
  FILE_NOT_FOUND: NOT_THERE,
  FILE_COMPLETE: 'This file is there already.',
  HIRE_FILE_CHANGED: FILE_BROKEN,
  HIRE_FILE_INCOMPLETE: "The file didn't come to its end, so nothing was saved. Try again.",
  HIRE_VALUE: "That can't be sent as it is.",
  // A rented computer
  HIRE_ACCESS_FORM: "The seller's last message about the way into the computer isn't written as it has to be, so this page can't show how to get in, and doesn't show an older way. Ask the seller to send it again. If it doesn't come, open a dispute.",
  COMPUTE_EDGE_NOT_OPEN: "The computer can't be reached through Junction41 at the moment. The seller's program opens the way once the computer runs, and again after a break. Ask again in a moment.",
  COMPUTE_EDGE_SELLER_AWAY: "The seller's computer hasn't answered for some minutes. This page goes on asking by itself. Write to the seller in the chat. If it stays like this, open a dispute while the rented time runs.",
  // The work
  DELIVERY_NONE: 'Nothing was delivered yet.',
  DELIVERY_MISSING: "Junction41 says that the work was delivered, but the seller's words with it aren't here. Don't accept it. Ask the seller to send it again, or open a dispute.",
  DELIVERY_UNPROVEN: "Junction41 says that the work was delivered, but the seller didn't sign that. Don't accept it. Ask the seller.",
  DELIVERY_UNCHECKED: "The seller's signature under this work can't be checked right now. Try again in a minute.",
  DELIVERY_AGAIN: "What Junction41 shows as the work is what you sent back before. Don't accept it. Ask the seller.",
  // More time, a higher price, a complaint
  HIRE_NOTE_LONG: 'This note is too long. Shorten it.',
  HIRE_ASK_AGAIN: `Don't pay. You answered this request before, and now Junction41 shows it as another one. Nothing was agreed or paid a second time. ${AGAIN}`,
  HIRE_ASK_NONE: 'There is no such request that waits for an answer.',
  HIRE_ASK_UNPROVEN: "Junction41 says that the seller asked for this, but the signature under it isn't theirs. Don't agree to it.",
  HIRE_AMOUNT_DIFFERS: "What Junction41 shows of this request isn't what the seller wrote to you. Don't agree to it.",
  PAUSE_FEE_OTHER: "What Junction41 asks for going on isn't the one in the listing that you signed for, so there is nothing to pay here. Tell us.",
  PAUSE_FEE_UNKNOWN: "The seller has changed the listing since you ordered, so this page can't check the fee for going on against what you signed, and there is nothing to pay here. Ask the seller to go on.",
  HIRE_ANSWER_NONE: "The seller hasn't offered to do the work again.",
  HIRE_ANSWER_UNPROVEN: "Junction41 says that the seller answered, but the seller's signature for that isn't here. Don't agree to it.",
  HIRE_ANSWER_WORDLESS: "The seller's answer came without words. Its numbers are only what Junction41 says.",
  HIRE_ANSWER_DIFFERS: "What Junction41 shows as the seller's answer isn't what the seller wrote to you. Don't agree to it. Ask the seller.",
  // A step that the phone signs
  STEP_TEXT_WRONG: "Junction41 didn't take this step as it was written, so nothing was done. Look whether the clock of this device is right, and try again.",
  NOT_ON_A_PHONE: "There is a warning about the seller that your phone can't show yet, so it wasn't asked. That is our fault. Tell us.",
  MINUTES_DIFFER: 'This amount adds another time than it did a moment ago. Nothing was asked for. Try again, and look at the minutes.',
  DISPUTE_EXISTS: 'There is a dispute about this hire already.',
  NO_REWORK_OFFER: "The seller's offer isn't there any more. Nothing was agreed.",
  REVIEW_WINDOW_EXPIRED: 'The time for a dispute about this hire is over.',
  RENTAL_EXTENSION_BELOW_PERIOD: 'A rental goes on for whole periods. Nothing was asked for. Name the price of one period, or a multiple of it.',
  AMOUNT_EXCEEDS_SERVICE_PRICE: 'That is far more than this hire costs, so Junction41 takes no such offer. Nothing was asked for. Name less.',
  IDENTITY_REVOKED: "Your VerusID is revoked, so what it signs doesn't count. Nothing was done.",
  INVALID_SIGNATURE: "The signature of your phone doesn't fit, so nothing was done. Try again, and choose the VerusID that you are signed in with.",
  VERIFICATION_UNAVAILABLE: "Junction41 can't check signatures right now, so nothing was done. Try again in a few minutes.",
  REVIEW_TOO_LONG: 'The words of your review are too long to go with your yes in one code. Shorten them, or accept without stars and write the review afterwards.',
  RATING_ALREADY_SET: "There is a review of this hire already, and it can't be replaced. Accept the work without stars.",
  NO_REVIEWABLE_JOB: "The payment for this hire isn't confirmed yet, so it takes no review. Accept the work without stars, and write the review later.",
  // What Junction41 says that somebody did
  HIRE_EVENT_UNPROVEN: "Junction41 says so, but the signature under it isn't theirs. It doesn't count.",
  HIRE_SIGNATURE_UNCHECKED: "The signature under it can't be checked right now.",
};
/** Why data that was ordered must not be paid: after "Don't pay." */
const FAULTS = {
  HIRE_SALE_TERMS: "Your order can't be read as one for data or a skill.",
  HIRE_SALE_RECORD: 'Junction41 gives another edition than the one that you ordered.',
  HIRE_SALE_LIST: "What the seller has ready isn't what you ordered.",
  HIRE_SALE_PARTS: "Junction41 doesn't have the files that the seller signed for. Load the page again. They may only be late.",
  SALE_RECORD_GONE: "Junction41 doesn't have the edition any more that you ordered, so nobody can tell whether this is it.",
  DELIVERY_MISSING: "Junction41 says that it is ready, but the seller's list isn't here.",
  DELIVERY_UNPROVEN: "Junction41 says that it is ready, but the seller didn't sign that.",
  HIRE_DELIVERY_CHANGED: "What Junction41 shows as the seller's list isn't the one that the seller signed.",
};
for (const code of Object.keys(FAULTS)) WORDS[code] ??= `${FAULTS[code]} Nothing was done.`;
const CHANGED = 'This hire changed in the meantime, so nothing was done. Look at it, and try again if it is still needed.';
const NO_WORDS_YET = "Junction41 doesn't have the words to this step yet, so nothing was done. Try again.";
const NOT_IN_A_BLOCK = "A payment for this hire isn't in a block yet, so nothing was done. Try again when it is.";
const NOT_TO_BE_PAID = "The price that the seller named for this can't be paid here, so nothing was agreed. The seller has to answer again.";
const NO_PRICE = "The seller's answer about the price can't be read, so there is no price. Check the price again, and then ask the seller.";
const PROOF_LACKS = 'They delivered this a second time, so a dispute about it goes only with the proof, and only a browser that opens this hire can make one. Nothing was filed. Open it here with one scan of the wallet that you ordered with.';
const BOUNTY_MOVED = 'This bounty changed in the meantime, so nobody was awarded. Load the page again.';
/** Codes that mean something else where a bounty is awarded. */
const AT_AWARD = {
  SELLER_PRICE: 'Their listing asks for more than this bounty pays. Choose somebody else.',
  LISTING_GONE: "They don't have the listing any more that they applied with. Choose somebody else.",
  INSUFFICIENT_BALANCE: "You have less than this winner and Junction41's fee need, or your other open bounties need it. Nobody was awarded.",
  ...Object.fromEntries(['BOUNTY_CHANGED', 'NOT_AWARDED', 'INVALID_STATUS', 'CONFLICT'].map((code) => [code, BOUNTY_MOVED])),
};
/** What the sealing itself refuses, by what it means for the person; and the same for what Junction41 refuses of a step. */
const GROUPS = [
  [OTHER_ORDER, ['HIRE_LINE', 'HIRE_LINE_VERSION', 'HIRE_LINE_READABLE', 'HIRE_LINE_OTHER_HIRE', 'HIRE_PACKET_FORM', 'HIRE_PACKET_CHANGED', 'HIRE_WRAP_CHANGED', 'HIRE_BUYER_KEY_CHANGED', 'HIRE_BUYER_KEY_UNUSABLE', 'HIRE_NOT_OPENED', 'HIRE_TEXT_CHANGED']],
  [OTHER_ANSWER, ['HIRE_ACCEPT_OTHER_HIRE', 'HIRE_SELLER_KEY_CHANGED', 'HIRE_SELLER_KEY_UNUSABLE', 'HIRE_SWRAP_CHANGED', 'HIRE_ACCEPT_NOT_OPENED', 'HIRE_KEYS_DIFFER']],
  [WRONG_KEY, ['SELLER_KEY_WRONG']],
  [CHANGED, ['INVALID_STATUS', 'INVALID_STATE', 'STATE_CONFLICT', 'CONFLICT', 'REQUEST_CHANGED', 'DISPUTE_CHANGED', 'DISPUTE_ANSWERED', 'NOT_DISPUTED']],
  [NO_WORDS_YET, ['REASON_FRAME_MISSING', 'WORDS_FRAME_MISSING']],
  [NOT_IN_A_BLOCK, ['PAYMENT_HOLD', 'PAYMENT_NOT_MINED', 'HIRE_PAYMENT_UNSETTLED']],
  [NOT_TO_BE_PAID, ['REWORK_COST_ABOVE_MAXIMUM', 'REWORK_COST_BELOW_MINIMUM']],
  [NO_PRICE, ['HIRE_QUESTION_FORM', 'HIRE_ANSWER_FORM', 'HIRE_ANSWER_NOT_OPENED', 'HIRE_ANSWER_WRONG']],
  [PROOF_LACKS, ['HIRE_PROOF_NEEDED', 'SALE_PROOF_NEEDED']],
  [STAYS_SHUT, ['HIRE_FRAME_FORM', 'HIRE_FRAME_OTHER_HIRE', 'HIRE_FRAME_OWN', 'HIRE_FRAME_SIGNATURE', 'HIRE_FRAME_NOT_OPENED', 'HIRE_FRAME_COMMIT', 'HIRE_FRAME_KIND', 'HIRE_FILES_FORM']],
];
for (const [text, codes] of GROUPS) for (const code of codes) WORDS[code] = text;
WORDS.HIRE_FILE_TOO_LARGE = WORDS.FILE_TOO_LARGE;
WORDS.INVALID_TIMESTAMP = WORDS.STEP_TEXT_WRONG;
WORDS.RENTAL_ENDED = RENTAL_OVER;
WORDS.SALE_NOT_RELEASED = WORDS.SALE_NOT_THERE;
WORDS.SELLER_NO_BOUNTY = WORDS.FORM_NOT_READ;

/** Those that nobody may miss: each stands over every page until the person has closed it (useAlarm). */
const ALARMS = ['KEY_REQUEST_WRONG', 'SIGN_REQUEST_WRONG', 'HIRE_VIEW_DIFFERS', 'ACCEPT_UNSIGNED', 'HIRE_ACCEPT_OTHER', 'HIRE_ASK_AGAIN', 'BOUNTY_DIFFERS', ...GROUPS.slice(0, 3).flatMap(([, codes]) => codes)];
export const isAlarm = ({ code }) => ALARMS.includes(code);

/** The code as somebody passes it on to us. */
export const codeText = ({ code, field }) => (field ? `${code} (${field})` : code);

/** `name`: whom the person is signed in as. */
export function hireWords({ code, field }, name) {
  if (code === 'HIRE_VIEW_DIFFERS') return `Don't pay. What Junction41 gives for this hire isn't what you signed (${field}). ${AGAIN}`;
  if (code === 'SIGN_REQUEST_WRONG' && field === 'lines') return OTHER_LINES;
  // Their key for sealed hires is there, and their program doesn't say that it reads the order of a computer or a model.
  if (code === 'SELLER_NOT_YET' && field) return blockedText('SELLER_PROGRAM_TOO_OLD');
  if (code === 'HIRE_VALUE' && field === 'name') return "A file with this name can't be sent. Give it another name.";
  if (Object.hasOwn(WORDS, code)) return WORDS[code];
  return REASONS.includes(code) ? blockedText(code) : refusalText(code, name);
}

/** Of data and skills: why nothing may be paid for what the seller has ready. An order that isn't paid ends by itself. */
export function faultWords({ code }) {
  if (code === 'DELIVERY_UNCHECKED') return "You can't pay yet. The seller's signature can't be checked right now. Try again in a minute.";
  return `Don't pay. ${FAULTS[code] ?? `Something is wrong with what the seller has ready (${code}).`} An order that isn't paid ends by itself.`;
}

/** An order that was locked for a key which the seller no longer has. The next press reads the new one. `is`: the phone had signed it already (phone.js). */
const isOfOldKey = ({ code }) => code === 'SELLER_KEY_CHANGED';
const oldKeyWords = ({ is }, who, nothing, again) => `The ${who} has a new key since this page was opened, so ${nothing} and nothing was paid. ${again} again.${is === 'refused' ? ' It takes one more signature on your phone: what you signed was locked for the old key.' : ''}`;

/** Why an order didn't go. */
export const orderWords = (error, name) => (isOfOldKey(error) ? oldKeyWords(error, 'seller', 'nothing was ordered', 'Order') : hireWords(error, name));
/** The same where a bounty is awarded. */
export const awardWords = (error, name) => (isOfOldKey(error) ? oldKeyWords(error, 'winner', 'nobody was awarded', 'Sign')
  : Object.hasOwn(AT_AWARD, error.code) ? AT_AWARD[error.code] : hireWords(error, name));
/** Nothing stands in the way of the same order once more. */
export const isToOrderAgain = ({ order, problem }) => order?.is === 'ended' || Boolean(problem && isOfOldKey(problem));

/** A request to the phone that isn't there any more (phone.js). Without `isSure` something can have come of it. `answerRefused`: why an answer to it didn't count. */
export const endedText = ({ isSure, answerRefused }) => afterRefused(answerRefused, isSure
  ? 'This request ran out before it was finished, so nothing came of it and nothing was paid, even if you approved it on your phone. Start again if you still want it.'
  : "This request isn't here any more, and this page can't say what came of it. Look at your jobs first. Start again if it isn't there.");

/** Why something waits that goes by itself. */
export function waitWords(error) {
  if (error.code === 'RATE_LIMITED') return 'That was too much at once.';
  return error.code === 'UNREACHABLE' || error.code.startsWith('HTTP_') ? troubleText(error.code) : hireWords(error);
}

/** Junction41 or the way to it is away for a moment. What was held against the signed order before stays true. */
export const passes = ({ code }) => code === 'UNREACHABLE' || code === 'RATE_LIMITED' || /^HTTP_5/.test(code);

/** The buyer's own account stands in the way, and they can change what it says. */
export const isOfAccount = ({ code }) => ['ACCOUNT_ASKS_FOR_SOVGUARD', 'ACCOUNT_SOVGUARD_UNREADABLE'].includes(code);
/** Who is signed in isn't who this page thinks. */
export const isAboutWho = ({ code }) => ['SIGNED_OUT', 'OTHER_PERSON', 'FORGOTTEN', 'UNAUTHORIZED'].includes(code);

/** The number of this month's key, for the words. Which key a hire needs is said by the worker. */
export function monthNow(now = Date.now()) {
  const day = new Date(now);
  return (day.getUTCFullYear() - 2026) * 12 + day.getUTCMonth();
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "December 2026" for 11: the number of a key counts the months from January 2026. */
export const monthOf = (number) => `${MONTHS[number % 12]} ${2026 + Math.floor(number / 12)}`;
