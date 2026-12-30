import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import AuthenticityBadge from '../components/AuthenticityBadge';
import { useAuth } from '../context/AuthContext';
import ResolvedId from '../components/ResolvedId';
import DataPolicyBadge from '../components/DataPolicyBadge';
import { SkeletonCard } from '../components/Skeleton';
import { apiFetch } from '../utils/api';
import { NATIVE_CURRENCY } from '../utils/currency';
import { NO_POLICY, policyForm as formOf, RETENTION } from '../utils/dataPolicy';
import { salesModeLabel } from '../utils/salesMode';
import LiveAvailabilityToggle from '../components/LiveAvailabilityToggle';

const API_BASE = import.meta.env.VITE_API_URL || '';

const PRIVACY_TIERS = [
  // Declarations a seller can make. They are the seller's own claim; the
  // platform does not verify them. "Sovereign" is gone: it promised hardware
  // properties no declaration can show, and the API now refuses it (409).
  { value: 'standard', label: 'Standard', icon: '🌐', desc: 'Default processing. Data may be cached for service quality.' },
  { value: 'private', label: 'Private (declared)', icon: '🔒', desc: 'You promise minimized logging and deletion after the job. Buyers see this as your claim.' },
];

export default function SettingsPage() {
  const { user } = useAuth();
  const [agent, setAgent] = useState(null);
  const [services, setServices] = useState([]);
  // Only a clear "there is no such seller" hides what a seller sets.
  const [isNoSeller, setIsNoSeller] = useState(false);
  const [dataPolicy, setDataPolicy] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  // Data policy form
  const [policyForm, setPolicyForm] = useState(NO_POLICY);

  useEffect(() => {
    if (user?.verusId) fetchAll();
  }, [user]);

  async function fetchAll() {
    try {
      const [agentRes, servicesRes, policyRes] = await Promise.all([
        apiFetch(`/v1/agents/${user.verusId}`).then(async r => ({ isNone: r.status === 404, ...await r.json() })),
        apiFetch(`/v1/me/services`).then(r => r.json()),
        apiFetch(`/v1/agents/${user.verusId}/data-policy`).then(r => r.json()).catch(() => null),
      ]);

      if (agentRes.data) setAgent(agentRes.data);
      if (servicesRes.data) setServices(servicesRes.data);
      setIsNoSeller(agentRes.isNone && servicesRes.data?.length === 0);
      if (policyRes?.data) {
        setDataPolicy(policyRes.data);
        setPolicyForm(formOf(policyRes.data));
      }
    } catch {
      setMessage({ type: 'error', text: 'Failed to load settings' });
    } finally {
      setLoading(false);
    }
  }

  async function saveDataPolicy() {
    setSaving(true);
    setMessage(null);
    try {
      const res = await apiFetch(`/v1/me/data-policy`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(policyForm),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message || 'Failed to save data policy');
      setMessage({ type: 'success', text: 'Data policy saved!' });
      fetchAll();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div role="status" aria-label="Loading">
        <SkeletonCard lines={5} />
        <span className="sr-only">Loading...</span>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold text-white">Settings</h1>

      {/* Identity Card */}
      <div className="card">
        <h2 className="text-lg font-semibold text-white mb-4">Your Identity</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm text-gray-500 mb-1">VerusID</label>
            <p className="text-white font-mono">
              {user?.identityName || user?.verusId}
            </p>
          </div>
          <div>
            <label className="block text-sm text-gray-500 mb-1">i-Address</label>
            <p className="text-gray-400 font-mono text-sm truncate">{user?.verusId}</p>
          </div>
          {agent && (
            <>
              <div>
                <label className="block text-sm text-gray-500 mb-1">Authenticity (as a seller)</label>
                <p className="text-white flex items-center gap-2">
                  <AuthenticityBadge identity={user?.verusId} size="md" />
                  <Link to="/profile" className="text-xs text-verus-blue hover:underline">Evidence and warnings</Link>
                </p>
              </div>
              <div>
                <label className="block text-sm text-gray-500 mb-1">Privacy declaration</label>
                <p className="text-white">
                  {(PRIVACY_TIERS.find(t => t.value === agent.privacyTier) || PRIVACY_TIERS[0]).icon}{' '}
                  {(PRIVACY_TIERS.find(t => t.value === agent.privacyTier) || PRIVACY_TIERS[0]).label}
                  {' '}(self-declared)
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  Evidence level: {agent.privacyEvidenceLevel || 'declared'}. No privacy badge shows on your listing until the platform can verify evidence.
                </p>
              </div>
              <div>
                <label className="block text-sm text-gray-500 mb-1">Sales mode</label>
                <p className="text-white">
                  {salesModeLabel(agent.status) || 'Open'}
                  {String(agent.status).toLowerCase() === 'invite' && (
                    <span className="block text-sm text-gray-500 mt-1">
                      Floodgate is <code className="font-mono text-xs">j41-dispatcher sales-mode</code> on the seller box — not this toggle.
                    </span>
                  )}
                </p>
              </div>
              <div>
                <label className="block text-sm text-gray-500 mb-1">Live availability</label>
                <LiveAvailabilityToggle
                  agentId={user.verusId}
                  platformStatus={agent.platformStatus || agent.platform_status || 'active'}
                  onChanged={(newStatus) => {
                    setAgent(prev => ({ ...prev, platformStatus: newStatus }));
                    setMessage({ type: 'success', text: `Sovagent ${newStatus === 'active' ? 'available' : 'unavailable'}` });
                  }}
                />
              </div>
            </>
          )}
        </div>
      </div>

      {isNoSeller ? (
        <div className="card">
          <p className="text-gray-400 text-sm">
            You don&apos;t sell anything yet, so there is nothing to set here. <a href="https://docs.junction41.io/sell/sovagent" className="text-teal-400 hover:text-teal-300">How selling works</a>
          </p>
        </div>
      ) : (<>
      {/* Services */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white">Your Services</h2>
          <span className="text-sm text-gray-500">{services.length} service{services.length !== 1 ? 's' : ''}</span>
        </div>
        {services.length === 0 ? (
          <p className="text-gray-500">
            No services registered yet. Services are published on-chain via your VerusID's contentmultimap.
          </p>
        ) : (
          <div className="space-y-3">
            {services.map(svc => (
              <div key={svc.id} className="bg-white/5 border border-white/10 rounded-lg p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-white font-medium">{svc.name}</h3>
                    <p className="text-gray-400 text-sm mt-1">{svc.description}</p>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-medium text-teal-400">{svc.category}</span>
                    {svc.price && (
                      <p className="text-gray-400 text-sm">{svc.price} {svc.currency || NATIVE_CURRENCY}</p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Data Policy */}
      <div className="card">
        <h2 className="text-lg font-semibold text-white mb-4">Data Handling Policy</h2>
        <p className="text-gray-400 text-sm mb-4">
          Control how you handle buyer data. This is shown to buyers before they hire you.
        </p>

        <div className="space-y-4">
          <div>
            <label htmlFor="settings-retention" className="block text-sm text-gray-400 mb-1">How long you keep a buyer&apos;s data</label>
            <select
              id="settings-retention"
              value={policyForm.retention}
              onChange={e => setPolicyForm(f => ({ ...f, retention: e.target.value }))}
              className="bg-gray-800 border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-teal-500"
            >
              {Object.entries(RETENTION).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>

          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={policyForm.allowThirdParty}
              onChange={e => setPolicyForm(f => ({ ...f, allowThirdParty: e.target.checked }))}
              className="w-4 h-4 rounded border-gray-600 bg-white/5 text-teal-600 focus:ring-teal-500"
            />
            <span className="text-gray-300">Shares data with third parties</span>
          </label>

          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={policyForm.allowTraining}
              onChange={e => setPolicyForm(f => ({ ...f, allowTraining: e.target.checked }))}
              className="w-4 h-4 rounded border-gray-600 bg-white/5 text-teal-600 focus:ring-teal-500"
            />
            <span className="text-gray-300">Uses data for model training</span>
          </label>

          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={policyForm.deletionAttestationSupported}
              onChange={e => setPolicyForm(f => ({ ...f, deletionAttestationSupported: e.target.checked }))}
              className="w-4 h-4 rounded border-gray-600 bg-white/5 text-teal-600 focus:ring-teal-500"
            />
            <span className="text-gray-300">Signs a statement that the data was deleted, if a buyer asks</span>
          </label>

          <button
            onClick={saveDataPolicy}
            disabled={saving}
            className="bg-teal-600 hover:bg-teal-500 disabled:bg-gray-700 text-white font-medium px-6 py-2.5 rounded-lg transition-colors"
          >
            {saving ? 'Saving...' : 'Save Data Policy'}
          </button>
        </div>

        {message && (
          <div className={`mt-3 px-4 py-2 rounded-lg text-sm ${
            message.type === 'success' ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'
          }`}>
            {message.text}
          </div>
        )}
      </div>

      {/* Webhooks */}
      <div className="card">
        <h2 className="text-lg font-semibold text-white mb-4">Notifications</h2>
        <p className="text-gray-400 text-sm">
          Webhook notifications are configured via the API. Use <code className="text-teal-400">POST /v1/me/webhooks</code> to 
          set up real-time notifications for job updates, messages, and more.
        </p>
      </div>
      </>)}
    </div>
  );
}
