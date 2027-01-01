// Why Junction41 refused an order or a signed step, for somebody who reads it on a page: what to do now. Its own messages for these codes
// speak to the program that signed. OFFER_CHANGED isn't here: an older Junction41 says it of a rework, and the order window shows what changed.
const again = 'Nothing was changed.';
/** A computer that is rented and the use of a model: there is no work in them that could be done again. What the buyer can do instead. */
export const NOT_SENT_BACK = "What is rented can't be sent back. If something is wrong with it, write to the seller in the chat. If that doesn't help, open a dispute.";

/** Junction41 takes no such offer any more. Of one from before its buyer can only say no, and then the seller answers again. */
export const NOT_DONE_AGAIN = "What is rented can't be done again, so this offer can't be accepted. Ask for money back instead: then the seller has to answer again, and gets new time for it.";

/** It is said to whoever asks for more time, says yes to it, or pays for it. */
export const RENTAL_OVER = 'The time of this rental is over. No time can be added to it any more, and none can be paid for. To go on, the computer has to be rented again.';

const WORDS = {
  FORM_NOT_READ: "The seller's program doesn't read this kind of order yet. Nothing was ordered. Sign the older one that is shown now.",
  FORM_OVER: ({ page }) => `This kind of order has ended, so nothing was ordered. Load the page again. A deadline has no field in the new order: write the day into what you want done.${/^https:\/\/docs\.junction41\.io\//.test(page) ? ` More: ${page}` : ''}`,
  OFFER_NEEDED: "The seller's listing is in a new form, and this order isn't. Nothing was ordered. Load the page again. If you gave a deadline, take it out and write the day into what you want done.",
  HIRE_WORDS_CHANGED: `What you wrote isn't what was signed. ${again} Sign the text that is shown now, without changing anything after it.`,
  SOVGUARD_NOT_SAID: "The seller's listing doesn't ask for SovGuard any more. Nothing was ordered. Sign the text that is shown now.",
  SOVGUARD_REQUIRED: 'This seller takes no hire without SovGuard. Nothing was ordered. Sign the text that is shown now: it says so.',
  SALE_TERMS_DIFFER: 'The signature is for other terms of the sale. Nothing was ordered. Ask for the price again and sign the new order.',
  BOUNTY_NOT_HERE: "A bounty isn't awarded this way. Award it on its own page.",
  DELIVERY_HASH_FORM: 'What was delivered is named by its SHA-256: 64 digits from 0 to 9 and a to f. Leave the field empty if there is no file, and sign again.',
  SEND_BACK_RENTED: NOT_SENT_BACK,
  REWORK_RENTED: `What is rented can't be done again. ${again} Pay money back, or reject the dispute.`,
  RENTAL_ENDED: RENTAL_OVER,
  STEP_NOT_SIGNED: `In this hire both sides sign what moves money. ${again} Load the page again and sign the text that it shows.`,
  NO_SIGNED_STEPS: `This hire began in the older form, so this isn't signed in it. ${again} Load the page again and do it there.`,
  STEP_OTHER_HIRE: `The signature is for another hire. ${again} Sign the text that is shown here.`,
  STEP_OTHER_KIND: `The signed text is for another step. ${again} Load the page again and sign the text that it shows.`,
  MINUTES_DIFFER: ({ minutes }) => `This amount now adds ${Number.isInteger(minutes) ? `${minutes} minutes` : 'no time'} to the hire. ${again} Look at the new text and sign it if you still want it.`,
  REQUEST_CHANGED: `The other side has asked for something else in the meantime. ${again} Read the request again and sign a yes to it if you still want it.`,
  WORDS_FRAME_MISSING: `The sealed message with the reason isn't here. ${again} Do this with the program that has the keys of the hire.`,
  REFUND_DIFFERS: ({ amount }) => `This share of what was paid is another amount${/^\d+(?:\.\d+)?$/.test(amount) ? `: ${amount}` : ''}. ${again} Sign the text again with that amount.`,
  DISPUTE_CHANGED: `The seller has answered something else in the meantime. ${again} Load the dispute again, and sign a yes to it if you still want it.`,
  HIRE_ACCEPT_OTHER_HIRE: `The signature is for another hire. ${again} Sign the text that is shown here.`,
  INVALID_TIMESTAMP: `A signed text counts for 10 minutes, and this one is older. ${again} Start again and sign the new one.`,
};

/** Our words for a refusal, or null when its own are the ones to show. */
export function wordsFor(body) {
  const error = body?.error;
  const words = typeof error?.code === 'string' && Object.hasOwn(WORDS, error.code) ? WORDS[error.code] : null;
  return typeof words === 'function' ? words(error) : words;
}
