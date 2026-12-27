import { useId, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { accountText, offerLink, readLinkEffect } from '../../utils/brands';
import { formatDateTime } from '../../utils/date';
import { signMessageCommand } from '../../utils/shellQuote';
import ActionPhoneSign from '../ActionPhoneSign';
import SignPanel from '../SignPanel';
import LinkSays from './LinkSays';
import WarningBadge from '../WarningBadge';

/** The main account offers a link: it names the other account, reads what that means, and signs. The offer then lies in the inbox of the other. */
export default function LinkAccount({ onOffered }) {
  const id = useId();
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [{ busy, effect, problem, onComputer, offered }, setStep] = useState({});
  async function look() {
    if (!name.trim()) { setStep({ problem: 'Type the VerusID of the other account.' }); return; }
    setStep({ busy: true });
    const { data, error } = await readLinkEffect(name.trim(), 'main');
    setStep(error ? { problem: error.message } : { effect: data });
  }
  const done = (offer) => { setStep({ offered: { who: accountText(effect.member), until: offer?.expiresAt } }); setName(''); onOffered(); };
  async function send(signature) {
    setStep((now) => ({ ...now, busy: true, problem: null }));
    const { data, error } = await offerLink({ member: effect.member.id, signature, form: 'signmessage' });
    if (error) setStep((now) => ({ ...now, busy: false, problem: error.message }));
    else done(data);
  }
  return (
    <div className="dataset-form">
      <div>
        <label htmlFor={id}>VerusID of the other account</label>
        <input id={id} type="text" className="dataset-field" value={name} placeholder="name@" autoComplete="off" onChange={(e) => { setName(e.target.value); setStep({}); }} />
      </div>
      {!effect && <div className="dataset-check"><button type="button" className="btn-primary" disabled={busy} onClick={look}>{busy ? 'Looking…' : 'See what it means'}</button></div>}
      {effect && (
        <>
          <p><b>{accountText(effect.member)}</b><WarningBadge account={effect.member.id} name={accountText(effect.member)} /></p>
          <LinkSays says={effect.says} />
          <ActionPhoneSign action="brand_link" payload={{ action: 'brand_link', member: effect.member.id }} changeKey={effect.member.id} onDone={done} />
          {onComputer ? (
            <SignPanel
              action={`offer the link to ${accountText(effect.member)}`} message={effect.text} command={signMessageCommand(user.identityName ?? user.verusId, effect.text)}
              busy={busy} onSubmit={send} onCancel={() => setStep({ effect })}
            />
          ) : <div className="dataset-check"><button type="button" className="btn-secondary" onClick={() => setStep({ effect, onComputer: true })}>Sign with a wallet on this computer</button></div>}
        </>
      )}
      {problem && <p role="alert" className="dataset-problem">{problem}</p>}
      {offered && <p role="status">{`${offered.who} finds your offer in its inbox. It has to write it into its VerusID${offered.until ? ` before ${formatDateTime(offered.until)}` : ' within a day'}.`}</p>}
    </div>
  );
}
