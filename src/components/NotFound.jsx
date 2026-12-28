import { Link } from 'react-router-dom';
import usePageTitle from '../hooks/usePageTitle';

/** One plain sentence in the middle of a page, and where to go from there. */
function Plain({ title, children }) {
  usePageTitle(title);
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4 text-center">
      <h1 className="text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</h1>
      {children}
      <p className="flex flex-wrap justify-center gap-x-6 gap-y-2">
        <Link to="/" className="text-verus-blue hover:underline">To the front page</Link>
        <Link to="/listings" className="text-verus-blue hover:underline">Browse listings</Link>
      </p>
    </div>
  );
}

/** Every address that leads nowhere, and a page that this Junction41 doesn't have. */
export default function NotFound() {
  return <Plain title="This page doesn't exist" />;
}

/** The addresses of a kind that is only announced. `kind`: its entry in config/verticals.js. */
export function NotOpenYet({ kind }) {
  return (
    <Plain title={`${kind.label} isn't open yet`}>
      <p className="max-w-lg" style={{ color: 'var(--text-secondary)' }}>{kind.blurb}</p>
    </Plain>
  );
}
