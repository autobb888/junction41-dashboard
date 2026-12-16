// The commands "/" offers in the text box (spec 2026-12-15 §14.6). Each opens something the page already has.
import { canWrite, chatIsLive } from '../utils/chatReconnect.js';

/** The commands that can be used now, in the order they are shown. */
export function commandsFor({ status, needs, canReview, dataset }) {
  const all = [
    ['pay', 'what is waiting to be paid', /^(Pay|Finish paying)/.test(needs?.label ?? '')],
    ['confirm', dataset ? 'accept the delivery, after opening any rows: it closes them' : 'accept the work', ['in_progress', 'delivered'].includes(status)],
    ['review', 'say how this hire went', canReview],
    ['time', 'ask for more time', status === 'in_progress'],
    ['dispute', status === 'disputed' ? 'see the dispute' : 'something is wrong with the work', ['in_progress', 'delivered', 'paused', 'disputed'].includes(status)],
    ['actions', 'everything you can do in this hire', chatIsLive(status) || Boolean(needs)],
    ['attach', 'a file, or something from Junction41', canWrite(status)],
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
