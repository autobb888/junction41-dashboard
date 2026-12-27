import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { setFoundHere } from '../../hooks/useFoundHere';
import { setSavedHere, useSavedHere } from '../../hooks/useSavedHere';
import { useStep } from '../../hooks/useStep';
import { browserProblem, startSaleWorker } from '../../sovdata/saleWorker.js';
import { formatsFor } from '../../sovdata/saveAs.js';
import { fileSize, isMuchForPhone } from '../../utils/chatMessage';
import { formatDateTime, shortTime } from '../../utils/date';
import { failure, fetchWithin, PRESS_LIMIT_MS } from '../../utils/fetchWithin';
import { isSkill, saidOf } from '../../utils/goods';
import { rowsText } from '../../utils/listing';
import { keyOfSale, refusalText } from '../../utils/saleKey';
import { saleView } from '../../utils/saleStage';
import { shown } from '../../utils/visibleText';
import AwayLink from '../AwayLink';
import SkillFound from '../skills/SkillFound';
import SaleKeyStep from './SaleKeyStep';

const LOOK_MS = 10_000;
const MOST_QUIET = 30; // looks without news from the worker. Counted, not read off a clock: while a phone sleeps nobody looks
const RELOAD = 'Nothing was saved. Reload the page, then open it again. If it says this again, use a computer.';
const OTHER_DEVICE = 'Nothing was saved. Open it again. If it says this again, use a computer: this device may not have the memory for it.';
const NO_WORKER = ['WORKER_FAILED', 'STOPPED', 'SEAL_LIB']; // it is gone or can't do it, and the parts that were here with it

/** What a failed check means. `at` is the row it was found at, as "Row 5". */
const WRONG = {
  CONTENT_SIZE: () => "It doesn't have the size that the seller signed for.",
  CONTENT_HASH: () => 'The seller signed for something else than this.',
  EDITION_HASH: ({ edition }) => `It isn't edition ${edition} as the seller published it.`,
  PACKAGE_BREAKS_RULES: () => 'The package breaks the rules for a skill.',
  PACKAGE_DIFFERS: () => "Its files aren't those of the list that the seller published with it.",
  ROW_UNREADABLE: ({ at }) => `${at} can't be read.`,
  ROW_COUNT: ({ rows, ordered }) => (rows === ordered ? "The seller's proof is for another number of rows." : `It has ${rows.toLocaleString('en-US')} rows, and you ordered ${ordered.toLocaleString('en-US')}.`),
  ROW_NOT_MATCHING: ({ at }) => `${at} doesn't fit what you asked for.`,
  ORDER: ({ at }) => `${at} isn't at its place in the order that you asked for.`,
  ROW_PROOF: ({ edition }) => `The seller's proof is wrong: it doesn't show that these rows were in edition ${edition}.`,
  PROOF_MISSING: ({ edition }) => `The seller's proof is missing, so nothing shows that these rows were in edition ${edition}.`,
};

const NO_PROOF = 'This dataset is too large for a proof. Nobody can check later that these rows were in it.';

/** Why a format can't be made of the data (saveAs.js). */
const WHY = {
  UNREADABLE: "some of it can't be read as rows",
  TIME: 'it takes too long',
  TOO_DEEP: 'a value in it is nested too deeply',
  NO_COLUMNS: 'the seller lists no columns',
  NO_ROOM: 'it is too much for this browser',
};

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

/** What a check that passed has shown, and no more than that. */
function checkedText({ rows, bytes, proof }, { buy, edition }) {
  if (buy === 'whole') return `${rows > 0 ? rowsText(rows, bytes) : fileSize(bytes)}. Byte for byte edition ${edition} as the seller published it.`;
  return `${rowsText(rows, bytes)}. Every row fits what you asked for${proof ? `, and was in edition ${edition} when the seller published it` : ''}.`;
}

/** Where to go with data that isn't right, and until when. */
function DisputeWay({ job, onDispute }) {
  if (['disputed', 'rework'].includes(job.status)) return <p>There is a dispute about this order already.</p>;
  if (!saleView(job).choices.includes('dispute')) return <p>{`Ask support what can be done: order ${job.id}.`}</p>;
  return (
    <>
      <p>{`You can open a dispute until ${shortTime(job.sale.partsExpireAt)}.`}</p>
      {onDispute && <div className="dataset-check"><button type="button" className="btn-danger" onClick={onDispute}>Open a dispute</button></div>}
    </>
  );
}

/** The links, and whether it is saved. The browser doesn't say that, so a press of a link counts. `now`: what to save it for. */
function Files({ job, files, saved, isLast, now }) {
  return (
    <>
      <p>{saved ? 'Check that it is in your downloads before you leave this page.' : <><b>{isLast ? 'Nothing is saved yet, and Junction41 has no copy any more.' : 'Nothing is saved yet.'}</b> {now}</>}</p>
      <div className="dataset-check sale-files">
        {files.map(({ id, label, name, url }) => <a key={id} href={url} download={name} onClick={() => setSavedHere(job.id, true)} className="btn-secondary">{id === 'file' ? `Save the ${label}` : `Save as ${label}`}</a>)}
      </div>
    </>
  );
}

/** What is said while the worker is at it. The words change part by part, and not with every byte: each change is read out. */
function Working({ at }) {
  if (!at) return <p>Getting ready…</p>;
  return <p>{at.part === at.of ? 'Opening and checking it. This can take a minute.' : `Downloading part ${at.part + 1} of ${at.of}.`}</p>;
}

/** Everything is as it was ordered, and nobody has to fear to unpack it. */
const isRight = (result) => result.ok && result.skill?.ok !== false;

/** What is wrong with it, a sentence for each. Of a skill then also which file it is. */
const wrongTexts = (result, sale) => [...wrongData(result, sale), ...(result.skill?.wrong ?? [])];
const wrongData = (result, sale) => result.failures.map(({ code, detail }) => WRONG[code]({ at: /^Row \d+/.exec(detail)?.[0] ?? 'A row', rows: result.rows, ordered: sale.rows, edition: sale.edition }));

/** What came of it: the data is what was ordered, or what is wrong with it. */
function Found({ sale, result }) {
  if (isRight(result)) return <><h3>{result.skill ? 'Your skill is here' : 'Your data is open'}</h3><p>{checkedText(result, sale)}</p></>;
  return <><h3>This isn&apos;t what you ordered</h3><ul>{wrongTexts(result, sale).map((text) => <li key={text}>{text}</li>)}</ul></>;
}

/** Which formats can't be had, and what the others are. */
function aboutFormats(files, { json, csv }) {
  const none = (names, code) => `${names} can't be made of it here: ${WHY[code]}.`;
  return [
    ...(json && json === csv ? [none('JSON and CSV', json)] : [json && none('JSON', json), csv && none('CSV', csv)]),
    'JSON Lines is the data exactly as it came.',
    files.some(({ id }) => id === 'csv') && "CSV has only the columns that the seller lists. Its numbers keep about 16 digits, and one that is too large reads Infinity. Text that a spreadsheet would read as a formula gets a ' in front.",
  ].filter(Boolean).join(' ');
}

/** Date and link of the first rows, where the dataset has them. The links lead away, to pages that nobody here has looked at. */
function Seen({ rows }) {
  if (!rows?.length) return null;
  return (
    <details className="sale-seen">
      <summary>When and where the first rows were seen</summary>
      <ul>
        {rows.map(({ no, at, url }) => (
          <li key={no}>{`Row ${no}: ${[at !== null && formatDateTime(at * 1000), url && 'from '].filter(Boolean).join(', ')}`}{url && <AwayLink address={url} words={shown(url)} />}</li>
        ))}
      </ul>
      <p className="dataset-hint">The seller wrote this. Junction41 hasn&apos;t opened the links.</p>
    </details>
  );
}

/** What can be done with it now. */
function Next({ job, result, files, onDispute, ...saving }) {
  if (!isRight(result)) {
    return (
      <>
        <DisputeWay job={job} onDispute={onDispute} />
        {files.length === 0 ? <p>Nothing was saved, so nothing of it is on this computer.</p> : <Files job={job} files={files} {...saving} now="Save what came, to show what you got:" />}
      </>
    );
  }
  return (
    <>
      {!result.proof && <p className="dataset-rounded">{NO_PROOF}</p>}
      <p>The seller&apos;s signature: checked by Junction41.</p>
      <Files job={job} files={files} {...saving} now="Save it before you leave this page:" />
      <Seen rows={result.seen} />
      {result.skill && <SkillFound found={result.skill} withdrawn={result.withdrawn} />}
      {files[0].id !== 'file' && <p className="dataset-hint">{aboutFormats(files, result.missing)}</p>}
    </>
  );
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
  // Whoever leaves this order, or signs out, takes the worker and the data along.
  useEffect(() => () => {
    endWorker();
    setSavedHere(job.id, false);
    setFoundHere(job.id, null);
  }, [place, job.id]);
  useEffect(() => () => setFoundHere(job.id, null), [job.id, sale.deliveryNumber]); // what was found is about the data that was there
  useEffect(() => () => files?.forEach(({ url }) => URL.revokeObjectURL(url)), [files]);
  useEffect(() => { if (!canOpen && phase === 'failed') endWorker(); }, [canOpen, phase]); // the other parts don't come any more
  const unsaved = phase === 'working' || (partsHere > 0 && canOpen) || (phase === 'done' && !saved && files.length > 0);
  useEffect(() => {
    if (!unsaved || !onUnsaved) return undefined;
    onUnsaved(true);
    return () => onUnsaved(false);
  }, [unsaved, onUnsaved]);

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
      const made = formatsFor(record).filter(({ id }) => blobs[id]).map((format) => ({ ...format, url: URL.createObjectURL(blobs[format.id]) }));
      setState({ phase: 'done', result: { ...found, withdrawn: record.withdrawn }, files: made, delivery: sale.deliveryNumber });
      setFoundHere(job.id, { ok: isRight(found), complete: Boolean(found.proof), says: isRight(found) ? [NO_PROOF] : wrongTexts(found, sale) });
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
