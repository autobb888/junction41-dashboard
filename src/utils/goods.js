// What somebody buys: work, a computer for a time, the use of a model, or by dataset: its rows, a file, or a skill.

const RENTED = { 'gpu-rental': 'computer', 'api-endpoint': 'model' };
export const kindOfService = (serviceType) => (typeof serviceType === 'string' && Object.hasOwn(RENTED, serviceType) ? RENTED[serviceType] : 'hire');

/** A skill is a dataset of a kind of its own: one package, sold whole or free (GET /v1/skills). `of`: a dataset, or `job.sale`, where an older Junction41 doesn't say it. */
export const isSkill = (of) => of?.kind === 'package';

/** A sealed order doesn't tell Junction41 which it is, and then `kind` is null. Where the order is open here, agreedJob (hires/agreed.js) puts it there. */
export const isUntold = (of) => of?.kind === null;

const WORD = /(?<![\w@./-])([Dd])ata(?:set)?(?: or skill)?(?![\w@/-]|\.\w)/g;

/**
 * A sentence about data or a dataset: for a skill where it is one, and for both where nobody told. Not in a name, a file, an address or a command. Junction41's own
 * sentences name both of a sealed order already.
 */
export function saidOf(of, text) {
  if (!text || of?.kind === undefined) return text;
  return text.replace(WORD, (word, d) => (isSkill(of) ? `${d === 'D' ? 'S' : 's'}kill` : `${word.replace(' or skill', '')}${isUntold(of) ? ' or skill' : ''}`));
}

/** Junction41 says once for both sides what follows if data is bad. This is that for the one who buys it. */
export const toBuyer = (of, text) => saidOf(of, text)?.replace(/\bthe buyer disputes\b/g, 'you dispute').replace(/\bthe buyer\b(?!')/g, 'you');
