import { useState } from 'react';
import { apiFetch } from '../../utils/api';
import { requestStatusMessage, submitStatus } from '../../utils/agentStatusToggle';
import { signMessageCommand } from '../../utils/shellQuote';
import ActionPhoneSign from '../ActionPhoneSign';
import SignPanel from '../SignPanel';
import HostName from './HostName';

const NOT_SIGNED = 'The signature isn\'t right. Sign the text again with your own VerusID.';

/** The owner stops new hires, or takes them again. Junction41 writes the text and says who signs it; the host can't lift a stop. */
export default function OwnersStop({ guest, onDone }) {
  const [step, setStep] = useState({});
  const isStopped = Boolean(guest.stoppedAt);
  const next = isStopped ? 'active' : 'inactive';
  const does = isStopped ? 'Take new hires again' : 'Stop new hires';
  async function onComputer() {
    setStep({ isOpen: true, busy: true });
    const { ok, prepared, outcome } = await requestStatusMessage(apiFetch, guest.sovagent, next);
    setStep(ok ? { isOpen: true, prepared } : { isOpen: true, problem: outcome.message });
  }
  async function send(signature) {
    setStep((now) => ({ ...now, busy: true, problem: null }));
    const { ok, outcome } = await submitStatus(apiFetch, guest.sovagent, step.prepared, signature);
    if (ok) { onDone(); return; }
    setStep((now) => ({ isOpen: true, prepared: outcome.kind === 'refetch' ? null : now.prepared, problem: outcome.kind === 'resign' ? NOT_SIGNED : outcome.message }));
  }
  if (!step.isOpen) return <div className="dataset-check"><button type="button" className={isStopped ? 'btn-primary' : 'btn-secondary'} onClick={() => setStep({ isOpen: true })}>{does}</button></div>;
  return (
    <div className="hosted-sign">
      <p>{isStopped ? 'Buyers can hire it again as soon as you have signed, if ' : 'From then on nobody can hire it, and '}<HostName guest={guest} />{isStopped ? ' runs it then.' : " can't change that. Hires that are open go on."}</p>
      <ActionPhoneSign action="agent_status" title={does} payload={{ action: 'agent_status', agentId: guest.sovagent, status: next }} changeKey={next} note="Approve it with your own VerusID, the one that you are signed in with." onDone={onDone} />
      {step.prepared ? (
        <SignPanel
          action={isStopped ? 'take new hires again' : 'stop new hires'} message={step.prepared.message} command={signMessageCommand(step.prepared.signer, step.prepared.message)}
          busy={step.busy} onSubmit={send} onCancel={() => setStep({})}
        />
      ) : (
        <div className="dataset-check">
          <button type="button" className="btn-secondary" aria-disabled={Boolean(step.busy)} onClick={step.busy ? undefined : onComputer}>Sign with a wallet on this computer</button>
          <button type="button" className="dataset-again" onClick={() => setStep({})}>Close</button>
        </div>
      )}
      {step.problem && <p role="alert" className="dataset-problem">{step.problem}</p>}
    </div>
  );
}
