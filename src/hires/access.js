// The way into a rented computer, at its buyer's. The seller sends it sealed, the key was made here with the order, and Junction41 says only on which of its
// ports a computer behind its relay stands now. The page gets what a person needs to connect. The key itself goes out only as a file that somebody pressed for.
import { failure, fetchBody, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';

const FILES = { key: 'keyFile', host: 'hostFile' };

/** `of` as in hire.js; `openedAt(jobId)` gives the open hire with what was read of it. */
export function createAccess({ of, openedAt }) {
  const places = new WeakMap(); // by the open hire: where its relay was the last time

  /** `isPressed`: somebody pressed for it, so the sign-in window may open where they were away. The rest of the answer opens the relay for whoever has it, and stays here. */
  async function askRelay(jobId, isPressed) {
    const { host, port } = await fetchBody(of(jobId, '/compute-edge/attach'), { method: 'POST', ms: PRESS_LIMIT_MS, isQuiet: !isPressed });
    if (port === undefined) throw failure('COMPUTE_EDGE_NOT_OPEN');
    return { host, port };
  }
  /** What ssh needs, by the seller's last word. `isAnew`: Junction41 is asked again for the port, else only where it hasn't said one yet. */
  async function filesOf(at, jobId, { isAnew, isPressed }) {
    if (at.hire.access()?.at === 'relay' && (isAnew || !places.has(at))) places.set(at, await askRelay(jobId, isPressed));
    return at.hire.sshFiles(at.hire.access()?.at === 'relay' ? places.get(at) : undefined);
  }

  /** { is: 'none' } before the seller sent it, else { is: 'there', … }. `changedAt`: when the seller sent another one than before, or null. `files`: their names. */
  async function look({ jobId, isPressed = false }) {
    const at = await openedAt(jobId);
    const is = at.hire.access();
    if (!is) return { is: 'none' };
    const { keyFile, hostFile, protect, command, host, port, user, fingerprint } = await filesOf(at, jobId, { isAnew: true, isPressed });
    const changedAt = is.isChanged ? at.items.find(({ no }) => no === is.no).at : null;
    return { is: 'there', changedAt, files: { key: keyFile.name, host: hostFile.name }, protect, command, host, port, user, fingerprint };
  }

  /** One of the two files, for whoever pressed for it. `which`: 'key' or 'host'. */
  async function openFile({ jobId, which }) {
    if (!Object.hasOwn(FILES, which)) throw failure('FILE_NOT_FOUND');
    const { name, text } = (await filesOf(await openedAt(jobId), jobId, { isAnew: false, isPressed: true }))[FILES[which]];
    return { name, blob: new Blob([text], { type: 'application/octet-stream' }) };
  }

  return { look, openFile };
}
