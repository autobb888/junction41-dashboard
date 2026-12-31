import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../utils/api';
import { statusWords } from '../utils/disputeNext';
import ResolvedId from '../components/ResolvedId';
import CopyButton from '../components/CopyButton';
import CouldntLoad from '../components/CouldntLoad';
import { SkeletonList } from '../components/Skeleton';
import StrongLanguage from '../components/StrongLanguage';
import IdentityUpdatePhone from '../components/IdentityUpdatePhone';
import JobAcceptPanel from '../components/JobAcceptPanel';
import { WhyDeclined } from '../components/EndedHire';
import DispatcherCommand from '../components/DispatcherCommand';
import BrandOffer from '../components/brands/BrandOffer';
import { useHireWithoutText } from '../hooks/useHireWithoutText';
import { useSeller } from '../hooks/useSeller';
import { hireWords } from '../utils/datasetAnswer';
import { isDeclined, shownStatus } from '../utils/declined';
import { isSealed, sealedCommand, sealedNote, sealedTitle } from '../utils/sealedHire';
import { formatDate, formatDateTime } from '../utils/date';
import { readSoon } from '../utils/said';

const NO_TEXT = "The text of this hire isn't shown here";

/**
 * `hire`: the job itself, read for one whose text the inbox doesn't have: it has the listing's name, or says that the text was removed.
 * `me`: who reads this. One that its seller declined shows why, and of its steps only those that were taken.
 */
function JobTimeline({ item, hire, me }) {
  const job = item.jobDetails;
  if (!job) return null;
  const words = job.description || (hire && hireWords(hire)) || (isSealed(job) ? sealedTitle(job) : NO_TEXT);

  const declined = isDeclined(job) ? job.declined : null;
  const isSeller = job.sellerVerusId === me;
  const steps = [
    {
      icon: '📋',
      label: 'Job Requested',
      detail: words,
      sub: `${job.amount} ${job.currency}`,
      time: job.timestamps.requested,
      done: true,
      sig: job.signatures.request,
    },
    {
      icon: '✅',
      label: 'Accepted by Seller',
      detail: job.signatures.acceptance ? 'Seller signed acceptance' : 'Awaiting seller acceptance',
      time: job.timestamps.accepted,
      done: !!job.timestamps.accepted,
      sig: job.signatures.acceptance,
    },
    {
      icon: '💰',
      label: 'Payment',
      detail: job.paymentTxid
        ? `Paid · tx: ${job.paymentTxid.slice(0, 12)}...${job.paymentTxid.slice(-8)}`
        : 'Awaiting buyer payment',
      done: !!job.paymentTxid,
    },
    {
      icon: '📦',
      label: 'Delivered',
      detail: job.deliveryHash
        ? `Delivery: ${job.deliveryHash.slice(0, 20)}${job.deliveryHash.length > 20 ? '...' : ''}`
        : 'Awaiting delivery',
      time: job.timestamps.delivered,
      done: !!job.timestamps.delivered,
      sig: job.signatures.delivery,
    },
    {
      icon: '🎉',
      label: 'Completed',
      detail: job.signatures.completion ? 'Buyer confirmed completion' : 'Awaiting buyer confirmation',
      time: job.timestamps.completed,
      done: !!job.timestamps.completed,
      sig: job.signatures.completion,
    },
  ].filter((step) => step.done || !declined);

  // Find current step
  const currentIdx = steps.findLastIndex(s => s.done);

  return (
    <div>
      {/* Job header */}
      <div style={{ marginBottom: 20, paddingBottom: 16, borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <p style={{ fontSize: 16, fontWeight: 600, color: job.description ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{words}</p>
        <div style={{ display: 'flex', gap: 16, marginTop: 8 }}>
          <ResolvedId address={job.buyerVerusId} size="sm" />
          <span style={{ color: 'var(--text-muted)', alignSelf: 'center' }}>→</span>
          <ResolvedId address={job.sellerVerusId} size="sm" />
        </div>
        <div style={{ marginTop: 8 }}>
          <span style={{
            display: 'inline-block',
            padding: '2px 10px',
            borderRadius: 6,
            fontSize: 11,
            fontWeight: 600,
            textTransform: 'uppercase',
            background: job.status === 'completed' ? 'rgba(34,197,94,0.15)' : job.status === 'in_progress' ? 'rgba(56,189,248,0.15)' : 'rgba(52,211,153,0.15)',
            color: job.status === 'completed' ? '#4ade80' : job.status === 'in_progress' ? '#38BDF8' : '#34D399',
          }}>
            {statusWords(shownStatus(job))}
          </span>
        </div>
        {declined && (
          <div className="ended-hire mt-4">
            {isSeller && <p>You said no to this hire.</p>}
            <WhyDeclined declined={declined} buyer={!isSeller} />
          </div>
        )}
      </div>

      {/* Timeline */}
      <div style={{ position: 'relative', paddingLeft: 28 }}>
        {steps.map((step, i) => (
          <div key={i} style={{ position: 'relative', paddingBottom: i < steps.length - 1 ? 20 : 0, opacity: step.done ? 1 : 0.4 }}>
            {/* Connector line */}
            {i < steps.length - 1 && (
              <div style={{
                position: 'absolute',
                left: -18,
                top: 24,
                bottom: 0,
                width: 2,
                background: step.done ? 'rgba(167,139,250,0.4)' : 'rgba(255,255,255,0.06)',
              }} />
            )}
            {/* Icon */}
            <div style={{
              position: 'absolute',
              left: -28,
              top: 0,
              width: 22,
              height: 22,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 13,
            }}>
              {step.done ? step.icon : '○'}
            </div>
            {/* Content */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: step.done ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                  {step.label}
                </span>
                {step.sig && (
                  <span style={{ fontSize: 10, color: '#4ade80', fontWeight: 500 }}>{step.sig}</span>
                )}
              </div>
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>{step.detail}</p>
              {step.time && (
                <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                  {formatDateTime(step.time)}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function InboxPage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [unread, setUnread] = useState(null); // why the list itself couldn't be read
  const [selectedItem, setSelectedItem] = useState(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [confirmingReject, setConfirmingReject] = useState(null);

  const hire = useHireWithoutText(selectedItem?.jobDetails);

  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handler);
    return () => window.removeEventListener('resize', handler);
  }, []);

  useEffect(() => {
    fetchInbox();
  }, [user]);

  async function fetchInbox() {
    setLoading(true);
    setError('');
    const { data, meta, error } = await readSoon((within) => apiFetch('/v1/me/inbox', within));
    setUnread(error);
    if (data) {
      setItems(data);
      setPendingCount(meta?.pendingCount || 0);
    }
    setLoading(false);
  }

  async function fetchItemDetails(id) {
    try {
      const res = await apiFetch(`/v1/me/inbox/${id}`);
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to fetch item');
      }
      
      setSelectedItem(data.data);
    } catch (err) {
      setError(err.message);
    }
  }

  async function rejectItem(id) {
    if (confirmingReject !== id) {
      setConfirmingReject(id);
      setTimeout(() => setConfirmingReject(null), 5000);
      return;
    }
    setConfirmingReject(null);

    try {
      const res = await apiFetch(`/v1/me/inbox/${id}/reject`, {
        method: 'POST',
      });
      
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error?.message || 'Failed to reject');
      }
      
      fetchInbox();
      setSelectedItem(null);
    } catch (err) {
      setError(err.message);
    }
  }

  const isAsked = selectedItem?.type === 'job_request' && selectedItem.jobDetails?.status === 'requested';
  const sealed = [selectedItem?.jobDetails, hire].find(isSealed);
  const canAccept = !sealed && Boolean(selectedItem?.jobDetails?.description || hire); // of a hire without its text the job says why

  if (loading) {
    return (
      <div role="status" aria-label="Loading">
        <SkeletonList count={5} lines={1} />
        <span className="sr-only">Loading...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Inbox</h1>
          <p className="text-gray-400 mt-1">
            Pending reviews and messages to add to your VerusID
          </p>
        </div>
        {pendingCount > 0 && (
          <span className="bg-verus-blue text-white px-3 py-1 rounded-full text-sm font-medium">
            {pendingCount} pending
          </span>
        )}
      </div>

      {error && (
        <div className="bg-red-900/30 border border-red-800 rounded-lg p-4 text-red-400">
          {error}
        </div>
      )}

      {unread && <CouldntLoad what="your inbox" error={unread} onRetry={fetchInbox} />}

      {/* Unified Panel. An inbox that couldn't be read isn't an empty one. */}
      {(!unread || items.length > 0) && <div
        style={{
          display: 'flex',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 12,
          overflow: 'hidden',
          height: 'calc(100vh - 220px)',
          minHeight: 400,
        }}
      >
        {/* Left Panel - Item List */}
        {(!isMobile || !selectedItem) && (
        <div
          style={{
            width: isMobile ? '100%' : 340,
            minWidth: isMobile ? 0 : 280,
            flexShrink: 0,
            borderRight: isMobile ? 'none' : '1px solid var(--border-subtle)',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
            <h2 className="font-semibold text-white" style={{ fontSize: 14 }}>
              Pending Items
              {items.length > 0 && (
                <span style={{ color: 'var(--text-muted)', fontWeight: 400, marginLeft: 8 }}>
                  {items.length}
                </span>
              )}
            </h2>
          </div>
          
          {items.length === 0 ? (
            <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <span style={{ fontSize: 32, display: 'block', marginBottom: 12 }}>📭</span>
              <p>No pending items</p>
            </div>
          ) : (
            <div style={{ flex: 1, overflowY: 'auto' }}>
              {items.map((item) => {
                const isSelected = selectedItem?.id === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => fetchItemDetails(item.id)}
                    style={{
                      width: '100%',
                      padding: '14px 20px',
                      textAlign: 'left',
                      background: isSelected ? 'rgba(52, 211, 153, 0.08)' : 'transparent',
                      borderLeft: isSelected ? '3px solid #34D399' : '3px solid transparent',
                      borderBottom: '1px solid rgba(255,255,255,0.04)',
                      cursor: 'pointer',
                      transition: 'background 0.15s',
                      border: 'none',
                      borderLeftWidth: 3,
                      borderLeftStyle: 'solid',
                      borderLeftColor: isSelected ? '#34D399' : 'transparent',
                      borderBottomWidth: 1,
                      borderBottomStyle: 'solid',
                      borderBottomColor: 'rgba(255,255,255,0.04)',
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected) e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected) e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'start', justifyContent: 'space-between' }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 16 }}>
                            {item.type === 'review' ? '⭐' : item.type === 'job_record' ? '🧾' : item.type === 'job_request' ? '📋' : item.type === 'job_accepted' ? '✅' : item.type === 'job_delivered' ? '📦' : item.type === 'job_completed' ? '🎉' : item.type === 'brand_link' ? '🔗' : '💬'}
                          </span>
                          <span style={{ fontWeight: 500, color: 'var(--text-primary)', fontSize: 14 }}>
                            {item.type === 'review' ? 'Review' 
                              : item.type === 'job_record' ? 'Job Receipt'
                              : item.type === 'job_request' ? 'Job Request'
                              : item.type === 'job_accepted' ? 'Job Accepted'
                              : item.type === 'job_delivered' ? 'Delivery Ready'
                              : item.type === 'job_completed' ? 'Job Complete'
                              : item.type === 'brand_link' ? 'Link to a Brand'
                              : 'Message'}
                          </span>
                          {item.rating && (
                            <span style={{ color: '#fbbf24', fontSize: 12 }}>
                              {'★'.repeat(item.rating)}{'☆'.repeat(5 - item.rating)}
                            </span>
                          )}
                        </div>
                        <div style={{ marginTop: 6 }}>
                          <ResolvedId address={item.senderVerusId} size="sm" showAddress={true} />
                        </div>
                        {item.jobDescription && (
                          <p style={{
                            fontSize: 12,
                            color: 'var(--text-primary)',
                            marginTop: 6,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            fontWeight: 500,
                          }}>
                            {item.jobDescription}
                          </p>
                        )}
                        {item.message && !item.jobDescription && (
                          <p style={{
                            fontSize: 12,
                            color: 'var(--text-secondary)',
                            marginTop: 6,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            fontStyle: item.contentWarning ? 'italic' : undefined,
                          }}>
                            {/* follow-up Task 3: the row is itself clickable, so the preview only says so; the detail opens it */}
                            {item.contentWarning ? 'This review contains strong language — open it to read' : `"${item.message}"`}
                          </p>
                        )}
                      </div>
                      <span className={`badge badge-${item.status}`} style={{ fontSize: 10, flexShrink: 0, marginLeft: 8 }}>
                        {item.status}
                      </span>
                    </div>
                    <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
                      {formatDate(item.createdAt)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        )}

        {/* Right Panel - Details */}
        {(!isMobile || selectedItem) && (
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: 12 }}>
            {isMobile && selectedItem && (
              <button
                onClick={() => setSelectedItem(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  padding: '4px 0',
                  fontSize: 14,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                ← Back
              </button>
            )}
            <h2 className="font-semibold text-white" style={{ fontSize: 14 }}>
              {selectedItem
                ? (selectedItem.type === 'review' ? 'Review Details'
                  : selectedItem.type === 'job_record' ? 'Job Receipt'
                  : selectedItem.type === 'brand_link' ? 'Link to a Brand'
                  : selectedItem.jobDetails ? 'Job Progress'
                  : 'Message Details')
                : 'Details'}
            </h2>
          </div>
          
          {!selectedItem ? (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
              <p>Select an item to view details</p>
            </div>
          ) : (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <div style={{ flex: 1, padding: 24, overflowY: 'auto' }}>
                {/* Job Timeline */}
                {selectedItem.jobDetails ? (
                  <JobTimeline item={selectedItem} hire={hire} me={user?.verusId} />
                ) : selectedItem.type === 'brand_link' ? (
                  <OfferedLink key={selectedItem.id} item={selectedItem} onWritten={() => { fetchInbox(); fetchItemDetails(selectedItem.id); }} onRefused={() => { fetchInbox(); setSelectedItem(null); }} />
                ) : (
                  <>
                    {/* Detail rows for reviews */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                      <DetailRow label="Type" value={selectedItem.type} />
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                        <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', minWidth: 120 }}>From</span>
                        <ResolvedId address={selectedItem.senderVerusId} size="sm" />
                      </div>
                      {selectedItem.rating && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                          <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', minWidth: 120 }}>Rating</span>
                          <span style={{ color: '#fbbf24' }}>
                            {'★'.repeat(selectedItem.rating)}{'☆'.repeat(5 - selectedItem.rating)}
                          </span>
                        </div>
                      )}
                    </div>
                    {selectedItem.message && (
                      <div style={{ marginTop: 20 }}>
                        <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Message</span>
                        <StrongLanguage key={selectedItem.id} warning={selectedItem.contentWarning} kind="review">
                          <p style={{
                            color: 'var(--text-primary)',
                            marginTop: 8,
                            background: 'rgba(255,255,255,0.03)',
                            borderRadius: 8,
                            padding: 16,
                            fontSize: 14,
                            lineHeight: 1.5,
                          }}>
                            "{selectedItem.message}"
                          </p>
                        </StrongLanguage>
                      </div>
                    )}
                  </>
                )}

                {/* Job Action — Accept/View */}
                {isAsked && !canAccept && (
                  <div style={{ marginTop: 20 }} className="space-y-3 text-sm text-gray-400">
                    {sealed && <p>{sealedNote(sealed, false)} To see the order, run this beside it:</p>}
                    {sealed && <DispatcherCommand command={sealedCommand('show', sealed.id)} />}
                    <Link to={`/jobs/${selectedItem.jobDetails.id}`} className="btn-primary" style={{ display: 'inline-block', textAlign: 'center' }}>
                      View Job →
                    </Link>
                  </div>
                )}
                {isAsked && canAccept && (<>
                  <JobAcceptPanel
                    job={selectedItem.jobDetails}
                    onAccepted={() => { fetchInbox(); setSelectedItem(null); }}
                  />
                  <p className="mt-4 text-sm text-gray-400">Don&apos;t want to do it? <Link to={`/jobs/${selectedItem.jobDetails.id}`} className="text-verus-blue">Open the page of this hire</Link></p>
                </>)}

                {selectedItem.jobDetails && (selectedItem.type !== 'job_request' || selectedItem.jobDetails.status !== 'requested') && (
                  <div style={{ marginTop: 20 }}>
                    <Link
                      to={`/jobs/${selectedItem.jobDetails.id}`}
                      className="btn-primary"
                      style={{ display: 'inline-block', textAlign: 'center' }}
                    >
                      View Job →
                    </Link>
                  </div>
                )}

                {/* Follow-up Task 10: write it to your identity from Verus Mobile (the review: S12; the buyer receipt: B26) */}
                {IDENTITY_WRITE_TYPES.includes(selectedItem.type) && selectedItem.status === 'pending' && (
                  <div style={{ marginTop: 20 }}>
                    <IdentityUpdatePhone
                      key={selectedItem.id}
                      target={{ inboxId: selectedItem.id }}
                      title={selectedItem.type === 'review' ? 'Add this review to your identity' : 'Write this job receipt to your identity'}
                      note="Everything else on your identity is kept: Junction41 reads it from the chain and adds only this entry."
                      onDone={() => { fetchInbox(); fetchItemDetails(selectedItem.id); }}
                    />
                  </div>
                )}

                {/* Update Command (reviews and receipts): built from the identity as it is on chain */}
                {IDENTITY_WRITE_TYPES.includes(selectedItem.type) && selectedItem.updateCommand && (
                  <div style={{ marginTop: 20 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Update Command</span>
                      <CopyButton text={selectedItem.updateCommand} label="Copy" className="text-verus-blue hover:text-teal-400 text-sm" />
                    </div>
                    <pre style={{
                      background: 'rgba(255,255,255,0.03)',
                      borderRadius: 8,
                      padding: 16,
                      fontSize: 12,
                      color: '#34d399',
                      overflowX: 'auto',
                      fontFamily: 'var(--font-mono)',
                    }}>
                      {selectedItem.updateCommand}
                    </pre>
                    <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
                      Or run this command in Verus Desktop or your terminal to add it to your VerusID. It carries everything already on your identity, so nothing is lost; if your identity changes first, reload for a fresh command.
                    </p>
                  </div>
                )}

                {/* Next steps callout */}
                {IDENTITY_WRITE_TYPES.includes(selectedItem.type) && selectedItem.status === 'pending' && (
                <div style={{
                  marginTop: 20,
                  background: 'rgba(52, 211, 153, 0.08)',
                  border: '1px solid rgba(52, 211, 153, 0.2)',
                  borderRadius: 8,
                  padding: 16,
                  fontSize: 13,
                }}>
                  <p style={{ color: '#C4B5FD', fontWeight: 600 }}>Next steps:</p>
                  <ol style={{ color: '#DDD6FE', marginTop: 8, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <li>Press Update with Verus Mobile and approve it on the phone, or copy the command above and run it</li>
                    <li>Wait for the transaction to be mined (about a minute)</li>
                    <li>{selectedItem.type === 'review' ? 'The review appears on your profile' : 'The receipt is on your identity'} once it is confirmed</li>
                  </ol>
                </div>
                )}
              </div>

              {/* Sticky action bar */}
              <div
                style={{
                  padding: '16px 24px',
                  borderTop: '1px solid var(--border-subtle)',
                  background: 'var(--bg-surface)',
                  display: 'flex',
                  gap: 12,
                }}
              >
                {IDENTITY_WRITE_TYPES.includes(selectedItem.type) && selectedItem.updateCommand && (
                  <CopyButton
                    text={selectedItem.updateCommand}
                    label="Copy Command"
                    className="btn-primary"
                    variant="pill"
                    style={{ flex: 1 }}
                  />
                )}
                {selectedItem.jobDetails && (
                  <Link
                    to={`/jobs/${selectedItem.jobDetails.id}`}
                    className="btn-primary"
                    style={{ flex: 1, textAlign: 'center' }}
                  >
                    Go to Job
                  </Link>
                )}
                {selectedItem.type === 'brand_link' ? <Link to="/my-brand" className="btn-secondary">Look at it</Link> : (
                  <button
                    onClick={() => rejectItem(selectedItem.id)}
                    className="btn-danger"
                  >
                    {confirmingReject === selectedItem.id ? 'Click again to confirm' : 'Dismiss'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
        )}
      </div>}
    </div>
  );
}

/** The offer of a main account to link this one. Once it was answered there is nothing to press. */
function OfferedLink({ item, onWritten, onRefused }) {
  const { qualifiedName } = useSeller({ seller: item.senderVerusId });
  if (item.status !== 'pending') return <p className="dataset-note">{item.status === 'accepted' ? 'You said yes to this offer.' : 'This offer is no longer open.'}</p>;
  return <BrandOffer offer={{ id: item.id, brand: item.senderVerusId, name: qualifiedName, expiresAt: item.expiresAt }} onWritten={onWritten} onRefused={onRefused} />;
}

/** Inbox items written to your own identity (follow-up Task 10). */
const IDENTITY_WRITE_TYPES = ['review', 'job_record'];

function DetailRow({ label, value, mono }) {
  return (
    <div style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      padding: '12px 0',
      borderBottom: '1px solid rgba(255,255,255,0.04)',
    }}>
      <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', minWidth: 120 }}>{label}</span>
      <span style={{
        fontSize: mono ? 13 : 14,
        fontWeight: 500,
        color: 'var(--text-primary)',
        textAlign: 'right',
        fontFamily: mono ? 'var(--font-mono)' : 'inherit',
      }}>
        {value}
      </span>
    </div>
  );
}
