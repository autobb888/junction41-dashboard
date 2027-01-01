// The commands "/" offers in the text box (spec 2026-12-15 §14.6). Each opens something the page already has.
import { canWrite, chatIsLive } from '../utils/chatReconnect.js';
import { saidOf } from '../utils/goods.js';

/**
 * The commands that can be used now, in the order they are shown. `choices` is what can be done with an order for a dataset
 * (see saleView), and `sale` what was bought; other work has none, and its status says it. `dataset`: a hire of the old listing without a catalog. In a
 * sealed one nothing is offered that can't be done without words. `isLate`: work that was promised after a complaint didn't come in time.
 * `isRental`: a computer, which is delivered for as long as it runs. `isModel`: the use of a model. `ends`: what a yes is called that ends one of them (yesWords). `isOver`: the time to complain is over, and with it that of a computer.
 */
export function commandsFor({ status, needs, canReview, dataset, choices, sale, sealed = false, isWritable = !sealed, isLate = false, isRental = false, isModel = false, ends = null, isOver = false }) {
  const confirms = choices ? saidOf(sale, "accept the data, once you have opened it: after that it can't be disputed")
    : dataset ? 'accept the delivery, after opening any rows: it closes them' : ends ? ends.command : isRental || isModel ? 'accept what you got' : 'accept the work';
  const isHere = sealed && isWritable; // a sealed hire that is open in this browser
  const all = [
    ['pay', 'what is waiting to be paid', /^(Pay|Finish paying)/.test(needs?.label ?? '')],
    ['confirm', confirms, choices ? choices.includes('confirm') : status === 'delivered' || (status === 'in_progress' && !isHere)],
    ['review', 'say how this hire went', canReview],
    ['time', 'ask for more time', (!sealed || isHere) && status === 'in_progress' || (isHere && isRental && status === 'delivered' && !isOver)],
    ['dispute', status === 'disputed' ? 'see the dispute' : `something is wrong with the ${choices ? saidOf(sale, 'data') : isRental ? 'computer' : isModel ? 'model' : 'work'}`, choices ? choices.includes('dispute') : !isOver && (isLate || ['in_progress', 'delivered', 'paused', 'disputed'].includes(status))],
    ['actions', 'everything you can do in this hire', choices ? choices.length > 0 : chatIsLive(status) || Boolean(needs)],
    ['attach', 'a file, or something from Junction41', isWritable && canWrite(status)],
    ['files', 'every file in this project', true],
    ['map', 'who is working, and who hired them', true],
    ['record', 'what Junction41 has on record', true],
    ['browse', 'find something and use it here', true],
    ['history', 'your earlier projects', true],
  ];
  return all.filter(([, , now]) => now).map(([name, says]) => ({ name, says }));
}

/** The commands a half-typed "/…" could be. Text that is no command is a message, also when it starts with a slash. */
export function matchCommands(text, commands) {
  const typed = /^\/([a-z]*)$/i.exec(text);
  return typed ? commands.filter((c) => c.name.startsWith(typed[1].toLowerCase())) : [];
}
