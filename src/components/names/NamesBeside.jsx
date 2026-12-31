import { Link } from 'react-router-dom';
import { isOnItsWay, nameSaid, namesOf } from '../../utils/newName';
import { KIND_LABEL } from './kindLabel';

const isRefused = (n) => n.status === 'refused' || n.status === 'failed';
const Line = ({ name, children }) => <li><span className={`break-words text-gray-200 ${name.identity ? 'font-mono' : ''}`}>{name.identity ?? KIND_LABEL[name.kind] ?? name.kind}</span>{children}</li>;
const Now = ({ names }) => (
  <ul className="mt-1 space-y-1 text-sm">
    {names.map((n) => (
      <Line key={n.identity ?? n.kind} name={n}>
        <span className={`text-xs ${isRefused(n) ? 'text-amber-300' : isOnItsWay(n) ? 'text-gray-400' : 'text-green-400'}`}>: {nameSaid(n)}</span>
      </Line>
    ))}
  </ul>
);

/** What else one approval is for, and what it isn't for. The phone shows only the main name of a set, so it stands beside the code (`lead`). `main`: that name. */
export function NamesBeside({ main, names, lead }) {
  const others = names.filter((n) => n.identity !== main);
  if (!others.length) return null;
  const [got, not] = [others.filter((n) => !isRefused(n)), others.filter(isRefused)];
  return (
    <div className="bg-white/[0.03] rounded-lg p-4 text-xs text-gray-400 mb-6">
      {got.length > 0 && (
        <>
          <p>{lead}</p>
          <ul className="mt-2 space-y-1">{got.map((n) => <Line key={n.kind} name={n} />)}</ul>
        </>
      )}
      {not.length > 0 && (
        <>
          <p className={got.length ? 'mt-3' : ''}>Not these:</p>
          <ul className="mt-2 space-y-1">{not.map((n) => <Line key={n.kind} name={n}>: {n.message}</Line>)}</ul>
        </>
      )}
    </div>
  );
}

/** After it: how far each name is. `canLink`: Junction41 can show that they belong together. */
export function NamesNow({ names, canLink = false }) {
  if (names.length < 2) return null;
  return (
    <div>
      <span className="text-gray-400 text-sm">All your names</span>
      <Now names={names} />
      {canLink && names.filter((n) => !isRefused(n)).length > 1 && (
        <p className="mt-2 text-xs text-gray-400">Nobody sees that they belong together, and each has its own stars. If buyers should see it, sign in and link them on <Link to="/my-brand" className="text-verus-blue">your page</Link>.</p>
      )}
    </div>
  );
}

/** What came of the codes from before the one on the page (`earlier`, useNewNames): one that was approved goes on by itself, whatever the page shows. */
export function EarlierNames({ earlier }) {
  const names = [...new Map(earlier.flatMap(namesOf).map((n) => [n.identity ?? n.kind, n])).values()]; // of two codes for one name the later one counts
  if (!names.length) return null;
  return (
    <div role="status" className="mb-6 bg-white/[0.03] rounded-lg p-4">
      <span className="text-gray-400 text-sm">Your names so far</span>
      <Now names={names} />
    </div>
  );
}
