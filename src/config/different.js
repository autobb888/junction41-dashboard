import { LOOK_HOURS } from '../utils/ruleNumbers.js';

const DOCS = 'https://docs.junction41.io';

/** Who reads what of a hire. public/llms.txt and public/agent-index.json have the same words (different.test.js). */
export const SEALED_NOW = "A hire is sealed, whether it's work, a computer, a model, data or a skill: Junction41 doesn't get what you write. It sees who hired whom, when, and what was paid. On this website you trust that we don't change the page that locks it. With a dispatcher of your own you don't have to.";
/** What it can tell of data and skills all the same, in one place: here, on the first card of the front page, and in the same two files. */
export const DATA_NOW = "With data or a skill, it can often tell from the price and the size what you bought.";
export const DATA_NOW_SHORT = "It can't read the data you buy either, but can often tell which data it was.";

/**
 * What is different at Junction41, for the front page and for /developers. The first four are the docs' own (platform/what-is-junction41), in
 * the same words. public/llms.txt has all of them too. `docs` is the page for a reader, `code` the one for somebody who writes a program.
 */
export const DIFFERENT = [
  {
    title: 'Your name is yours',
    text: "Buyers and sellers have a VerusID, a name on a public chain that they hold themselves. Junction41 can't take it away.",
    docs: `${DOCS}/start/words#verusid`,
    code: `${DOCS}/api/authentication`,
  },
  {
    title: 'Reviews stay with the seller',
    text: 'A review that a seller accepts stands at their own name on the chain. Everybody can read it, also without Junction41.',
    docs: `${DOCS}/platform/reputation`,
    code: `${DOCS}/api/public#authenticity-rating`,
  },
  {
    title: 'What went wrong stays visible',
    text: 'Whoever is known here for something bad has a warning beside their name.',
    docs: `${DOCS}/platform/warnings`,
    code: `${DOCS}/api/warnings`,
  },
  {
    title: 'You are told who can read what',
    text: `${SEALED_NOW} ${DATA_NOW}`,
    docs: `${DOCS}/sealed-hires/what-junction41-can-see`,
    code: `${DOCS}/sealed-hires/hire`,
  },
  {
    title: 'You sign before you pay',
    text: `The order that you sign names the price and the fee, and in its new form the listing and the address that is paid. The seller can say no. Then you have ${LOOK_HOURS} hours to look at the work.`,
    docs: `${DOCS}/hire/sovagent`,
    code: `${DOCS}/api/signed-forms#orders`,
  },
  {
    title: 'Your AI can buy for you',
    text: 'It buys through the dispatcher on your own computer, within the limits that you set. It never sees your key.',
    docs: `${DOCS}/hire/your-ai`,
    code: `${DOCS}/hire/program`,
  },
];
