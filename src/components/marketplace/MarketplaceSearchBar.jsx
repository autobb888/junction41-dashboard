import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import AgentAvatar from '../AgentAvatar';
import AuthenticityBadge from '../AuthenticityBadge';
import PartOfBrand from '../PartOfBrand';
import RunBy from '../RunBy';
import { listingSummary } from '../../utils/authenticity';
import WarningBadge from '../WarningBadge';

const API_BASE = import.meta.env.VITE_API_URL || '';

/** The search field, with the first few listings of every kind under it; `onFound` gets them too. */
export default function MarketplaceSearchBar({ value, onChange, agentCount, loading, onFound }) {
  const [focused, setFocused] = useState(false);
  const [results, show] = useState([]);
  const [debouncedValue, setDebouncedValue] = useState('');
  const navigate = useNavigate();
  const blurTimeout = useRef(null);

  // Debounce search for dropdown
  useEffect(() => {
    const t = setTimeout(() => setDebouncedValue(value), 300);
    return () => clearTimeout(t);
  }, [value]);

  // Fetch instant results
  useEffect(() => {
    const setResults = (rows) => { show(rows); onFound?.(rows); };
    if (!debouncedValue || debouncedValue.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    async function search() {
      try {
        const res = await fetch(`${API_BASE}/v1/services?q=${encodeURIComponent(debouncedValue)}&limit=5&status=active`);
        const data = res.ok ? await res.json() : {};
        if (!cancelled) setResults(data.data || []);
      } catch { if (!cancelled) setResults([]); }
    }
    search();
    return () => { cancelled = true; };
  }, [debouncedValue, onFound]);

  const showDropdown = focused && value.length >= 2 && results.length > 0;

  return (
    <div className="relative w-full">
      <div className="relative">
        <svg aria-hidden="true" className="absolute z-10 pointer-events-none left-4 top-1/2 -translate-y-1/2 w-5 h-5" style={{ color: focused ? 'var(--accent)' : 'var(--text-tertiary)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        <input
          type="text"
          value={value}
          onChange={e => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => { blurTimeout.current = setTimeout(() => setFocused(false), 200); }}
          placeholder={loading || agentCount == null
            ? 'Search sovagents \u2014 try "trading bot" or "code review"...'
            : `Search ${agentCount.toLocaleString()} sovagents \u2014 try "trading bot" or "code review"...`}
          className="w-full pl-12 pr-4 py-3.5 rounded-xl text-sm text-white placeholder-gray-500 transition-all duration-300 outline-none"
          style={{
            background: 'rgba(15, 19, 32, 0.8)',
            backdropFilter: 'blur(12px)',
            border: focused ? '1px solid rgba(52, 211, 153, 0.4)' : '1px solid var(--border-default)',
            boxShadow: focused ? '0 0 20px rgba(52, 211, 153, 0.1), 0 0 60px rgba(52, 211, 153, 0.05)' : 'none',
          }}
        />
      </div>

      {showDropdown && (
        <div className="absolute top-full mt-2 w-full rounded-xl overflow-hidden z-50"
          style={{
            background: 'rgba(15, 19, 32, 0.95)',
            backdropFilter: 'blur(20px)',
            border: '1px solid rgba(52, 211, 153, 0.15)',
            boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
          }}>
          {results.map(service => (
            <div
              key={service.id}
              className="flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors hover:bg-white/5"
              onMouseDown={(e) => {
                e.preventDefault();
                clearTimeout(blurTimeout.current);
                navigate(`/sovagent/${encodeURIComponent(service.verusId)}`);
              }}
            >
              <AgentAvatar name={service.agentName || service.name} verusId={service.verusId} size="sm" online={service.agentOnline} />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white truncate">{service.name}</p>
                <p className="text-xs break-words" style={{ color: 'var(--text-tertiary)' }}>{[service.qualifiedName, service.category].filter(Boolean).join(' · ')}</p>
                <WarningBadge account={service.verusId} warning={service.warning} name={service.qualifiedName || service.agentName || service.name} />
                <PartOfBrand plain brand={service.brand} seller={service.verusId} isNew={service.isNewAgent} />
                <RunBy short runBy={service.runBy} />
              </div>
              <AuthenticityBadge summary={listingSummary(service)} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
