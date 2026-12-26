import { useEffect, useRef, useState } from 'react';
import { startSaleWorker } from '../../sovdata/saleWorker.js';
import SkillFound from './SkillFound';

const isOnTheWeb = (address) => typeof address === 'string' && address.startsWith('https://');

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
  return (
    <div className="skill-free">
      <p>This skill is free. Two steps, and nothing of it goes through Junction41:</p>
      <ol>
        <li>
          {isOnTheWeb(skill.freeAt)
            ? <><a className="btn-primary" href={skill.freeAt} target="_blank" rel="noopener noreferrer">Get the zip from the seller</a><p className="dataset-hint">It comes from the seller&apos;s own computer, which then sees your internet address. Don&apos;t unpack it yet.</p></>
            : <p role="status" className="dataset-problem">The seller hasn&apos;t said where their computer is on the internet, so there is no address for it now.</p>}
        </li>
        <li>
          <label className="btn-secondary" htmlFor="skill-zip">Check the zip here</label>
          <input id="skill-zip" type="file" accept=".zip,application/zip" className="sr-only" disabled={phase === 'looking'} onChange={look} />
          <p className="dataset-hint">Your browser holds it against the seller&apos;s list. The file stays on this computer.</p>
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
