import VerticalSwitcher from '../VerticalSwitcher';
import KindContract from '../KindContract';

/** A marketplace page for one kind: the tabs, the search box (`search` is the input's own props), and what the kind is. */
export default function MarketplaceFrame({ vertical, search, placeholder, controls, count, children }) {
  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)' }}>
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-[-200px] left-[-100px] w-[600px] h-[600px] rounded-full opacity-[0.03]"
          style={{ background: 'radial-gradient(circle, #34D399, transparent 70%)' }} />
        <div className="absolute top-[300px] right-[-200px] w-[500px] h-[500px] rounded-full opacity-[0.02]"
          style={{ background: 'radial-gradient(circle, #059669, transparent 70%)' }} />
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <VerticalSwitcher className="mb-6" />

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-8">
          <div className="relative w-full">
            <svg aria-hidden="true" className="absolute z-10 pointer-events-none left-4 top-1/2 -translate-y-1/2 w-5 h-5" style={{ color: 'var(--text-tertiary)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              {...search}
              placeholder={placeholder}
              className="w-full pl-12 pr-4 py-3.5 rounded-xl text-sm text-white placeholder-gray-500 transition-all duration-300 outline-none"
              style={{
                background: 'rgba(15, 19, 32, 0.8)',
                backdropFilter: 'blur(12px)',
                border: '1px solid var(--border-default)',
              }}
            />
          </div>
          {controls}
        </div>

        <div className="mb-8 pt-2" style={{ borderTop: '1px solid var(--border-subtle)' }}>
          <h2 className="text-lg font-bold text-white mt-6" style={{ fontFamily: 'var(--font-display)' }}>
            {vertical?.label || 'Listings'}
          </h2>
          <p className="text-xs mt-1" style={{ color: 'var(--text-tertiary)' }}>
            {vertical?.blurb} <KindContract vertical={vertical} />
          </p>
          {vertical?.hostVisibility && (
            <p className="text-xs mt-1" style={{ color: '#FBBF24' }}>
              {vertical.hostVisibility}
            </p>
          )}
          <p className="text-xs mt-1" role="status" style={{ color: 'var(--text-tertiary)' }}>
            {count}
          </p>
        </div>

        {children}
      </div>
    </div>
  );
}
