import { SAYS } from '../../sovskills/index.ts';

/** How somebody adds a skill on their own. This site never does it, and starts nothing. */
function ByHand() {
  return (
    <details className="skill-by-hand">
      <summary>How to add it to your AI program</summary>
      <ol>
        <li>Unpack the zip into a new, empty folder, and not into the folder of your AI program.</li>
        <li>Read SKILL.md and every script. What stands in red here acts without asking you.</li>
        <li>If you want it, copy its folder into the skill folder of your AI program. Its own help says where that is.</li>
      </ol>
      <p>It stays as it is: nothing updates it by itself.</p>
    </details>
  );
}

/**
 * What the check in this browser showed of a package that is what its page says (sovdata/skillCheck.js). First what acts by itself, in red,
 * then what the seller didn't say. `withdrawn`: why nobody can get it any more, or null.
 */
export default function SkillFound({ found: { files, notSaid, acts, more }, withdrawn }) {
  return (
    <div className="skill-found">
      {withdrawn && <p role="alert" className="dataset-problem">{`This skill was withdrawn on ${withdrawn.day}. ${withdrawn.says}`}</p>}
      <p>{`${files === 1 ? 'Its one file is the one' : `Its ${files} files are the ones`} on the seller's list. ${SAYS.notLookedAt}`}</p>
      {acts.length > 0 && (
        <section aria-label="What acts by itself" className="skill-acts">
          <h4>This acts by itself</h4>
          <ul>
            {acts.map((act, i) => (
              <li key={i}>
                <p>{`${act.file}${act.line ? `, line ${act.line}` : ''}: ${act.message}`}</p>
                {act.text && <code>{act.text}</code>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {notSaid.length > 0 && (
        <section aria-label="What the seller didn't say">
          <h4>What the seller didn&apos;t say</h4>
          <ul>{notSaid.map((text, i) => <li key={i}>{text}</li>)}</ul>
        </section>
      )}
      {more && <p>{SAYS.more}</p>}
      <p className="dataset-hint">{SAYS.careless}</p>
      <ByHand />
    </div>
  );
}
