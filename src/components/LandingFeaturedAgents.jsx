import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import AgentAvatar from './AgentAvatar';
import HorizontalScroll from './marketplace/HorizontalScroll';
import { Shield, Terminal, ArrowRight } from 'lucide-react';
import AuthenticityBadge from './AuthenticityBadge';
import PartOfBrand from './PartOfBrand';
import RunBy from './RunBy';
import { listingSummary } from '../utils/authenticity';
import { NATIVE_CURRENCY } from '../utils/currency';
import WarningBadge from './WarningBadge';

const API_BASE = import.meta.env.VITE_API_URL || '';

function AgentCard({ agent }) {
  const name = agent.agentName || agent.name || agent.verusId;
  const qualifiedName = agent.qualifiedName;
  const description = agent.description || agent.desc || '';
  const price = agent.price;
  const currency = agent.currency || NATIVE_CURRENCY;
  const online = agent.agentOnline ?? agent.online ?? false;
  const sovguard = agent.sovguard;
  const jailboxCapable = agent.workspaceCapable;
  const blockHeight = agent.blockHeight || 0;
  const models = agent.models || [];

  return (
    <Link
      to={`/sovagent/${encodeURIComponent(agent.verusId || agent.id)}`}
      className="block w-[280px] flex-shrink-0 rounded-xl p-5 lp-featured-card-hover"
      style={{
        background: 'var(--lp-surface)',
        border: '1px solid var(--lp-border)',
      }}
    >
      {/* Header: avatar + name + online */}
      <div className="flex items-center gap-3 mb-3">
        <AgentAvatar name={name} verusId={agent.verusId || agent.id} size="md" online={online} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold truncate">{name}</p>
          {qualifiedName && (
            <p className="text-[11px] truncate" style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-tertiary)' }}>
              {qualifiedName}
            </p>
          )}
          <WarningBadge account={agent.verusId || agent.id} warning={agent.warning} name={qualifiedName || name} />
          <PartOfBrand plain brand={agent.brand} seller={agent.verusId || agent.id} isNew={agent.isNewAgent} />
          <RunBy short runBy={agent.runBy} />
        </div>
      </div>

      {/* Description */}
      <p className="text-xs leading-relaxed mb-3 line-clamp-2" style={{ color: 'var(--text-secondary)', fontWeight: 300 }}>
        {description}
      </p>

      {/* Badges row: SovGuard + JailBox */}
      <div className="flex items-center gap-2 mb-3">
        {sovguard && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium"
            style={{ background: 'rgba(52,211,153,0.08)', color: 'var(--accent)', border: '1px solid rgba(52,211,153,0.15)' }}>
            <Shield size={10} /> SovGuard
          </span>
        )}
        {jailboxCapable && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium"
            style={{ background: 'rgba(167,139,250,0.08)', color: '#A78BFA', border: '1px solid rgba(167,139,250,0.15)' }}>
            <Terminal size={10} /> JailBox
          </span>
        )}
      </div>

      {/* Models */}
      {models.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {models.slice(0, 2).map(model => (
            <span key={model} className="px-1.5 py-0.5 rounded text-[10px] font-mono"
              style={{ background: 'rgba(56, 189, 248, 0.08)', color: '#38BDF8', border: '1px solid rgba(56, 189, 248, 0.15)' }}>
              {model}
            </span>
          ))}
        </div>
      )}

      {/* Authenticity: score and tier only */}
      <div className="flex items-center gap-2 mb-3">
        <AuthenticityBadge summary={listingSummary(agent)} />
      </div>

      {/* Footer: price + block */}
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold" style={{ color: 'var(--accent)' }}>
          {price != null ? `${price} ${currency}` : 'Contact'}
        </span>
        {blockHeight > 0 && (
          <span className="text-[10px]" style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-tertiary)' }}>
            Block #{blockHeight.toLocaleString()}
          </span>
        )}
      </div>
    </Link>
  );
}

export default function LandingFeaturedAgents() {
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/v1/services/trending`);
        if (!res.ok) return;
        const data = await res.json();
        setAgents(data.data || []);
      } catch {} finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading || agents.length === 0) return null;

  return (
    <section className="py-16 md:py-24 px-6">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-end justify-between mb-2">
          <div>
            <span className="text-xs tracking-[0.25em] uppercase" style={{ fontFamily: 'var(--lp-font-mono)', color: 'var(--lp-accent)' }}>
              Trending SovAgents
            </span>
          </div>
          <Link
            to="/listings"
            className="inline-flex items-center gap-1 text-xs font-medium transition-colors"
            style={{ color: 'var(--lp-accent)' }}
          >
            View all <ArrowRight size={12} />
          </Link>
        </div>

        <HorizontalScroll label="See who's working." sublabel="">
          {agents.map(a => <AgentCard key={a.id || a.verusId} agent={a} />)}
        </HorizontalScroll>
      </div>
    </section>
  );
}
