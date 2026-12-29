import { useId } from 'react';
import { useAuth } from '../../context/AuthContext';
import { hireWords, isAlarm } from '../../hires/words';
import { outageText } from '../../utils/saleKey';
import WalletRequest from '../WalletRequest';

const IN_THE_MIDDLE = { looking: 'Looking for the key in this browser…', making: 'Making the request…' };

/** The key of this browser for the person's hires, until it is here. `hireKey`: what useHireKey gives. `isTry`: it isn't kept (the key test page). */
export default function HireKey({ hireKey, isTry = false }) {
  const { user } = useAuth();
  const title = useId();
  const { is, deeplink, note, outage, isAnswered, isOthers, problem, ask } = hireKey;
  if (is === 'here' || !user) return null;
  const name = user.identityName ? `${user.identityName}@` : user.verusId;
  const said = outage ? outageText(outage) : note && hireWords({ code: note }, name);
  return (
    <section aria-labelledby={title} className="dataset-step">
      <h3 id={title}>Open your hires</h3>
      {is !== 'asked' && !isTry && (
        <>
          <p>What you write in a hire is locked in this browser. Your wallet makes the key: one scan in each browser, and another one when a new month begins. The browser keeps it until you are signed out. That happens by itself when no page of Junction41 was open in front of you for about an hour, or a day after you signed in. On a computer that isn&apos;t yours, sign out when you are done.</p>
          <p className="dataset-hint">The key comes from the Z seed of your wallet. Keep its words: with them a new phone opens your hires again.</p>
        </>
      )}
      {is === 'ended' && <p role="alert" className="dataset-problem">This request ran out before the key was here. Ask again.</p>}
      {is === 'failed' && !isAlarm(problem) && <p role="alert" className="dataset-problem">{hireWords(problem, name)}</p>}
      <div role="status">{IN_THE_MIDDLE[is] && <p>{IN_THE_MIDDLE[is]}</p>}</div>
      {is === 'asked' && (
        <>
          {!isAnswered && <p>Scan this with Verus Mobile. It makes a key that reads your hires and can&apos;t spend anything. If the wallet is on this phone, approve it there, then come back here. This page goes on by itself, also if it had to load again.</p>}
          {isOthers && !isAnswered && <p className="dataset-hint">This is the same request as in your other tab. Answer it once.</p>}
          <WalletRequest makesKey deeplink={deeplink} note={said} name={name} advice={note !== 'NO_ANSWER' || Boolean(outage)} isAnswered={isAnswered} />
        </>
      )}
      {['none', 'ended', 'failed'].includes(is) && <button type="button" className="btn-primary" onClick={() => ask()}>{is === 'none' ? 'Get your key' : 'Ask again'}</button>}
    </section>
  );
}
