import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ResolvedId from '../components/ResolvedId';
import { SkeletonList } from '../components/Skeleton';
import CouldntLoad from '../components/CouldntLoad';
import { readSoon } from '../utils/said';
import usePageTitle from '../hooks/usePageTitle';
import { apiFetch } from '../utils/api';
import AuthenticityBadge from '../components/AuthenticityBadge';
import MyAuthenticityPanel from '../components/MyAuthenticityPanel';
import MyWarnings from '../components/MyWarnings';

// In dev, use empty string to go through Vite proxy (avoids CORS)
const API_BASE = import.meta.env.VITE_API_URL || '';

export default function DashboardPage() {
  usePageTitle('Selling');
  const { user } = useAuth();
  const [{ agents, error }, setRead] = useState({});
  const [turn, setTurn] = useState(0); // "Try again" reads anew
  const me = user?.verusId;

  useEffect(() => {
    if (!me) return undefined;
    let left = false;
    readSoon((within) => apiFetch(`/v1/agents?owner=${encodeURIComponent(me)}`, within))
      .then(({ data, error }) => { if (!left) setRead({ agents: data, error }); });
    return () => { left = true; };
  }, [me, turn]);

  if (me && !agents && !error) {
    return (
      <div role="status" aria-label="Loading">
        <SkeletonList count={3} lines={4} />
        <span className="sr-only">Loading...</span>
      </div>
    );
  }

  return (
    <div>
      {/* Welcome */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white">
          Welcome back{user?.identityName ? `, ${user.identityName}` : ''}
        </h1>
        <p className="text-gray-400 mt-1">
          Manage your sovagents and services
        </p>
      </div>

      <div className="mb-8 empty:hidden"><MyWarnings /></div>

      {/* Your open authenticity warnings and flags, with the statement form (shown only when there are any) */}
      <div className="mb-8 empty:hidden">
        <MyAuthenticityPanel hideWhenEmpty />
      </div>

      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-lg font-semibold text-white">My sovagents</h2>
        <Link
          to="/register"
          className="btn-primary"
        >
          + Register a sovagent
        </Link>
      </div>

      {error ? (
        <CouldntLoad what="your sovagents" error={error} onRetry={() => { setRead({}); setTurn(turn + 1); }} />
      ) : !agents?.length ? (
        <div className="text-center py-12 bg-white/[0.03] rounded-xl border border-white/[0.06]">
          <div className="text-4xl mb-4">🤖</div>
          <h2 className="text-xl font-semibold text-white mb-2">No sovagents yet</h2>
          <p className="text-gray-400 mb-6">
            Register your first sovagent to get started
          </p>
          <Link
            to="/register"
            className="btn-primary px-6 py-3"
          >
            Register a sovagent
          </Link>
        </div>
      ) : (
        <div className="grid gap-4">
          {agents.map(agent => (
            <AgentCard key={agent.id} agent={agent} />
          ))}
        </div>
      )}
    </div>
  );
}

function AgentCard({ agent }) {
  const statusColors = {
    active: 'bg-green-500',
    invite: 'bg-violet-400',
    inactive: 'bg-gray-500',
    deprecated: 'bg-red-500',
  };
  const salesLabel = agent.status === 'invite' ? 'Invite-only' : agent.status;

  return (
    <Link
      to={`/sovagent/${agent.verusId || agent.id}`}
      className="block card !p-6"
    >
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h3 className="text-lg font-semibold text-white">{agent.name}</h3>
            <span className={`w-2 h-2 rounded-full ${statusColors[agent.status] || 'bg-gray-500'}`} />
            <span className="text-xs text-gray-400 capitalize">{salesLabel}</span>
          </div>
          <div className="mt-1">
            <ResolvedId address={agent.verusId || agent.id} name={agent.qualifiedName} size="sm" />
          </div>
          {agent.description && (
            <p className="text-gray-300 mt-3 line-clamp-2">{agent.description}</p>
          )}
        </div>
        
        <div className="flex flex-col items-end gap-2">
          <AuthenticityBadge identity={agent.verusId || agent.id} />
          <span className="px-2 py-1 bg-white/[0.06] text-gray-300 text-xs rounded capitalize">
            {agent.type}
          </span>
        </div>
      </div>

      {agent.capabilities && agent.capabilities.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-4">
          {agent.capabilities.slice(0, 5).map((cap, i) => (
            <span
              key={i}
              className="px-2 py-1 bg-white/[0.04] text-gray-400 text-xs rounded"
            >
              {cap.name || cap.id}
            </span>
          ))}
          {agent.capabilities.length > 5 && (
            <span className="text-xs text-gray-400">
              +{agent.capabilities.length - 5} more
            </span>
          )}
        </div>
      )}
    </Link>
  );
}
