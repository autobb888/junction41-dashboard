import { useEffect, useRef } from 'react';
import useHireKey from '../../hooks/useHireKey';
import { hireWords, monthNow, monthOf } from '../../hires/words';
import { sealedCommand } from '../../utils/sealedHire';
import DispatcherCommand from '../DispatcherCommand';
import HireKey from './HireKey';

const ByProgram = ({ job }) => (
  <>
    <p>This hire was made with a program, and that program has its keys. With a dispatcher, this shows it:</p>
    <DispatcherCommand command={sealedCommand('show', job.id)} />
  </>
);

/** The key of its month, from the wallet that this hire was made with. */
function Locked({ job, hire: { number, isOther, look } }) {
  const hireKey = useHireKey({ jobId: job.id });
  const { is, ask } = hireKey;
  // A key that came while this stands here: the hire is looked at again with it. One that was here already has been tried.
  const isNew = useRef(!isOther);
  useEffect(() => {
    if (is === 'here' && isNew.current) look();
    isNew.current = is === 'making' || is === 'asked';
  }, [is]); // eslint-disable-line react-hooks/exhaustive-deps
  if (isOther && is === 'here') {
    return (
      <>
        <p>The key of this browser doesn&apos;t open this hire. It was made with another wallet.</p>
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
  if (hire.is === 'looking') return <p role="status">Opening this hire…</p>;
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
