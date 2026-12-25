import { useState, useEffect, useRef } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import DeletionAttestationView from '../components/DeletionAttestationView';
import ResolvedId from '../components/ResolvedId';
import JobStepper from '../components/JobStepper';
import CopyButton from '../components/CopyButton';
import SignCopyButtons from '../components/SignCopyButtons';
import { signMessageCommand, opResultCommand } from '../utils/shellQuote';
import DisputeModal from '../components/DisputeModal';
import DeliveryPanel from '../components/DeliveryPanel';
import CompletePhoneSign from '../components/CompletePhoneSign';
import ActionPhoneSign from '../components/ActionPhoneSign';
import { SELLER_PHONE_NOTE } from '../utils/actionPhone';
import { SkeletonList, EmptyState } from '../components/Skeleton';
import usePageTitle from '../hooks/usePageTitle';
import { canLeaveReview, isNegativeJobOutcome } from '../utils/jobReview';
import { hireWords } from '../utils/datasetAnswer';
import { isSealed, refusalText, sealedNote, stepBody } from '../utils/sealedHire';
import { ReadersMark } from '../components/HireReaders';
import { deliveryWords } from '../utils/datasetOpen';
import { canDeliver, owesRefund, statusWords } from '../utils/disputeNext';
import { isSale, saleTimes, saleView } from '../utils/saleStage';
import SaleBadge from '../components/datasets/SaleBadge';
import SaleCard from '../components/datasets/SaleCard';

const API_BASE = import.meta.env.VITE_API_URL || '';

function DeletionAttestationSection({ jobId, jobHash, user }) {
  const [attestation, setAttestation] = useState(null);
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

  useEffect(() => {
    fetch(`${API_BASE}/v1/jobs/${jobId}/data-terms`, { credentials: 'include' })
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        setAsked(d?.data?.deletionStatus === 'requested');
        if (d?.data?.attestation) setAttestation({ signed: true, signatureVerified: d.data.attestation.verified });
      })
      .catch(() => {});
  }, [jobId]);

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
      setAttestation({ signed: true, signatureVerified: data.signatureVerified });
    } catch (err) {
      setError(err.message);
    }
    setSubmitting(false);
  };

  if (attestation) {
    return (
      <div className="rounded-lg border p-3" style={{ borderColor: '#10b98133', backgroundColor: '#10b98110' }}>
        <p className="text-sm text-emerald-400">✅ Deletion claim signed</p>
        <p className="text-xs text-gray-400 mt-1">
          Signature {attestation.signatureVerified ? 'checks out' : 'pending verification'}
        </p>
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
            onDone={(d) => setAttestation({ signed: true, signatureVerified: d?.result?.data?.signatureVerified ?? true })}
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
            Sign command: <code className="text-xs bg-gray-800 px-1 rounded whitespace-pre-wrap">{signMessageCommand(`${user?.identityName}@`, msg)}</code>
            <SignCopyButtons command={signMessageCommand(`${user?.identityName}@`, msg)} message={msg} className="ml-2" />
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
        {saleTimes(job).map(([name, time]) => <p key={name}>{`${name}: ${new Date(time).toLocaleString()}`}</p>)}
      </div>
      <div className="flex gap-2 flex-wrap items-center">
        <Link to={`/jobs/${job.id}${canPay ? '?action=pay' : ''}`} className={`${canPay ? 'btn-primary' : 'btn-secondary'} text-sm`}>{canPay ? 'Pay' : 'View Details'}</Link>
        {canLeaveReview(job) && !isSeller && <Link to={`/jobs/${job.id}`} className="text-teal-400 hover:text-teal-300 text-sm font-medium">⭐ Leave a Review</Link>}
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
    const res = await fetch(`${url}limit=${PAGE}&offset=${page * PAGE}`, { credentials: 'include' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || 'Failed to fetch jobs');
    return data;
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
      setError(err.message);
    }
    setLoading(false);
    setReadingMore(false);
  }

  function formatDate(dateStr) {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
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
            {totalAsBuyer} as buyer · {totalAsSeller} as seller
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
          <option value="cancelled">Cancelled</option>
          <option value="failed">Payment failed</option>
        </select>
      </div>

      {/* Jobs List */}
      {loading ? (
        <SkeletonList count={3} lines={3} />
      ) : error && jobs.length === 0 ? (
        <div role="alert" className="bg-red-900/50 border border-red-700 rounded-lg p-4 text-red-300">
          <p>{error}</p>
          <button type="button" className="btn-secondary text-sm mt-3" onClick={() => fetchJobs()}>Try again</button>
        </div>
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
            />
          ))}
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          {pages * PAGE < total && (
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

function JobCard({ job, currentUser, onUpdate }) {
  const { user } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [signPanel, setSignPanel] = useState(null); // { action, message, command, timestamp }
  const [signatureInput, setSignatureInput] = useState('');
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [phoneLocked, setPhoneLocked] = useState(false);

  const isBuyer = job.buyerVerusId === currentUser;
  const isSeller = job.sellerVerusId === currentUser;
  const sale = isSale(job);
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
        <div className="flex-1">
          <div className={`flex items-center gap-3 ${sale ? 'flex-wrap' : ''}`}>
            {sale ? <SaleBadge job={job} seller={isSeller} /> : (
              <span className={`badge badge-${job.status}`}>
                {statusWords(job.status)}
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
              <JobStepper status={job.status} hasPayment={!!job.payment?.txid} />
            </div>
          )}
          <p className="text-gray-500 text-sm mt-1">
            {job.amount} {job.currency} · Created {new Date(job.timestamps.created).toLocaleDateString()}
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
                <span className="text-yellow-400 ml-2">· Awaiting payment</span>
              )}
            </p>
            <p className="text-xs text-gray-400 mt-1">
              {/* Every hire is paid before work starts; the API no longer sends payment terms. */}
              {isBuyer ? 'You pay → seller (before work starts)' : 'Buyer pays you (before work starts)'}
            </p>
          </div>

          {/* Timeline */}
          <div className="text-sm text-gray-400 space-y-1">
            <p>Requested: {new Date(job.timestamps.requested).toLocaleString()}</p>
            {job.timestamps.accepted && <p>Accepted: {new Date(job.timestamps.accepted).toLocaleString()}</p>}
            {job.timestamps.delivered && <p>Delivered: {new Date(job.timestamps.delivered).toLocaleString()}</p>}
            {job.timestamps.completed && <p>Completed: {new Date(job.timestamps.completed).toLocaleString()}</p>}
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
          {canLeaveReview(job) && !isSeller && (
            <Link to={`/jobs/${job.id}`} className="inline-flex items-center gap-2 text-teal-400 hover:text-teal-300 text-sm font-medium mt-2">
              {isNegativeJobOutcome(job.status) ? '📝 Rate This Experience' : '⭐ Leave a Review'}
            </Link>
          )}

          {error && (
            <div className="text-red-400 text-sm">{error}</div>
          )}

          {/* Actions */}
          {note && <p className="text-gray-400 text-sm">{note}</p>}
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
                Pay Platform Fee →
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
                className="btn-primary text-sm"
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

            {/* Dispute — buyer only, actionable states, opens modal */}
            {isBuyer && ['in_progress', 'delivered', 'paused'].includes(job.status) && (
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
              dispute={null}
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
          {signPanel && signPanel.type !== 'txid' && signPanel.type !== 'delivery' && signPanel.type !== 'complete-phone' && signPanel.type !== 'accept-phone' && (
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

          {/* Payment Panel */}
          {signPanel && signPanel.type === 'txid' && (
            <div className="mt-4 bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
              <h4 className="text-white font-medium text-sm">Submit Payment</h4>
              <p className="text-gray-400 text-xs">
                Send <span className="text-white font-medium">{job.amount} {job.currency}</span> to the seller, then paste the transaction ID below.
              </p>
              <div className="bg-gray-950 rounded p-3">
                <span className="text-xs text-gray-400">Payment address:</span>
                <p className="text-verus-blue font-mono text-sm mt-1 break-all">{job.payment?.address || job.sellerVerusId}</p>
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Transaction ID</label>
                <input
                  type="text"
                  value={signatureInput}
                  onChange={(e) => setSignatureInput(e.target.value)}
                  className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:border-verus-blue focus:outline-none"
                  placeholder="Paste txid..."
                />
                {signatureInput.trim().startsWith('opid-') && (
                  <div className="mt-2 p-2.5 rounded-lg" style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.25)' }}>
                    <p className="text-xs text-amber-400 mb-1.5">That's an operation ID. Run this in your wallet to get the txid:</p>
                    <div className="flex items-center gap-2">
                      <code className="text-xs font-mono text-white flex-1 break-all">{opResultCommand(signatureInput)}</code>
                    </div>
                    <p className="text-xs text-amber-400/70 mt-1">Copy the <code>txid</code> from the result and paste it above.</p>
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    if (signatureInput.trim()) {
                      handleAction('payment', { txid: signatureInput.trim() });
                      setSignPanel(null);
                      setSignatureInput('');
                    }
                  }}
                  disabled={!signatureInput.trim() || loading}
                  className="btn-primary text-sm"
                >
                  {loading ? 'Verifying...' : 'Submit Payment'}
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
