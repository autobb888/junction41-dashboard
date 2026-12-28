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
  const { is, deeplink, note, outage, isOthers, problem, ask } = hireKey;
  if (is === 'here' || !user) return null;
  const name = user.identityName ? `${user.identityName}@` : user.verusId;
  const said = outage ? outageText(outage) : note && hireWords({ code: note }, name);
  return (
    <section aria-labelledby={title} className="dataset-step">
      <h3 id={title}>Open your hires</h3>
      {is !== 'asked' && !isTry && (
        <>
          <p>What you write in a hire is locked in this browser. Your wallet makes the key: one scan, once a month in each browser. The browser keeps it until you sign out. On a computer that isn&apos;t yours, sign out when you are done.</p>
          <p className="dataset-hint">The key comes from the Z seed of your wallet. Keep its words: with them a new phone opens your hires again.</p>
        </>
      )}
      {is === 'ended' && <p role="alert" className="dataset-problem">Your phone didn&apos;t answer in time. Ask again.</p>}
      {is === 'failed' && !isAlarm(problem) && <p role="alert" className="dataset-problem">{hireWords(problem, name)}</p>}
      <div role="status">{IN_THE_MIDDLE[is] && <p>{IN_THE_MIDDLE[is]}</p>}</div>
      {is === 'asked' && (
        <>
          <p>Scan this with Verus Mobile. It makes a key that reads your hires and can&apos;t spend anything. If the wallet is on this phone, approve it there, then come back here. This page goes on by itself, also if it had to load again.</p>
          {isOthers && <p className="dataset-hint">This is the same request as in your other tab. Answer it once.</p>}
          <WalletRequest makesKey deeplink={deeplink} note={said} name={name} advice={note !== 'NO_ANSWER' || Boolean(outage)} />
        </>
      )}
      {['none', 'ended', 'failed'].includes(is) && <button type="button" className="btn-primary" onClick={() => ask()}>{is === 'none' ? 'Get your key' : 'Ask again'}</button>}
    </section>
  );
}
