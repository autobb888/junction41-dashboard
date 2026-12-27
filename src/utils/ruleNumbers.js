// Numbers of the rules that several pages count with, so that no page types one of its own.
import rules from '../rules/defaults.json' with { type: 'json' }; // so that Node reads it too, in the tests

const of = (name) => rules.junction41[name].value;

/** Junction41's part of a price. */
export const FEE_RATE = of('fee') / 100;
/** The most characters of a text. */
export const MOST = { order: of('order-text'), review: of('review-text'), reason: of('reason-text'), message: of('message') };
