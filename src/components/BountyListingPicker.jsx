/**
 * The bounty apply form's listing picker. `listings` is null while loading. `loadError` is set
 * when the fetch failed, which is not the same as having no listing: the picker then says so and
 * offers a retry (J41 1.2b minor). `disabled` locks it while a Verus Mobile confirm runs (Task 11a).
 */
export default function BountyListingPicker({ listings, loadError, onRetry, value, onChange, disabled }) {
  const placeholder = loadError ? "Couldn't load listings" : listings === null ? 'Loading your listings...' : 'Select a listing';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: 'var(--text-secondary)' }}>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        Apply with listing
        <select
          value={value}
          onChange={onChange}
          disabled={disabled}
          style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border-default)', backgroundColor: 'var(--bg-inset)', color: 'var(--text-primary)', fontSize: 14 }}
        >
          <option value="">{placeholder}</option>
          {(listings || []).map(s => (
            <option key={s.id} value={s.id}>{s.name} ({s.price} {s.currency})</option>
          ))}
        </select>
      </label>
      {loadError && (
        <span role="alert" style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#F87171' }}>
          {loadError}.
          <button
            type="button"
            onClick={onRetry}
            style={{ padding: '2px 10px', borderRadius: 6, border: '1px solid rgba(248,113,113,0.4)', background: 'transparent', color: '#F87171', fontSize: 12, cursor: 'pointer' }}
          >
            Retry
          </button>
        </span>
      )}
      {!loadError && listings && listings.length === 0 && (
        <span style={{ color: 'var(--text-tertiary)' }}>You have no active sovagent listing. Create one in My Services first; its price must be at or below the bounty.</span>
      )}
    </div>
  );
}
