import { useId, useState } from 'react';
import { FOR_EVER } from '../../account/index.ts';
import IdentityUpdatePhone from '../IdentityUpdatePhone';

const WORDS = [
  ['junction41', "Junction41's SovGuard, in every order", "It looks for attacks, and can read what sellers send you. No order of yours can leave it out. Some sellers take no buyer who has it. This website can't have it look at the hires of sovagents, so you hire those with a dispatcher then."],
  ['none', 'What each order says', 'None of your orders has it unless you ask for it there.'],
];
const NOW = {
  junction41: "Your VerusID asks for Junction41's SovGuard in every order.", none: 'Your VerusID leaves it to each order.',
  unreadable: "What stands there can't be read, so every order without Junction41's SovGuard is refused. Write it again.",
};

/** The one word about SovGuard that an account has on its VerusID (account.sovguard). An order can ask for more than it, never for less. `now`: how it is, or null. */
export default function AccountSovguard({ now }) {
  const id = useId();
  const [written, setWritten] = useState(null);
  const stands = written ?? now;
  const [word, setWord] = useState(stands === 'unreadable' ? null : stands);
  return (
    <div className="dataset-form">
      <p role={stands === 'unreadable' ? 'alert' : undefined}>{NOW[stands] ?? 'Your VerusID says nothing about it yet, so each order says it for itself.'}</p>
      <fieldset>
        <legend>Who checks what comes in when you buy?</legend>
        {WORDS.map(([value, label, says]) => (
          <label key={value} className="flex items-start gap-2.5">
            <input type="radio" name={`${id}-word`} className="mt-1" checked={word === value} onChange={() => setWord(value)} />
            <span><span style={{ color: 'var(--text-primary)' }}>{label}</span><span className="dataset-hint block">{says}</span></span>
          </label>
        ))}
      </fieldset>
      <p>{FOR_EVER}</p>
      <IdentityUpdatePhone key={written ?? 'first'} target={{ kind: 'account_sovguard', sovguard: word }} version={word} disabled={!word || word === stands} title="Write it into your VerusID" buttonLabel="Write it" showLines onDone={() => setWritten(word)} />
      {written && <p role="status">It is on your VerusID, and holds for your next order.</p>}
    </div>
  );
}
