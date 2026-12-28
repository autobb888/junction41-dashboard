// What the pages say when something with a sealed hire goes wrong: a sentence for each code of the worker.
import { refusalText } from '../utils/saleKey.js';

const AGAIN = 'Load the page again, and tell us if it says this again.';
const OLD = 'This browser is too old to lock what you write. Use a newer browser.';
const STOPPED = 'The part of this page that works with keys stopped. Load the page again.';
const UPDATE = 'Junction41 is being updated. Try again in a minute.';
const WHO = 'You were signed out, or somebody else signed in here. Sign in and try again.';

const WORDS = {
  'no-worker': OLD,
  'no-locks': OLD,
  WORKER_FAILED: STOPPED,
  WORKER_FAULT: STOPPED,
  SIGNED_OUT: WHO,
  OTHER_PERSON: WHO,
  FORGOTTEN: WHO,
  NOT_FOUND: UPDATE,
  KEY_REQUEST_WRONG: `Junction41 sent another request than this browser asked for, so it isn't shown. ${AGAIN}`,
  KEY_ANSWER_WRONG: "The answer is for another request, so this page doesn't use it.",
  HIRE_KEY_NOT_HERE: "Junction41 can't ask for your key right now. That is our fault. Try again later.",
};

/** Those that nobody may miss: each stands over every page until the person has closed it (useAlarm). */
const ALARMS = ['KEY_REQUEST_WRONG'];
export const isAlarm = ({ code }) => ALARMS.includes(code);

/** The code as somebody passes it on to us. */
export const codeText = ({ code, field }) => (field ? `${code} (${field})` : code);

/** `name`: whom the person is signed in as. */
export const hireWords = ({ code }, name) => (Object.hasOwn(WORDS, code) ? WORDS[code] : refusalText(code, name));

/** Who is signed in isn't who this page thinks. */
export const isAboutWho = ({ code }) => ['SIGNED_OUT', 'OTHER_PERSON', 'FORGOTTEN', 'UNAUTHORIZED'].includes(code);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "December 2026" for 11: the number of a key counts the months from January 2026. */
export const monthOf = (number) => `${MONTHS[number % 12]} ${2026 + Math.floor(number / 12)}`;
