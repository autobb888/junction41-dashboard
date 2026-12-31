import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import AuthenticityBadge from '../components/AuthenticityBadge';
import { useAuth } from '../context/AuthContext';
import ResolvedId from '../components/ResolvedId';
import DataInOrders from '../components/DataInOrders';
import { SkeletonCard } from '../components/Skeleton';
import { apiFetch } from '../utils/api';
import { NATIVE_CURRENCY } from '../utils/currency';
import { salesModeLabel } from '../utils/salesMode';
import LiveAvailabilityToggle from '../components/LiveAvailabilityToggle';

const API_BASE = import.meta.env.VITE_API_URL || '';

export default function SettingsPage() {
  const { user } = useAuth();
  const [agent, setAgent] = useState(null);
  const [services, setServices] = useState([]);
  // Only a clear "there is no such seller" hides what a seller sets.
  const [isNoSeller, setIsNoSeller] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (user?.verusId) fetchAll();
  }, [user]);

  async function fetchAll() {
    try {
      const [agentRes, servicesRes] = await Promise.all([
        apiFetch(`/v1/agents/${user.verusId}`).then(async r => ({ isNone: r.status === 404, ...await r.json() })),
        apiFetch(`/v1/me/services`).then(r => r.json()),
      ]);

      if (agentRes.data) setAgent(agentRes.data);
      if (servicesRes.data) setServices(servicesRes.data);
      setIsNoSeller(agentRes.isNone && servicesRes.data?.length === 0);
    } catch {
      setMessage({ type: 'error', text: 'Failed to load settings' });
    } finally {
      setLoading(false);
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

      {message && (
        <div role="status" className={`px-4 py-2 rounded-lg text-sm ${
          message.type === 'success' ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'
        }`}>
          {message.text}
        </div>
      )}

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

      <DataInOrders mine />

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
