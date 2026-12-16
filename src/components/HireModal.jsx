import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';
import TimePicker from './TimePicker';
import CopyButton from './CopyButton';
import SignCopyButtons from './SignCopyButtons';
import { signMessageCommand } from '../utils/shellQuote';
import { parseLocalDate } from '../utils/date';
import QRCode from 'react-qr-code';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import { DEFAULT_WALLET_PROTOCOL, GENREQ_LABEL, isLegacySunset, selectableWalletProtocol, walletProtocolOptions } from '../utils/walletProtocol';
import ExperimentalDeeplinksNote from './ExperimentalDeeplinksNote';
import { dataSharingDiscountEnabled, dataDiscountRate as dataDiscountRateOf } from '../utils/featureFlags';
import AuthenticityRulesLine from './AuthenticityRulesLine';
import AuthenticityCard from './AuthenticityCard';
import { sessionLengthLabel, listingTurnaroundText } from '../utils/sessionLength';
import { DATASET_PUBLIC_DESCRIPTION, datasetQuestionTerms, listedHirePrice } from '../utils/hirePrice';
import { carryForm, datasetChanges, datasetRefusalText, EMPTY_FORM, readDatasetForm } from '../utils/datasetForm';
import { canPayIn, NATIVE_CURRENCY } from '../utils/currency';
import { readDataset } from '../hooks/useDatasets';
import { datasetListing, listingPrice } from '../utils/listing';
import { spaced } from '../utils/visibleText';
import DatasetHireFields from './datasets/DatasetHireFields';
import HiddenCharacters from './datasets/HiddenCharacters';
import { OpenRowsNotice } from './datasets/OpenRows';

const API_BASE = import.meta.env.VITE_API_URL || '';

// Compute default deadline: today's date and current time + 1 hour (rounded to nearest 5 min)
function getDefaultDeadline() {
  const now = new Date();
  now.setHours(now.getHours() + 1);
  // Round minutes to nearest 5
  const mins = Math.ceil(now.getMinutes() / 5) * 5;
  now.setMinutes(mins, 0, 0);
  const date = now.toISOString().split('T')[0];
  const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
  return { date, time };
}

/** An amount with 4 decimals, or with all of them when 4 would hide some (5% of a small hire). */
function coins(amount) {
  const short = amount.toFixed(4);
  return Number(short) === Number(amount.toFixed(8)) ? short : amount.toFixed(8).replace(/0+$/, '');
}

/**
 * The hire window of one listing. `service.dataset` makes it a hire of that dataset (datasetListing); `datasets` are the
 * seller's other ones to pick from.
 */
export default function HireModal({ service: opened, datasets = [], agent, onClose, onSuccess }) {
  // Another of the seller's datasets, or the one opened as the seller has it now, once that is not what was opened.
  const [pickedDataset, setPickedDataset] = useState(null);
  const service = pickedDataset ? { ...opened, ...datasetListing(pickedDataset), acceptedCurrencies: undefined } : opened;
  const { user } = useAuth();
  const addToast = useToast();
  const defaultDeadline = useMemo(() => getDefaultDeadline(), []);
  const [description, setDescription] = useState(service?.description || '');
  const [deadlineDate, setDeadlineDate] = useState(defaultDeadline.date);
  const [deadlineTime, setDeadlineTime] = useState(defaultDeadline.time);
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
  const [sovguardEnabled, setSovguardEnabled] = useState(true);
  const [dataProtectionEnabled, setDataProtectionEnabled] = useState(false);
  const [rowQuestion, setRowQuestion] = useState('');
  // One dataset of a catalog: a filter and an amount. The `default` one (a seller without a catalog) keeps its question.
  const catalogDataset = service?.dataset && service.dataset.datasetId !== 'default' ? service.dataset : null;
  const [rowsForm, setRowsForm] = useState(EMPTY_FORM);
  const [triedRows, setTriedRows] = useState(false);
  const rowsHire = useMemo(() => catalogDataset && readDatasetForm(catalogDataset, rowsForm), [catalogDataset, rowsForm]);
  const modalRef = useRef(null);

  // Signing method: 'wallet' (scan QR in Verus Mobile) | 'cli' (paste a signmessage).
  const [signMethod, setSignMethod] = useState('wallet');
  // Wallet request protocol: 'genreq' (Verus Mobile 1.1, the default) | 'legacy' (older
  // wallets, until 2027-01-15). Hire includes a data packet, so the phone must have
  // the experimental-deeplinks switch on (ExperimentalDeeplinksNote). A SovData hire is genreq only.
  const [walletProtocol, setWalletProtocol] = useState(DEFAULT_WALLET_PROTOCOL);
  const [consent, setConsent] = useState(null);        // { challengeId, qrDataUrl, deeplink, expiresAt }
  const [consentPending, setConsentPending] = useState(null); // { verusId, identityName } once the wallet signed
  const [consentError, setConsentError] = useState('');
  const [consentLoading, setConsentLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [stopped, setStopped] = useState(null); // why a dataset hire did not go on: { says: [sentence], again: the step that can be tried again }
  const pollRef = useRef(null);
  const termsVersion = useRef(0); // goes up when a signed field changes, so an answer for the older terms is dropped

  // Restore draft from sessionStorage on mount (F-7)
  useEffect(() => {
    try {
      const draft = sessionStorage.getItem('hire-draft');
      if (draft) {
        const d = JSON.parse(draft);
        if (d.serviceId === service?.id) {
          if (d.description) setDescription(d.description);
          if (d.message) setMessage(d.message);
        }
      }
    } catch { /* ignore corrupt drafts */ }
  }, [service?.id]);

  // Save draft to sessionStorage as form changes
  useEffect(() => {
    try {
      sessionStorage.setItem('hire-draft', JSON.stringify({
        serviceId: service?.id,
        description,
        message,
      }));
    } catch { /* storage full or private mode */ }
  }, [description, message, service?.id]);

  // Clear draft on successful submit
  function clearDraft() {
    try { sessionStorage.removeItem('hire-draft'); } catch { /* ignore */ }
  }

  // Focus trap (F-22)
  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Escape') { onClose(); return; }
    if (e.key !== 'Tab' || !modalRef.current) return;
    const focusable = modalRef.current.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first) { e.preventDefault(); last.focus(); }
    } else {
      if (document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }, [onClose]);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  // Lock body scroll when modal is open
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  // Combine date and time into deadline string
  const deadline = useMemo(() => {
    if (!deadlineDate) return '';
    if (deadlineTime) {
      return `${deadlineDate}T${deadlineTime}`;
    }
    return deadlineDate;
  }, [deadlineDate, deadlineTime]);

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
  const sellerVerusId =
    service?.verusId ||
    service?.agentVerusId ||
    service?.sellerVerusId ||
    agent?.verusId ||
    agent?.id;
  // Multi-currency support: let buyer pick from accepted currencies
  const acceptedCurrencies = service?.acceptedCurrencies || [{ currency: service?.currency || 'VRSCTEST', price: Number(service?.price) || 0 }];
  const [selectedCurrencyIdx, setSelectedCurrencyIdx] = useState(0);
  const selectedPricing = acceptedCurrencies[selectedCurrencyIdx] || acceptedCurrencies[0];
  const isDataset = service?.serviceType === 'dataset';
  // The request the wallet gets: a SovData hire has no menu and is always 1.1.
  // Re-checked on every render, so a page left open across the sunset sends genreq (fix round 1, M-2).
  const hireProtocol = isDataset ? 'genreq' : selectableWalletProtocol(walletProtocol);
  const coinNotPayable = isDataset && !canPayIn(selectedPricing?.currency || service?.currency);
  const amount = catalogDataset ? rowsHire.pays?.amount ?? 0 : listedHirePrice(service, selectedPricing);
  const currency = selectedPricing?.currency || service?.currency || 'VRSCTEST';
  // Data sharing discount — discount off agent price (data has value to the agent, not the platform)
  // Owner ruling 12-05: 0 while the data-sharing discount is off (featureFlags.js).
  // A dataset price is per row and stays on that grid.
  const dataDiscountRate = isDataset
    ? 0
    : dataDiscountRateOf({ allowTraining: consentOptionsShown && allowTraining, allowThirdParty: consentOptionsShown && allowThirdParty, requireDeletion: effRequireDeletion });
  const agentAmount = Math.max(amount * (1 - dataDiscountRate), 0);
  const platformFeeRate = 0.05; // Platform always takes 5% of agent amount
  const platformFee = agentAmount * platformFeeRate;
  const totalPlatformFee = platformFee;
  const feeAmount = totalPlatformFee.toFixed(4);
  const totalCost = (agentAmount + totalPlatformFee).toFixed(4);
  const savingsAmount = (amount * dataDiscountRate).toFixed(4);
  const savingsPercent = Math.round(dataDiscountRate * 100);

  // Clear signature AND any in-flight wallet consent when a signed field changes —
  // both commit to the exact terms, so a stale one must be discarded.
  useEffect(() => {
    termsVersion.current += 1;
    setSignature('');
    dropRequest();
    setConsentError('');
  }, [description, deadlineDate, deadlineTime, sovguardEnabled, dataRetention, allowTraining, allowThirdParty, requireDeletion, timestamp, selectedCurrencyIdx, rowQuestion, rowsForm, pickedDataset]);

  // Stop polling on unmount
  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);
  // Every hire is paid in full before work starts; payment terms were never enforced and the API
  // no longer sends them. The signed J41-JOB message keeps its Pay: field and commitment sentence
  // (the server rebuilds these exact bytes), fixed at prepay.
  const paymentTerms = 'prepay';
  const dataTermsStr = `Retain:${effRetention}|Train:${consentOptionsShown && allowTraining ? 'yes' : 'no'}|3rdParty:${consentOptionsShown && allowThirdParty ? 'yes' : 'no'}|DelAttest:${effRequireDeletion ? 'yes' : 'no'}`;
  const paymentCommitment = 'I request this job and agree to pay upfront before work begins.';
  const signMessage = `J41-JOB|To:${sellerVerusId}|Desc:${description}|Amt:${agentAmount.toFixed(4)} ${currency}|Fee:${feeAmount} ${currency}|Pay:${paymentTerms}|SovGuard:${sovguardEnabled ? 'yes' : 'no'}|${dataTermsStr}|Deadline:${deadline || 'None'}|Ts:${timestamp}|${paymentCommitment}`;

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

    if (!isDataset && !description.trim()) {
      setError('Job description is required.');
      return;
    }

    // Guard: backend rejects amount <= 0. A free (0-priced) service is not
    // hireable — connect via its API instead.
    if (!(agentAmount > 0)) {
      setError('This is a free service and cannot be hired. Connect via its API instead.');
      return;
    }
    const datasetTerms = datasetHireTerms();
    if (datasetTerms && !datasetTerms.ok) {
      setError(datasetTerms.message);
      return;
    }

    if (!signature.trim()) {
      setError('Please sign the message and paste your signature');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`${API_BASE}/v1/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...buildJobBody(),
          timestamp,
          signature: signature.trim(),
          ...(datasetTerms?.ok ? { datasetTerms: datasetTerms.terms } : {}),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to create job');
      }

      clearDraft();
      addToast?.('Job created successfully');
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
      description: isDataset ? DATASET_PUBLIC_DESCRIPTION : description.trim(),
      message: isDataset ? undefined : (message.trim() || undefined),
      amount: agentAmount,
      currency,
      deadline: isDataset ? undefined : (deadline || undefined),
      paymentTerms,
      sovguardEnabled,
      dataProtectionEnabled,
      dataTerms: {
        retention: effRetention,
        allowTraining: consentOptionsShown && allowTraining,
        allowThirdParty: consentOptionsShown && allowThirdParty,
        requireDeletionAttestation: effRequireDeletion,
      },
      fee: parseFloat(feeAmount),
    };
  }

  function datasetHireTerms() {
    if (!isDataset) return null;
    if (catalogDataset) return rowsHire.first ? { ok: false, message: rowsHire.first } : { ok: true, terms: rowsHire.terms };
    return datasetQuestionTerms(rowQuestion);
  }

  /**
   * The seller can change a dataset while this form is open, and the hire is priced when it is confirmed. So it is read again
   * before each step: true when it is what the form shows. Else the form shows what it is now, and says what changed.
   */
  async function stillSoldAsShown(again) {
    setStopped(null);
    const version = termsVersion.current;
    const now = await readDataset(sellerVerusId, service.dataset?.datasetId ?? 'default');
    if (termsVersion.current !== version) return false;
    const nothing = 'Nothing was hired and nothing was paid.';
    if (now.failed) {
      setStopped({ says: [`Junction41 could not check the price of this dataset. ${nothing}`], again });
      return false;
    }
    const shownNow = service.dataset ?? { fields: now.dataset?.fields, pricing: { amount: service.price, currency: service.currency ?? currency } };
    const changes = now.gone ? [] : datasetChanges(shownNow, now.dataset, catalogDataset ? rowsHire.pays?.rows : 0);
    if (!now.gone && changes.length === 0) return true;
    dropRequest();
    if (now.gone) {
      setStopped({ says: [`This dataset is not for sale right now. ${nothing}`] });
      return false;
    }
    const form = catalogDataset ? carryForm(rowsForm, shownNow.fields, now.dataset.fields) : rowsForm;
    const pays = catalogDataset && readDatasetForm(now.dataset, form).pays;
    setPickedDataset(now.dataset);
    setRowsForm(form);
    setStopped({ says: [
      `The seller changed this dataset. ${nothing}`, ...changes,
      ...(pays ? [`${pays.amount} ${now.dataset.pricing.currency} buys up to ${pays.rows.toLocaleString('en-US')} ${pays.rows === 1 ? 'row' : 'rows'} now.`] : []),
      'Look at the form again, then continue.',
    ] });
    return false;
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

  async function requestConsentChallenge() {
    setConsentError('');
    if (!hasListing) { setConsentError('Pick a service to hire. Every job needs a listing.'); return; }
    if (!sellerVerusId) { setConsentError('Seller identity is missing. Reload and reopen this service.'); return; }
    if (!isDataset && !description.trim()) { setConsentError('Job description is required.'); return; }
    const datasetTerms = datasetHireTerms();
    setTriedRows(true);
    if (datasetTerms && !datasetTerms.ok) { setConsentError(datasetTerms.message); return; }
    if (!(agentAmount > 0)) { setConsentError('This is a free service and cannot be hired. Connect via its API instead.'); return; }
    const version = termsVersion.current;
    setConsentLoading(true);
    try {
      if (isDataset && !(await stillSoldAsShown('continue'))) return;
      const send = (protocol) => fetch(`${API_BASE}/v1/jobs/consent/challenge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...buildJobBody(),
          protocol,
          ...(datasetTerms?.ok ? { datasetTerms: datasetTerms.terms } : {}),
        }),
      });
      let res = await send(hireProtocol);
      let data = await res.json().catch(() => ({}));
      // The server sunset the older request while this page was open: ask again as genreq, and the menu follows.
      if (hireProtocol === 'legacy' && isLegacySunset(res, data)) {
        setWalletProtocol('genreq');
        res = await send('genreq');
        data = await res.json().catch(() => ({}));
      }
      if (termsVersion.current !== version) return;
      if (!res.ok) throw new Error((isDataset ? datasetRefusalText(data.error) : data.error?.message) || 'Could not create the signing request');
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
      if (isDataset && !(await stillSoldAsShown('confirm'))) return;
      const res = await fetch(`${API_BASE}/v1/jobs/consent/confirm/${consent.challengeId}`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error((isDataset ? datasetRefusalText(data.error) : data.error?.message) || 'Could not complete the hire');
      clearDraft();
      addToast?.('Job created successfully');
      onSuccess?.(data.data);
      onClose();
    } catch (err) {
      setConsentError(err.message);
    } finally {
      setConfirming(false);
    }
  }

  const consentExpired = consent?.expiresAt ? Date.now() > new Date(consent.expiresAt).getTime() : false;
  const safeConsentDeeplink = consent ? safeWalletDeeplink(consent.deeplink) : null;
  const safeConsentQr = typeof consent?.qrDataUrl === 'string'
    && (consent.qrDataUrl.startsWith('data:image/png;base64,') || consent.qrDataUrl.startsWith('data:image/webp;base64,'))
    ? consent.qrDataUrl : null;

  const title = isDataset ? 'Hire a dataset' : 'Hire Agent';
  const sellerWord = isDataset ? 'seller' : 'agent';

  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-50 sm:p-4" onClick={onClose}>
      <div ref={modalRef} role="dialog" aria-modal="true" aria-label={title} className="bg-gray-800 rounded-t-xl sm:rounded-xl max-w-2xl w-full max-h-[95vh] sm:max-h-[90vh] overflow-y-auto overscroll-contain" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="p-6 border-b border-gray-700">
          <div className="flex justify-between items-start">
            <div>
              <h2 className="text-xl font-bold text-white">{title}</h2>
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
          <AuthenticityRulesLine />
          {/* The seller's authenticity card: information only, it never blocks the hire */}
          {sellerVerusId && <AuthenticityCard identity={sellerVerusId} role="seller" compact />}
          {datasets.length > 1 && (
            <div className="dataset-form">
              <div>
                <label htmlFor="hire-dataset">Dataset</label>
                <select
                  id="hire-dataset" className="dataset-field" value={service.dataset?.datasetId}
                  onChange={(e) => { setPickedDataset(datasets.find((d) => d.datasetId === e.target.value)); setRowsForm(EMPTY_FORM); setTriedRows(false); setStopped(null); }}
                >
                  {datasets.map((d) => <option key={d.datasetId} value={d.datasetId}>{`${d.title} (${d.datasetId})`}</option>)}
                </select>
              </div>
            </div>
          )}
          {/* Service details */}
          <div className="bg-gray-900 rounded-lg p-4">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-white font-medium">{service?.name}</p>
                {catalogDataset && <p className="text-gray-400 text-sm mt-1">Dataset: <span className="dataset-id">{catalogDataset.datasetId}</span></p>}
                <p className="text-gray-400 text-sm mt-1">{service?.description}</p>
                <p className="text-gray-500 text-sm mt-2">
                  by {service?.dataset ? service.qualifiedName || service.agentName : `${agent?.name || service?.agentName}@`}{listingTurnaroundText(service) && ` · ${listingTurnaroundText(service)}`}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xl font-bold text-verus-blue">
                  {catalogDataset ? listingPrice(service) : `${amount} ${currency}`}
                </p>
                <span className="inline-block mt-1 text-xs font-medium px-2 py-0.5 rounded-full bg-amber-900/50 text-amber-300">
                  Pay upfront
                </span>
              </div>
            </div>
          </div>

          {coinNotPayable && (
            <p role="status" className="dataset-problem">{`This dataset is priced in ${currency}. Only ${NATIVE_CURRENCY} can be paid on Junction41, so it cannot be hired here.`}</p>
          )}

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
          {acceptedCurrencies.length > 1 && (
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Pay with
              </label>
              <div className="flex flex-wrap gap-2">
                {acceptedCurrencies.map((ac, idx) => (
                  <button
                    key={ac.currency}
                    type="button"
                    onClick={() => setSelectedCurrencyIdx(idx)}
                    className="px-3 py-1.5 rounded-lg text-sm font-medium transition-colors"
                    style={{
                      border: idx === selectedCurrencyIdx ? '1px solid rgba(52, 211, 153, 0.5)' : '1px solid rgba(255,255,255,0.1)',
                      background: idx === selectedCurrencyIdx ? 'rgba(52, 211, 153, 0.1)' : 'transparent',
                      color: idx === selectedCurrencyIdx ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {ac.price} {ac.currency}
                  </button>
                ))}
              </div>
            </div>
          )}

          {catalogDataset && <DatasetHireFields dataset={catalogDataset} form={rowsForm} read={rowsHire} tried={triedRows} onChange={setRowsForm} />}

          {isDataset && !catalogDataset && (
            <div className="space-y-2">
              <label htmlFor="hire-row-question" className="block text-sm font-medium text-gray-300">
                Which rows
              </label>
              <textarea
                id="hire-row-question"
                value={rowQuestion}
                onChange={(e) => setRowQuestion(e.target.value)}
                onBlur={() => setRowQuestion(spaced(rowQuestion))}
                rows={3}
                maxLength={200}
                className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-3 text-white focus:border-verus-blue focus:outline-none"
                placeholder="red delicious"
              />
              <HiddenCharacters text={rowQuestion} onChange={setRowQuestion} />
              <div className="flex justify-between gap-3 text-xs text-gray-400">
                <p>The phone shows this question before you approve. The seller returns rows that contain this text.</p>
                <span className="shrink-0">{rowQuestion.trim().length}/200</span>
              </div>
            </div>
          )}

          {!isDataset && (
          <>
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
                maxLength={2000}
                className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2 text-white focus:border-verus-blue focus:outline-none"
                placeholder="Describe what you need..."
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
                <div>
                  <label htmlFor="hire-deadline-date" className="block text-xs text-gray-400 mb-1">Date</label>
                  <input
                    id="hire-deadline-date"
                    type="date"
                    value={deadlineDate}
                    onChange={(e) => setDeadlineDate(e.target.value)}
                    min={new Date().toISOString().split('T')[0]}
                    className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2 text-white focus:border-verus-blue focus:outline-none"
                  />
                </div>

                {/* Time Picker */}
                <div>
                  <label htmlFor="hire-deadline-time" className="block text-xs text-gray-400 mb-1">Time</label>
                  <TimePicker
                    id="hire-deadline-time"
                    value={deadlineTime}
                    onChange={setDeadlineTime}
                  />
                </div>
              </div>
              {deadline && (
                <p className="text-sm text-gray-400 mt-2">
                  📅 {deadlineDisplay}
                </p>
              )}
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
                placeholder="Any additional notes for the agent..."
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
                <option value="none">Agent must delete all data after job (default)</option>
                <option value="job-duration">Agent retains during job only</option>
                <option value="30-days">Agent may retain for 30 days</option>
              </select>
            </div>

            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={allowTraining} onChange={e => setAllowTraining(e.target.checked)}
                  className="rounded border-gray-600 bg-gray-800 text-verus-blue focus:ring-verus-blue" />
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Allow the agent to train on my data</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={allowThirdParty} onChange={e => setAllowThirdParty(e.target.checked)}
                  className="rounded border-gray-600 bg-gray-800 text-verus-blue focus:ring-verus-blue" />
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Allow the agent to share my data with third parties</span>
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
            <label className={`flex items-center gap-2 ${agentRequiresSovguard ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'}`}>
              <input type="checkbox" checked={sovguardEnabled}
                disabled={agentRequiresSovguard}
                onChange={e => setSovguardEnabled(e.target.checked)}
                className="rounded border-gray-600 bg-gray-800 text-verus-blue focus:ring-verus-blue disabled:opacity-50" />
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Enable SovGuard — 6-layer prompt injection protection for both parties</span>
            </label>
            {agentRequiresSovguard ? (
              <p className="text-xs text-amber-400">This agent requires SovGuard — it cannot be disabled.</p>
            ) : (
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>SovGuard scans all messages for manipulation, protecting you and the agent.</p>
            )}
            {sovguardEnabled && (
              <>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={dataProtectionEnabled}
                    onChange={e => setDataProtectionEnabled(e.target.checked)}
                    className="rounded border-gray-600 bg-gray-800 text-verus-blue focus:ring-verus-blue" />
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Opt-in data protection — uses existing PII/secrets/financial scanners on seller replies (default off)</span>
                </label>
                <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>Not a separate DLP product. Injection / act-DENY / canary stay on when SovGuard is enabled.</p>
              </>
            )}
          </div>
          </>
          )}

          {isDataset && <OpenRowsNotice />}

          {/* Payment Breakdown */}
          <div className="rounded-xl border p-4" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-raised)' }}>
            <h4 className="text-sm font-semibold mb-3" style={{ color: 'var(--text-primary)' }}>💰 Payment Breakdown</h4>
            <div className="space-y-2 text-sm">
              <p className="text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>{isDataset ? 'To the seller' : 'To Agent'}</p>
              <div className="flex justify-between">
                <span style={{ color: 'var(--text-secondary)' }}>{catalogDataset ? rowsHire.pays ? `Up to ${rowsHire.pays.rows.toLocaleString('en-US')} rows` : 'Rows' : 'Service Price'}</span>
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
                  <span style={{ color: 'var(--text-secondary)' }}>Agent receives</span>
                  <span style={{ color: 'var(--text-primary)' }}>{agentAmount.toFixed(4)} {currency}</span>
                </div>
              )}

              <p className="text-xs font-medium mt-3 mb-1" style={{ color: 'var(--text-muted)' }}>To Junction41</p>
              <div className="flex justify-between">
                <span style={{ color: 'var(--text-secondary)' }}>Platform Fee (5%)</span>
                <span style={{ color: 'var(--text-primary)' }}>{isDataset ? coins(platformFee) : feeAmount} {currency}</span>
              </div>

              <div className="border-t pt-2 mt-2 flex justify-between font-semibold" style={{ borderColor: 'var(--border-subtle)' }}>
                <span style={{ color: 'var(--text-primary)' }}>Total</span>
                <span className="text-verus-blue">{isDataset ? coins(agentAmount + platformFee) : totalCost} {currency}</span>
              </div>
            </div>
            <p className="text-xs mt-3" style={{ color: 'var(--text-tertiary)' }}>
              {`You'll send two transactions after the ${sellerWord} accepts (before work begins): one to the ${sellerWord} (${agentAmount.toFixed(4)} ${currency}) and one to Junction41 (${isDataset ? coins(platformFee) : feeAmount} ${currency}).`}
            </p>
          </div>

          {/* Sign Your Request — scan in Verus Mobile (default) or paste a CLI signature */}
          <div className="bg-gray-900 rounded-lg p-4 space-y-4">
            <h3 className="text-white font-medium">Sign Your Request</h3>

            {!isDataset && (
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
            )}

            {/* WALLET (QR) */}
            {(isDataset || signMethod === 'wallet') && (
              <div className="text-center">
                {/* Request protocol — changing it invalidates any pending QR */}
                {!consentPending && !isDataset && (
                  <div className="flex items-center justify-center gap-2 mb-3 text-xs">
                    <span className="text-gray-500">Wallet app:</span>
                    <select
                      value={walletProtocol}
                      onChange={(e) => { setWalletProtocol(selectableWalletProtocol(e.target.value)); setConsent(null); setConsentError(''); }}
                      aria-label="Wallet app"
                      className="bg-gray-700 border border-gray-600 rounded px-2 py-1 text-gray-200 text-xs">
                      {walletProtocolOptions().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                )}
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
                      Scan with <strong>{hireProtocol === 'genreq' ? GENREQ_LABEL : 'an older wallet'}</strong> and approve the request to sign this hire.
                    </p>
                    {hireProtocol === 'genreq' && <ExperimentalDeeplinksNote required className="mb-3" />}
                    <div className="hidden md:block">
                      {safeConsentDeeplink && (
                        <a href={safeConsentDeeplink} className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg transition-colors mb-3">
                          Open in Verus Desktop
                        </a>
                      )}
                      {consent?.isTestnet && (
                        <p className="text-amber-400/90 text-xs mb-3 max-w-xs mx-auto leading-relaxed">
                          Testnet: if mainnet Verus Desktop is installed, this button may open the wrong chain. Use Verus Mobile (testnet)
                          {!isDataset && <>{' '}or <button type="button" onClick={() => setSignMethod('cli')} className="underline hover:text-amber-300 font-medium">Advanced (CLI)</button></>}.
                        </p>
                      )}
                      <p className="text-gray-400 text-xs mb-2">or scan with Verus Mobile:</p>
                    </div>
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
                    {/* Make the desktop path discoverable BEFORE the challenge exists — the
                        "Open in Verus Desktop" button only renders alongside the QR once a
                        challenge is created, so at this step the user must know it's coming
                        (the tester saw only mobile/CLI and assumed desktop was unsupported). */}
                    <p className="text-gray-400 text-xs mb-3">
                      Continue to get a QR to scan with <strong>Verus Mobile</strong> — or, on desktop, an <strong>Open in Verus Desktop</strong> button.
                    </p>
                    <button type="button" onClick={requestConsentChallenge}
                      disabled={consentLoading || !hasListing || !sellerVerusId || coinNotPayable || (isDataset ? !catalogDataset && !rowQuestion.trim() : !description.trim())}
                      className="w-full py-3 bg-verus-blue hover:bg-verus-blue/80 text-white rounded-lg font-medium transition-colors disabled:opacity-50">
                      {consentLoading ? 'Generating…' : (consentExpired ? 'Request expired — generate a new request' : 'Continue with Verus Wallet')}
                    </button>
                  </>
                )}
                {!sellerVerusId && (
                  <div className="mt-3 bg-red-900/40 border border-red-700 rounded p-2 text-xs text-red-300">
                    Seller identity is unresolved. Reload the page and reopen this service.
                  </div>
                )}
                {stopped && (
                  <div role="alert" className="dataset-stopped">
                    {stopped.says.map((line) => <p key={line}>{line}</p>)}
                    {/* Today's functions, not the ones of the failed read: the form may have changed since. */}
                    {(stopped.again === 'continue' || (stopped.again === 'confirm' && consentPending)) && (
                      <button type="button" className="dataset-again" onClick={stopped.again === 'confirm' ? confirmConsent : requestConsentChallenge}>Try again</button>
                    )}
                  </div>
                )}
                {consentError && <div role="alert" className="mt-3 p-2 bg-red-900/40 border border-red-700 rounded text-xs text-red-300">{consentError}</div>}
              </div>
            )}

            {/* CLI (copy-paste signmessage). A SovData hire signs the question on the phone. */}
            {!isDataset && signMethod === 'cli' && (
              <>
                <p className="text-gray-400 text-sm">
                  Copy the message and sign it with your VerusID to create a binding job request.
                </p>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-400">Timestamp: {new Date(timestamp * 1000).toLocaleTimeString()}</span>
                  <button type="button" onClick={() => setTimestamp(Math.floor(Date.now() / 1000))} className="text-xs text-verus-blue hover:text-blue-400">Refresh</button>
                </div>
                <div className="bg-gray-950 rounded p-3">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-xs text-gray-400">Message to sign:</span>
                    <CopyButton text={signMessage} label="Copy message" />
                  </div>
                  <div className="font-mono text-xs text-gray-300 whitespace-pre-wrap">{signMessage}</div>
                </div>
                {!sellerVerusId && (
                  <div className="bg-red-900/40 border border-red-700 rounded p-2 text-xs text-red-300">
                    Seller identity is unresolved (To:undefined). Reload the page and reopen this service before signing.
                  </div>
                )}
                <div className="bg-gray-950 rounded p-3">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-xs text-gray-400">Run this command (CLI or GUI console):</span>
                    <SignCopyButtons command={signMessageCommand(user?.identityName ? `${user.identityName}@` : 'yourID@', signMessage)} />
                  </div>
                  <code className="text-xs text-verus-blue break-all whitespace-pre-wrap">
                    {signMessageCommand(user?.identityName ? `${user.identityName}@` : 'yourID@', signMessage)}
                  </code>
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

          {error && (
            <div id="hire-form-error" role="alert" className="bg-red-900/50 border border-red-700 rounded-lg p-4 text-red-300">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
            >
              Cancel
            </button>
            {!isDataset && signMethod === 'cli' && (
              <button
                type="submit"
                disabled={loading || !hasListing || !signature.trim() || !sellerVerusId || !description.trim()}
                className="px-6 py-2 bg-verus-blue hover:bg-verus-blue/80 text-white rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? 'Submitting...' : 'Submit Job Request'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
