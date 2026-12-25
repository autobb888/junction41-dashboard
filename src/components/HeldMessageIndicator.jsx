import { Clock } from 'lucide-react';

/** For the sender of a message that SovGuard stopped. `why`: it can't be let through, for this reason. */
export default function HeldMessageIndicator({ why }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px',
      alignSelf: 'center', maxWidth: '80%',
      borderRadius: 8, background: 'var(--bg-overlay)',
      border: '1px solid var(--border-subtle)',
      animation: 'fadeIn 0.3s ease-out',
    }}>
      <Clock size={14} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--text-muted)' }} />
      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
        {why || 'SovGuard stopped this message. The buyer has 24 hours to let it through. Without the buyer\'s yes it is not delivered.'}
      </span>
    </div>
  );
}
