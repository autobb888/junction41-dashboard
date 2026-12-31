import { CATEGORIES } from './categories';

const countOf = (counts, cat) => counts[cat.id] || counts[cat.name.toLowerCase()] || 0;

function Chip({ label, count, on, small, onClick }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`${small ? 'px-2.5 py-1' : 'px-3 py-1.5'} rounded-full text-xs font-medium transition-colors whitespace-nowrap`}
      style={{
        background: on ? 'rgba(52, 211, 153, 0.12)' : 'transparent',
        color: on ? 'var(--accent)' : 'var(--text-secondary)',
        border: `1px solid ${on ? 'rgba(52, 211, 153, 0.3)' : 'var(--border-subtle)'}`,
      }}
    >
      {label}
      {count > 0 && <span className="ml-1.5 tabular-nums" style={{ color: 'var(--text-tertiary)' }}>{Number(count).toLocaleString()}</span>}
    </button>
  );
}

/**
 * The categories as one line above the cards, so that the cards have the whole width. Only those that have a listing, the fullest first, and the
 * one that is chosen; while nobody knows how many there are (`counts` is empty), all of them. Under a chosen one stand its own parts.
 */
export default function CategoryRow({ total, counts = {}, selected, onSelect, selectedSub, onSubSelect, subCounts = {} }) {
  const known = CATEGORIES.some((cat) => countOf(counts, cat) > 0);
  const shown = known
    ? CATEGORIES.filter((cat) => countOf(counts, cat) > 0 || cat.id === selected).sort((a, b) => countOf(counts, b) - countOf(counts, a))
    : CATEGORIES;
  const chosen = CATEGORIES.find((cat) => cat.id === selected);
  const parts = chosen ? chosen.subs.filter((sub) => subCounts[chosen.id]?.[sub] > 0 || sub === selectedSub) : [];
  return (
    <div className="hidden lg:block" role="group" aria-label="Categories">
      <div className="flex flex-wrap gap-1.5">
        <Chip label="All" count={total} on={!selected} onClick={() => onSelect(null)} />
        {shown.map((cat) => <Chip key={cat.id} label={cat.name} count={countOf(counts, cat)} on={selected === cat.id} onClick={() => onSelect(selected === cat.id ? null : cat.id)} />)}
      </div>
      {parts.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {parts.map((sub) => <Chip key={sub} small label={sub} count={subCounts[chosen.id]?.[sub]} on={selectedSub === sub} onClick={() => onSubSelect(selectedSub === sub ? null : sub)} />)}
        </div>
      )}
    </div>
  );
}
