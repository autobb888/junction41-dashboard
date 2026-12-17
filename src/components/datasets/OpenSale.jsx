import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { setSavedHere } from '../../hooks/useSavedHere';
import { useStep } from '../../hooks/useStep';
import { browserProblem, startSaleWorker } from '../../sovdata/saleWorker.js';
import { formatsFor } from '../../sovdata/saveAs.js';
import { fileSize } from '../../utils/chatMessage';
import { shortTime } from '../../utils/date';
import { failure, fetchWithin, PRESS_LIMIT_MS } from '../../utils/fetchWithin';
import { rowsText } from '../../utils/listing';
import { recallKey, refusalText } from '../../utils/saleKey';
import { saleView } from '../../utils/saleStage';
import SaleKeyStep from './SaleKeyStep';

const WITHOUT_NEWS_MS = 5 * 60_000;
const MUCH_FOR_A_PHONE = 50_000_000;
const TRY_AGAIN = 'Nothing was saved. Open it again. If it says this again, use a computer: this device may not have the memory for it.';
const OF_THE_SELLER = ['CANNOT_OPEN', 'TOO_LONG']; // or it may be, and the dispute finds out

/** What a failed check means. `at` is the row it was found at, as "Row 5". */
const WRONG = {
  CONTENT_SIZE: () => "It doesn't have the size that the seller signed for.",
  CONTENT_HASH: () => 'The seller signed for other data than this.',
  EDITION_HASH: ({ edition }) => `It isn't edition ${edition} as the seller published it.`,
  ROW_UNREADABLE: ({ at }) => `${at} can't be read.`,
  ROW_COUNT: ({ rows, ordered }) => (rows === ordered ? "The seller's proof is for another number of rows." : `It has ${rows.toLocaleString('en-US')} rows, and you ordered ${ordered.toLocaleString('en-US')}.`),
  ROW_NOT_MATCHING: ({ at }) => `${at} doesn't fit what you asked for.`,
  ORDER: ({ at }) => `${at} isn't at its place in the order that you asked for.`,
  ROW_PROOF: ({ edition }) => `The seller's proof is wrong: it doesn't show that these rows were in edition ${edition}.`,
  PROOF_MISSING: ({ edition }) => `The seller's proof is missing, so nothing shows that these rows were in edition ${edition}.`,
};

/** The dataset as it was in the edition that was bought: the data is checked with it. */
async function fetchEdition({ sellerVerusId, datasetTerms, sale }) {
  try {
    return await fetchWithin(`/v1/datasets/${sellerVerusId}/${datasetTerms.datasetId}?edition=${sale.edition}`, { ms: PRESS_LIMIT_MS });
  } catch (e) {
    throw ['EDITION_NOT_FOUND', 'DATASET_NOT_FOUND'].includes(e.code) ? failure('NO_RECORD') : e;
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

function Files({ job, files }) {
  return (
    <div className="dataset-check sale-files">
      {files.map(({ id, label, name, url }) => <a key={id} href={url} download={name} onClick={() => setSavedHere(job.id, true)} className="btn-secondary">{id === 'file' ? 'Save the file' : `Save as ${label}`}</a>)}
    </div>
  );
}

/** What is said while the worker is at it. The words change part by part, and not with every byte: each change is read out. */
function Working({ at }) {
  if (!at) return <p>Getting ready…</p>;
  return <p>{at.part === at.of ? 'Opening and checking it. This can take a minute.' : `Downloading part ${at.part + 1} of ${at.of}.`}</p>;
}

/** What came of it: the data is what was ordered, or what is wrong with it. */
function Found({ sale, result }) {
  if (result.ok) return <><h3>Your data is open</h3><p>{checkedText(result, sale)}</p></>;
  const sentence = ({ code, detail }) => WRONG[code]({ at: /^Row \d+/.exec(detail)?.[0] ?? 'A row', rows: result.rows, ordered: sale.rows, edition: sale.edition });
  return <><h3>This isn&apos;t what you ordered</h3><ul>{result.failures.map((found) => <li key={found.code}>{sentence(found)}</li>)}</ul></>;
}

/** What can be done with it now. */
function Next({ job, result, files, onDispute }) {
  if (!result.ok) {
    return (
      <>
        <DisputeWay job={job} onDispute={onDispute} />
        <p>Save what came, to show what you got:</p>
        <Files job={job} files={files} />
      </>
    );
  }
  const has = (format) => files.some(({ id }) => id === format);
  return (
    <>
      {!result.proof && <p className="dataset-rounded">This dataset is too large for a proof. Nobody can check later that these rows were in it.</p>}
      <p>The seller&apos;s signature: checked by Junction41.</p>
      <p><b>Nothing is saved yet.</b> Save it before you leave this page:</p>
      <Files job={job} files={files} />
      {has('csv') && <p className="dataset-hint">JSON Lines is the data exactly as it came. CSV has only the columns that the seller lists, its numbers keep about 16 digits, and text that a spreadsheet would read as a formula gets a &apos; in front.</p>}
      {has('jsonl') && !has('json') && <p className="dataset-hint">JSON and CSV can&apos;t be made of it here: some of it can&apos;t be read as rows, or it is too much for this page. JSON Lines is the data exactly as it came.</p>}
    </>
  );
}

/**
 * Opens the data of a released order in this tab: download, open, check, and only then save. A worker does it, and is ended
 * after each time, with the key and all the memory it took. `onUpdate` reads the order again, also when something went wrong: it
 * may have moved on, or the session has ended. `onDispute` opens the window of a dispute.
 */
export default function OpenSale({ job, onUpdate, onDispute }) {
  const { user } = useAuth();
  const { sale, sellerVerusId, datasetTerms } = job;
  const place = `${user?.verusId}/${sellerVerusId}/${sale.sale}`;
  const keptKey = () => { const key = recallKey(place); return key?.about.addressHex === sale.sealTo ? key.ivkHex : null; };
  const start = () => ({ phase: keptKey() ? 'idle' : 'scan' });
  const [state, setState] = useState(start); // { phase: 'idle' | 'scan' | 'working' | 'done' | 'failed', at, result, files, problem }
  const [stateOf, setStateOf] = useState(place);
  if (stateOf !== place) { // somebody else is signed in, or nobody: nothing of the one before may show
    setStateOf(place);
    setState(start());
  }
  const { phase, at, result, files, problem } = state;
  const worker = useRef(null);
  const step = useStep(['idle', 'scan'].includes(phase) ? null : phase);

  // Whoever leaves this order, or signs out, takes the worker and the data along.
  useEffect(() => () => {
    worker.current?.stop();
    worker.current = null;
    setSavedHere(job.id, false);
  }, [place, job.id]);
  useEffect(() => () => files?.forEach(({ url }) => URL.revokeObjectURL(url)), [files]);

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
    const mine = startSaleWorker();
    worker.current = mine;
    let limit;
    let tooLong = false;
    const goesOn = () => {
      clearTimeout(limit);
      limit = setTimeout(() => { tooLong = true; mine.stop(); }, WITHOUT_NEWS_MS);
    };
    goesOn();
    setState({ phase: 'working' });
    try {
      const record = await fetchEdition(job);
      const ordered = { jobHash: job.jobHash, terms: datasetTerms.canonical, rows: sale.rows, bytes: sale.bytes };
      const { blobs, ...found } = await mine.openSale({ jobId: job.id, ivkHex, sale: ordered, record }, (news) => {
        goesOn();
        setState({ phase: 'working', at: news });
      });
      const made = formatsFor(record).filter(({ id }) => blobs[id]).map((format) => ({ ...format, url: URL.createObjectURL(blobs[format.id]) }));
      setState({ phase: 'done', result: found, files: made });
    } catch (e) {
      if (worker.current !== mine) return; // nobody is here any more
      setState({ phase: 'failed', problem: tooLong ? failure('TOO_LONG') : e });
      onUpdate();
    } finally {
      clearTimeout(limit);
      mine.stop();
    }
  }
  const openNow = useRef(open);
  useLayoutEffect(() => { openNow.current = open; });
  const onKey = useCallback((key) => { if (key) openNow.current(); }, []);

  const says = problem && (problem.code === 'REFUSED' && problem.message ? `${problem.message} Nothing was saved.` : refusalText(problem.code ?? problem.name, null, TRY_AGAIN));
  return (
    <div {...step} className={`sale-open${phase === 'done' ? ' dataset-step' : ''}`}>
      {phase !== 'done' && <p>{`${fileSize(sale.bytes)} to download.${sale.bytes > MUCH_FOR_A_PHONE ? ' That is a lot for a phone, and it may stop halfway. A computer is better for it: scan there again to get your key.' : ''}`}</p>}
      <div role="status" className="sale-found">
        {phase === 'working' && <Working at={at} />}
        {phase === 'done' && <Found sale={sale} result={result} />}
      </div>
      {at && at.part < at.of && <progress value={at.done} aria-label="Downloaded" />}
      {phase === 'done' && <Next job={job} result={result} files={files} onDispute={onDispute} />}
      {says && <p role="alert" className="dataset-problem">{says}</p>}
      {problem && OF_THE_SELLER.includes(problem.code) && <DisputeWay job={job} onDispute={onDispute} />}
      {(phase === 'idle' || phase === 'failed') && <div className="dataset-check"><button type="button" className="btn-primary" onClick={open}>Open your data</button></div>}
      {phase === 'scan' && user && <SaleKeyStep seller={sellerVerusId} bought={{ sale: sale.sale, sealTo: sale.sealTo }} onKey={onKey} />}
    </div>
  );
}
