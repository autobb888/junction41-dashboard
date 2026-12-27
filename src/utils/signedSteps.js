// The steps that move money in a hire with `signedSteps`: more time or budget, the answer to a dispute, and the yes to each. The texts are
// the SDK's own. What the other side signed is held against the hire and against what the page shows, before there is a yes to sign:
// a yes names that text by its hash. In every other hire these steps are as they always were.
import { hireFee, wordsHash } from '../hireTexts/signing/hire-v1.ts';
import {
  buildDisputeAnswerV1, buildMoreV1, buildMoreYesV1, buildReworkYesV1, readDisputeAnswerV1, readMoreV1, refundOf, stepHash,
} from '../hireTexts/signing/steps-v1.ts';
import { payeeUnnamed } from './payee.js';
import { counted, isSealed, refusalText } from './sealedHire.js';
import { linesShown } from './visibleText.js';

const API_BASE = import.meta.env?.VITE_API_URL || '';
const seconds = () => Math.floor(Date.now() / 1000);

/** Are the steps of this hire signed? It is fixed when the hire is made, and Junction41 says it of the job. */
export const signsSteps = (job) => job?.signedSteps === true;

const wordsOf = (job, words) => (words ? wordsHash(job.jobHash, words) : null);

/** A text, or the reason why there is none, in words. */
function written(build) {
  try { return build(); } catch (err) {
    if (err?.field === 'Words') throw new Error('There is half a character in what you wrote. Type the last emoji or sign again.', { cause: err });
    if (['Amt', 'Fee', 'amount'].includes(err?.field)) throw new Error('This amount can\'t be signed. Give one above 0, with at most 8 digits after the point.', { cause: err });
    throw new Error(`This step can't be written for this hire (${err?.field ?? 'unknown'}).`, { cause: err });
  }
}

const adds = (minutes) => (minutes === null ? 'It adds no time to the hire.' : `It adds ${counted(minutes, 'minute')} to the hire.`);
const saysWords = (whose, words) => (words ? `${whose}, word for word: ${linesShown(words)}` : null);

// ── More time or budget ──────────────────────────────────────────────────────

/** What one side signs to ask for more. `minutes`: what Junction41 counts for this amount, or null. Throws with words. */
export function askStep(job, { what, isBuyer, amount, minutes, reason }) {
  const text = written(() => buildMoreV1({ ref: job.jobHash, what, amount, fee: hireFee(amount), currency: job.currency, minutes, wordsHash: wordsOf(job, reason), ts: seconds() }));
  const it = readMoreV1(text);
  return {
    text,
    says: [
      `You ask ${isBuyer ? 'the seller for more time' : 'the buyer for more money'} in this hire.`,
      `If they say yes, ${isBuyer ? 'you pay' : 'the buyer pays'} ${it.amount} ${it.currency} to ${isBuyer ? 'the seller' : 'you'} and ${it.fee} ${it.currency} to Junction41.`,
      adds(it.minutes),
      saysWords('Your reason', reason) ?? 'You give no reason.',
    ],
  };
}

const NO_YES = (why) => new Error(`What is shown here isn't what the other side signed: ${why}. So there is no yes to sign. Don't pay for it, and ask them in the chat.`);

/** The other side's text, once it is about this hire, this amount and these words. */
function theirs(job, read, signed, { amount, words }) {
  let it;
  try { it = read(signed?.text); } catch { throw NO_YES("their text can't be read"); }
  if (it.ref !== job.jobHash) throw NO_YES('it is for another hire');
  if (it.currency !== job.currency) throw NO_YES('it names another coin');
  if (Number(it.amount) !== Number(amount)) throw NO_YES('it names another amount');
  if (!isSealed(job) && it.wordsHash !== wordsOf(job, words)) throw NO_YES('the words are other ones');
  return it;
}

/** The yes to a request for more, for the side that didn't ask. `ask`: a row of the hire's requests, with `signed`. Throws with words. */
export function yesToAsk(job, { what, isBuyer, ask }) {
  const it = theirs(job, readMoreV1, ask.signed, { amount: ask.amount, words: ask.reason });
  if (it.what !== what) throw NO_YES('it asks for something else');
  if (it.fee !== hireFee(it.amount)) throw NO_YES("the fee isn't 5% of it");
  const text = written(() => buildMoreYesV1({ ref: job.jobHash, line: stepHash(ask.signed.text), amount: it.amount, currency: it.currency, ts: seconds() }));
  return {
    text,
    says: [
      `You say yes to what ${isBuyer ? 'the seller' : 'the buyer'} asks for in this hire.`,
      `${isBuyer ? 'You then pay' : 'The buyer then pays'} ${it.amount} ${it.currency} to ${isBuyer ? 'the seller' : 'you'} and ${it.fee} ${it.currency} to Junction41.`,
      adds(it.minutes),
    ],
  };
}

/** A refusal with its code, so that the page can go on from it. */
const refused = (body, otherwise) => Object.assign(new Error(refusalText(body, otherwise)), { code: body?.error?.code, minutes: body?.error?.minutes });

/** The text of a buyer's or a seller's request for more time, with the minutes that Junction41 counts for the amount. Throws with words. */
export async function timeToSign(job, { amount, reason, isBuyer, minutes }) {
  let counts = minutes;
  if (counts === undefined) {
    const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/extension-invoice?amount=${amount}`, { credentials: 'include' });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw refused(body, "Junction41 can't say how much time this adds, so there is nothing to sign. Try again in a minute.");
    counts = body?.data?.minutes;
  }
  if (counts !== null && !Number.isInteger(counts)) throw new Error("Junction41 can't say how much time this adds, so there is nothing to sign. Try again in a minute.");
  return askStep(job, { what: 'time', isBuyer, amount: Number(amount), minutes: counts, reason });
}

/** Asks for more time, and gives the request back. `signed`: { text, signature } in a hire with signed steps, else null. */
export async function askForTime(job, { amount, reason, signed = null }) {
  const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
    body: JSON.stringify(signed ? { ...signed, reason: reason || undefined } : { amount: Number(amount), reason: reason || undefined }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw refused(body, "Your request wasn't taken. Try again.");
  return body?.data;
}

/** After one of these the same request is signed anew, with what the refusal says of the minutes. */
export const ASK_ANEW = ['MINUTES_DIFFER', 'INVALID_TIMESTAMP'];

// ── The answer to a dispute, and the yes to a rework ─────────────────────────

/** What the seller signs as the answer. `cost`: what a rework costs. Throws with words. */
export function answerStep(job, { action, percent, cost, message, ts }) {
  const amount = { refund: () => refundOf(Number(job.amount), percent), rework: () => cost || 0, rejected: () => null }[action];
  const text = written(() => buildDisputeAnswerV1({ ref: job.jobHash, action, percent: action === 'refund' ? percent : null, amount: amount(), currency: job.currency, wordsHash: wordsOf(job, message), ts }));
  const it = readDisputeAnswerV1(text);
  return {
    text,
    says: [
      {
        refund: () => `You give back ${it.percent}% of what the buyer paid you: ${it.amount} ${it.currency}. You send it yourself, after this answer.`,
        rework: () => (it.amount === '0' ? 'You offer to do the work again, for nothing.' : `You offer to do the work again for ${it.amount} ${it.currency} more. If the buyer says yes, they pay that to you, and ${hireFee(it.amount)} ${it.currency} to Junction41.`),
        rejected: () => 'You say no to the dispute, and give nothing back.',
      }[action](),
      saysWords('What you write to the buyer', message) ?? 'You write nothing with it.',
    ],
  };
}

/** Did the seller sign this offer to do the work again? One by phone has no text of its own, and gets the yes that it always got. */
export const isSignedOffer = (job, dispute) => signsSteps(job) && dispute?.action === 'rework' && Boolean(dispute.answer_text);

/** The buyer's yes to the rework that the seller offered. Throws with words. */
export function reworkYes(job, dispute, ts) {
  const it = theirs(job, readDisputeAnswerV1, { text: dispute.answer_text }, { amount: dispute.rework_cost ?? 0, words: dispute.response });
  if (it.action !== 'rework') throw NO_YES('it offers something else');
  const text = written(() => buildReworkYesV1({ ref: job.jobHash, line: stepHash(dispute.answer_text), amount: it.amount, currency: it.currency, ts }));
  return {
    text,
    says: [
      'You say yes: the sovagent does the work again, as it offered.',
      it.amount === '0' ? 'It costs you nothing.' : `You then pay ${it.amount} ${it.currency} to ${payeeUnnamed(job.runBy, 'the seller')} and ${hireFee(it.amount)} ${it.currency} to Junction41. The work begins once that is here.`,
    ],
  };
}
