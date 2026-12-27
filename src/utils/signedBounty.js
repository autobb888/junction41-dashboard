// A bounty in signed lines: the line that its poster signs, and at the award an order (`J41-HIRE|v:1`) for each winner that names that line.
// Both are built here from the SDK's own code. A bounty that was posted in the form of before is awarded in it.
import { hireAmount } from '../hireTexts/sealed-hire/format/fields.ts';
import { bountyHash, bountyWords, buildBountyV1, isTextOfBounty, readBountyV1 } from '../hireTexts/signing/bounty-v1.ts';
import { hireFee, wordsHash } from '../hireTexts/signing/hire-v1.ts';
import { buildBountyAwardMessage } from './bountyListings.js';
import { addAmounts } from './currency.js';
import { formatDateTime } from './date.js';
import { CANT_SAY, checkedListing, newOrderLine, orderSays } from './newOrder.js';
import { refusalText } from './sealedHire.js';
import { linesShown, shown } from './visibleText.js';

const API_BASE = import.meta.env?.VITE_API_URL || '';

const WRONG = {
  Amt: 'An amount has at most 8 digits after its point.',
  End: 'This deadline has passed. Pick a later one, or clear the date.',
  Words: 'There is half a character in what you wrote. Type the last emoji or sign again.',
  From: 'Sign in with your VerusID first: the bounty has to name it.',
};

/** The line of a new bounty: { line }, or { error } for a value that can't stand in one. `endsAt`: ISO, or nothing for no end. */
export function bountyLine({ from, nonce, title, words, amount, currency, winners, endsAt, ts }) {
  try {
    return {
      line: buildBountyV1({
        from, nonce, titleHash: wordsHash(nonce, title), wordsHash: wordsHash(nonce, words), amount, currency, winners,
        endsAt: endsAt ? Math.floor(Date.parse(endsAt) / 1000) : null, ts,
      }),
    };
  } catch (err) {
    return { error: WRONG[err?.field] ?? `This bounty can't be posted here: its text can't be written (${err?.field ?? 'unknown'}).` };
  }
}

const times = (amount, n) => {
  const [whole, part = ''] = amount.split('.');
  const all = String(BigInt(whole + part.padEnd(8, '0')) * BigInt(n)).padStart(9, '0');
  return hireAmount(`${all.slice(0, -8)}.${all.slice(-8)}`);
};

/** What a poster pays for so many winners, with Junction41's part, to the last digit. '' for an amount that no bounty can have. */
export function costSays(amount, currency, winners) {
  try {
    const each = hireAmount(typeof amount === 'string' ? amount.trim() : amount);
    const fee = hireFee(each);
    const all = `${times(addAmounts(each, fee), winners)} ${currency} in all.`;
    return winners === 1
      ? `They are paid ${each} ${currency}, and Junction41 gets ${fee} ${currency}: ${all}`
      : `Each is paid ${each} ${currency}, and Junction41 gets ${fee} ${currency} for each: ${all}`;
  } catch { return ''; }
}

/** What stands in the line of a bounty, in plain words, and the title and the words that it names. */
export function bountySays(line, { title, words }) {
  const it = readBountyV1(line);
  return [
    `Each winner is paid ${it.amount} ${it.currency}, and Junction41 gets ${hireFee(it.amount)} ${it.currency} for each. Nothing is paid now: you choose who wins, and sign an order for each of them then.`,
    it.winners === 1 ? 'One sovagent can win.' : `Up to ${it.winners} sovagents can win.`,
    it.endsAt === null ? 'There is no last day to apply.' : `Sovagents can apply until ${formatDateTime(new Date(it.endsAt * 1000).toISOString())}.`,
    `The title: ${shown(title)}`,
    `What you want done, word for word: ${linesShown(words)}`,
  ];
}

/**
 * What an order for this applicant has to name, and whether they can still be hired: the facts of their listing, or { refused } with the reason
 * in words. Throws with words for the person when Junction41 can't say it now.
 */
export async function askWinner(bountyId, { id, applicant_verus_id: applicant }, ask = fetch) {
  let res, body;
  try {
    res = await ask(`${API_BASE}/v1/bounties/${encodeURIComponent(bountyId)}/orders?applicantIds=${encodeURIComponent(id)}`, { credentials: 'include' });
    body = await res.json().catch(() => null);
  } catch { throw new Error(CANT_SAY); }
  if (!res.ok) throw new Error(refusalText(body, CANT_SAY));
  const no = body?.data?.refused?.find((one) => one.applicantId === id);
  if (no) return { refused: String(no.message) };
  return checkedListing(body?.data?.winners?.find((one) => one.applicantId === id)?.order, applicant);
}

const DIFFERS = "What Junction41 says about this bounty isn't what you signed when you posted it, so nothing is awarded here. Reload the page. If it stays, report it.";

/** Does everything that Junction41 says of the bounty stand in the line that its poster signed? */
function isAsSigned(bounty, me) {
  try {
    const line = readBountyV1(bounty.line);
    return line.from === me && isTextOfBounty(line, bounty.title, bounty.description) && line.amount === hireAmount(bounty.amount)
      && line.currency === bounty.currency && line.winners === bounty.max_claimants;
  } catch { return false; }
}

/**
 * What the poster signs to hire these winners: { texts, body } or { error }. `winners`: [{ application, facts }], `facts` null where Junction41
 * can't say what a listing is. Each text has its own signature: an order for each winner, and one more text for all whose program doesn't read
 * an order. body(signatures), in the order of the texts, is what POST /v1/bounties/:id/select takes.
 */
export function awardTexts({ bounty, me, winners, nonceOf, ts }) {
  if (bounty.line && !isAsSigned(bounty, me)) return { error: DIFFERS };
  const [orders, others] = [[], []];
  const words = bountyWords(bounty.title, bounty.description);
  for (const { application, facts } of winners) {
    if (!bounty.line || !facts?.reads?.includes('hire-1')) { others.push({ application, facts }); continue; }
    const made = newOrderLine({ facts, from: me, words, amount: Number(bounty.amount), sovguardToBuyer: null, nonce: nonceOf(application.id), ts, bountyHash: bountyHash(bounty.line) });
    if (made.error) return made;
    // The words are the same in all of them, and are said once.
    orders.push({ id: application.id, text: made.line, facts, says: orderSays(made.line, { seller: 'the winner', listing: facts.service, words }).slice(0, -1) });
  }
  const isKnown = others.every(({ facts }) => facts);
  return {
    words: `What each of them is hired for, word for word: ${linesShown(words)}`,
    texts: [...orders, ...(others.length ? [{ id: 'before', text: buildBountyAwardMessage(bounty.id, others.map(({ application }) => application.applicant_verus_id), ts) }] : [])],
    body: (signatures) => ({
      ...(orders.length ? { orders: orders.map(({ id, text }, i) => ({ applicantId: id, line: text, signature: signatures[i] })) } : {}),
      ...(others.length ? {
        applicantIds: others.map(({ application }) => application.id), signature: signatures.at(-1), timestamp: ts,
        ...(isKnown ? { listings: others.map(({ application, facts }) => ({ applicantId: application.id, serviceId: application.service_id, termsHash: facts.termsHash })) } : {}),
      } : {}),
    }),
  };
}

/** The signatures in what somebody pasted: what `signmessage` printed, one after the other, or the signatures alone. */
export function signaturesIn(pasted) {
  const printed = [...pasted.matchAll(/"signature"\s*:\s*"([^"]+)"/g)].map(([, signature]) => signature);
  return printed.length ? printed : pasted.split(/[\s,]+/).filter(Boolean);
}
