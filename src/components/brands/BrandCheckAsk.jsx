import { useEffect, useId, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { askForCheck, readMyCheck } from '../../utils/brands';
import { formatDate } from '../../utils/date';
import CopyButton from '../CopyButton';
import IdentityUpdatePhone from '../IdentityUpdatePhone';
import Readers from '../Readers';

const CAME_TO = {
  refused: 'Junction41 didn’t sign for your brand. Your page stays as it is, and a brand without the mark isn’t shown as worse. You can ask again.',
  ended: 'Junction41 took it back. Everything else on your page stays as it is. You can ask again.',
  signed: 'Junction41 signed for your brand, but it wasn’t written on your VerusID in time. Ask again.',
};

/** The check mark: the brand asks, somebody at Junction41 looks and signs, and the brand writes the signature into its own VerusID. Nothing while Junction41 can't give one. */
export default function BrandCheckAsk() {
  const [read, setRead] = useState({});
  const take = ({ data, error }) => setRead({ check: data, error });
  useEffect(() => { readMyCheck().then(take); }, []);
  if (!read.check && (!read.error || read.error.notThere)) return null;
  return (
    <section className="card" aria-label="The check mark">
      <h2>The check mark</h2>
      <p>Junction41 can look at who holds this VerusID, and sign that it did. It says nothing about quality.</p>
      <Ask {...read} take={take} />
    </section>
  );
}

function Ask({ check, error, take }) {
  const id = useId();
  const { user } = useAuth();
  const [website, setWebsite] = useState('');
  const [{ busy, problem }, setStep] = useState({});
  async function ask() {
    setStep({ busy: true });
    const answer = await askForCheck(website.trim());
    setStep(answer.error ? { problem: answer.error.message } : {});
    if (answer.data) take(answer);
  }
  if (error) return <p role="alert" className="dataset-problem">{error.message} <button type="button" className="dataset-again" onClick={() => readMyCheck().then(take)}>Try again</button></p>;
  const { state, now, value } = check;
  return (
    <div className="dataset-form">
      {now?.says?.length > 0 && <div><p>Your page says:</p><ul className="brand-lines">{now.says.map((line) => <li key={line}>{line}</li>)}</ul></div>}
      {state === 'asked' && <p role="status">{`You asked on ${formatDate(check.askedAt)}${check.website ? `, with ${check.website}` : ''}. Somebody at Junction41 looks at it, and you get a message.`}</p>}
      {value ? (
        <>
          <p>{`Junction41 has signed for your brand. Write it on your VerusID until block ${check.writeUntilBlock.toLocaleString('en-US')}, which is less than a day.`}</p>
          <IdentityUpdatePhone target={{ kind: 'brand_checked' }} title="Write the signature into your VerusID" buttonLabel="Write it on my VerusID" showLines onDone={() => readMyCheck().then(take)} />
        </>
      ) : (
        <>
          {!now && CAME_TO[state] && <p role="status">{CAME_TO[state]}</p>}
          <div>
            <label htmlFor={id}>Website to look at (you can leave it out)</label>
            <input id={id} type="text" inputMode="url" className="dataset-field" placeholder="https://" value={website} onChange={(e) => { setWebsite(e.target.value); setStep({}); }} />
          </div>
          <p className="dataset-hint">A website has to name your VerusID in a small file. If the file isn’t there, Junction41 says here where it belongs. This goes on a line of its own: <span className="dataset-id">{user.verusId}</span> <CopyButton text={user.verusId} label="Copy" /></p>
          <Readers kind="public-words" />
          {problem && <p role="alert" className="dataset-problem">{problem}</p>}
          <div className="dataset-check"><button type="button" className="btn-secondary" disabled={busy} onClick={ask}>{busy ? 'Asking…' : 'Ask for it'}</button></div>
        </>
      )}
    </div>
  );
}
