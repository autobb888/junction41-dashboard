import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useServer } from '../../hooks/useServer';
import { hostedLine } from '../../readers/index.ts';
import { formatDateTime } from '../../utils/date';
import { agreeToHost, endHosting, listingToSign } from '../../utils/hosted';
import { coins } from '../../utils/packs';
import { promisesOf } from '../../utils/promises';
import { signMessageCommand } from '../../utils/shellQuote';
import { linesShown, shown } from '../../utils/visibleText';
import ActionPhoneSign from '../ActionPhoneSign';
import { PromiseLines } from '../SellerPromises';
import SignPanel from '../SignPanel';
import { GivenWarnings } from '../Warnings';

/** The listing that it begins with: the text that both sign has only its hash. The owner pays what it promises. */
function BeginsWith({ of }) {
  const server = useServer();
  const { offer } = of;
  return (
    <section className="seller-promises" aria-label="The listing that it begins with">
      <h4>The listing that it begins with</h4>
      <p><b>{shown(offer.name)}</b>{offer.price?.length > 0 && `, ${offer.price.map((p) => coins(p.amount, p.currency)).join(' or ')} for one hire`}</p>
      {offer.text && <p className="whitespace-pre-wrap">{linesShown(offer.text)}</p>}
      <p>What it promises to buyers:</p>
      <PromiseLines state={server ? 'ready' : 'reading'} promises={server && promisesOf(null, of, server.rules)} />
    </section>
  );
}

/** Somebody wants to run a sovagent for the person who is signed in, or runs it as soon as they have registered its name. */
export default function AgreeToHost({ guest, onDone }) {
  const { user } = useAuth();
  const [step, setStep] = useState({});
  const [host, owner] = [shown(guest.hostName), shown(guest.ownerName)];
  const listing = listingToSign(guest);
  const isAsked = guest.state === 'asked';
  const until = guest.openUntil && formatDateTime(guest.openUntil);
  async function go(ask) {
    if (step.busy) return;
    setStep((now) => ({ ...now, busy: true, problem: null }));
    const { error } = await ask();
    if (error) setStep((now) => ({ ...now, busy: false, problem: error.message }));
    else onDone();
  }
  return (
    <>
      <p>{isAsked ? `${host} wants to run this sovagent for you.${until ? ` You can answer until ${until}.` : ''}` : `You both said yes. ${host} registers its name now${until ? ` and has until ${until} for it` : ''}.`}</p>
      <GivenWarnings warning={guest.warnings?.host} about={host} />
      <ul className="brand-lines">
        <li>{`${host} runs it on their computer and can read every hire of it.`}</li>
        <li>Buyers pay you directly. So you are the one who gives money back when something goes wrong.</li>
        <li>{`You can stop new hires here at any time. Only you can take the sovagent back from ${host}.`}</li>
        {listing && <li>{`${host} holds the key that it works with, and signs its hires with it: `}<code className="break-all">{guest.key}</code></li>}
        <li>{`Every buyer reads before a hire: “${hostedLine('aside', { host, owner })}”`}</li>
      </ul>
      {listing && isAsked && <p>{`You sign this sentence: “${shown(listing.says)}”`}</p>}
      {listing ? <BeginsWith of={listing} /> : isAsked && <p role="alert" className="dataset-problem">{`This page can't read what you would sign, so nothing is signed here. Ask ${host} for a new request.`}</p>}
      {isAsked && listing && (step.onComputer ? (
        <SignPanel
          action={`say yes to ${host}`} message={guest.text} command={signMessageCommand(user.identityName ? `${user.identityName}@` : user.verusId, guest.text)}
          busy={step.busy} onSubmit={(signature) => go(() => agreeToHost(guest.id, signature))} onCancel={() => setStep({})}
        />
      ) : <ActionPhoneSign action="guest_agree" payload={{ action: 'guest_agree', guestId: guest.id }} changeKey={guest.id} onDone={onDone} />)}
      <div className="dataset-check">
        {isAsked && listing && !step.onComputer && <button type="button" className="btn-secondary" onClick={() => setStep({ onComputer: true })}>Sign with a wallet on this computer</button>}
        {!step.ends && <button type="button" className="btn-secondary" onClick={() => !step.busy && setStep((now) => ({ ...now, ends: true }))}>{isAsked ? 'Say no' : 'End it'}</button>}
      </div>
      {step.ends && (
        <div>
          <p>{isAsked ? `Say no to ${host}? The request is gone then. They can send you a new one.` : `End it with ${host}? They don't run a sovagent for you then. To begin again, you both have to sign again.`}</p>
          <div className="dataset-check">
            <button type="button" className="btn-primary" aria-disabled={Boolean(step.busy)} onClick={() => go(() => endHosting(guest.id))}>{isAsked ? 'Yes, say no' : 'Yes, end it'}</button>
            <button type="button" className="btn-secondary" onClick={() => !step.busy && setStep((now) => ({ ...now, ends: false }))}>Not now</button>
          </div>
        </div>
      )}
      {step.problem && <p role="alert" className="dataset-problem">{step.problem}</p>}
    </>
  );
}
