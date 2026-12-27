import { useId, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { RESULTS, RESULT_REASONS } from '../../sovskills/index.ts';
import ActionPhoneSign from '../ActionPhoneSign';
import Readers from '../Readers';

const fingerprint = async (file) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())), (b) => b.toString(16).padStart(2, '0')).join('');

function Choices({ legend, words, value, onChange }) {
  const id = useId();
  return (
    <fieldset className="skill-say-choices">
      <legend>{legend}</legend>
      {Object.entries(words).map(([key, label]) => (
        <div key={key}>
          <input id={`${id}-${key}`} type="radio" name={id} checked={value === key} onChange={() => onChange(key)} />
          <label htmlFor={`${id}-${key}`}>{label}</label>
        </div>
      ))}
    </fieldset>
  );
}

/** Whoever looked inside says what they found, for exactly this edition, and signs it with a phone. `onSaid`: it is kept, so the page reads the list again. */
export default function SaySkill({ skill, onSaid }) {
  const { user, requireAuth } = useAuth();
  const id = useId();
  const [step, setStep] = useState('closed'); // 'closed' | 'open' | 'said'
  const [result, setResult] = useState(null);
  const [reason, setReason] = useState(null);
  const [report, setReport] = useState(null); // { name, sha256 } or { name, failed }
  const [isLocked, setIsLocked] = useState(false);
  const turn = useRef(0);

  async function take(e) {
    const [file] = e.target.files;
    e.target.value = ''; // the same file again is a new try
    if (!file) return;
    const mine = ++turn.current;
    const made = await fingerprint(file).then((sha256) => ({ name: file.name, sha256 }), () => ({ name: file.name, failed: true }));
    if (turn.current === mine) setReport(made);
  }

  if (user?.verusId === skill.seller) return null; // nobody says it of their own
  if (step === 'said') return <p role="status" className="dataset-hint">Junction41 keeps what you signed. It stands in the list above.</p>;
  if (step === 'closed') {
    return (
      <p className="dataset-hint">You looked inside? Say what you found, and sign it with your phone. <button type="button" className="dataset-again" onClick={() => (user ? setStep('open') : requireAuth())}>Say what you found</button></p>
    );
  }
  const warns = result === 'warning';
  const isWhole = result !== null && (!warns || (reason !== null && (reason !== 'other' || Boolean(report?.sha256))));
  const said = { action: 'skill_result', package: skill.edition.sha256, result, ...(warns && { reason, ...(report?.sha256 && { report: report.sha256 }) }) };
  return (
    <fieldset className="skill-say" disabled={isLocked} aria-label="Say what you found">
      <Choices legend="What did you find?" words={RESULTS} value={result} onChange={setResult} />
      {warns && <Choices legend="Why do you warn?" words={RESULT_REASONS} value={reason} onChange={setReason} />}
      {warns && (
        <div>
          <label className="btn-secondary" htmlFor={id}>{report ? 'Take another report' : 'Add your report'}</label>
          <input id={id} type="file" className="sr-only" onChange={take} />
          <p className="dataset-hint">{reason === 'other' ? 'Needed for this reason.' : 'You can leave it out.'} The file stays with you. Only its fingerprint is signed, so keep the file: people will ask you for it.</p>
          {report && <p role="status" className="dataset-hint">{report.failed ? `This page couldn't read ${report.name}. Take it again.` : <>{`${report.name}, fingerprint `}<code>{report.sha256}</code></>}</p>}
        </div>
      )}
      <Readers kind="public-words" />
      {isWhole && <ActionPhoneSign action="skill_result" payload={said} changeKey={JSON.stringify(said)} onLockChange={setIsLocked} onDone={() => { setStep('said'); onSaid(); }} note="The phone shows what you say, and about which skill. A later one takes the place of this one." />}
    </fieldset>
  );
}
