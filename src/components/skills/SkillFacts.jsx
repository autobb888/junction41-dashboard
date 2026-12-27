import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDisplayName } from '../../context/IdentityContext';
import { NEEDS, RESULTS, RESULT_REASONS, SAYS } from '../../sovskills/index.ts';
import { fileSize } from '../../utils/chatMessage';
import { formatDate } from '../../utils/date';
import { foundText } from '../../utils/listing';
import { shown } from '../../utils/visibleText';
import WarningBadge from '../WarningBadge';

const FILES_SHOWN = 20;

/** What it needs, in the seller's words: four lists, and an empty one says so. */
export function SkillNeeds({ needs }) {
  return (
    <section className="card" aria-label="What it needs">
      <h2>What it needs</h2>
      <p>The seller says so. When you open the file, your browser holds it against the scripts.</p>
      <dl className="skill-needs">
        {Object.entries(NEEDS).map(([need, { title }]) => (
          <div key={need}>
            <dt>{title}</dt>
            {needs[need].length === 0 ? <dd>{SAYS.none}</dd> : needs[need].map((entry) => <dd key={entry}><code>{shown(entry)}</code></dd>)}
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Every file with its size and its fingerprint, scripts first. Pictures are only listed. */
export function SkillFiles({ files }) {
  const [all, setAll] = useState(false);
  const scripts = files.filter((f) => f.isScript).length;
  return (
    <section className="card" aria-label="Files">
      <h2>{`Files (${files.length})`}</h2>
      <p>{scripts === 0 ? 'None of them is a script.' : `${scripts === 1 ? '1 of them is a script, which' : `${scripts} of them are scripts, which`} your AI program can start. Scripts stand first.`}</p>
      <ul className="skill-files">
        {(all ? files : files.slice(0, FILES_SHOWN)).map((f) => (
          <li key={f.path}>
            <b>{shown(f.path)}</b>
            {f.isScript && <span className="skill-script">script</span>}
            <span>{fileSize(f.size)}</span>
            <code title="SHA-256">{f.sha256}</code>
          </li>
        ))}
      </ul>
      {!all && files.length > FILES_SHOWN && <button type="button" className="btn-secondary" onClick={() => setAll(true)}>{`Show all ${files.length} files`}</button>}
    </section>
  );
}

/** A phone doesn't sign the text itself but its fingerprint, as a data packet, and Junction41 writes that before the signature. */
const byPhone = (signature) => signature.startsWith('dp1:');

function Result({ is: { signer, result, reason, report, signedAt, text, signature } }) {
  const name = useDisplayName(signer);
  return (
    <li data-warns={result === 'warning' || undefined}>
      <p><b>{RESULTS[result] ?? shown(result)}</b>{reason && ` ${RESULT_REASONS[reason] ?? shown(reason)}`}</p>
      <p className="dataset-hint"><Link to={`/sovagent/${encodeURIComponent(signer)}`}>{name}</Link><WarningBadge account={signer} name={name} />{`, ${formatDate(signedAt * 1000)}`}</p>
      <details>
        <summary>What they signed</summary>
        <code>{shown(text)}</code>
        <code>{shown(signature)}</code>
        {byPhone(signature) && <p className="dataset-hint">Signed with a phone. To check it yourself, take the signature without dp1: and hold it against the SHA-256 of the text (datahash of verifysignature).</p>}
        {report && <p className="dataset-hint">They wrote a report and keep it. Ask them for it: the text above has its fingerprint.</p>}
      </details>
    </li>
  );
}

/** What others found in exactly this package. They signed it, and Junction41 only keeps it. `children`: where whoever reads this can say it too. */
export function SkillResults({ found, results, children }) {
  const more = found.nothing + found.warnings - results.length;
  return (
    <section className="card" aria-label="What others found">
      <h2>What others found</h2>
      <p>{foundText(found)}{results.length > 0 && ' Each of them signed for exactly this edition. Ask yourself whose word counts for you.'}</p>
      {results.length > 0 && <ul className="skill-results">{results.map((r) => <Result key={r.signer} is={r} />)}</ul>}
      {more > 0 && <p className="dataset-hint">{`These are the newest. There ${more === 1 ? 'is 1' : `are ${more}`} more.`}</p>}
      {children}
    </section>
  );
}
