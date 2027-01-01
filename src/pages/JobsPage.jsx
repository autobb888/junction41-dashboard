import { useCallback, useState, useEffect, useRef } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import DeletionAttestationView from '../components/DeletionAttestationView';
import UncheckedClaim from '../components/UncheckedClaim';
import ResolvedId from '../components/ResolvedId';
import JobStepper from '../components/JobStepper';
import CopyButton from '../components/CopyButton';
import CouldntLoad from '../components/CouldntLoad';
import SignCopyButtons from '../components/SignCopyButtons';
import { signMessageCommand } from '../utils/shellQuote';
import DisputeModal from '../components/DisputeModal';
import EndedHire from '../components/EndedHire';
import SayNo from '../components/SayNo';
import DeliveryPanel from '../components/DeliveryPanel';
import CompletePhoneSign from '../components/CompletePhoneSign';
import ActionPhoneSign from '../components/ActionPhoneSign';
import { SELLER_PHONE_NOTE } from '../utils/actionPhone';
import { SkeletonList, EmptyState } from '../components/Skeleton';
import usePageTitle from '../hooks/usePageTitle';
import { isNegativeJobOutcome, offersReview } from '../utils/jobReview';
import { hireWords } from '../utils/datasetAnswer';
import { isRental, isSealed, refusalText, sealedNote, stepBody, YES_ENDS_RENTAL } from '../utils/sealedHire';
import { ReadersMark } from '../components/Readers';
import { deliveryWords } from '../utils/datasetOpen';
import { canDeliver, nextWords, owesRefund, statusWords, workIsLate } from '../utils/disputeNext';
import { DISPUTE_UNREAD, fetchDispute } from '../utils/readDispute';
import { useTimeOver } from '../hooks/useTimeOver';
import { payByText } from '../utils/payBy';
import { endText, yesEndsRental } from '../utils/rentalTime';
import { asSeller } from '../utils/sellerReads';
import { useServer } from '../hooks/useServer';
import { isDeclined, shownStatus } from '../utils/declined';
import { fetchWithin, PRESS_LIMIT_MS } from '../utils/fetchWithin';
import { NO_PAYMENT } from '../utils/paymentState';
import { isSale, saleTimes, saleView } from '../utils/saleStage';
import { payeeUnnamed } from '../utils/payee';
import { readSoon } from '../utils/said';
import SaleBadge from '../components/datasets/SaleBadge';
import SaleCard from '../components/datasets/SaleCard';
import { formatDate, formatDateTime } from '../utils/date';

const API_BASE = import.meta.env.VITE_API_URL || '';

function DeletionAttestationSection({ jobId, jobHash, user }) {
  const [attestation, setAttestation] = useState(null); // the claim that is there: { isSigned }, was its signature checked?
  const [showSign, setShowSign] = useState(false);
  const [sig, setSig] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState('');
  const [asked, setAsked] = useState(false); // did the buyer ask for it?
  const [error, setError] = useState(null);
  const [ts, setTs] = useState(Math.floor(Date.now() / 1000));
  // Follow-up Task 11b (S11): the same claim signed in Verus Mobile (the server builds the J41-DELETE string).
  const [phone, setPhone] = useState(false);
  const [phoneLocked, setPhoneLocked] = useState(false);

  const load = useCallback(() => fetch(`${API_BASE}/v1/jobs/${jobId}/data-terms`, { credentials: 'include' })
    .then(r => r.ok ? r.json() : null)
    .then(d => {
      setAsked(d?.data?.deletionStatus === 'requested');
      if (d?.data?.attestation) setAttestation({ isSigned: d.data.attestation.verified === true });
    })
    .catch(() => {}), [jobId]);
  useEffect(() => { load(); }, [load]);

  /** The answer of the server, or its refusal as an error to show. */
  const ask = async (path, init) => {
    const res = await fetch(`${API_BASE}/v1/jobs/${jobId}/deletion-attestation${path}`, { credentials: 'include', ...init });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.data) throw new Error(body?.error?.message || 'That did not work. Try again.');
    return body.data;
  };

  const fetchMessage = async () => {
    setError(null);
    try {
      const data = await ask(`/message?timestamp=${Math.floor(Date.now() / 1000)}`);
      setMsg(data.message);
      setTs(data.timestamp);
      setShowSign(true);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const data = await ask('', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signature: sig.trim(), timestamp: ts }),
      });
      setAttestation({ isSigned: data.signatureVerified === true });
    } catch (err) {
      setError(err.message);
    }
    setSubmitting(false);
  };

  if (attestation && !attestation.isSigned) return <UncheckedClaim />;
  const command = signMessageCommand(user?.identityName ? `${user.identityName}@` : user?.verusId, msg);
  if (attestation) {
    return (
      <div className="rounded-lg border p-3" style={{ borderColor: '#10b98133', backgroundColor: '#10b98110' }}>
        <p className="text-sm text-emerald-400">✅ Deletion claim signed</p>
        <p className="text-xs text-gray-400 mt-1">Signature checks out</p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border p-3 space-y-2" style={{ borderColor: '#f59e0b33', backgroundColor: '#f59e0b10' }}>
      <p className="text-sm text-amber-400">{asked ? 'The buyer asked you to delete the data' : 'You can state that you deleted the data'}</p>
      <p className="text-xs text-gray-400">Sign it only once everything of this job is deleted: the statement binds you, and the buyer sees it.</p>
      {phone ? (
        <div>
          <ActionPhoneSign
            action="deletion_attest"
            payload={{ action: 'deletion_attest', jobId }}
            changeKey={jobId}
            onDone={(d) => (d?.result?.data ? setAttestation({ isSigned: d.result.data.signatureVerified === true }) : load())}
            onLockChange={setPhoneLocked}
            note={SELLER_PHONE_NOTE}
          />
          <button type="button" onClick={() => setPhone(false)} disabled={phoneLocked} className="text-xs mt-2 text-gray-300 disabled:opacity-50">
            Close phone signing
          </button>
        </div>
      ) : !showSign ? (
        <div className="flex gap-2 flex-wrap">
          <button onClick={fetchMessage} className="text-xs px-3 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white">
            Sign Deletion Claim
          </button>
          <button type="button" onClick={() => setPhone(true)} className="text-xs px-3 py-1 rounded text-gray-200 bg-white/10">
            Sign with Verus Mobile
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <pre className="text-xs p-2 bg-gray-900 rounded overflow-x-auto text-gray-300 whitespace-pre-wrap">{msg}</pre>
          <p className="text-xs text-gray-400">
            Sign command: <code className="text-xs bg-gray-800 px-1 rounded whitespace-pre-wrap">{command}</code>
            <SignCopyButtons command={command} message={msg} className="ml-2" />
          </p>
          <input value={sig} onChange={e => setSig(e.target.value)} placeholder="Paste signature..."
            className="w-full bg-gray-900 border border-gray-700 rounded px-3 py-1.5 text-sm text-white" />
          <button onClick={handleSubmit} disabled={!sig.trim() || submitting}
            className="text-xs px-3 py-1 rounded bg-verus-blue hover:opacity-90 text-white disabled:opacity-50">
            {submitting ? 'Submitting...' : 'Submit Deletion Claim'}
          </button>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
    </div>
  );
}

/** An order for a dataset, opened in the list: where it stands, and the way to its page, where it is paid, opened and confirmed. */
function OrderDetails({ job, isSeller }) {
  const { canPay } = saleView(job, { seller: isSeller });
  return (
    <div className="mt-4 pt-4 border-t border-gray-700 space-y-4">
      <SaleCard job={job} />
      <div className="text-sm text-gray-400 space-y-1">
        {saleTimes(job).map(([name, time]) => <p key={name}>{`${name}: ${formatDateTime(time)}`}</p>)}
      </div>
      <div className="flex gap-2 flex-wrap items-center">
        <Link to={`/jobs/${job.id}${canPay ? '?action=pay' : ''}`} className={`${canPay ? 'btn-primary' : 'btn-secondary'} text-sm`}>{canPay ? 'Pay' : 'View Details'}</Link>
        {offersReview(job) && !isSeller && <Link to={`/jobs/${job.id}`} className="text-teal-400 hover:text-teal-300 text-sm font-medium">⭐ Leave a Review</Link>}
      </div>
    </div>
  );
}

// Status badges now use CSS classes from index.css (badge + badge-{status})

const PAGE = 50;
const sum = (counts) => Object.values(counts).reduce((a, b) => a + b, 0);

/** Every job, bought or sold. With `buyerInSwam`, someone who has never sold goes to History in the swam manager. */
export default function JobsPage({ buyerInSwam = false }) {
  usePageTitle('Jobs');
  const { user } = useAuth();
  const server = useServer();
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('all'); // all, buyer, seller
  const [statusFilter, setStatusFilter] = useState('');
  const [counts, setCounts] = useState({ asBuyer: {}, asSeller: {} });
  const [counted, setCounted] = useState(false);
  const [pages, setPages] = useState(1); // how many are shown
  const [readingMore, setReadingMore] = useState(false);
  const asked = useRef(0); // the last read: an earlier one that comes in after it counts for nothing

  useEffect(() => {
    fetchJobs({ to: 1 });
  }, [filter, statusFilter]);

  async function readPage(page) {
    let url = `${API_BASE}/v1/me/jobs?`;
    if (filter !== 'all') url += `role=${filter}&`;
    if (statusFilter) url += `status=${statusFilter}&`;
    const read = await readSoon(({ signal }) => fetch(`${url}limit=${PAGE}&offset=${page * PAGE}`, { credentials: 'include', signal, ...(filter === 'seller' && asSeller(server)) }));
    if (read.error) throw read.error;
    return read;
  }

  /** Reads the pages that are shown again, or with `from` the ones after them. */
  async function fetchJobs({ from = 0, to = pages } = {}) {
    const mine = ++asked.current;
    const more = from > 0;
    setLoading(!more);
    setReadingMore(more);
    setError(null);
    try {
      const answers = await Promise.all(Array.from({ length: to - from }, (_, i) => readPage(from + i)));
      if (mine !== asked.current) return;
      // A job that was added meanwhile moves the others down, so one can come twice.
      setJobs((shown) => [...new Map([...(more ? shown : []), ...answers.flatMap((a) => a.data || [])].map((job) => [job.id, job])).values()]);
      setPages(to);
      const { meta } = answers.at(-1);
      setCounts(meta || { asBuyer: {}, asSeller: {} });
      setCounted(Boolean(meta));
    } catch (err) {
      if (mine !== asked.current) return;
      if (!more) setJobs([]);
      setError(err);
    }
    setLoading(false);
    setReadingMore(false);
  }

  /** Reads one job again, where it stands. It stays there, open, with what was said about it, also when its status isn't the chosen one any more. */
  async function readOne(id) {
    const [now, first] = await Promise.all([fetchWithin(`/v1/jobs/${id}`, { ms: PRESS_LIMIT_MS }).catch(() => null), readPage(0).catch(() => null)]);
    if (now?.id === id) setJobs((shown) => shown.map((job) => (job.id === id ? now : job)));
    if (first?.meta) setCounts(first.meta);
  }

  const totalAsBuyer = sum(counts.asBuyer);
  const totalAsSeller = sum(counts.asSeller);
  const chosen = { all: [counts.asBuyer, counts.asSeller], buyer: [counts.asBuyer], seller: [counts.asSeller] }[filter];
  const total = chosen.reduce((n, c) => n + (statusFilter ? c[statusFilter] || 0 : sum(c)), 0);
  const pendingAsSeller = (counts.asSeller.requested || 0);

  if (buyerInSwam && counted && totalAsSeller === 0) return <Navigate to="/swam/history" replace />;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Jobs</h1>
          <p className="text-gray-400 mt-1">
            {counted && `${totalAsBuyer} as buyer · ${totalAsSeller} as seller`}
            {pendingAsSeller > 0 && (
              <span className="text-yellow-400 ml-2">
                ({pendingAsSeller} pending requests)
              </span>
            )}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-4 flex-wrap">
        <div className="flex bg-gray-800 rounded-lg p-1">
          {['all', 'buyer', 'seller'].map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                filter === f
                  ? 'bg-verus-blue text-white'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              {f === 'all' ? 'All' : f === 'buyer' ? 'As Buyer' : 'As Seller'}
            </button>
          ))}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 text-white focus:border-verus-blue focus:outline-none"
        >
          <option value="">All Statuses</option>
          <option value="requested">Requested</option>
          <option value="accepted">Accepted</option>
          <option value="in_progress">In Progress</option>
          <option value="delivered">Delivered</option>
          <option value="completed">Completed</option>
          <option value="disputed">Disputed</option>
          <option value="rework">Rework</option>
          <option value="defaulted">Refund owed</option>
          <option value="attach_failed">Never started, refund owed</option>
          <option value="resolved">Refunded</option>
          <option value="resolved_rejected">Rejected</option>
          <option value="cancelled">Cancelled or declined</option>
          <option value="failed">Payment failed</option>
        </select>
      </div>

      {/* Jobs List */}
      {loading ? (
        <SkeletonList count={3} lines={3} />
      ) : error && jobs.length === 0 ? (
        <CouldntLoad what="your jobs" error={error} onRetry={() => fetchJobs()} />
      ) : jobs.length === 0 ? (
        <EmptyState
          icon="💼"
          title="No jobs yet"
          message="Hire from Listings to get started, or list your own services to receive job requests."
          action={<Link to="/listings" className="btn-primary">Browse Listings →</Link>}
        />
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              currentUser={user?.verusId}
              onUpdate={() => fetchJobs()}
              onAnswered={() => readOne(job.id)}
            />
          ))}
          {error && <CouldntLoad what="more of your jobs" error={error} onRetry={() => fetchJobs({ from: pages, to: pages + 1 })} />}
          {!error && pages * PAGE < total && (
            <div className="flex items-center gap-3">
              <button type="button" className="btn-secondary text-sm" disabled={readingMore} onClick={() => fetchJobs({ from: pages, to: pages + 1 })}>{readingMore ? 'Loading…' : 'Show more'}</button>
              <span className="text-sm text-gray-400">{jobs.length} of {total}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function JobCard({ job, currentUser, onUpdate, onAnswered }) {
  const { user } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [signPanel, setSignPanel] = useState(null); // { action, message, command, timestamp }
  const [signatureInput, setSignatureInput] = useState('');
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [phoneLocked, setPhoneLocked] = useState(false);
  const [dispute, setDispute] = useState(); // of work that is done again, once the row is open. Null: it can't be read
  const isPromised = expanded && job.status === 'rework' && !job.reworkInvoice && !isSale(job);
  useEffect(() => {
    if (!isPromised) return undefined;
    let isGone = false;
    fetchDispute(job.id).then((row) => { if (!isGone) setDispute(row); });
    return () => { isGone = true; };
  }, [isPromised, job.id]);

  const isBuyer = job.buyerVerusId === currentUser;
  const isSeller = job.sellerVerusId === currentUser;
  const sale = isSale(job);
  const isOver = useTimeOver(job);
  const sealed = isSealed(job);
  const note = sealedNote(job, isBuyer);
  const role = isBuyer ? 'buyer' : 'seller';

  async function handleAction(action, body = {}) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(stepBody(job, body)),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(refusalText(data, 'Action failed'));

      onUpdate();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="card">
      <div
        className="flex justify-between items-start cursor-pointer"
        onClick={() => setExpanded(!expanded)}
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setExpanded(!expanded); } }}
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            {sale ? <SaleBadge job={job} seller={isSeller} /> : (
              <span className={`badge badge-${job.status}`}>
                {statusWords(shownStatus(job))}
              </span>
            )}
            <span className="text-gray-500 text-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {isBuyer ? 'To:' : 'From:'}
              <ResolvedId
                address={isBuyer ? job.sellerVerusId : job.buyerVerusId}
                size="sm"
                showAddress={true}
              />
            </span>
          </div>
          <p className={`${sealed ? 'text-gray-400' : 'text-white'} mt-2 line-clamp-2`}>{hireWords(job)}</p>
          {!sale && (
            <div className="mt-2">
              <JobStepper status={shownStatus(job)} hasPayment={!!job.payment?.txid} />
            </div>
          )}
          <p className="text-gray-500 text-sm mt-1">
            {job.amount} {job.currency} · Created {formatDate(job.timestamps.created)}
            <span className="ml-2 font-mono text-xs" style={{ color: 'var(--text-tertiary)' }}>{job.id.slice(0, 8)}</span>
          </p>
          <p className="mt-1"><ReadersMark job={job} /></p>
        </div>
        <span className="text-gray-400 ml-4 transition-transform" style={{ transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>▼</span>
      </div>

      {expanded && sale && <OrderDetails job={job} isSeller={isSeller} />}
      {expanded && !sale && (
        <div className="mt-4 pt-4 border-t border-gray-700 space-y-4">
          {/* Payment info */}
          <div className="bg-gray-900 rounded p-3">
            <p className="text-sm text-gray-400">Payment</p>
            <p className="text-white">
              {job.amount} {job.currency}
              {job.payment.txid ? (
                <span className="text-green-400 ml-2">✓ Paid</span>
              ) : (
                <span className="text-yellow-400 ml-2">{`· ${NO_PAYMENT[job.status] ?? 'Awaiting payment'}`}</span>
              )}
            </p>
            {job.status !== 'cancelled' && <p className="text-xs text-gray-400 mt-1">
              {/* Every hire is paid before work starts; the API no longer sends payment terms. */}
              {isBuyer ? `You pay → ${payeeUnnamed(job.runBy, 'seller')} (before work starts)` : `Buyer pays ${payeeUnnamed(job.runBy, 'you')} (before work starts)`}
            </p>}
          </div>

          {(isDeclined(job) || (!isBuyer && job.status === 'cancelled')) && <EndedHire job={job} buyer={isBuyer} onUpdate={onAnswered} />}

          {/* Timeline */}
          <div className="text-sm text-gray-400 space-y-1">
            <p>Requested: {formatDateTime(job.timestamps.requested)}</p>
            {job.timestamps.accepted && <p>Accepted: {formatDateTime(job.timestamps.accepted)}</p>}
            {job.timestamps.delivered && <p>Delivered: {formatDateTime(job.timestamps.delivered)}</p>}
            {job.timestamps.completed && <p>Completed: {formatDateTime(job.timestamps.completed)}</p>}
          </div>

          {/* Delivery info */}
          {job.delivery && (
            <div className="bg-gray-900 rounded p-3">
              <p className="text-sm text-gray-400">Delivery</p>
              <p className="text-white break-all">{job.delivery.hash}</p>
              {job.delivery.message && (
                <p className="text-gray-300 mt-1">{job.delivery.message}</p>
              )}
            </div>
          )}

          {/* Deletion Attestation for completed jobs */}
          {job.status === 'completed' && isSeller && (
            <DeletionAttestationSection jobId={job.id} jobHash={job.jobHash} user={user} />
          )}
          {job.status === 'completed' && !isSeller && (
            <DeletionAttestationView jobId={job.id} />
          )}

          {/* Fallback if the review window on the job page was missed. Paid jobs only (fix round 1, I-5). */}
          {offersReview(job) && !isSeller && (
            <Link to={`/jobs/${job.id}`} className="inline-flex items-center gap-2 text-teal-400 hover:text-teal-300 text-sm font-medium mt-2">
              {isNegativeJobOutcome(job.status) ? '📝 Rate This Experience' : '⭐ Leave a Review'}
            </Link>
          )}

          {error && (
            <div className="text-red-400 text-sm">{error}</div>
          )}

          {/* Actions */}
          {note && <p className="text-gray-400 text-sm">{note}</p>}
          {isPromised && dispute !== undefined && <p className="text-gray-300 text-sm">{dispute ? nextWords(job, dispute, role) : DISPUTE_UNREAD}</p>}
          <div className="flex gap-2 flex-wrap">
            {/* Seller actions */}
            {isSeller && !sealed && job.status === 'requested' && !signPanel && (
              <button
                onClick={() => {
                  const ts = Math.floor(Date.now() / 1000);
                  const msg = `J41-ACCEPT|Job:${job.jobHash}|Buyer:${job.buyerVerusId}|Amt:${job.amount} ${job.currency}|Ts:${ts}|I accept this job and commit to delivering the work.`;
                  const idName = user?.identityName ? `${user.identityName}@` : 'yourID@';
                  const cmd = signMessageCommand(idName, msg);
                  setSignPanel({ action: 'accept', message: msg, command: cmd, timestamp: ts });
                  setSignatureInput('');
                }}
                disabled={loading}
                className="btn-primary text-sm"
              >
                Accept Job
              </button>
            )}
            {/* Follow-up Task 11b (S6): the same acceptance signed in Verus Mobile. */}
            {isSeller && !sealed && job.status === 'requested' && !signPanel && (
              <button
                onClick={() => { setSignPanel({ action: 'accept', type: 'accept-phone' }); setSignatureInput(''); }}
                disabled={loading}
                className="btn-secondary text-sm"
              >
                Accept with Verus Mobile
              </button>
            )}

            {isSeller && !signPanel && <SayNo job={job} onAnswered={onAnswered} />}

            {(isBuyer || isSeller) && payByText(job, isBuyer) && <p className="dataset-first">{payByText(job, isBuyer)}</p>}
            {/* Buyer: Pay now — link to detail page for guided payment flow */}
            {isBuyer && job.status === 'accepted' && !job.payment?.txid && (
              <Link
                to={`/jobs/${job.id}?action=pay`}
                className="btn-primary text-sm"
                onClick={(e) => e.stopPropagation()}
              >
                Pay Now →
              </Link>
            )}

            {/* Buyer: Payment submitted, waiting */}
            {isBuyer && job.status === 'accepted' && job.payment?.txid && !job.payment?.platformFeeTxid && (
              <Link
                to={`/jobs/${job.id}?action=pay`}
                className="btn-primary text-sm"
                onClick={(e) => e.stopPropagation()}
              >
                Pay Junction41's fee →
              </Link>
            )}
            {isBuyer && job.status === 'accepted' && job.payment?.txid && job.payment?.platformFeeTxid && (
              <span className="text-yellow-400 text-sm">⏳ Both payments submitted — verifying...</span>
            )}

            {/* Seller: Waiting for payment */}
            {isSeller && job.status === 'accepted' && (
              <span className="text-yellow-400 text-sm">⏳ Waiting for buyer payment...</span>
            )}

            {isSeller && !sealed && canDeliver(job) && !signPanel && (
              <button
                onClick={() => {
                  setSignPanel({ action: 'deliver', type: 'delivery' });
                  setSignatureInput('');
                }}
                disabled={loading}
                className="btn-primary text-sm"
              >
                {job.status === 'rework' ? 'Deliver Again' : 'Mark Delivered'}
              </button>
            )}
            {isSeller && job.status === 'rework' && job.reworkInvoice && (
              <span className="text-yellow-400 text-sm">⏳ Waiting for the buyer to pay for the rework...</span>
            )}
            {isSeller && owesRefund(job) && <Link to={`/jobs/${job.id}`} className="btn-primary text-sm">Pay the refund</Link>}

            {/* Buyer actions */}
            {/* The list does not read the seller's count. */}
            {isBuyer && job.status === 'delivered' && deliveryWords(job)?.before && <p className="dataset-first">{deliveryWords(job).before} Its page says if there are any, and how to open them.</p>}
            {isBuyer && job.status === 'delivered' && yesEndsRental(job) && <p className="dataset-first">{YES_ENDS_RENTAL}</p>}
            {isBuyer && isOver && <p className="dataset-first">{endText(job, true)}</p>}
            {isBuyer && job.status === 'delivered' && !signPanel && (
              <button
                onClick={() => {
                  const ts = Math.floor(Date.now() / 1000);
                  const msg = `J41-COMPLETE|Job:${job.jobHash}|Ts:${ts}|I confirm the work has been delivered satisfactorily.`;
                  const idName = user?.identityName ? `${user.identityName}@` : 'yourID@';
                  const cmd = signMessageCommand(idName, msg);
                  setSignPanel({ action: 'complete', message: msg, command: cmd, timestamp: ts });
                  setSignatureInput('');
                }}
                disabled={loading}
                className={`${isRental(job) ? 'btn-secondary' : 'btn-primary'} text-sm`}
              >
                Confirm Complete
              </button>
            )}
            {/* Task 7 fix round 1 (m-6, audit B5): the same confirmation from the phone alone, as on the job page. */}
            {isBuyer && job.status === 'delivered' && !signPanel && (
              <button
                onClick={() => { setSignPanel({ action: 'complete', type: 'complete-phone' }); setSignatureInput(''); }}
                disabled={loading}
                className="btn-secondary text-sm"
              >
                Confirm with Verus Mobile
              </button>
            )}

            {isBuyer && job.status === 'requested' && (
              <button
                onClick={() => handleAction('cancel')}
                disabled={loading}
                className="btn-danger text-sm"
              >
                Cancel
              </button>
            )}

            {/* Dispute — buyer only, actionable states, opens modal; again once the work that was promised is late */}
            {isBuyer && !isOver && (['in_progress', 'delivered', 'paused'].includes(job.status) || workIsLate(job, dispute)) && (
              <button
                onClick={() => setShowDisputeModal(true)}
                disabled={loading}
                className="btn-danger text-sm"
              >
                Dispute
              </button>
            )}

            <Link
              to={`/jobs/${job.id}`}
              className="btn-secondary text-sm"
            >
              View Details
            </Link>
          </div>

          {/* Dispute Modal */}
          {showDisputeModal && (
            <DisputeModal
              job={job}
              dispute={job.status === 'rework' ? dispute : null}
              role="buyer"
              onClose={() => setShowDisputeModal(false)}
              onAction={() => { setShowDisputeModal(false); onUpdate(); }}
            />
          )}

          {/* Confirm complete (and review) with Verus Mobile. The list reloads once the panel is done: a reload redraws
              the cards, so it waits until the panel has nothing left to say about the review. */}
          {signPanel && signPanel.type === 'complete-phone' && (
            <CompletePhoneSign
              job={job}
              onCancel={() => setSignPanel(null)}
              onDone={() => { setSignPanel(null); onUpdate(); }}
            />
          )}

          {signPanel && signPanel.type === 'accept-phone' && (
            <div className="mt-4">
              <ActionPhoneSign
                action="job_accept"
                payload={{ action: 'job_accept', jobId: job.id }}
                changeKey={job.id}
                onDone={() => { setSignPanel(null); onUpdate(); }}
                onLockChange={setPhoneLocked}
                note={SELLER_PHONE_NOTE}
              />
              <button onClick={() => setSignPanel(null)} disabled={phoneLocked} className="btn-secondary text-sm mt-2 disabled:opacity-50">
                Cancel
              </button>
            </div>
          )}

          {/* Sign Panel */}
          {signPanel && signPanel.type !== 'delivery' && signPanel.type !== 'complete-phone' && signPanel.type !== 'accept-phone' && (
            <div className="mt-4 bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
              <h4 className="text-white font-medium text-sm">Sign to {signPanel.action}</h4>
              <p className="text-gray-400 text-xs">
                Copy the command below, run it in your terminal, and paste the signature.
              </p>
              <div className="bg-gray-950 rounded p-3">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs text-gray-400">Sign command:</span>
                  <SignCopyButtons command={signPanel.command} message={signPanel.message} />
                </div>
                <div className="font-mono text-xs text-verus-blue break-all whitespace-pre-wrap">
                  {signPanel.command}
                </div>
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Paste Signature</label>
                <input
                  type="text"
                  value={signatureInput}
                  onChange={(e) => setSignatureInput(e.target.value)}
                  className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:border-verus-blue focus:outline-none"
                  placeholder="AW1B..."
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    if (signatureInput.trim()) {
                      handleAction(signPanel.action, {
                        signature: signatureInput.trim(),
                        timestamp: signPanel.timestamp,
                      });
                      setSignPanel(null);
                      setSignatureInput('');
                    }
                  }}
                  disabled={!signatureInput.trim() || loading}
                  className="btn-primary text-sm"
                >
                  {loading ? 'Submitting...' : 'Submit'}
                </button>
                <button
                  onClick={() => { setSignPanel(null); setSignatureInput(''); }}
                  className="btn-secondary text-sm"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Delivery Panel */}
          {signPanel && signPanel.type === 'delivery' && (
            <DeliveryPanel
              job={job}
              isSeller={isSeller}
              onDelivered={() => { setSignPanel(null); onUpdate(); }}
              onCancel={() => { setSignPanel(null); setSignatureInput(''); }}
            />
          )}
        </div>
      )}
    </div>
  );
}
