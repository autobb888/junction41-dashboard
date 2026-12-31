import { AtSign } from 'lucide-react';
import { NATIVE_CURRENCY } from '../utils/currency';
import CopyButton from './CopyButton';

const RED = 'var(--status-error)';

/** One parent of names: { text, isShort }. `namesLeft` null: it says no number. */
function told({ parent, missing, namesLeft }) {
  const nobody = `Below ${parent} nobody gets a name now`;
  const more = 'Send more to it, and what waits goes on by itself.';
  if (missing === 'tokens') return { isShort: true, text: `${nobody}: the address has no ${parent.replace('@', '')} tokens left. ${more}` };
  if (missing === 'coins') return { isShort: true, text: `${nobody}: the address has no ${NATIVE_CURRENCY} left. ${more}` };
  if (missing === 'not_ready') return { isShort: true, text: `${nobody}: ${parent} isn't registered, or isn't a token yet.` };
  if (missing) return { isShort: true, text: `${nobody} (${missing}).` };
  if (namesLeft === 0) return { isShort: true, text: `Below ${parent} a name can still be registered, but there is no ${NATIVE_CURRENCY} for its first coins. Send more to the address.` };
  return { isShort: false, text: `Below ${parent} it is enough for ${namesLeft === null ? 'any number of names' : `${namesLeft.toLocaleString('en-US')} more name${namesLeft === 1 ? '' : 's'}`}.` };
}

/** `namePocket` of the admin stats: the one address that pays for new names, and for how many it is enough. Null when the server couldn't look. */
export default function NamePocket({ pocket }) {
  if (pocket === undefined) return null; // a server that doesn't know it yet
  const lines = (pocket?.parents ?? []).map((one) => ({ parent: one.parent, ...told(one) }));
  const [short, enough] = [lines.filter((l) => l.isShort), lines.filter((l) => !l.isShort)];
  const list = (rows) => rows.map((l) => <li key={l.parent} className="break-words">{l.text}</li>);
  return (
    <section aria-label="What pays for new names" className="rounded-xl border p-5 space-y-3 text-sm" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
      <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
        <AtSign size={18} aria-hidden="true" style={{ color: short.length || !pocket ? RED : 'var(--status-success)' }} />
        What pays for new names
      </h2>
      {!pocket && <p role="alert" style={{ color: RED }}>Junction41 couldn&apos;t look at the address that pays for new names. Nobody knows whether it has enough.</p>}
      {pocket && <p>One address pays: <span className="font-mono text-xs break-all" style={{ color: 'var(--text-primary)' }}>{pocket.address}</span> <CopyButton text={pocket.address} label="Copy" name="Copy the address that pays for new names" /></p>}
      {short.length > 0 && <ul role="alert" className="space-y-1" style={{ color: RED }}>{list(short)}</ul>}
      {enough.length > 0 && <ul className="space-y-1">{list(enough)}</ul>}
    </section>
  );
}
