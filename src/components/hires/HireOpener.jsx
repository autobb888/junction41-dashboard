import { useEffect, useRef, useState } from 'react';
import useHireKey from '../../hooks/useHireKey';
import { hireWords, monthNow, monthOf } from '../../hires/words';
import { sealedCommand } from '../../utils/sealedHire';
import DispatcherCommand from '../DispatcherCommand';
import HireKey from './HireKey';

const OPENING = <p role="status">Opening this hire…</p>;

const ByProgram = ({ job }) => (
  <>
    <p>This hire was made with a program, and that program has its keys. With a dispatcher, this shows it:</p>
    <DispatcherCommand command={sealedCommand('show', job.id)} />
  </>
);

/** The key of its month, from the wallet that this hire was made with. */
function Locked({ job, hire: { number, isOther, look } }) {
  const hireKey = useHireKey({ jobId: job.id });
  const { is, ask, isOther: isNewKey } = hireKey;
  // A key that came while this stands here: the hire is looked at again with it. One that was here already has been tried.
  const isNew = useRef(!isOther);
  const [isTrying, setIsTrying] = useState(false);
  useEffect(() => {
    if (is === 'here' && isNew.current) {
      setIsTrying(true); // eslint-disable-line react-hooks/set-state-in-effect -- nothing is said about the new key before it was tried
      look().finally(() => setIsTrying(false));
    }
    isNew.current = is === 'making' || is === 'asked';
  }, [is]); // eslint-disable-line react-hooks/exhaustive-deps
  if (isTrying) return OPENING;
  if (isOther && is === 'here') {
    return (
      <>
        <p>The key of this browser doesn&apos;t open this hire. It was made with another wallet.</p>
        {isNewKey && <p role="status">{`This is another key than this browser had for ${monthOf(number)}, and it doesn't open this hire either. If both scans were with the wallet that you ordered with, tell us.`}</p>}
        <button type="button" className="btn-secondary" onClick={() => ask({ isAnother: true })}>Use another wallet</button>
      </>
    );
  }
  return (
    <>
      {number !== monthNow() && <p>{`This hire is from ${monthOf(number)}. Each month has a key of its own, so your wallet has to make that one again. It is the same key as then.`}</p>}
      <HireKey hireKey={isOther ? { ...hireKey, ask: () => ask({ isAnother: true }) } : hireKey} />
    </>
  );
}

/** Stands where the conversation of a sealed hire goes, until this browser can open it. `hire`: what useSealedHire gives. */
export default function HireOpener({ job, hire }) {
  if (hire.is === 'looking') return OPENING;
  if (hire.is === 'failed') {
    return (
      <>
        <p role="alert">{hireWords(hire.problem)}</p>
        <button type="button" className="btn-secondary" onClick={hire.look}>Try again</button>
        {job.hire?.form !== 'signdata' && <ByProgram job={job} />}
      </>
    );
  }
  if (hire.byProgram) return <ByProgram job={job} />;
  return <Locked job={job} hire={hire} />;
}
