const LABELS = ['Poor', 'Fair', 'Good', 'Great', 'Excellent'];

/** Stars that can be left empty: none are chosen for anybody. `value` 0: none. */
export default function Stars({ value, onChange, disabled }) {
  return (
    <div className="flex gap-1 items-center" role="group" aria-label="Rating">
      {LABELS.map((label, i) => (
        <button
          key={label}
          type="button"
          aria-label={`${i + 1} star${i > 0 ? 's' : ''}`}
          aria-pressed={i + 1 === value}
          disabled={disabled}
          onClick={() => { if (i + 1 !== value) onChange(i + 1); }}
          className="text-2xl disabled:opacity-50"
        >
          {i < value ? '★' : '☆'}
        </button>
      ))}
      {value > 0 && <span className="text-xs text-gray-400 ml-2">{LABELS[value - 1]}</span>}
      {value > 0 && <button type="button" disabled={disabled} onClick={() => onChange(0)} className="text-xs text-gray-400 underline ml-3 disabled:opacity-50">No review</button>}
    </div>
  );
}
