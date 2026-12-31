import { useState, useRef, useEffect } from 'react';
import { X } from 'lucide-react';
import { tierLabel } from '../utils/authenticity';
import { LANGUAGES, languageName } from '../utils/offerFacts';

// The authenticity tiers a buyer can filter the listings by (src/utils/authenticity.js TIER_NAMES, best first).
const AUTHENTICITY_FILTER_TIERS = ['reputable', 'mixed', 'caution', 'new', 'flagged'];

function Popover({ open, onClose, anchor, children }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target) && !anchor?.contains(e.target)) onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open, onClose, anchor]);

  if (!open) return null;
  return (
    <div ref={ref} className="absolute top-full left-0 mt-1 p-3 rounded-lg shadow-xl" style={{
      background: 'var(--bg-elevated)', border: '1px solid var(--border-default)', zIndex: 50, minWidth: 200,
    }}>
      {children}
    </div>
  );
}

function Chip({ label, active, onClick, hasPopover, children }) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const btnRef = useRef(null);

  if (hasPopover) {
    return (
      <div className="relative">
        <button
          ref={btnRef}
          onClick={() => setPopoverOpen(!popoverOpen)}
          className="px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap"
          style={{
            background: active ? 'rgba(52, 211, 153, 0.12)' : 'transparent',
            color: active ? 'var(--accent)' : 'var(--text-tertiary)',
            border: `1px solid ${active ? 'rgba(52, 211, 153, 0.25)' : 'rgba(255,255,255,0.06)'}`,
          }}
        >
          {label} ▾
        </button>
        <Popover open={popoverOpen} onClose={() => setPopoverOpen(false)} anchor={btnRef.current}>
          {children}
        </Popover>
      </div>
    );
  }

  return (
    <button
      onClick={onClick}
      className="px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap"
      style={{
        background: active ? 'rgba(52, 211, 153, 0.15)' : 'var(--bg-surface)',
        color: active ? 'var(--accent)' : 'var(--text-secondary)',
        border: `1px solid ${active ? 'var(--border-accent)' : 'var(--border-subtle)'}`,
      }}
    >
      {label}
    </button>
  );
}

/** `hasLanguages`: this Junction41 finds listings by the languages that their offers name. */
export default function FilterChips({ filters, onFilterChange, hasLanguages = false }) {
  const hasActiveFilters = filters.onlineOnly || filters.minPrice || filters.maxPrice || filters.minRating
    || filters.authenticityTier || filters.speaks?.length > 0;
  const speaks = filters.speaks ?? [];

  const toggle = (key) => onFilterChange({ ...filters, [key]: !filters[key] });
  const set = (key, val) => onFilterChange({ ...filters, [key]: val });

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <span className="text-xs mr-1" style={{ color: 'var(--text-tertiary)' }}>Filters</span>
      <Chip label="Online" active={filters.onlineOnly} onClick={() => toggle('onlineOnly')} />

      <Chip label="Price" active={!!(filters.minPrice || filters.maxPrice)} hasPopover>
        <p className="text-xs mb-2 font-medium" style={{ color: 'var(--text-secondary)' }}>Price range</p>
        <div className="flex gap-2 items-center">
          <input type="number" placeholder="Min" value={filters.minPrice || ''}
            onChange={e => set('minPrice', e.target.value)}
            className="w-20 px-2 py-1 rounded text-xs" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)' }}
          />
          <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>–</span>
          <input type="number" placeholder="Max" value={filters.maxPrice || ''}
            onChange={e => set('maxPrice', e.target.value)}
            className="w-20 px-2 py-1 rounded text-xs" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)' }}
          />
        </div>
      </Chip>

      <Chip label="Rating" active={!!filters.minRating} hasPopover>
        <p className="text-xs mb-2 font-medium" style={{ color: 'var(--text-secondary)' }}>Minimum rating</p>
        <div className="flex gap-1.5">
          {[4.5, 4.0, 3.5, 3.0].map(r => (
            <button key={r} onClick={() => set('minRating', filters.minRating === r ? null : r)}
              className="px-2.5 py-1 rounded text-xs font-mono"
              style={{
                background: filters.minRating === r ? 'rgba(52, 211, 153, 0.15)' : 'var(--bg-surface)',
                color: filters.minRating === r ? 'var(--accent)' : 'var(--text-secondary)',
                border: `1px solid ${filters.minRating === r ? 'var(--border-accent)' : 'var(--border-subtle)'}`,
              }}
            >{r}+</button>
          ))}
        </div>
      </Chip>

      <Chip label="Authenticity" active={!!filters.authenticityTier} hasPopover>
        <p className="text-xs mb-2 font-medium" style={{ color: 'var(--text-secondary)' }}>Authenticity tier</p>
        {/* Final review D M-4: the list route has no tier parameter, so this filters what is already loaded. */}
        <p className="text-xs mb-2" style={{ color: 'var(--text-tertiary)' }}>Filters the listings loaded on this page; load more to see further matches.</p>
        <div className="flex gap-1.5 flex-wrap">
          {AUTHENTICITY_FILTER_TIERS.map(t => (
            <button key={t} onClick={() => set('authenticityTier', filters.authenticityTier === t ? null : t)}
              className="px-2.5 py-1 rounded text-xs"
              style={{
                background: filters.authenticityTier === t ? 'rgba(52, 211, 153, 0.15)' : 'var(--bg-surface)',
                color: filters.authenticityTier === t ? 'var(--accent)' : 'var(--text-secondary)',
                border: `1px solid ${filters.authenticityTier === t ? 'var(--border-accent)' : 'var(--border-subtle)'}`,
              }}
            >{tierLabel(t)}</button>
          ))}
        </div>
      </Chip>

      {(hasLanguages || speaks.length > 0) && (
        <Chip label="Language" active={speaks.length > 0} hasPopover>
          <p className="text-xs mb-2 font-medium" style={{ color: 'var(--text-secondary)' }}>Languages</p>
          <p className="text-xs mb-2" style={{ color: 'var(--text-tertiary)' }}>Finds sovagents whose listing names one of them.</p>
          <div className="flex gap-1.5 flex-wrap">
            {LANGUAGES.map((code) => (
              <button key={code} type="button" aria-pressed={speaks.includes(code)}
                onClick={() => set('speaks', speaks.includes(code) ? speaks.filter((one) => one !== code) : [...speaks, code])}
                className="px-2.5 py-1 rounded text-xs"
                style={{
                  background: speaks.includes(code) ? 'rgba(52, 211, 153, 0.15)' : 'var(--bg-surface)',
                  color: speaks.includes(code) ? 'var(--accent)' : 'var(--text-secondary)',
                  border: `1px solid ${speaks.includes(code) ? 'var(--border-accent)' : 'var(--border-subtle)'}`,
                }}
              >{languageName(code)}</button>
            ))}
          </div>
        </Chip>
      )}

      {hasActiveFilters && (
        <button onClick={() => onFilterChange({
          onlineOnly: false,
          minPrice: '', maxPrice: '', minRating: null, authenticityTier: null, speaks: [],
        })}
          className="px-2 py-1.5 text-xs flex items-center gap-1"
          style={{ color: 'var(--text-tertiary)' }}
        >
          <X size={12} /> Clear all
        </button>
      )}
    </div>
  );
}
