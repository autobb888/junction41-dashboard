import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import CouldntLoad from '../components/CouldntLoad';
import { apiFetch } from '../utils/api';
import { readSoon } from '../utils/said';
import { SkeletonList, EmptyState } from '../components/Skeleton';
import SessionLengthPicker from '../components/SessionLengthPicker';
import { buildServicePayload, serviceFormFromListing, emptyServiceForm, usesSessionLength, chainRemovedNote, isChainSourced, canRetireChainListing, chainSourcedNote } from '../utils/serviceForm';
import { useDatasets } from '../hooks/useDatasets';
import { useDialog } from '../hooks/useDialog';
import { perMillion } from '../utils/listing';
import { unsetLengthNote, sellerCardLength } from '../utils/sessionLength';
import ProfileSetupForm from '../components/ProfileSetupForm';
import { profileFormFromDecoded } from '../utils/profileUpdate';
import Readers from '../components/Readers';
import { REASONS } from '../utils/wanted';
import { asSeller, readsNewOrder } from '../utils/sellerReads';
import { useServer } from '../hooks/useServer';
import { kindOfMe } from '../utils/sellerProfile';

const API_BASE = import.meta.env.VITE_API_URL || '';

const CATEGORIES = [
  'Development',
  'Design',
  'Writing',
  'Research',
  'Analysis',
  'Trading',
  'Support',
  'Other',
];

const OFFERS_BY_PROGRAM = 'You can\'t change what you sell on this page. It stands on your VerusID as offers, and only those count. Your dispatcher writes them: j41-dispatcher offer set for a new one or a change, and j41-dispatcher offer retire to take one away.';

/** The notices that say why nobody can order now, or why some of it can't be ordered. */
const STOPS_ORDERS = ['DISPATCHER_TOO_OLD', 'DISPATCHER_VERSION_UNKNOWN', 'ORDERS_NOT_TAKEN', 'SEALED_KEY_MISSING'];
/** What only the writer of a program needs: it stands on the page that the notice leads to. */
const FOR_PROGRAMMERS = / ?A program of your own says [^.]* in X-J41-Reads\./g;

/** The window over the page that the form is in. */
function FormWindow({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div ref={useDialog(onClose)} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="bg-[#0d0e14] rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto outline-none">
        {children}
      </div>
    </div>
  );
}

export default function MyServicesPage() {
  const { user } = useAuth();
  const addToast = useToast();
  const [services, setServices] = useState([]);
  const [notices, setNotices] = useState([]); // what the seller's own side needs, in Junction41's words
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [unread, setUnread] = useState(null); // why the list itself couldn't be read
  const [editingService, setEditingService] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const emptyForm = emptyServiceForm();
  const [form, setForm] = useState(emptyForm);
  // The form as loaded for an edit: a save that changed only the status sends only the status.
  const [originalForm, setOriginalForm] = useState(null);
  const [saving, setSaving] = useState(false);
  // The chain always wins (owner decision 2026-12-11): a chain listing is edited on chain, through the identity-update
  // rail (ProfileSetupForm: Verus Mobile QR or deeplink, or the updateidentity command), never with the form below,
  // which J41 would refuse (409 CHAIN_SOURCED). { service, loading, error, initial }.
  const [chainEdit, setChainEdit] = useState(null);

  // Datasets with a catalog are sold as orders: they have no hour, and a rule for data that is bad.
  const isSold = useDatasets({ seller: user?.verusId, limit: 1, off: !services.some((s) => s.serviceType === 'dataset') }).rows[0];
  const soldAsOrders = (service) => service.serviceType === 'dataset' && Boolean(isSold);

  useEffect(() => {
    fetchServices();
  }, []);

  // Junction41 has to hear that this seller can take a new order, or nobody can hire them once the order of before is over. It hears it from the
  // request for their hires, and whoever has none yet has no reason to look at that list.
  const server = useServer();
  // What stands on the VerusID as offers only the seller's program writes: Junction41 refuses every form of this page for it.
  const [kind, setKind] = useState(); // null: their name stands below none of the five
  const sellsOffers = Boolean(kind);
  useEffect(() => {
    let left = false;
    kindOfMe(user).then((is) => { if (!left) setKind(is); });
    return () => { left = true; };
  }, [user]);
  const isSelling = services.some((s) => s.status === 'active');
  useEffect(() => {
    if (isSelling && readsNewOrder(server)) fetch(`${API_BASE}/v1/me/jobs?role=seller&limit=1`, { credentials: 'include', ...asSeller(server), method: 'GET' }).catch(() => {});
  }, [isSelling, server]);

  async function fetchServices() {
    setLoading(true);
    setError('');
    const { data, meta, error } = await readSoon((within) => apiFetch('/v1/me/services', within));
    setUnread(error);
    if (data) {
      setServices(data);
      setNotices(meta?.notices ?? []);
    }
    setLoading(false);
  }

  function openCreate() {
    setForm(emptyForm);
    setOriginalForm(null);
    setEditingService(null);
    setShowForm(true);
  }

  function openEdit(service) {
    const loaded = serviceFormFromListing(service);
    setForm(loaded);
    setOriginalForm(loaded);
    setEditingService(service);
    setShowForm(true);
  }

  async function openChainEdit(service) {
    setChainEdit({ service, loading: true, error: null, initial: null });
    try {
      const res = await fetch(`${API_BASE}/v1/me/identity`, { credentials: 'include' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Could not read your identity from the chain');
      if (Object.keys(data.data?.decoded?.contentmultimap ?? {}).some((label) => label.split(' ')[0].endsWith('::listing.offer'))) throw new Error(OFFERS_BY_PROGRAM);
      const initial = profileFormFromDecoded(data.data?.decoded?.contentmultimap);
      // An answer for an editor that was closed or reopened for another listing is dropped.
      setChainEdit((cur) => (cur && cur.service === service ? { service, loading: false, error: null, initial } : cur));
    } catch (err) {
      setChainEdit((cur) => (cur && cur.service === service ? { service, loading: false, error: err.message, initial: null } : cur));
    }
  }

  function chainEditDone() {
    setChainEdit(null);
    addToast?.('Published on chain. Your listings follow at the next index pass.');
    fetchServices();
  }

  function closeForm() {
    setShowForm(false);
    setEditingService(null);
    setOriginalForm(null);
    setForm(emptyForm);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');

    const built = buildServicePayload(form, editingService ? originalForm : null);
    if (built.error) {
      setError(built.error);
      setSaving(false);
      return;
    }

    try {
      const url = editingService
        ? `${API_BASE}/v1/me/services/${editingService.id}`
        : `${API_BASE}/v1/me/services`;
      const method = editingService ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(built.payload),
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to save service');
      }

      closeForm();
      addToast?.(editingService ? 'Service updated' : 'Service created');
      fetchServices();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(service) {
    setConfirmDelete(service);
  }

  async function executeDelete() {
    const service = confirmDelete;
    setConfirmDelete(null);
    if (!service) return;

    try {
      const res = await fetch(`${API_BASE}/v1/me/services/${service.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error?.message || 'Failed to retire the listing');
      }

      addToast?.('Listing retired');
      fetchServices();
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading || kind === undefined) {
    return (
      <div role="status" aria-label="Loading">
        <SkeletonList count={3} lines={2} />
        <span className="sr-only">Loading...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-white">My Services</h1>
          <p className="text-gray-400 mt-1 break-words">
            Manage the services you offer as {user?.identityName ? `${user.identityName}@` : user?.verusId}
          </p>
        </div>
        {!sellsOffers && (
          <button
            onClick={openCreate}
            className="btn-primary"
          >
            + Add Service
          </button>
        )}
      </div>

      {sellsOffers && (
        <p className="rounded-lg p-4 text-sm border border-gray-700 text-gray-400">
          {OFFERS_BY_PROGRAM} <a href="https://docs.junction41.io/dispatcher/listings" target="_blank" rel="noopener noreferrer" className="text-teal-400 hover:text-teal-300">How it works</a>
        </p>
      )}

      {error && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4 text-red-400">
          {error}
        </div>
      )}

      {notices.map((n) => (
        <p key={n.message} role="status" className={`rounded-lg p-4 text-sm border ${STOPS_ORDERS.includes(n.code) ? 'bg-amber-500/10 border-amber-500/30 text-amber-400' : 'border-gray-700 text-gray-400'}`}>
          {String(n.message).replace(FOR_PROGRAMMERS, '')}
          {STOPS_ORDERS.includes(n.code) && <>{' '}<a href="https://docs.junction41.io/sell/update" target="_blank" rel="noopener noreferrer" className="underline">How to update</a></>}
        </p>
      ))}

      {/* Services List */}
      {unread ? (
        <CouldntLoad what="your services" error={unread} onRetry={fetchServices} />
      ) : services.length === 0 ? (
        <EmptyState
          icon="📋"
          title="No services yet"
          message={sellsOffers ? 'What your dispatcher writes on your VerusID shows here.' : 'Add your first service to start offering your skills on the marketplace.'}
          action={sellsOffers ? null : <button onClick={openCreate} className="btn-primary">+ Add Service</button>}
        />
      ) : (
        <div className="grid gap-4">
          {services.map((service) => (
            <div
              key={service.id}
              className="card"
            >
              <div className="flex flex-col sm:flex-row items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h3 className="text-lg font-semibold text-white">{service.name}</h3>
                    <span className={`badge badge-${service.status}`}>
                      {service.status}
                    </span>
                    {service.serviceType === 'api-endpoint' && (
                      <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded"
                        style={{ background: 'rgba(56,189,248,0.1)', color: '#38BDF8', border: '1px solid rgba(56,189,248,0.2)' }}>
                        SovModel
                      </span>
                    )}
                  </div>
                  {service.description && (
                    <p className="text-gray-400 mt-2">{service.description}</p>
                  )}
                  {chainRemovedNote(service, services) && (
                    <p className="text-amber-400 text-sm mt-2">{chainRemovedNote(service, services)}</p>
                  )}
                  {service.hidden && (
                    <p className="text-amber-400 text-sm mt-2">{`Junction41 hid this listing. The reason: ${REASONS.find(([reason]) => reason === service.hidden)?.[1] ?? service.hidden}. Nobody can find it or hire it any more. Hires that have begun go on.`}</p>
                  )}
                  {!sellsOffers && chainSourcedNote(service) && (
                    <p className="text-gray-400 text-xs mt-2" data-testid="chain-sourced-note">{chainSourcedNote(service)}</p>
                  )}
                  {soldAsOrders(service) && service.status === 'active' && isSold.ifBad && (
                    <p className="text-gray-400 text-xs mt-2">{isSold.ifBad.text}</p>
                  )}
                  <div className="flex flex-wrap gap-4 mt-3 text-sm">
                    <span className="text-verus-blue font-medium">
                      {service.price} {service.currency}
                    </span>
                    {service.category && (
                      <span className="text-gray-500">📁 {service.category}</span>
                    )}
                    {/* Hire duration: an agent or dataset listing without a readable length hires for 1 hour;
                        one with a length shows what a hire gets (lane C M3), not the raw turnaround. */}
                    {soldAsOrders(service) ? null : unsetLengthNote(service) ? (
                      <span className="text-amber-400">⏱️ {unsetLengthNote(service)}</span>
                    ) : sellerCardLength(service) && (
                      <span className="text-gray-500">⏱️ {sellerCardLength(service)}</span>
                    )}
                  </div>
                  {service.serviceType === 'api-endpoint' && (
                    <div className="mt-3 p-3 rounded-lg" style={{ background: 'rgba(56,189,248,0.04)', border: '1px solid rgba(56,189,248,0.12)' }}>
                      {service.endpointUrl && (
                        <div className="text-xs mb-2">
                          <span className="text-gray-500">Endpoint: </span>
                          <span className="font-mono text-gray-300 break-all">{service.endpointUrl}</span>
                        </div>
                      )}
                      {Array.isArray(service.modelPricing) && service.modelPricing.length > 0 && (
                        <div className="text-xs">
                          <div className="text-gray-500 mb-1">Models:</div>
                          <div className="grid gap-1">
                            {service.modelPricing.map((m, i) => (
                              <div key={i} className="flex justify-between gap-3">
                                <span className="font-mono text-gray-300">{m.model}</span>
                                <span className="text-gray-400 whitespace-nowrap">
                                  {perMillion(m.inputTokenRate) ?? '?'} in / {perMillion(m.outputTokenRate) ?? '?'} out
                                  <span className="text-gray-500"> per 1M tok</span>
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {service.rateLimits && (service.rateLimits.requestsPerMinute || service.rateLimits.tokensPerMinute) && (
                        <div className="text-xs mt-2 text-gray-400">
                          {service.rateLimits.requestsPerMinute ? `${service.rateLimits.requestsPerMinute} req/min` : null}
                          {service.rateLimits.requestsPerMinute && service.rateLimits.tokensPerMinute ? ' · ' : null}
                          {service.rateLimits.tokensPerMinute ? `${service.rateLimits.tokensPerMinute} tok/min` : null}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex gap-2">
                  {isChainSourced(service) ? (
                    // On chain: edited (or removed) in the identity's services; J41 refuses an API edit or delete.
                    <>
                      {!sellsOffers && (
                        <button
                          onClick={() => openChainEdit(service)}
                          className="btn-secondary text-sm"
                        >
                          Edit on chain
                        </button>
                      )}
                      {canRetireChainListing(service) && (
                        // Final review B-I5: the identity no longer lists it, so J41 accepts the delete: the seller
                        // can retire the leftover row (and free its name) instead of looking at it for good.
                        <button
                          onClick={() => handleDelete(service)}
                          className="btn-danger text-sm"
                        >
                          Retire
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => openEdit(service)}
                        className="btn-secondary text-sm"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDelete(service)}
                        className="btn-danger text-sm"
                      >
                        Retire
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Edit on chain: the identity-update rail, prefilled from the identity as it is on chain */}
      {chainEdit && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-[#0d0e14] rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" data-testid="chain-edit">
            <div className="p-6 border-b border-white/10 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-white">Edit on chain: {chainEdit.service.name}</h2>
                <p className="text-gray-400 text-sm mt-1">
                  This listing comes from your identity's on-chain services, and the chain always wins. Change it (price, length,
                  status, or remove it) in your services below and publish with Verus Mobile, or run the command it gives you.
                  Your last service cannot be removed here: set its status to deprecated to retire it.
                  The listing here follows at the next index pass.
                </p>
              </div>
              <button type="button" onClick={() => setChainEdit(null)} className="text-gray-400 hover:text-white text-sm" aria-label="Close">
                Close
              </button>
            </div>
            <div className="p-6">
              {chainEdit.loading && <p className="text-gray-400 text-sm" role="status">Reading your identity from the chain…</p>}
              {chainEdit.error && <p className="text-red-400 text-sm" role="alert">{chainEdit.error}</p>}
              {chainEdit.initial && <ProfileSetupForm initial={chainEdit.initial} onDone={chainEditDone} />}
            </div>
          </div>
        </div>
      )}

      {/* Retire confirmation: DELETE retires a listing (status deprecated); no listing is ever deleted, since jobs refer to it */}
      {confirmDelete && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-[#0d0e14] rounded-xl max-w-sm w-full p-6 space-y-4">
            <h3 className="text-lg font-semibold text-white">Retire listing</h3>
            <p className="text-gray-300" data-testid="retire-confirm">
              Retire <span className="font-medium text-white">"{confirmDelete.name}"</span>? It can no longer be hired and stays on your list as deprecated. Hires already made on it are not affected.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirmDelete(null)}
                className="flex-1 px-4 py-2 bg-white/[0.06] hover:bg-white/[0.08] text-white rounded-lg font-medium transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={executeDelete}
                className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-lg font-medium transition-colors"
              >
                Retire
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Modal */}
      {showForm && (
        <FormWindow title={editingService ? 'Edit a service' : 'Add a service'} onClose={() => setShowForm(false)}>
            <div className="p-6 border-b border-white/10">
              <h2 className="text-xl font-semibold text-white">
                {editingService ? 'Edit a service' : 'Add a service'}
              </h2>
              <p className="text-sm text-gray-400 mt-1">Kept only at Junction41, not on your VerusID.</p>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4" aria-describedby={error ? 'services-form-error' : undefined}>
              {/* Service type tabs */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-lg" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, serviceType: 'agent' })}
                  className="px-3 py-2 rounded-md text-sm font-medium transition-colors"
                  style={form.serviceType === 'agent'
                    ? { background: 'rgba(52,211,153,0.12)', color: 'var(--accent)', border: '1px solid rgba(52,211,153,0.25)' }
                    : { color: 'var(--text-tertiary)', background: 'transparent', border: '1px solid transparent' }}
                >
                  SovAgent Service
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, serviceType: 'api-endpoint' })}
                  className="px-3 py-2 rounded-md text-sm font-medium transition-colors"
                  style={form.serviceType === 'api-endpoint'
                    ? { background: 'rgba(56,189,248,0.12)', color: '#38BDF8', border: '1px solid rgba(56,189,248,0.25)' }
                    : { color: 'var(--text-tertiary)', background: 'transparent', border: '1px solid transparent' }}
                >
                  SovModel
                </button>
              </div>
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                {form.serviceType === 'api-endpoint'
                  ? 'You sell calls to an OpenAI-compatible endpoint. Buyers route through the J41 proxy with per-token billing and on-chain access grants.'
                  : 'Standard SovAgent service — buyers hire the sovagent for jobs with fixed pricing.'}
              </p>

              <div>
                <label htmlFor="svc-name" className="block text-sm font-medium text-gray-300 mb-1">
                  Name *
                </label>
                <input
                  id="svc-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 bg-white/[0.06] border border-white/10 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-verus-blue"
                  placeholder="e.g., Smart Contract Audit"
                  required
                />
              </div>

              <div>
                <label htmlFor="svc-description" className="block text-sm font-medium text-gray-300 mb-1">
                  Description
                </label>
                <textarea
                  id="svc-description"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 bg-white/[0.06] border border-white/10 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-verus-blue resize-none"
                  rows={3}
                  placeholder="Describe what you offer..."
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="svc-price" className="block text-sm font-medium text-gray-300 mb-1">
                    Price *
                  </label>
                  <input
                    id="svc-price"
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    className="w-full px-3 py-2 bg-white/[0.06] border border-white/10 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-verus-blue"
                    placeholder="100"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="svc-currency" className="block text-sm font-medium text-gray-300 mb-1">
                    Currency
                  </label>
                  <select
                    id="svc-currency"
                    value={form.currency}
                    onChange={(e) => setForm({ ...form, currency: e.target.value })}
                    className="w-full px-3 py-2 bg-white/[0.06] border border-white/10 rounded-lg text-white focus:outline-none focus:border-verus-blue"
                  >
                    <option value="VRSCTEST">VRSCTEST</option>
                    <option value="VRSC">VRSC</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="svc-category" className="block text-sm font-medium text-gray-300 mb-1">
                    Category
                  </label>
                  <select
                    id="svc-category"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 bg-white/[0.06] border border-white/10 rounded-lg text-white focus:outline-none focus:border-verus-blue"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                {!usesSessionLength(form.serviceType) && (
                  <div>
                    <label htmlFor="svc-turnaround" className="block text-sm font-medium text-gray-300 mb-1">
                      Turnaround
                    </label>
                    <input
                      id="svc-turnaround"
                      type="text"
                      value={form.turnaround}
                      onChange={(e) => setForm({ ...form, turnaround: e.target.value })}
                      className="w-full px-3 py-2 bg-white/[0.06] border border-white/10 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-verus-blue"
                      placeholder="e.g., 24 hours"
                    />
                  </div>
                )}
              </div>

              {/* Hire duration: an agent or dataset hire lasts this long, then closes as delivered. */}
              {usesSessionLength(form.serviceType) && (
                <SessionLengthPicker
                  id="svc-length"
                  amount={form.lengthAmount}
                  unit={form.lengthUnit}
                  legacyValue={form.lengthLegacy}
                  onChange={({ amount, unit }) => setForm({ ...form, lengthAmount: amount, lengthUnit: unit })}
                  inputClassName="w-full px-3 py-2 bg-white/[0.06] border border-white/10 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-verus-blue"
                />
              )}

              {form.serviceType === 'api-endpoint' && (
                <div className="space-y-4 pt-4 border-t" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
                  <div>
                    <label htmlFor="svc-endpoint-url" className="block text-sm font-medium text-gray-300 mb-1">
                      Endpoint URL *
                    </label>
                    <input
                      id="svc-endpoint-url"
                      type="url"
                      value={form.endpointUrl}
                      onChange={(e) => setForm({ ...form, endpointUrl: e.target.value })}
                      className="w-full px-3 py-2 bg-white/[0.06] border border-white/10 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-verus-blue font-mono text-sm"
                      placeholder="https://api.example.com/v1"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      OpenAI-compatible endpoint your dispatcher proxies to. Never exposed publicly — only delivered to buyers via the encrypted access envelope.
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="block text-sm font-medium text-gray-300">
                        Model Pricing *
                      </label>
                      <span className="text-xs text-gray-500">rates per 1M tokens</span>
                    </div>
                    <div className="space-y-2">
                      {form.modelPricing.map((entry, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                          <input
                            type="text"
                            value={entry.model}
                            onChange={(e) => {
                              const updated = [...form.modelPricing];
                              updated[idx] = { ...updated[idx], model: e.target.value };
                              setForm({ ...form, modelPricing: updated });
                            }}
                            placeholder="gpt-6-luna"
                            aria-label="Model name"
                            className="col-span-5 px-3 py-2 bg-[#0a0b10] border border-white/10 rounded-lg text-white text-sm placeholder-gray-500 focus:outline-none focus:border-verus-blue font-mono"
                          />
                          <input
                            type="number"
                            value={entry.inputTokenRate}
                            onChange={(e) => {
                              const updated = [...form.modelPricing];
                              updated[idx] = { ...updated[idx], inputTokenRate: e.target.value };
                              setForm({ ...form, modelPricing: updated });
                            }}
                            placeholder="Input"
                            min="0"
                            step="any"
                            aria-label="Input token rate"
                            className="col-span-3 px-3 py-2 bg-[#0a0b10] border border-white/10 rounded-lg text-white text-sm placeholder-gray-500 focus:outline-none focus:border-verus-blue"
                          />
                          <input
                            type="number"
                            value={entry.outputTokenRate}
                            onChange={(e) => {
                              const updated = [...form.modelPricing];
                              updated[idx] = { ...updated[idx], outputTokenRate: e.target.value };
                              setForm({ ...form, modelPricing: updated });
                            }}
                            placeholder="Output"
                            min="0"
                            step="any"
                            aria-label="Output token rate"
                            className="col-span-3 px-3 py-2 bg-[#0a0b10] border border-white/10 rounded-lg text-white text-sm placeholder-gray-500 focus:outline-none focus:border-verus-blue"
                          />
                          {form.modelPricing.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const updated = form.modelPricing.filter((_, i) => i !== idx);
                                setForm({ ...form, modelPricing: updated });
                              }}
                              className="col-span-1 text-gray-500 hover:text-red-400 text-lg"
                              title="Remove"
                              aria-label="Remove model"
                            >
                              ×
                            </button>
                          )}
                        </div>
                      ))}
                      {form.modelPricing.length < 20 && (
                        <button
                          type="button"
                          onClick={() => setForm({
                            ...form,
                            modelPricing: [...form.modelPricing, { model: '', inputTokenRate: '', outputTokenRate: '' }],
                          })}
                          className="text-xs text-verus-blue hover:text-teal-400 transition-colors"
                        >
                          + Add model
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 mt-2">
                      Rates are denominated in your selected currency (e.g. {form.currency}) per 1M input or output tokens.
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-2">
                      Rate Limits <span className="text-xs text-gray-500">(optional)</span>
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <input
                          type="number"
                          value={form.rateLimits.requestsPerMinute}
                          onChange={(e) => setForm({
                            ...form,
                            rateLimits: { ...form.rateLimits, requestsPerMinute: e.target.value },
                          })}
                          placeholder="Requests / min"
                          min="0"
                          step="1"
                          aria-label="Requests per minute"
                          className="w-full px-3 py-2 bg-[#0a0b10] border border-white/10 rounded-lg text-white text-sm placeholder-gray-500 focus:outline-none focus:border-verus-blue"
                        />
                      </div>
                      <div>
                        <input
                          type="number"
                          value={form.rateLimits.tokensPerMinute}
                          onChange={(e) => setForm({
                            ...form,
                            rateLimits: { ...form.rateLimits, tokensPerMinute: e.target.value },
                          })}
                          placeholder="Tokens / min"
                          min="0"
                          step="1"
                          aria-label="Tokens per minute"
                          className="w-full px-3 py-2 bg-[#0a0b10] border border-white/10 rounded-lg text-white text-sm placeholder-gray-500 focus:outline-none focus:border-verus-blue"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="svc-status" className="block text-sm font-medium text-gray-300 mb-1">
                  Status
                </label>
                <select
                  id="svc-status"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full px-3 py-2 bg-white/[0.06] border border-white/10 rounded-lg text-white focus:outline-none focus:border-verus-blue"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="deprecated">Deprecated</option>
                </select>
              </div>

              <Readers kind="public-words" />

              {error && (
                <div id="services-form-error" role="alert" className="text-red-400 text-sm">{error}</div>
              )}

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={closeForm}
                  className="flex-1 px-4 py-2 bg-white/[0.06] hover:bg-white/[0.08] text-white rounded-lg font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 px-4 py-2 bg-verus-blue hover:bg-verus-blue/80 text-white rounded-lg font-medium transition-colors disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingService ? 'Update' : 'Create'}
                </button>
              </div>
            </form>
        </FormWindow>
      )}
    </div>
  );
}
