// Who gets the money of a hire, in words. Every sentence that says it takes it from here, so that no page says "the sovagent" where its owner is paid.
import { shown } from './visibleText.js';

/**
 * For the middle of a sentence: `who`, or the owner of a sovagent that somebody runs for them. The owner's name stands only where PaidDirectly
 * does, which has the badge beside it. Everywhere else it is payeeUnnamed.
 */
export function payeeText(runBy, who = 'the sovagent') {
  if (!runBy) return who;
  return typeof runBy.ownerName === 'string' && runBy.ownerName ? `the owner ${shown(runBy.ownerName)}` : 'the owner of this sovagent';
}
export const payeeUnnamed = (runBy, who) => payeeText(runBy && {}, who);
/** The same where a sentence begins. */
export const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1);
