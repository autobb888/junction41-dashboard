import { otherKinds, parentOf, wholeName, whyNoTick } from '../../utils/newName';
import { KIND_LABEL } from './kindLabel';

/**
 * The same name for other kinds of seller, taken with one approval. Each whole name has its own answer (`answers`, as namesFrom gives them) and its own tick.
 * Not here where all of them would stand below one parent.
 */
export default function MoreNames({ kinds, kind, name, answers, ticked, onTick }) {
  const others = otherKinds(kinds, kind);
  if (!others.length) return null;
  const full = (other) => wholeName(name || 'yourname', parentOf(kinds, other));
  return (
    <fieldset className="mb-5 rounded-lg border border-white/10 p-4 min-w-0">
      <legend className="px-1 text-sm font-medium text-gray-300">Your name for other kinds too?</legend>
      <p className="text-xs text-gray-400 mb-3">
        One name sells one kind. Somebody else can take <span className="font-mono break-words">{name || 'yourname'}</span> with another ending, for instance{' '}
        <span className="font-mono break-words">{full(others.find((other) => parentOf(kinds, other) !== parentOf(kinds, kind)))}</span>, and people may take the two of you for one. If you plan to sell more, take
        them now: one approval, and all of them are yours.
      </p>
      <ul className="space-y-2">
        {others.map((other) => {
          const answer = name ? answers[full(other)] : null;
          const isTicked = ticked.includes(other);
          const why = whyNoTick(kinds, kind, ticked, other) ?? (answer && answer.state !== 'free' ? answer.words : null);
          return (
            <li key={other}>
              <label className="flex items-start gap-2.5 text-sm">
                <input type="checkbox" className="mt-1" checked={isTicked && !why} disabled={Boolean(why)} onChange={() => onTick(other)} />
                <span className="min-w-0">
                  <span className="text-gray-200">{KIND_LABEL[other]}</span>{' '}
                  <span className="font-mono text-xs break-words text-gray-400">{full(other)}</span>
                  {why ? <span className="block text-xs text-gray-400">{why}</span> : answer && <span className="text-xs text-green-400"> {answer.words}</span>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
