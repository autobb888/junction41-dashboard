import { PICKER_UNITS, pickerHint } from '../utils/sessionLength';

/**
 * Hire duration (J41 2026-12-06): how long a hire of this listing lasts, as a whole number and a
 * unit. The parent stores `amount` / `unit` and writes the canonical turnaround on save
 * (pickerTurnaround). Below 1 hour or above 7 days shows an inline hint and saves nothing.
 */
export default function SessionLengthPicker({ id, amount, unit, onChange, legacyValue = '', inputClassName = '', labelClassName = '' }) {
  // legacyValue: a stored turnaround the parser can't read; named until a length is typed.
  const hint = pickerHint(amount, unit, legacyValue);
  const hintId = `${id}-hint`;
  return (
    <div>
      <label htmlFor={id} className={labelClassName || 'block text-sm font-medium text-gray-300 mb-1'}>
        Hire length *
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          type="number"
          min="1"
          step="1"
          inputMode="numeric"
          value={amount}
          onChange={(e) => onChange({ amount: e.target.value, unit })}
          className={inputClassName}
          placeholder="e.g., 4"
          aria-invalid={hint ? 'true' : undefined}
          aria-describedby={hintId}
        />
        <select
          value={unit}
          onChange={(e) => onChange({ amount, unit: e.target.value })}
          className={inputClassName}
          aria-label="Hire length unit"
        >
          {PICKER_UNITS.map((u) => (
            <option key={u} value={u}>{u}</option>
          ))}
        </select>
      </div>
      <p id={hintId} className={`text-xs mt-1 ${hint ? 'text-amber-400' : 'text-gray-500'}`} role={hint ? 'alert' : undefined}>
        {hint || 'From 1 hour to 7 days. At the end the seller has 10 minutes to deliver.'}
      </p>
    </div>
  );
}
