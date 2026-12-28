// The conversation of a sealed hire as the page draws it (swam/Turn.jsx), out of what the worker opened (hire.js, `items`).
import { counted } from '../utils/sealedHire.js';
import { hireWords, waitWords } from './words.js';

/** The places in the hire that the card of the delivery shows already: its words and its list of files. */
const onTheCard = (delivery) => (delivery && !delivery.code ? [delivery.no, ...delivery.files.map(({ place }) => place.no)] : []);

function oddOf({ missing, code }) {
  return [
    missing > 0 && `${counted(missing, 'message')} of the seller before this one ${missing === 1 ? "hasn't" : "haven't"} come. Ask them to send ${missing === 1 ? 'it' : 'them'} again.`,
    code && hireWords({ code }),
  ].filter(Boolean);
}

function own({ id, text, at, is, code, field }, me) {
  return {
    id, senderVerusId: me, content: text, createdAt: at, pending: true, canGoAgain: is === 'failed',
    notes: { waits: code && [`Not sent yet. ${waitWords({ code, field })} It waits in this browser and goes by itself.`], failed: code && [`Not sent. ${hireWords({ code, field })}`] }[is] ?? [],
  };
}

/**
 * `hire`: what useSealedHire gives of one that is open. A message has `content`. Anything else has `item`, which HireStep.jsx draws; `system` is what
 * neither of the two said. `sending`: the person's own that Junction41 doesn't have yet.
 */
export function talkOf({ items, delivery, sending }, { me, seller }) {
  const done = new Set(onTheCard(delivery));
  const said = items.filter(({ no }) => !done.has(no)).map((item) => {
    const { type, no, at, by, isMine, kind, text } = item;
    const isTheirs = type !== 'unread' && by !== 'junction41';
    const place = { id: `hire-${no}`, senderVerusId: isTheirs ? (isMine ? me : seller) : null, createdAt: at };
    if (type === 'message' && kind === 'chat') return { ...place, content: text, notes: oddOf(item) };
    return { ...place, ...(!isTheirs && { system: true }), content: '', item, notes: type === 'message' ? oddOf(item) : [] };
  });
  return [...said, ...sending.map((one) => own(one, me))];
}

/** Every file of the hire, as it came. */
export const filesOf = (items) => items.flatMap(({ files = [], at, isMine }) => files.map((file) => ({ ...file, at, isMine })));

/** Can the person write to it here? The seller has to have taken it, and still has to have its keys. `hire`: null for no sealed hire of theirs. */
export const isWritable = (hire) => hire?.is === 'open' && hire.seller === 'taken' && !hire.isLostThere;

const NOT_WRITABLE = {
  looking: 'Opening this hire…',
  failed: "This hire can't be opened right now, so nothing can be written to it.",
  locked: 'Open this hire above, then you can write to it.',
  removed: 'This hire has ended.',
};
/** What stands in place of the text box, or null where the person can write. */
export function whyNotWritable(hire) {
  if (isWritable(hire)) return null;
  if (!hire) return NOT_WRITABLE.looking;
  if (hire.is === 'open') return hireWords({ code: hire.isLostThere ? 'HIRE_KEYS_LOST_THERE' : 'ACCEPT_PENDING' });
  return hire.byProgram ? 'Write to it with the program that made this hire.' : NOT_WRITABLE[hire.is];
}
