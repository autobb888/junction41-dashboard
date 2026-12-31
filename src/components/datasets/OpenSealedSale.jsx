import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { askHires } from '../../hires/hireWorker.js';
import { hireWords, isAlarm } from '../../hires/words.js';
import { setFoundHere } from '../../hooks/useFoundHere';
import { useHireFailed } from '../../hooks/useHireFailed';
import { linksTo, tellFound, useOpened } from '../../hooks/useOpened';
import { setSavedHere, useSavedHere } from '../../hooks/useSavedHere';
import { useStep } from '../../hooks/useStep';
import { fileSize, isMuchForPhone } from '../../utils/chatMessage';
import { saidOf } from '../../utils/goods';
import { DisputeIfItStays, DisputeWay, Found, Next, Working } from './SaleParts';

const START = { phase: 'idle', partsHere: 0 };
/** Then what the seller stored can't be what was ordered, and the buyer needs no further proof to say so. */
const IS_THE_SELLERS = ['CANNOT_OPEN', 'HIRE_SALE_LIST'];
/** Junction41 doesn't have what the seller signed for, or nobody can tell yet: that can pass by itself, and it can stay so until no dispute can be opened any more. */
const CAN_STAY = ['HIRE_SALE_PARTS', 'HIRE_DELIVERY_CHANGED', 'DELIVERY_UNPROVEN', 'DELIVERY_MISSING', 'SALE_RECORD_GONE'];
const DOES_NOT_OPEN = "It doesn't open with the key of this order.";

/**
 * Opens what a sealed order bought, once it is paid. The worker of the hires has the key: it downloads, opens and checks it (src/hires/sale.js), and the page gets
 * the files. No scan is needed for it. The parts that have come stay in the worker when a download breaks off.
 *
 * `job` is the one of agreedJob, with what was ordered. The rest is as for OpenSale.jsx: `canOpen` false means that Junction41 has deleted its copy, and what is open
 * here or on its way stays. `onUpdate` reads the order again. `onDispute` opens a dispute. `onUnsaved` hears whether something would be lost if this went.
 */
export default function OpenSealedSale({ job, canOpen, onUpdate, onDispute, onUnsaved }) {
  const { user } = useAuth();
  const failed = useHireFailed();
  const { sale } = job;
  const place = `${user?.verusId}/${job.id}`;
  // { phase: 'idle' | 'working' | 'done' | 'failed', at, result, files, problem, partsHere, delivery }
  const [state, setState] = useState(START);
  const [stateOf, setStateOf] = useState(place);
  if (stateOf !== place) { // somebody else is signed in, or nobody: nothing of the one before may show
    setStateOf(place);
    setState(START);
  }
  const { phase, at, result, files, problem, partsHere, delivery } = state;
  const isOld = phase === 'done' && delivery !== sale.deliveryNumber; // the seller has sent it again since: what is open here is the first one
  const saved = useSavedHere(job.id);
  const step = useStep(phase === 'idle' ? null : phase);
  const turn = useRef(0); // what an older one still brings is dropped
  useEffect(() => () => { turn.current += 1; }, [place]);
  useOpened(job, { place, files, onUnsaved, isUnsaved: phase === 'working' || (partsHere > 0 && canOpen) || (phase === 'done' && !saved && files.length > 0) });

  async function open() {
    const mine = turn.current += 1;
    const isMine = () => turn.current === mine;
    if (isOld) setSavedHere(job.id, false); // that was the first one
    let heard = { part: partsHere };
    setState({ ...START, phase: 'working' });
    try {
      const { blobs, record, deliveryNumber, ...found } = await askHires('openSale', { jobId: job.id }, (news) => {
        heard = news;
        if (isMine()) setState({ ...START, phase: 'working', at: news });
      });
      if (!isMine()) return;
      setState({ ...START, phase: 'done', result: found, files: linksTo(record, blobs), delivery: deliveryNumber });
      tellFound(job, found);
    } catch (e) {
      if (!isMine()) return;
      setState({ ...START, phase: 'failed', problem: e, partsHere: heard.part < heard.of ? heard.part : 0 });
      if (IS_THE_SELLERS.includes(e.code)) setFoundHere(job.id, { ok: false, says: [e.code === 'CANNOT_OPEN' ? DOES_NOT_OPEN : hireWords(e)] });
      failed(e, place);
      onUpdate();
    }
  }

  if (!canOpen && !['working', 'done'].includes(phase)) return null;
  return (
    <div {...step} className={`sale-open${phase === 'done' ? ' dataset-step' : ''}`}>
      {phase !== 'done' && Boolean(sale.bytes) && <p>{`${fileSize(sale.bytes)} to download.${isMuchForPhone(sale.bytes) ? ' That is a lot for a phone, and it may stop halfway. A computer is better for it: open this hire there with one more scan.' : ''}`}</p>}
      <div role="status" className="sale-found">
        {phase === 'working' && <Working at={at} />}
        {phase === 'done' && <Found sale={sale} result={result} />}
      </div>
      {at && at.part < at.of && <progress value={at.done} aria-label="Downloaded" />}
      {phase === 'done' && <Next job={job} result={result} files={files} onDispute={onDispute} saved={saved} isLast={!canOpen} />}
      {isOld && canOpen && <p>{saidOf(sale, 'The seller has sent the data again. What is open here is what they sent first. If you want to keep it, save it before you open the new data.')}</p>}
      {problem && !isAlarm(problem) && <p role="alert" className="dataset-problem">{saidOf(sale, hireWords(problem))}</p>}
      {partsHere > 0 && <p>What has come so far stays here until you load this page again: opening it once more goes on from there.</p>}
      {IS_THE_SELLERS.includes(problem?.code) && <DisputeWay job={job} onDispute={onDispute} />}
      {CAN_STAY.includes(problem?.code) && <DisputeIfItStays job={job} />}
      {(['idle', 'failed'].includes(phase) || (isOld && canOpen)) && <div className="dataset-check"><button type="button" className="btn-primary" onClick={open}>{saidOf(sale, `${isOld ? 'Open the new' : 'Open your'} data`)}</button></div>}
    </div>
  );
}
