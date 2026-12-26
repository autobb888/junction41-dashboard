import { useState } from 'react';
import SignPanel from '../components/SignPanel';
import { signMessageCommand } from '../utils/shellQuote';
import { ASK_ANEW, askForTime, signsSteps, timeToSign } from '../utils/signedSteps';

/** Who signs, as it stands in a command. */
export const signer = (user) => (user?.identityName ? `${user.identityName}@` : 'yourID@');

/**
 * Asks for more time. In a hire with signed steps the text comes first, with what it says, and the request goes once it is signed.
 * `onAsked` gets the request as Junction41 stored it. `useAskForTime` gives { ask, panel }: `panel` stands in place of the form.
 */
export function useAskForTime({ job, user, busy, setBusy, setError, onAsked }) {
  const [toSign, setToSign] = useState(null); // { text, says, amount, reason }
  const isBuyer = job.buyerVerusId === user?.verusId;

  async function run(work) {
    setBusy(true);
    setError(null);
    try { await work(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  const write = async ({ amount, reason, minutes }) => setToSign({ ...await timeToSign(job, { amount, reason, isBuyer, minutes }), amount, reason });

  const ask = ({ amount, reason }) => run(async () => {
    if (signsSteps(job)) await write({ amount, reason });
    else await onAsked(await askForTime(job, { amount, reason }));
  });
  const send = (signature) => run(async () => {
    const { text, amount, reason } = toSign;
    try {
      await onAsked(await askForTime(job, { amount, reason, signed: { text, signature } }));
      setToSign(null);
    } catch (err) {
      if (ASK_ANEW.includes(err.code)) await write({ amount, reason, minutes: err.minutes });
      throw err;
    }
  });
  const panel = toSign && (
    <SignPanel
      action="ask for more time" says={toSign.says} message={toSign.text} command={signMessageCommand(signer(user), toSign.text)}
      busy={busy} onSubmit={send} onCancel={() => { setToSign(null); setError(null); }}
    />
  );
  return { ask, panel };
}
