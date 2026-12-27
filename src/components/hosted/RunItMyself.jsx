import { useState } from 'react';
import ActionPhoneSign from '../ActionPhoneSign';
import HostName from './HostName';

/** The way back to a sovagent that the owner has alone. Junction41 looks at the chain before it takes the owner's word. */
export default function RunItMyself({ guest, onDone }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <details className="seller-promises">
      <summary>Take it back from <HostName guest={guest} /></summary>
      <ol className="hosted-steps">
        <li>Stop new hires here, and let the open ones end if you can.</li>
        <li>In Verus Mobile, without logging in: the three dots, <b>Revoke/Recover VerusID</b>, <b>Revoke</b>. Use the words of your own VerusID and the name <span className="dataset-id">{guest.name}</span>. From then on <HostName guest={guest} /> can&apos;t use it.</li>
        <li>A few minutes later, in the same place, <b>Recover</b>. As the new primary address put in one of your own that starts with R.</li>
        <li>Then say here that you run it yourself. Buyers pay the sovagent&apos;s own address from then on.</li>
      </ol>
      <p>Taking it back empties its public entry: name, text and price have to be written again. What <HostName guest={guest} /> has read of past hires stays with them.</p>
      {isOpen ? <ActionPhoneSign action="guest_agree" title="Say that you run it yourself" payload={{ action: 'guest_agree', guestId: guest.id, own: true }} changeKey={guest.id} onDone={onDone} />
        : <div className="dataset-check"><button type="button" className="btn-secondary" onClick={() => setIsOpen(true)}>I run it myself now</button></div>}
    </details>
  );
}
