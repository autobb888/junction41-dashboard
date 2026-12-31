import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { setFoundHere } from '../../hooks/useFoundHere';
import { linksTo, tellFound, useOpened } from '../../hooks/useOpened';
import { setSavedHere, useSavedHere } from '../../hooks/useSavedHere';
import { useStep } from '../../hooks/useStep';
import { browserProblem, startSaleWorker } from '../../sovdata/saleWorker.js';
import { fileSize, isMuchForPhone } from '../../utils/chatMessage';
import { failure, fetchWithin, PRESS_LIMIT_MS } from '../../utils/fetchWithin';
import { isSkill, saidOf } from '../../utils/goods';
import { keyOfSale, refusalText } from '../../utils/saleKey';
import SaleKeyStep from './SaleKeyStep';
import { DisputeWay, Found, Next, Working } from './SaleParts';

const LOOK_MS = 10_000;
const MOST_QUIET = 30; // looks without news from the worker. Counted, not read off a clock: while a phone sleeps nobody looks
const RELOAD = 'Nothing was saved. Reload the page, then open it again. If it says this again, use a computer.';
const OTHER_DEVICE = 'Nothing was saved. Open it again. If it says this again, use a computer: this device may not have the memory for it.';
const NO_WORKER = ['WORKER_FAILED', 'STOPPED', 'SEAL_LIB']; // it is gone or can't do it, and the parts that were here with it

const NOT_THERE = ['EDITION_NOT_FOUND', 'DATASET_NOT_FOUND', 'SKILL_NOT_FOUND'];

/** The dataset or the skill as it was in the edition that was bought: what comes is checked with it. An order of an older Junction41 doesn't say which of the two it is. */
async function fetchEdition({ sellerVerusId, datasetTerms, sale }) {
  const asSkill = () => fetchWithin(`/v1/skills/${sellerVerusId}/${datasetTerms.datasetId}?edition=${sale.edition}`, { ms: PRESS_LIMIT_MS });
  try {
    if (isSkill(sale)) return await asSkill();
    return await fetchWithin(`/v1/datasets/${sellerVerusId}/${datasetTerms.datasetId}?edition=${sale.edition}`, { ms: PRESS_LIMIT_MS }).catch((e) => {
      if (e.code !== 'EDITION_NOT_FOUND') throw e;
      return asSkill();
    });
  } catch (e) {
    throw NOT_THERE.includes(e.code) || e.status === 404 ? failure('NO_RECORD') : e;
  }
}

/**
 * Opens the data of a released order in this tab: download, open, check, and only then save. A worker does it, and is ended
 * after each time, with the key and all the memory it took; only with parts of a download that didn't end it waits for the next
 * press.
 *
 * `canOpen` false: Junction41 has deleted its copy. Then nothing is offered, but what is open here or on its way stays: nobody
 * can have it again. `onUpdate` reads the order again, also when something went wrong: it may have moved on, or the session has
 * ended. `onDispute` opens the window of a dispute. `onUnsaved` hears whether something would be lost if this went.
 */
export default function OpenSale({ job, canOpen, onUpdate, onDispute, onUnsaved }) {
  const { user } = useAuth();
  const { sale, sellerVerusId, datasetTerms } = job;
  const place = `${user?.verusId}/${sellerVerusId}/${sale.sale}`;
  const keptKey = () => keyOfSale(user?.verusId, job);
  const start = () => ({ phase: keptKey() ? 'idle' : 'scan' });
  // { phase: 'idle' | 'scan' | 'working' | 'done' | 'failed', at, result, files, problem, partsHere, delivery }
  const [state, setState] = useState(start);
  const [stateOf, setStateOf] = useState(place);
  if (stateOf !== place) { // somebody else is signed in, or nobody: nothing of the one before may show
    setStateOf(place);
    setState(start());
  }
  const { phase, at, result, files, problem, partsHere, delivery } = state;
  const isOld = phase === 'done' && delivery !== sale.deliveryNumber; // the seller has sent it again since: what is open here is the first one
  const saved = useSavedHere(job.id);
  const worker = useRef(null);
  const step = useStep(['idle', 'scan'].includes(phase) ? null : phase);

  function endWorker() {
    worker.current?.stop();
    worker.current = null;
  }
  // Whoever leaves this order, or signs out, takes the worker along.
  useEffect(() => endWorker, [place, job.id]);
  useEffect(() => { if (!canOpen && phase === 'failed') endWorker(); }, [canOpen, phase]); // the other parts don't come any more
  useOpened(job, { place, files, onUnsaved, isUnsaved: phase === 'working' || (partsHere > 0 && canOpen) || (phase === 'done' && !saved && files.length > 0) });

  async function open() {
    const lacks = browserProblem();
    if (lacks) {
      setState({ phase: 'failed', problem: failure(lacks) });
      return;
    }
    const ivkHex = keptKey();
    if (!ivkHex) {
      setState({ phase: 'scan' });
      return;
    }
    if (isOld) setSavedHere(job.id, false); // that was the first one
    const mine = worker.current ?? startSaleWorker();
    worker.current = mine;
    let heard = { part: partsHere ?? 0 };
    let quiet = 0;
    const limit = setInterval(() => {
      quiet += 1;
      if (quiet > MOST_QUIET) mine.stop();
    }, LOOK_MS);
    setState({ phase: 'working' });
    try {
      const record = await fetchEdition(job);
      const ordered = { jobHash: job.jobHash, terms: datasetTerms.canonical, rows: sale.rows, bytes: sale.bytes };
      const { blobs, ...found } = await mine.openSale({ jobId: job.id, ivkHex, sale: ordered, record }, (news) => {
        heard = news;
        quiet = 0;
        setState({ phase: 'working', at: news });
      });
      setState({ phase: 'done', result: { ...found, withdrawn: record.withdrawn }, files: linksTo(record, blobs), delivery: sale.deliveryNumber });
      tellFound(job, found);
      endWorker();
    } catch (e) {
      if (worker.current !== mine) return; // nobody is here any more
      // Once all parts are here they are opened, and the worker lets them go.
      const keeps = heard.part > 0 && heard.part !== heard.of && !NO_WORKER.includes(e.code);
      if (!keeps) endWorker();
      // The limit stopped it. Before all of it is here that says nothing about the data.
      const late = e.code === 'STOPPED' && (heard.part === heard.of ? failure('TOO_LONG') : failure('DOWNLOAD_BROKE'));
      setState({ phase: 'failed', problem: late || e, partsHere: keeps ? heard.part : 0 });
      if (e.code === 'CANNOT_OPEN') setFoundHere(job.id, { ok: false, says: ["It doesn't open with your key."] });
      onUpdate();
    } finally {
      clearInterval(limit);
    }
  }
  const openNow = useRef(open);
  useLayoutEffect(() => { openNow.current = open; });
  const onKey = useCallback((key) => { if (key) openNow.current(); }, []);

  if (!canOpen && !['working', 'done'].includes(phase)) return null;
  const says = problem && (problem.code === 'REFUSED' && problem.message ? `${problem.message} Nothing was saved.` : saidOf(sale, refusalText(problem.code ?? problem.name, null, problem.code === 'SEAL_LIB' ? OTHER_DEVICE : RELOAD)));
  return (
    <div {...step} className={`sale-open${phase === 'done' ? ' dataset-step' : ''}`}>
      {phase !== 'done' && <p>{`${fileSize(sale.bytes)} to download.${isMuchForPhone(sale.bytes) ? ' That is a lot for a phone, and it may stop halfway. A computer is better for it: scan there again to get your key.' : ''}`}</p>}
      <div role="status" className="sale-found">
        {phase === 'working' && <Working at={at} />}
        {phase === 'done' && <Found sale={sale} result={result} />}
      </div>
      {at && at.part < at.of && <progress value={at.done} aria-label="Downloaded" />}
      {phase === 'done' && <Next job={job} result={result} files={files} onDispute={onDispute} saved={saved} isLast={!canOpen} />}
      {isOld && canOpen && <p>{saidOf(sale, 'The seller has sent the data again. What is open here is what they sent first. If you want to keep it, save it before you open the new data.')}</p>}
      {says && <p role="alert" className="dataset-problem">{says}</p>}
      {partsHere > 0 && <p>What has come so far stays here until you leave this page: opening it again goes on from there.</p>}
      {problem?.code === 'CANNOT_OPEN' && <DisputeWay job={job} onDispute={onDispute} />}
      {problem?.code === 'TOO_LONG' && <DisputeWay job={job} />}
      {(phase === 'idle' || phase === 'failed' || (isOld && canOpen)) && <div className="dataset-check"><button type="button" className="btn-primary" onClick={open}>{saidOf(sale, `${isOld ? 'Open the new' : 'Open your'} data`)}</button></div>}
      {phase === 'scan' && user && <SaleKeyStep seller={sellerVerusId} of={sale} bought={{ sale: sale.sale, sealTo: sale.sealTo }} onKey={onKey} />}
    </div>
  );
}
