import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useDatasetPrice } from '../../hooks/useDatasetPrice';
import { readDataset } from '../../hooks/useDatasets';
import { useDialog } from '../../hooks/useDialog';
import { addAmounts, canPayIn, NATIVE_CURRENCY } from '../../utils/currency';
import { carryForm, datasetChanges, datasetRefusalText, emptyForm, readDatasetForm, takenOut } from '../../utils/datasetForm';
import { fileSize } from '../../utils/chatMessage';
import { contentsText, datasetListing, editionText, listingPrice, rowsText } from '../../utils/listing';
import AuthenticityCard from '../AuthenticityCard';
import AuthenticityRulesLine from '../AuthenticityRulesLine';
import DatasetHireFields from './DatasetHireFields';

// What was refused because the page has an older dataset than the server: the button that reads it again.
const READ_AGAIN = {
  DATASET_EDITION_CHANGED: 'Load the new edition', VALIDATION_ERROR: 'Load the new edition',
  DATASET_NOT_PRICED: 'Load the new price', CURRENCY_NOT_ACCEPTED: 'Load the new price',
};

/** Why this dataset cannot be bought here at all, or null. */
function cannotHire({ kind, rows, edition, pricing, wholePrice }) {
  const prices = [pricing, wholePrice].filter(Boolean);
  const other = prices.find((price) => !canPayIn(price.currency));
  if (other) return `This dataset is priced in ${other.currency}. Only ${NATIVE_CURRENCY} can be paid on Junction41, so it cannot be hired here.`;
  if (kind !== 'file' && rows === 0) return 'This dataset has no rows right now, so there is nothing to buy.';
  return prices.length > 0 && edition ? null : "This dataset can't be hired on this site right now.";
}

/**
 * Keeps the focus in `window`: it goes there on opening and back where it was on closing. An element that has it can go with an
 * answer; then it moves to `came`, which is what came in its place. Whoever is elsewhere in the window stays there.
 */
function useFocusInside(window, came) {
  useLayoutEffect(() => {
    const before = document.activeElement;
    window.current?.focus();
    return () => before?.focus();
  }, [window]);
  useLayoutEffect(() => {
    if (document.activeElement === document.body) (came.current ?? window.current)?.focus();
  });
}

/** What the question costs: the seller's count and the server's amounts, digit for digit. */
function Price({ price, dataset, came }) {
  const { buy, rows, bytes, amount, fee, currency } = price;
  const listed = buy === 'whole' ? dataset.wholePrice : dataset.pricing;
  const per = buy === 'whole' ? 'for everything' : 'per row';
  return (
    <div ref={came} tabIndex={-1}>
      <p className="dataset-exact">
        {dataset.kind === 'file' ? `The file, ${fileSize(bytes)}` : rowsText(rows, bytes)}: <b>{`${amount} ${currency}`}</b>{`, plus ${fee} fee`}
      </p>
      <p>Total: <b>{`${addAmounts(amount, fee)} ${currency}`}</b>. The fee goes to Junction41, the rest to the seller.</p>
      {Number(listed.amount) !== Number(price.price) && <p>{`The seller asks ${price.price} ${currency} ${per} now, not ${listed.amount}.`}</p>}
    </div>
  );
}

/**
 * The hire window of one dataset of a catalog: what to buy of it, and the exact price for that. `datasets` are the seller's
 * other ones to pick from.
 */
export default function DatasetHire({ service: opened, datasets = [], onClose }) {
  const ref = useDialog(onClose);
  const came = useRef(null);
  useFocusInside(ref, came);
  const pressedOn = useRef(null); // where the mouse went down
  const { user, requireAuth } = useAuth();
  const [picked, setPicked] = useState(opened.dataset);
  const [newer, setNewer] = useState({}); // datasets that were read again here, by id
  const dataset = newer[picked.datasetId] ?? picked;
  const service = datasetListing(dataset);
  const [form, setForm] = useState(() => emptyForm(dataset));
  const [tried, setTried] = useState(false);
  const read = useMemo(() => readDatasetForm(form, dataset), [form, dataset]);
  const { price, busy, waiting, error, ask, clear } = useDatasetPrice({
    seller: dataset.seller, datasetId: dataset.datasetId, edition: dataset.edition?.number, question: read.question,
  });
  // Once it is read again: { readAgain: the button, loading } while it is on its way, { says: [sentence] } after it, with the
  // button if it can be pressed once more.
  const [loaded, setLoaded] = useState({});
  const { loading = false, says, readAgain = READ_AGAIN[error?.code] } = loaded;
  const cannot = cannotHire(dataset);
  const stopped = says || error;

  // What comes above the buttons would push them out of a small window. Whoever went on to another field is not taken along.
  const answerRef = useRef(null);
  const isLong = waiting?.seconds > 0; // it says for how long already
  const problem = tried && read.first;
  useLayoutEffect(() => {
    if (answerRef.current?.contains(document.activeElement)) answerRef.current.scrollIntoView({ block: 'nearest' });
  }, [stopped, problem, waiting?.says, isLong]); // `says` is undefined again once there is an answer

  function pick(datasetId) {
    const next = datasets.find((d) => d.datasetId === datasetId);
    setPicked(next);
    setForm(emptyForm(newer[datasetId] ?? next));
    setTried(false);
    setLoaded({});
  }

  // Both buttons take the focus when they are pressed: some browsers don't give it to them.
  function check(e) {
    e.currentTarget.focus();
    if (busy || loading) return;
    setTried(true);
    setLoaded({});
    ask();
  }

  async function load(e) {
    e.currentTarget.focus();
    if (loading) return;
    clear();
    setLoaded({ readAgain, loading: true });
    const now = await readDataset(dataset.seller, dataset.datasetId);
    if (now.failed) { setLoaded({ says: ['The dataset could not be read. Try again.'], readAgain }); return; }
    if (now.gone) { setLoaded({ says: ['This dataset is not for sale right now.'] }); return; }
    const changes = datasetChanges(dataset, now.dataset);
    if (changes.length === 0) {
      setLoaded({ says: [`Junction41 still has edition ${dataset.edition.number}, as it is here. Try again in a few minutes.`], readAgain });
      return;
    }
    setNewer({ ...newer, [dataset.datasetId]: now.dataset });
    setForm(carryForm(form, dataset, now.dataset));
    setLoaded({ says: [...changes, ...takenOut(form, dataset, now.dataset)] });
  }

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-50 sm:p-4"
      // Text that is selected with the mouse and let go beside the window is no press beside it.
      onMouseDown={(e) => { pressedOn.current = e.target; }} onClick={(e) => { if (pressedOn.current === e.currentTarget) onClose(); }}
    >
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Hire a dataset" className="bg-gray-800 rounded-t-xl sm:rounded-xl max-w-2xl w-full max-h-[95vh] sm:max-h-[90vh] overflow-y-auto overscroll-contain" onClick={(e) => e.stopPropagation()}>
        <div className="p-6 border-b border-gray-700 flex justify-between items-start">
          <h2 className="text-xl font-bold text-white">Hire a dataset</h2>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-white text-2xl" aria-label="Close">×</button>
        </div>
        <div className="p-6 space-y-6">
          <AuthenticityRulesLine />
          {/* The seller's authenticity card: information only, it never blocks the hire */}
          <AuthenticityCard identity={dataset.seller} role="seller" compact />
          {datasets.length > 1 && (
            <div className="dataset-form">
              <div>
                <label htmlFor="hire-dataset">Dataset</label>
                <select id="hire-dataset" className="dataset-field" value={dataset.datasetId} disabled={loading} onChange={(e) => pick(e.target.value)}>
                  {datasets.map((d) => newer[d.datasetId] ?? d).map((d) => <option key={d.datasetId} value={d.datasetId}>{`${d.title} (${d.datasetId})`}</option>)}
                </select>
              </div>
            </div>
          )}
          <div className="dataset-sold">
            <h3>{dataset.title}</h3>
            <p>Dataset: <span className="dataset-id">{dataset.datasetId}</span></p>
            {dataset.description && <p className="whitespace-pre-line">{dataset.description}</p>}
            <p className="dataset-size">{contentsText(dataset)}</p>
            {dataset.edition && <p className="dataset-size">{editionText(dataset.edition)}</p>}
            <p>{`by ${opened.qualifiedName || opened.agentName}`}</p>
            <b>{listingPrice(service)}</b>
          </div>

          {cannot ? <p ref={came} tabIndex={-1} role="status" className="dataset-problem">{cannot}</p> : (<>
            <DatasetHireFields dataset={dataset} form={form} read={read} tried={tried} disabled={loading} onChange={setForm} />
            {form.buy === 'rows' && !dataset.edition.rowsRoot && (
              <p className="dataset-rounded">This dataset is too large for a proof. Nobody can check later that these rows were in it.</p>
            )}
            <div ref={answerRef} className="dataset-price">
              {stopped && (
                <div ref={came} tabIndex={-1} role="alert" className="dataset-stopped">
                  {(says ?? [datasetRefusalText(error)]).map((sentence) => <p key={sentence}>{sentence}</p>)}
                </div>
              )}
              {problem && <p role="alert" className="dataset-problem">{problem}</p>}
              {/* Always there: many screen readers only read what changes in a place that they know already. */}
              <div role="status">
                {price && <Price price={price} dataset={dataset} came={came} />}
                {waiting && <p>{waiting.says ? `${waiting.says} This page asks again by itself.` : 'Checking the price…'}</p>}
                {loading && <p>Reading the dataset again…</p>}
              </div>
              {isLong && <p className="dataset-hint">{`Waiting for ${waiting.seconds} ${waiting.seconds === 1 ? 'second' : 'seconds'}.`}</p>}
              {!user ? <p><button type="button" className="dataset-again" onClick={requireAuth}>Sign in</button> to see the price.</p>
                : !price && (
                  <div className="dataset-check">
                    {/* Not `disabled` while they work: a disabled button drops the focus to the page behind the window. */}
                    {readAgain && <button type="button" className="btn-primary" aria-disabled={loading} onClick={load}>{readAgain}</button>}
                    <button ref={stopped ? undefined : came} type="button" className={readAgain ? 'btn-secondary' : 'btn-primary'} aria-disabled={busy || loading} onClick={check}>Check the price</button>
                    {busy && <button type="button" className="btn-secondary" onClick={clear}>Stop</button>}
                  </div>
                )}
            </div>
          </>)}
        </div>
      </div>
    </div>
  );
}
