/**
 * Which button somebody pressed last, by the name it had then. The sign-in window says with it what is done after the scan (away.js). A call that was sent
 * just after the press belongs to it: what changes something is only ever asked for with a press.
 */
const BUTTONS = 'button, a, summary, input[type="checkbox"], input[type="radio"], [role="button"], [role="menuitem"], [role="switch"]';
const JUST_BEFORE_MS = 5_000;
const LONGEST = 60;

let last = null; // { name, at }

/** Null for a button without words. */
function nameOf(button) {
  const text = button.getAttribute('aria-label') || button.innerText || button.labels?.[0]?.innerText || '';
  const name = text.replace(/\s+/g, ' ').trim();
  if (!/\p{L}{2}/u.test(name)) return null;
  return name.length > LONGEST ? `${name.slice(0, LONGEST - 1)}…` : name;
}

export function watchPresses(page) {
  const how = { capture: true, passive: true }; // before the page answers the press: a button may be called something else then
  page.addEventListener('click', ({ isTrusted, target }) => {
    if (!isTrusted) return;
    const button = target.closest(BUTTONS);
    last = button && { name: nameOf(button), at: Date.now() };
  }, how);
  page.addEventListener('keydown', ({ isTrusted }) => { if (isTrusted) last = null; }, how); // a button that is pressed with a key gets its click after this
}

/** The name of what was pressed just before a call that was sent then, or null. */
export const pressedBefore = (sentAt) => (last && last.at <= sentAt && sentAt - last.at <= JUST_BEFORE_MS ? last.name : null);
