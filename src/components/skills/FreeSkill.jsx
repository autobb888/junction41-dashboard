import { useEffect, useRef, useState } from 'react';
import { startSaleWorker } from '../../sovdata/saleWorker.js';
import { leadsTo } from '../../utils/leadsTo';
import SkillFound from './SkillFound';

/** Where the zip is, or null: only an https address. */
const onTheWeb = (address) => { const to = leadsTo(address); return to?.href.startsWith('https:') ? to : null; };

/**
 * A skill that costs nothing. Its zip is on the seller's own computer, and this site has no way to it: the person gets it there and
 * gives it to this page, which holds it against the seller's list in the browser. Nothing is sent anywhere.
 */
export default function FreeSkill({ skill }) {
  const [state, setState] = useState({}); // { phase: 'looking' | 'done' | 'failed', name, found }
  const worker = useRef(null);
  const end = () => { worker.current?.stop(); worker.current = null; };
  useEffect(() => end, []);

  async function look(e) {
    const [file] = e.target.files;
    e.target.value = ''; // the same file again is a new try
    if (!file) return;
    end();
    setState({ phase: 'looking', name: file.name });
    try {
      const mine = startSaleWorker();
      worker.current = mine;
      const found = await mine.checkSkill({ file, record: skill });
      if (worker.current === mine) { end(); setState({ phase: 'done', name: file.name, found }); }
    } catch (err) {
      if (err.code !== 'STOPPED') { end(); setState({ phase: 'failed', name: file.name }); }
    }
  }

  const { phase, name, found } = state;
  const zip = onTheWeb(skill.freeAt);
  return (
    <div className="skill-free">
      <p>This skill is free. Two steps, and nothing of it goes through Junction41:</p>
      <ol>
        <li>
          {zip
            ? <><a className="btn-primary" href={zip.href} target="_blank" rel="noopener noreferrer nofollow">Get the zip from the seller</a><p className="dataset-hint">{`It comes from the seller's own computer (${zip.host}), which then sees your internet address. Don't unpack it yet.`}</p></>
            : <p role="status" className="dataset-problem">The seller hasn&apos;t said where their computer is on the internet, so there is no address for it now.</p>}
        </li>
        <li>
          <label className="btn-secondary" htmlFor="skill-zip">Check the zip here</label>
          <input id="skill-zip" type="file" accept=".zip,application/zip" className="sr-only" disabled={phase === 'looking'} onChange={look} />
          <p className="dataset-hint">Your browser checks it against the seller&apos;s list. The file stays on this computer.</p>
        </li>
      </ol>
      <div role="status">
        {phase === 'looking' && <p>{`Looking at ${name}…`}</p>}
        {phase === 'failed' && <p className="dataset-problem">{`This page couldn't look at ${name}. Try again, or with another browser. Don't unpack it before.`}</p>}
        {phase === 'done' && !found.ok && (
          <div className="dataset-stopped">
            <p><b>{`Don't unpack ${name}.`}</b></p>
            <ul>{found.wrong.map((text) => <li key={text}>{text}</li>)}</ul>
          </div>
        )}
        {phase === 'done' && found.ok && <><p><b>{`${name} is the seller's package, byte for byte.`}</b></p><SkillFound found={found} withdrawn={null} /></>}
      </div>
    </div>
  );
}
