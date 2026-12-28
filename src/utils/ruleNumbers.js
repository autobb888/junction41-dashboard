// Numbers of the rules that several pages count with, so that no page types one of its own.
import rules from '../rules/defaults.json' with { type: 'json' }; // so that Node reads it too, in the tests

const of = (name) => rules.junction41[name].value;

/** Junction41's part of a price. */
export const FEE_PERCENT = of('fee');
export const FEE_RATE = FEE_PERCENT / 100;
/** How long a buyer looks at work, and at data, before the hire ends by itself (rule 6.4). An offer can give longer for work. */
const { complainHours, complainHoursData } = rules.editions.at(-1).terms;
export const LOOK_HOURS = complainHours;
export const LOOK_DAYS_DATA = complainHoursData / 24;
/** The most characters of a text. */
export const MOST = { order: of('order-text'), review: of('review-text'), reason: of('reason-text'), message: of('message') };
