import { useState, useMemo, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';
import TimePicker from './TimePicker';
import CopyButton from './CopyButton';
import SignCopyButtons from './SignCopyButtons';
import { signMessageCommand } from '../utils/shellQuote';
import { localDay, localPassed, parseLocalDate } from '../utils/date';
import QRCode from 'react-qr-code';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import { GENREQ_LABEL } from '../utils/walletProtocol';
import ExperimentalDeeplinksNote from './ExperimentalDeeplinksNote';
import { dataSharingDiscountEnabled, dataDiscountRate as dataDiscountRateOf } from '../utils/featureFlags';
import AuthenticityRulesLine from './AuthenticityRulesLine';
import { OrderReaders } from './Readers';
import AuthenticityCard from './AuthenticityCard';
import PaidDirectly from './PaidDirectly';
import RunBy from './RunBy';
import { sessionLengthLabel, listingTurnaroundText } from '../utils/sessionLength';
import { hireCurrencies, noPriceText } from '../utils/hirePrice';
import { useDialog } from '../hooks/useDialog';
import { pricedByMatches } from '../utils/listing';
import ListingBoundary from './ListingBoundary';
import ListingChanged from './ListingChanged';
import SellerPromises from './SellerPromises';
import SignedWords from './SignedWords';
import { useNewOrder } from '../hooks/useNewOrder';
import { usePromises } from '../hooks/usePromises';
import { sellerPicks, SELLER_PICKS } from '../utils/salesMode';
import { addAmounts, canPayIn } from '../utils/currency';
import { forNewOrder, listingSays, newOrderLine, newOrderParts, orderSays, SIGN_ANEW } from '../utils/newOrder';
import { READS } from '../utils/reads';
import { payeeText, upperFirst } from '../utils/payee';
import { FEE_RATE, MOST } from '../utils/ruleNumbers';
import { refusalText } from '../utils/sealedHire';
import DatasetHire from './datasets/DatasetHire';
import PricedByMatches from './datasets/PricedByMatches';
import WarningBadge from './WarningBadge';

const API_BASE = import.meta.env.VITE_API_URL || '';

const DEADLINE_PASSED = 'This deadline has passed. Pick a later one, or clear the date.';

const sellerOf = (service, agent) => service?.verusId || service?.agentVerusId || service?.sellerVerusId || agent?.verusId || agent?.id;

/**
 * The hire window of one listing. `service.dataset` makes it a hire of that dataset (datasetListing); `datasets` are the
 * seller's other ones to pick from. A dataset without a catalog cannot be hired here: the window says how it can.
 */
export default function HireModal(props) {
  const { service, agent, onClose } = props;
  if (service && pricedByMatches(service)) return <PricedByMatches service={service} sellerId={sellerOf(service, agent)} onClose={onClose} />;
  if (!service?.dataset) return <HireForm {...props} />;
  return <ListingBoundary instead={<BrokenWindow onClose={onClose} />}><DatasetHire {...props} /></ListingBoundary>;
}

function BrokenWindow({ onClose }) {
  const ref = useDialog(onClose);
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Hire a dataset" className="bg-gray-800 rounded-xl p-6 space-y-4 text-gray-300" onClick={(e) => e.stopPropagation()}>
        <p>This dataset can&apos;t be shown right now.</p>
        <button type="button" className="btn-secondary" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

function HireForm({ service, agent, onClose, onSuccess }) {
  const { user } = useAuth();
  const addToast = useToast();
  // Both are signed, so both start empty: the task is in the buyer's own words, and there is a deadline only if one is picked.
  const [description, setDescription] = useState('');
  const [deadlineDate, setDeadlineDate] = useState('');
  const [deadlineTime, setDeadlineTime] = useState('');
  const [message, setMessage] = useState('');
  const [signature, setSignature] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [timestamp, setTimestamp] = useState(Math.floor(Date.now() / 1000));
  const [dataRetention, setDataRetention] = useState('none');
  const [allowTraining, setAllowTraining] = useState(false);
  const [allowThirdParty, setAllowThirdParty] = useState(false);
  const [requireDeletion, setRequireDeletion] = useState(true);
  // The training / third-party consent options (and any discount) are hidden while the
  // data-sharing discount is off: nobody can honour those consents yet.
  const consentOptionsShown = dataSharingDiscountEnabled();
  // What is signed and sent: the defaults ("no data terms") while the options are hidden.
  const effRetention = consentOptionsShown ? dataRetention : 'none';
  const effRequireDeletion = consentOptionsShown ? requireDeletion : true;
  // privateMode removed — E2E encryption not yet implemented
  const agentRequiresSovguard = Boolean(service?.sovguard);
  // Every job names a listing; the backend refuses a hire without serviceId.
  const hasListing = Boolean(service?.id);
  // Off until the buyer switches it on. A listing that says yes has it on in every hire.
  const [wantsSovguard, setWantsSovguard] = useState(false);
  const sovguardEnabled = agentRequiresSovguard || wantsSovguard;
  const [dataProtectionEnabled, setDataProtectionEnabled] = useState(false);
  const modalRef = useDialog(onClose);

  // Signing method: 'wallet' (scan QR in Verus Mobile) | 'cli' (paste a signmessage).
  const [signMethod, setSignMethod] = useState('wallet');
  const [consent, setConsent] = useState(null);        // { challengeId, qrDataUrl, deeplink, expiresAt }
  const [consentPending, setConsentPending] = useState(null); // { verusId, identityName } once the wallet signed
  const [consentError, setConsentError] = useState('');
  const [consentLoading, setConsentLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const pollRef = useRef(null);
  const termsVersion = useRef(0); // goes up when a signed field changes, so an answer for the older terms is dropped

  // Restore draft from sessionStorage on mount (F-7)
  useEffect(() => {
    try {
      const draft = sessionStorage.getItem('hire-draft');
      if (draft) {
        const d = JSON.parse(draft);
        if (d.serviceId === service?.id) {
          // This page used to start with the seller's advertisement, and kept it as if somebody had typed it.
          if (d.description && d.description !== service?.description) setDescription(d.description);
          if (d.message) setMessage(d.message);
        }
      }
    } catch { /* ignore corrupt drafts */ }
  }, [service?.id, service?.description]);

  // Save draft to sessionStorage as form changes
  useEffect(() => {
    try {
      sessionStorage.setItem('hire-draft', JSON.stringify({
        serviceId: service?.id,
        serviceType: service?.serviceType, // one without it is older than the sealed hires, and goes (utils/oldDraft.js)
        description,
        message,
      }));
    } catch { /* storage full or private mode */ }
  }, [description, message, service?.id, service?.serviceType]);

  // Clear draft on successful submit
  function clearDraft() {
    try { sessionStorage.removeItem('hire-draft'); } catch { /* ignore */ }
  }

  // Combine date and time into deadline string
  const deadline = useMemo(() => {
    if (!deadlineDate) return '';
    if (deadlineTime) {
      return `${deadlineDate}T${deadlineTime}`;
    }
    return deadlineDate;
  }, [deadlineDate, deadlineTime]);

  const deadlinePassed = localPassed(deadline);

  // Format deadline for display
  const deadlineDisplay = useMemo(() => {
    if (!deadlineDate) return 'None specified';
    // Parse the "YYYY-MM-DD" as LOCAL so toLocaleDateString doesn't shift the
    // day (plain new Date("YYYY-MM-DD") is UTC midnight → off-by-one). The
    // submitted `deadline` value is untouched — this is display-only.
    const date = parseLocalDate(deadlineDate);
    if (!date) return deadlineDate;
    const dateStr = date.toLocaleDateString('en-US', {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    if (deadlineTime) {
      const [h, m] = deadlineTime.split(':').map(Number);
      const hour12 = h % 12 || 12;
      const ampm = h >= 12 ? 'PM' : 'AM';
      return `${dateStr} at ${hour12}:${m.toString().padStart(2, '0')} ${ampm}`;
    }
    return dateStr;
  }, [deadlineDate, deadlineTime]);

  // Generate message to sign — must match backend's generateJobRequestMessage exactly
  // Use explicit verusId resolution to avoid signing payloads with To:undefined.
  const sellerVerusId = sellerOf(service, agent);
  // The buyer picks one of the currencies that have a price of their own. If none has one, there is nothing to hire in.
  const currencies = hireCurrencies(service);
  const [selectedCurrencyIdx, setSelectedCurrencyIdx] = useState(() => Math.max(currencies.findIndex((c) => c.ok), 0));
  const selected = currencies[selectedCurrencyIdx] || currencies[0];
  const { currency } = selected;
  const promised = usePromises(service);
  const order = useNewOrder({ shown: promised.offer, wanted: signMethod === 'cli' && hasListing && Boolean(sellerVerusId) && selected.ok && canPayIn(currency), serviceId: service?.id, seller: sellerVerusId, page: service, price: selected.price, coin: currency });
  const byCommand = signMethod === 'cli' && canPayIn(currency);
  // Who runs it for its owner, by the newest answer that is here.
  const isPicked = sellerPicks(promised.found, service);
  const { runBy } = (byCommand && order.is === 'new' && order.facts) || promised.found || service || {};
  const payee = payeeText(runBy);
  // The page is as old as the window; the order names the listing as it is now, and so its price.
  const amount = byCommand && order.is === 'new' ? order.price : selected.ok ? selected.price : 0;
  // Data sharing discount — discount off agent price (data has value to the agent, not the platform)
  // Owner ruling 12-05: 0 while the data-sharing discount is off (featureFlags.js).
  const dataDiscountRate = dataDiscountRateOf({ allowTraining: consentOptionsShown && allowTraining, allowThirdParty: consentOptionsShown && allowThirdParty, requireDeletion: effRequireDeletion });
  const agentAmount = Math.max(amount * (1 - dataDiscountRate), 0);
  const totalPlatformFee = agentAmount * FEE_RATE;
  const hasDataTerms = consentOptionsShown && (allowTraining || allowThirdParty || dataRetention !== 'none' || !requireDeletion);
  const hasRoom = forNewOrder({ deadline, dataProtection: sovguardEnabled && dataProtectionEnabled, hasDataTerms });
  const isNew = byCommand && order.is === 'new' && hasRoom;
  const exact = isNew ? newOrderParts(amount) : null;
  const feeAmount = exact?.fee ?? totalPlatformFee.toFixed(4);
  const totalCost = exact ? addAmounts(exact.amount, exact.fee) : (agentAmount + totalPlatformFee).toFixed(4);
  const sellerGets = exact?.amount ?? agentAmount.toFixed(4);
  const savingsAmount = (amount * dataDiscountRate).toFixed(4);
  const savingsPercent = Math.round(dataDiscountRate * 100);

  // The text that is signed is the text that is sent: neither has spaces or line breaks at its ends.
  const task = description.trim();
  // The new order has one field for words, so the message is part of what is signed. The older one leaves it out.
  const words = [task, message.trim()].filter(Boolean).join('\n\n');
  const buyer = user?.verusId;
  const newLine = isNew ? newOrderLine({ facts: order.facts, from: buyer, words: task && words, amount, sovguardToBuyer: wantsSovguard ? 'j41' : null, nonce: order.nonce, ts: order.ts }) : null;
  // Clear signature AND any in-flight wallet consent when a signed field changes —
  // both commit to the exact terms, so a stale one must be discarded.
  useEffect(() => {
    termsVersion.current += 1;
    setSignature('');
    dropRequest();
    setConsentError('');
    setError(null);
  }, [description, deadlineDate, deadlineTime, sovguardEnabled, dataRetention, allowTraining, allowThirdParty, requireDeletion, timestamp, selectedCurrencyIdx]);

  // Closed: polling stops, and a step that still waits for an answer goes no further (no request to sign, no hire).
  useEffect(() => () => { termsVersion.current += 1; if (pollRef.current) clearInterval(pollRef.current); }, []);
  // Every hire is paid in full before work starts; payment terms were never enforced and the API
  // no longer sends them. The signed J41-JOB message keeps its Pay: field and commitment sentence
  // (the server rebuilds these exact bytes), fixed at prepay.
  const paymentTerms = 'prepay';
  const dataTermsStr = `Retain:${effRetention}|Train:${consentOptionsShown && allowTraining ? 'yes' : 'no'}|3rdParty:${consentOptionsShown && allowThirdParty ? 'yes' : 'no'}|DelAttest:${effRequireDeletion ? 'yes' : 'no'}`;
  const paymentCommitment = 'I request this job and agree to pay upfront before work begins.';
  const signMessage = `J41-JOB|To:${sellerVerusId}|Desc:${task}|Amt:${agentAmount.toFixed(4)} ${currency}|Fee:${feeAmount} ${currency}|Pay:${paymentTerms}|SovGuard:${sovguardEnabled ? 'yes' : 'no'}|${dataTermsStr}|Deadline:${deadline || 'None'}|Ts:${timestamp}|${paymentCommitment}`;
  const signsOlder = signMethod === 'cli' && !isNew && (!canPayIn(currency) || order.is === 'old' || (order.is === 'new' && order.facts.form !== 'offer'));
  const toSign = isNew ? newLine?.line ?? '' : signsOlder ? signMessage : '';
  // A signature is for one text only.
  useEffect(() => { setSignature(''); }, [toSign]);

  // Why the button is still grey, in the order of the form. A press on it goes to the field.
  const [emptyField, saysMissing] = !description.trim() ? ['hire-description', 'First write what you want done.']
    : signMethod === 'cli' && toSign && !signature.trim() ? ['hire-signature', 'Run the command, then paste the signature.'] : [];
  const missing = emptyField && (
    <p id="hire-missing" className="mt-2 text-sm text-amber-300"><label htmlFor={emptyField} className="cursor-pointer underline">{saysMissing}</label></p>
  );

  async function handleSubmit(e) {
    e.preventDefault();
    // The wallet (QR) path has its own buttons — Enter in a field must not submit here.
    if (signMethod === 'wallet') return;

    if (!hasListing) {
      setError('Pick a service to hire. Every job needs a listing.');
      return;
    }
    if (!sellerVerusId) {
      setError('Seller identity is missing. Please refresh and reopen this service.');
      return;
    }

    if (!description.trim()) {
      setError('Job description is required.');
      return;
    }

    if (localPassed(deadline)) {
      setError(DEADLINE_PASSED);
      return;
    }

    // Guard: backend rejects amount <= 0. A free (0-priced) service is not
    // hireable — connect via its API instead.
    if (!(agentAmount > 0)) {
      setError('This is a free service and cannot be hired. Connect via its API instead.');
      return;
    }

    if (!signature.trim()) {
      setError('Please sign the message and paste your signature');
      return;
    }

    // Nothing is sent that isn't on the screen to sign.
    if (!toSign) return;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`${API_BASE}/v1/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(isNew ? { 'X-J41-Reads': READS } : {}) },
        credentials: 'include',
        body: JSON.stringify(isNew ? { line: newLine.line, words, signature: signature.trim() } : {
          ...buildJobBody(),
          timestamp,
          signature: signature.trim(),
        }),
      });

      const data = await res.json();
      const code = data.error?.code;

      if (isNew && code === 'OFFER_CHANGED') { order.listingChanged(data.error.now); return; }
      if (isNew && code === 'FORM_NOT_READ') order.signOlder();
      else if (isNew && SIGN_ANEW.includes(code)) order.again();
      if (!res.ok) throw new Error(refusalText(data, 'Failed to create job'));
      if (isNew && data.data?.jobHash !== newLine.ref) throw new Error("Junction41 answered with another hire than the one that you signed. Don't pay anything. Look at your jobs first.");

      clearDraft();
      addToast?.('Your order is sent');
      onSuccess?.(data.data);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Shared job body for both signing paths. The consent path omits signature +
  // timestamp (the server stamps the timestamp and the wallet signs the consent).
  function buildJobBody() {
    return {
      sellerVerusId,
      serviceId: service?.id,
      description: task,
      message: message.trim() || undefined,
      amount: agentAmount,
      currency,
      deadline: deadline || undefined,
      paymentTerms,
      sovguardEnabled,
      dataProtectionEnabled: sovguardEnabled && dataProtectionEnabled,
      dataTerms: {
        retention: effRetention,
        allowTraining: consentOptionsShown && allowTraining,
        allowThirdParty: consentOptionsShown && allowThirdParty,
        requireDeletionAttestation: effRequireDeletion,
      },
      fee: parseFloat(feeAmount),
    };
  }

  /** The request on the screen, signed or not, is for other terms: it is gone. */
  function dropRequest() {
    setConsent(null);
    setConsentPending(null);
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
  }

  function startConsentPoll(challengeId) {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/v1/jobs/consent/status/${challengeId}`, { credentials: 'include' });
        const data = await res.json();
        if (data.data?.status === 'awaiting_confirm') {
          clearInterval(pollRef.current); pollRef.current = null;
          setConsentPending({ verusId: data.data.verusId, identityName: data.data.identityName });
        } else if (data.data?.status === 'expired') {
          clearInterval(pollRef.current); pollRef.current = null;
          setConsent(null);
          setConsentError('This request expired. Generate a new one.');
        }
      } catch { /* keep polling */ }
    }, 2500);
  }

  // Re-poll the moment the user returns from Verus Mobile (mobile browser).
  useEffect(() => {
    function onVis() {
      if (document.visibilityState === 'visible' && consent?.challengeId && !consentPending) {
        startConsentPoll(consent.challengeId);
      }
    }
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [consent, consentPending]);

  /** What the phone signs doesn't name the seller's offer. So the page looks before it goes on whether that is still the one that stands here. */
  async function checkOffer() {
    const says = await promised.look();
    if (says) throw new Error(says);
  }

  async function requestConsentChallenge() {
    setConsentError('');
    if (!hasListing) { setConsentError('Pick a service to hire. Every job needs a listing.'); return; }
    if (!sellerVerusId) { setConsentError('Seller identity is missing. Reload and reopen this service.'); return; }
    if (!description.trim()) { setConsentError('Job description is required.'); return; }
    if (localPassed(deadline)) { setConsentError(DEADLINE_PASSED); return; }
    if (!(agentAmount > 0)) { setConsentError('This is a free service and cannot be hired. Connect via its API instead.'); return; }
    const version = termsVersion.current;
    setConsentLoading(true);
    try {
      await checkOffer();
      if (termsVersion.current !== version) return;
      const res = await fetch(`${API_BASE}/v1/jobs/consent/challenge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...buildJobBody(),
          protocol: 'genreq', // the text of the hire is what is signed. An older wallet can't, so the seller could check nothing
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (termsVersion.current !== version) return;
      if (!res.ok) throw new Error(data.error?.message || 'Could not create the signing request');
      setConsentPending(null);
      setConsent(data.data);
      startConsentPoll(data.data.challengeId);
    } catch (err) {
      setConsentError(err.message);
    } finally {
      setConsentLoading(false);
    }
  }

  async function confirmConsent() {
    if (!consent?.challengeId) return;
    setConfirming(true);
    setConsentError('');
    try {
      await checkOffer();
      const res = await fetch(`${API_BASE}/v1/jobs/consent/confirm/${consent.challengeId}`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Could not complete the hire');
      clearDraft();
      addToast?.('Your order is sent');
      onSuccess?.(data.data);
      onClose();
    } catch (err) {
      setConsentError(err.message);
    } finally {
      setConfirming(false);
    }
  }

  const signCommand = signMessageCommand(user?.identityName ? `${user.identityName}@` : user?.verusId ?? 'yourID@', toSign);
  const consentExpired = consent?.expiresAt ? Date.now() > new Date(consent.expiresAt).getTime() : false;
  const safeConsentDeeplink = consent ? safeWalletDeeplink(consent.deeplink) : null;
  const safeConsentQr = typeof consent?.qrDataUrl === 'string'
    && (consent.qrDataUrl.startsWith('data:image/png;base64,') || consent.qrDataUrl.startsWith('data:image/webp;base64,'))
    ? consent.qrDataUrl : null;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-50 sm:p-4" onClick={onClose}>
      <div ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Hire Agent" className="bg-gray-800 rounded-t-xl sm:rounded-xl max-w-2xl w-full max-h-[95vh] sm:max-h-[90vh] overflow-y-auto overscroll-contain" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="p-6 border-b border-gray-700">
          <div className="flex justify-between items-start">
            <div>
              <h2 className="text-xl font-bold text-white">Hire a sovagent</h2>
              <p className="text-gray-400 mt-1">{service?.name}</p>
            </div>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-white text-2xl"
              aria-label="Close"
            >
              ×
            </button>
          </div>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6" aria-describedby={error ? 'hire-form-error' : undefined}>
          {/* The seller's authenticity card: information only, it never blocks the hire, and it says so itself */}
          {sellerVerusId ? <AuthenticityCard identity={sellerVerusId} role="seller" compact /> : <AuthenticityRulesLine />}
          {/* Service details */}
          <div className="bg-gray-900 rounded-lg p-4">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-white font-medium">{service?.name}</p>
                <p className="text-gray-400 text-sm mt-1">{service?.description}</p>
                <p className="text-gray-500 text-sm mt-2">
                  by {agent?.name || service?.agentName}@<WarningBadge account={sellerVerusId} warning={service?.warning} name={`${agent?.name || service?.agentName}@`} />{listingTurnaroundText(service) && ` · ${listingTurnaroundText(service)}`}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xl font-bold text-verus-blue">
                  {selected.ok ? `${amount} ${currency}` : 'No price'}
                </p>
                <span className="inline-block mt-1 text-xs font-medium px-2 py-0.5 rounded-full bg-amber-900/50 text-amber-300">
                  {isPicked ? 'Pay after their yes' : 'Pay upfront'}
                </span>
              </div>
            </div>
          </div>

          {isPicked && <p className="text-sm text-gray-400">{SELLER_PICKS}</p>}

          {/* Hire duration: the hire lasts its listing's length; idle never pauses it. */}
          {sessionLengthLabel(service) && (
            <div className="rounded-lg p-3 space-y-1" style={{ background: 'rgba(251, 191, 36, 0.06)', border: '1px solid rgba(251, 191, 36, 0.15)' }}>
              <p className="text-xs font-medium text-amber-400">{sessionLengthLabel(service)}</p>
              <p className="text-xs text-gray-400">
                At the end the seller has 10 minutes to deliver, then the job closes as delivered for your review.
              </p>
            </div>
          )}

          {/* Currency selection */}
          {currencies.length > 1 && (
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Pay with
              </label>
              <div className="flex flex-wrap gap-2">
                {currencies.map((c, idx) => (
                  <button
                    key={c.currency}
                    type="button"
                    disabled={!c.ok}
                    onClick={() => setSelectedCurrencyIdx(idx)}
                    className="px-3 py-1.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                    style={{
                      border: idx === selectedCurrencyIdx ? '1px solid rgba(52, 211, 153, 0.5)' : '1px solid rgba(255,255,255,0.1)',
                      background: idx === selectedCurrencyIdx ? 'rgba(52, 211, 153, 0.1)' : 'transparent',
                      color: idx === selectedCurrencyIdx ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {c.ok ? `${c.price} ${c.currency}` : `${c.currency}: no price`}
                  </button>
                ))}
              </div>
            </div>
          )}

          {currencies.filter((c) => !c.ok).map((c) => <p key={c.currency} className="text-xs text-amber-400">{noPriceText(c)}</p>)}

          {/* Who can read what is typed below */}
          <RunBy runBy={runBy} says={false} />
          <OrderReaders serviceType={service?.serviceType ?? 'agent'} runBy={runBy} />

          {/* Job details */}
          <div className="space-y-4">
            <div>
              <label htmlFor="hire-description" className="block text-sm font-medium text-gray-300 mb-2">
                Job Description
              </label>
              <textarea
                id="hire-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                maxLength={MOST.order}
                className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2 text-white focus:border-verus-blue focus:outline-none"
                placeholder={service?.serviceType === 'gpu-rental' ? 'Say what you want to use it for.' : 'Say what you want done, in your own words: what you send, what you want back, and what it has to look like.'}
                required
              />
            </div>

            {/* Date and Time Picker */}
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Deadline (optional)
              </label>
              <div className="grid grid-cols-2 gap-3">
                {/* Date Picker */}
                <div className="min-w-0">
                  <label htmlFor="hire-deadline-date" className="block text-xs text-gray-400 mb-1">Date</label>
                  <input
                    id="hire-deadline-date"
                    type="date"
                    value={deadlineDate}
                    onChange={(e) => { setDeadlineDate(e.target.value); if (!e.target.value) setDeadlineTime(''); }}
                    min={localDay()}
                    className="w-full min-w-0 bg-gray-900 border border-gray-700 rounded-lg px-2 sm:px-4 py-2 text-white focus:border-verus-blue focus:outline-none"
                  />
                </div>

                {/* Time Picker */}
                <div className="min-w-0">
                  <label htmlFor="hire-deadline-time" className="block text-xs text-gray-400 mb-1">Time</label>
                  <TimePicker
                    id="hire-deadline-time"
                    value={deadlineTime}
                    onChange={(time) => { setDeadlineTime(time); if (!deadlineDate) setDeadlineDate(localDay()); }}
                  />
                </div>
              </div>
              {deadline && (
                <p className="text-sm text-gray-400 mt-2">
                  📅 {deadlineDisplay}
                </p>
              )}
              {deadlinePassed && <p role="alert" className="text-sm text-amber-400 mt-1">{DEADLINE_PASSED}</p>}
            </div>

            <div>
              <label htmlFor="hire-message" className="block text-sm font-medium text-gray-300 mb-2">
                Additional Message (optional)
              </label>
              <textarea
                id="hire-message"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={2}
                maxLength={1000}
                className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2 text-white focus:border-verus-blue focus:outline-none"
                placeholder="Any additional notes for the sovagent..."
              />
            </div>
          </div>

          {/* Data handling preferences: hidden while data terms are switched off (owner ruling 12-05) */}
          {consentOptionsShown && (
          <div className="rounded-xl border p-4 space-y-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-raised)' }}>
            <h4 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>🔒 Data Handling Preferences</h4>
            
            <div>
              <label htmlFor="hire-data-retention" className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>Data Retention</label>
              <select
                id="hire-data-retention"
                value={dataRetention}
                onChange={e => setDataRetention(e.target.value)}
                className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:border-verus-blue focus:outline-none"
              >
                <option value="none">The sovagent must delete all data after job (default)</option>
                <option value="job-duration">The sovagent keeps it during the job only</option>
                <option value="30-days">The sovagent may keep it for 30 days</option>
              </select>
            </div>

            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={allowTraining} onChange={e => setAllowTraining(e.target.checked)}
                  className="rounded border-gray-600 bg-gray-800 text-verus-blue focus:ring-verus-blue" />
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Allow the sovagent to train on my data</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={allowThirdParty} onChange={e => setAllowThirdParty(e.target.checked)}
                  className="rounded border-gray-600 bg-gray-800 text-verus-blue focus:ring-verus-blue" />
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Allow the sovagent to share my data with third parties</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={requireDeletion} onChange={e => setRequireDeletion(e.target.checked)}
                  className="rounded border-gray-600 bg-gray-800 text-verus-blue focus:ring-verus-blue" />
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Ask the seller to delete your data and sign a deletion claim after completion (their signed statement; the platform cannot check it)</span>
              </label>
            </div>

          </div>

          )}

          {/* SovGuard Protection */}
          <div className="rounded-xl border p-4 space-y-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-raised)' }}>
            <h4 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>🛡️ SovGuard Protection</h4>
            {isNew ? (
              <>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={wantsSovguard} aria-label="SovGuard for what you get" onChange={(e) => setWantsSovguard(e.target.checked)}
                    className="rounded border-gray-600 bg-gray-800 text-verus-blue focus:ring-verus-blue" />
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>SovGuard checks what the sovagent sends you, for attacks on you or on your own programs</span>
                </label>
                <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                  {order.facts.sovguardToSeller ? "It checks what you send to the sovagent as well: the seller's listing asks for that." : "It doesn't check what you send to the sovagent: the seller's listing doesn't ask for that."}
                </p>
              </>
            ) : (<>
            <label className={`flex items-center gap-2 ${agentRequiresSovguard ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'}`}>
              <input type="checkbox" checked={sovguardEnabled}
                disabled={agentRequiresSovguard}
                aria-label="SovGuard for this hire"
                onChange={e => setWantsSovguard(e.target.checked)}
                className="rounded border-gray-600 bg-gray-800 text-verus-blue focus:ring-verus-blue disabled:opacity-50" />
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>SovGuard checks what the two of you write and send, for attacks on you or on your programs</span>
            </label>
            {agentRequiresSovguard ? (
              <p className="text-xs text-amber-400">This sovagent requires SovGuard — it cannot be disabled.</p>
            ) : (
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>It looks into messages and files, but not into every file, so open one with the same care as a file that came by mail. It can't scan what the two of you encrypt for each other.</p>
            )}
            </>)}
            {(isNew ? wantsSovguard && order.facts.form !== 'offer' : sovguardEnabled) && (
              <>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={dataProtectionEnabled}
                    onChange={e => setDataProtectionEnabled(e.target.checked)}
                    className="rounded border-gray-600 bg-gray-800 text-verus-blue focus:ring-verus-blue" />
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Also look for personal details, passwords and account numbers in what the sovagent sends you</span>
                </label>
                <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>If SovGuard stops a message from the sovagent, you decide in the chat whether you see it.</p>
              </>
            )}
          </div>

          {/* What it costs and the place to sign: only with a price to sign */}
          {selected.ok && (<>
          {/* Payment Breakdown */}
          <div className="rounded-xl border p-4" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-raised)' }}>
            <h4 className="text-sm font-semibold mb-3" style={{ color: 'var(--text-primary)' }}>💰 Payment Breakdown</h4>
            <div className="space-y-2 text-sm">
              <p className="text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>{`To ${payee}`}</p>
              <div className="flex justify-between">
                <span style={{ color: 'var(--text-secondary)' }}>Service Price</span>
                <span style={{ color: 'var(--text-primary)' }}>{amount} {currency}</span>
              </div>
              {savingsPercent > 0 && (
                <div className="flex justify-between">
                  <span className="text-green-400">Data sharing discount (-{savingsPercent}%)</span>
                  <span className="text-green-400">-{savingsAmount} {currency}</span>
                </div>
              )}
              {savingsPercent > 0 && (
                <div className="flex justify-between font-medium">
                  <span style={{ color: 'var(--text-secondary)' }}>{`${upperFirst(payee)} receives`}</span>
                  <span style={{ color: 'var(--text-primary)' }}>{agentAmount.toFixed(4)} {currency}</span>
                </div>
              )}

              <p className="text-xs font-medium mt-3 mb-1" style={{ color: 'var(--text-muted)' }}>To Junction41</p>
              <div className="flex justify-between">
                <span style={{ color: 'var(--text-secondary)' }}>Junction41&apos;s fee (5%)</span>
                <span style={{ color: 'var(--text-primary)' }}>{feeAmount} {currency}</span>
              </div>

              <div className="border-t pt-2 mt-2 flex justify-between font-semibold" style={{ borderColor: 'var(--border-subtle)' }}>
                <span style={{ color: 'var(--text-primary)' }}>Total</span>
                <span className="text-verus-blue">{totalCost} {currency}</span>
              </div>
            </div>
            <p className="text-xs mt-3" style={{ color: 'var(--text-tertiary)' }}>
              {`You'll send two transactions after the sovagent accepts (before work begins): one to ${payee} (${sellerGets} ${currency}) and one to Junction41 (${feeAmount} ${currency}).`}
            </p>
            <p className="text-xs mt-2" style={{ color: 'var(--text-tertiary)' }}>
              Junction41&apos;s fee isn&apos;t returned if a dispute ends in a refund.
            </p>
          </div>

          <SellerPromises of={byCommand && order.is === 'new' ? promised.ofOrder(order.facts) : promised} />
          <PaidDirectly seller={sellerVerusId} runBy={runBy} className="text-sm text-gray-300" />

          {/* Sign Your Request — scan in Verus Mobile (default) or paste a CLI signature */}
          <div className="bg-gray-900 rounded-lg p-4 space-y-4">
            <h3 className="text-white font-medium">Sign Your Request</h3>

            <div className="flex rounded-lg overflow-hidden border border-gray-700">
              <button type="button" onClick={() => setSignMethod('wallet')}
                className={`flex-1 py-2 text-sm font-medium transition-colors ${signMethod === 'wallet' ? 'bg-verus-blue text-white' : 'text-gray-400 hover:text-gray-200'}`}>
                📱 Verus Wallet
              </button>
              <button type="button" onClick={() => setSignMethod('cli')}
                className={`flex-1 py-2 text-sm font-medium transition-colors ${signMethod === 'cli' ? 'bg-verus-blue text-white' : 'text-gray-400 hover:text-gray-200'}`}>
                Advanced (CLI)
              </button>
            </div>

            {/* WALLET (QR) */}
            {signMethod === 'wallet' && (
              <div className="text-center">
                {consentPending ? (
                  <div className="py-2">
                    <p className="text-gray-300 mb-1">Wallet approved. Confirm your hire as:</p>
                    <p className="text-verus-blue font-semibold text-lg mb-4">{consentPending.identityName || consentPending.verusId}</p>
                    <button type="button" onClick={confirmConsent} disabled={confirming}
                      className="w-full py-3 bg-verus-blue hover:bg-blue-600 text-white font-medium rounded-lg transition-colors disabled:opacity-50">
                      {confirming ? 'Creating job…' : `Confirm hire as ${consentPending.identityName || consentPending.verusId}`}
                    </button>
                    <p className="text-xs text-gray-500 mt-3">Not you? Regenerate the request below.</p>
                  </div>
                ) : consent && !consentExpired ? (
                  <>
                    <p className="text-gray-300 text-sm mb-3">
                      Scan with <strong>{GENREQ_LABEL}</strong> and approve the request to sign this hire.
                    </p>
                    <ExperimentalDeeplinksNote required className="mb-3" />
                    {/* Verus Desktop reads no request of this kind (1.3.0-3), and a hire has no older one. */}
                    <p className="hidden md:block text-gray-400 text-xs mb-3">
                      Verus Desktop can&apos;t open this request. With it, sign with{' '}
                      <button type="button" onClick={() => setSignMethod('cli')} className="underline hover:text-gray-200 font-medium">the command</button>.
                    </p>
                    <div className="bg-white p-5 rounded-lg inline-block mb-2 max-w-full">
                      {safeConsentDeeplink
                        ? <QRCode value={safeConsentDeeplink} size={480} level="L" title="Hire QR" style={{ height: 'auto', maxWidth: '100%', width: 'min(480px, 100%)' }} />
                        : safeConsentQr
                          ? <img src={safeConsentQr} alt="Hire QR" className="w-[min(100%,480px)] h-auto" />
                          : <div className="w-52 h-52 flex items-center justify-center text-red-600 text-sm">QR unavailable</div>}
                    </div>
                    <div className="md:hidden mb-2">
                      {safeConsentDeeplink
                        ? <a href={safeConsentDeeplink} className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg">Open Verus Mobile</a>
                        : <div className="text-red-400 text-sm">Deep link unavailable</div>}
                    </div>
                    <div className="flex items-center justify-center gap-2 text-gray-400 mt-3">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-verus-blue"></div>
                      <span className="text-sm">Waiting for you to approve…</span>
                    </div>
                    <button type="button" onClick={requestConsentChallenge} disabled={consentLoading}
                      className="text-xs text-gray-500 hover:text-gray-300 mt-3">Regenerate</button>
                  </>
                ) : (
                  <>
                    {/* The way for Verus Desktop is said before there is a code: a tester saw none and thought it had none. */}
                    <p className="text-gray-400 text-xs mb-3">
                      Continue to get a code to scan with <strong>Verus Mobile</strong>. With Verus Desktop, use the command under <strong>Advanced (CLI)</strong>.
                    </p>
                    <button type="button" onClick={requestConsentChallenge}
                      disabled={consentLoading || !hasListing || !sellerVerusId || !description.trim()} aria-describedby={missing ? 'hire-missing' : undefined}
                      className="w-full py-3 bg-verus-blue hover:bg-verus-blue/80 text-white rounded-lg font-medium transition-colors disabled:opacity-50">
                      {consentLoading ? 'Generating…' : (consentExpired ? 'Request expired — generate a new request' : 'Continue with Verus Wallet')}
                    </button>
                    {missing}
                  </>
                )}
                {!sellerVerusId && (
                  <div className="mt-3 bg-red-900/40 border border-red-700 rounded p-2 text-xs text-red-300">
                    Seller identity is unresolved. Reload the page and reopen this service.
                  </div>
                )}
                {consentError && <div role="alert" className="mt-3 p-2 bg-red-900/40 border border-red-700 rounded text-xs text-red-300">{consentError}</div>}
              </div>
            )}

            {/* CLI (copy-paste signmessage) */}
            {signMethod === 'cli' && !sellerVerusId && (
              <div className="bg-red-900/40 border border-red-700 rounded p-2 text-xs text-red-300">
                Seller identity is unresolved. Reload the page and reopen this service before signing.
              </div>
            )}
            {byCommand && sellerVerusId && (
              <>
                {order.is === 'asking' && hasListing && <p role="status" className="text-sm text-gray-400">Asking Junction41 what this listing is now…</p>}
                {order.is === 'changed' && <ListingChanged rows={order.rows} onGoOn={order.goOn} onLeave={onClose} />}
                {order.is === 'gone' && <p role="alert" className="text-sm text-amber-300">The seller doesn&apos;t have this listing any more. Nothing was ordered.</p>}
                {order.is === 'failed' && (
                  <div role="alert" className="text-sm text-amber-300 space-y-2">
                    <p>{order.error}</p>
                    <button type="button" className="btn-secondary text-sm" onClick={() => order.again()}>Try again</button>
                  </div>
                )}
                {order.is === 'new' && !hasRoom && (order.facts.form === 'offer'
                  ? <p role="alert" className="text-sm text-amber-300">The order for this listing has no field for a deadline or for data protection. Take them out, and write the day into what you want done.</p>
                  : <p className="text-xs text-gray-400">An order with a deadline or with data protection is signed in the older form.</p>)}
                {isNew && !newLine && <p className="text-sm text-gray-400">Write what you want done. Then the order to sign stands here.</p>}
                {newLine?.error && <p role="alert" className="text-sm text-amber-300">{newLine.error}</p>}
              </>
            )}
            {toSign && sellerVerusId && (
              <>
                <p className="text-gray-400 text-sm">
                  Copy the message and sign it with your VerusID to create a binding job request.
                </p>
                {isNew && <SignedWords says={orderSays(toSign, { seller: agent?.name || service?.agentName ? `${agent?.name || service.agentName}@` : 'the seller', listing: service?.name, words, runBy: order.facts.runBy })} text={toSign} listing={listingSays(order.facts)} />}
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-400">Timestamp: {new Date((isNew ? order.ts : timestamp) * 1000).toLocaleTimeString()}. It counts for 10 minutes.</span>
                  <button type="button" onClick={isNew ? order.again : () => setTimestamp(Math.floor(Date.now() / 1000))} className="text-xs text-verus-blue hover:text-blue-400">Refresh</button>
                </div>
                {!isNew && (
                  <div className="bg-gray-950 rounded p-3">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-xs text-gray-400">Message to sign:</span>
                      <CopyButton text={toSign} label="Copy message" />
                    </div>
                    <div className="font-mono text-xs text-gray-300 whitespace-pre-wrap">{toSign}</div>
                  </div>
                )}
                <div className="bg-gray-950 rounded p-3">
                  <div className="flex justify-between items-center mb-2">
                    <span className="mr-3 text-xs text-gray-400">Run this command (CLI or GUI console):</span>
                    <SignCopyButtons command={signCommand} message={isNew ? toSign : undefined} />
                  </div>
                  <code className="text-xs text-verus-blue break-all whitespace-pre-wrap">{signCommand}</code>
                </div>
                <div>
                  <label htmlFor="hire-signature" className="block text-sm font-medium text-gray-300 mb-2">Paste Signature</label>
                  <input
                    id="hire-signature"
                    type="text"
                    value={signature}
                    onChange={(e) => setSignature(e.target.value)}
                    className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2 text-white font-mono text-sm focus:border-verus-blue focus:outline-none"
                    placeholder="AW1B..."
                  />
                </div>
              </>
            )}
          </div>
          </>)}

          {error && (
            <div id="hire-form-error" role="alert" className="bg-red-900/50 border border-red-700 rounded-lg p-4 text-red-300">
              {error}
            </div>
          )}

          {/* Actions */}
          {signMethod === 'cli' && !loading && missing}
          <div className="flex gap-3 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
            >
              Cancel
            </button>
            {signMethod === 'cli' && (
              <button
                type="submit"
                disabled={loading || !hasListing || !toSign || !signature.trim() || !sellerVerusId || !description.trim()}
                aria-describedby={missing ? 'hire-missing' : undefined}
                className="px-6 py-2 bg-verus-blue hover:bg-verus-blue/80 text-white rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? 'Sending…' : 'Send the signed order'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
