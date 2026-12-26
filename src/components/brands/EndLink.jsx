import { useState } from 'react';
import rules from '../../rules/defaults.json';
import IdentityUpdatePhone from '../IdentityUpdatePhone';

const DAYS = rules.junction41['brand-after-leaving'].value;
export const AFTER_IT = `Either side can end a link by itself. What has stopped counting stays so, and hires between the two still count for nobody in the ${DAYS} days after it.`;

/** The way out of a link: `open` opens it, `press` writes it. `target`: what is written into one's own VerusID. `note`: what it means, unless it stands above already. */
export default function EndLink({ open, title, press, target, note, onDone }) {
  const [isOpen, setIsOpen] = useState(false);
  if (!isOpen) return <button type="button" className="btn-secondary" onClick={() => setIsOpen(true)}>{open}</button>;
  return (
    <div className="brand-end">
      <IdentityUpdatePhone target={target} title={title} note={note} buttonLabel={press} showLines onDone={onDone} />
      <button type="button" className="dataset-again" onClick={() => setIsOpen(false)}>Leave it as it is</button>
    </div>
  );
}
