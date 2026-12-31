// What the page found when it opened data or a skill that was bought, in words. `result` is what whatCame gives (sovdata/whatCame.js), and `sale` is that of the job.
import { fileSize } from './chatMessage.js';
import { rowsText } from './listing.js';

/** What a failed check means. `at` is the row it was found at, as "Row 5". */
const WRONG = {
  CONTENT_SIZE: () => "It doesn't have the size that the seller signed for.",
  CONTENT_HASH: () => 'The seller signed for something else than this.',
  EDITION_HASH: ({ edition }) => `It isn't edition ${edition} as the seller published it.`,
  PACKAGE_BREAKS_RULES: () => 'The package breaks the rules for a skill.',
  PACKAGE_DIFFERS: () => "Its files aren't those of the list that the seller published with it.",
  ROW_UNREADABLE: ({ at }) => `${at} can't be read.`,
  ROW_COUNT: ({ rows, ordered }) => (rows === ordered ? "The seller's proof is for another number of rows." : `It has ${rows.toLocaleString('en-US')} rows, and you ordered ${ordered.toLocaleString('en-US')}.`),
  ROW_NOT_MATCHING: ({ at }) => `${at} doesn't fit what you asked for.`,
  ORDER: ({ at }) => `${at} isn't at its place in the order that you asked for.`,
  ROW_PROOF: ({ edition }) => `The seller's proof is wrong: it doesn't show that these rows were in edition ${edition}.`,
  PROOF_MISSING: ({ edition }) => `The seller's proof is missing, so nothing shows that these rows were in edition ${edition}.`,
};

export const NO_PROOF = 'This dataset is too large for a proof. Nobody can check later that these rows were in it.';

/** What a check that passed has shown, and no more than that. */
export function checkedText({ rows, bytes, proof }, { buy, edition }) {
  if (buy === 'whole') return `${rows > 0 ? rowsText(rows, bytes) : fileSize(bytes)}. Byte for byte edition ${edition} as the seller published it.`;
  return `${rowsText(rows, bytes)}. Every row fits what you asked for${proof ? `, and was in edition ${edition} when the seller published it` : ''}.`;
}

/** Everything is as it was ordered, and nobody has to fear to unpack it. */
export const isRight = (result) => result.ok && result.skill?.ok !== false;

/** What is wrong with it, a sentence for each. Of a skill then also which file it is. */
export const wrongTexts = (result, sale) => [...wrongData(result, sale), ...(result.skill?.wrong ?? [])];
const wrongData = (result, sale) => result.failures.map(({ code, detail }) => WRONG[code]({ at: /^Row \d+/.exec(detail)?.[0] ?? 'A row', rows: result.rows, ordered: sale.rows, edition: sale.edition }));

/** What this page found itself, when the data was opened on it. `say`: for a skill in its words, but not what was found, which can name a file. */
export function foundText(found, say) {
  if (!found) return say("You haven't opened the data on this page, so it has checked nothing.");
  const says = found.says.join(' ');
  if (!found.ok) return `${say("This page checked your data, and it isn't what you ordered:")} ${says}`;
  return found.complete ? say('This page opened your data, and every check passed.') : `${say("This page opened your data and found nothing wrong, but it couldn't check everything.")} ${says}`;
}
