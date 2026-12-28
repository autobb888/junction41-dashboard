import { BY_HAND, useCopy } from '../hooks/useCopy';

/** Each is 24 px high and wide at least, so a finger finds it. */
const LOOKS = {
  dark: 'inline-flex items-center justify-center min-h-6 min-w-6 text-xs text-gray-300 hover:text-white px-1.5 py-0.5 bg-gray-800 rounded transition-colors',
  pill: 'flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors bg-teal-600/20 hover:bg-teal-600/30 text-teal-300',
  icon: 'inline-flex flex-shrink-0 items-center justify-center min-w-6 h-6 rounded text-gray-400 hover:text-teal-400 transition-colors',
};

/** `name`: what a screen reader says, where the label alone doesn't say it. `done`: what stands there for two seconds once it is copied. */
export default function CopyButton({ text, label = '📋 Copy', done = <span className="text-green-400">✓ Copied!</span>, name, className = '', variant = 'dark' }) {
  const [outcome, copy] = useCopy();
  const press = (e) => { e.preventDefault(); e.stopPropagation(); copy(text); };

  return (
    <button type="button" onClick={press} title={variant === 'icon' ? name : undefined} aria-label={{ copied: 'Copied', failed: BY_HAND }[outcome] ?? name} className={`${LOOKS[variant] ?? LOOKS.dark} ${className}`}>
      {outcome === 'copied' ? done : outcome === 'failed' ? <span className="text-xs text-amber-300 whitespace-nowrap">{BY_HAND}</span> : label}
    </button>
  );
}
