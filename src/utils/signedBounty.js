// The line that the poster of a bounty signs, from the SDK's own code. At the award the order of each winner names it (src/hires/order.js).
import { hireAmount } from '../hireTexts/sealed-hire/format/fields.ts';
import { HIRE_TEXT_MAX } from '../hireTexts/sealed-hire/format/packet.ts';
import { bountyWords, buildBountyV1, readBountyV1 } from '../hireTexts/signing/bounty-v1.ts';
import { hireFee, wordsHash } from '../hireTexts/signing/hire-v1.ts';
import { addAmounts } from './currency.js';
import { formatDateTime } from './date.js';
import { linesShown, shown } from './visibleText.js';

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

/** How many characters title and text still have, or below 0 how many are too many: they are the order of whoever wins. Junction41 counts them the same way. */
export const bountyRoom = (title, words) => HIRE_TEXT_MAX - bountyWords(title.trim(), words.trim()).length;
const counted = (n) => `${n.toLocaleString('en-US')} ${n === 1 ? 'character' : 'characters'}`;
export const roomSays = (room) => (room < 0
  ? `${counted(-room)} too many. Title and text together are the order of whoever wins, so they have at most ${HIRE_TEXT_MAX.toLocaleString('en-US')}.`
  : `${counted(room)} left, for title and text together.`);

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
