import { useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useDatasetPrice } from '../../hooks/useDatasetPrice';
import { readDataset } from '../../hooks/useDatasets';
import { useDialog } from '../../hooks/useDialog';
import { addAmounts, canPayIn, NATIVE_CURRENCY } from '../../utils/currency';
import { carryForm, datasetChanges, datasetRefusalText, emptyForm, readDatasetForm } from '../../utils/datasetForm';
import { fileSize } from '../../utils/chatMessage';
import { contentsText, datasetListing, editionText, listingPrice, rowsText } from '../../utils/listing';
import { shown } from '../../utils/visibleText';
import AuthenticityCard from '../AuthenticityCard';
import AuthenticityRulesLine from '../AuthenticityRulesLine';
import DatasetHireFields from './DatasetHireFields';

/** Why this dataset cannot be bought here at all, or null. */
function cannotHire({ kind, rows, edition, pricing, wholePrice }) {
  const currency = (pricing ?? wholePrice)?.currency;
  if (!canPayIn(currency)) return `This dataset is priced in ${currency}. Only ${NATIVE_CURRENCY} can be paid on Junction41, so it cannot be hired here.`;
  if (kind !== 'file' && rows === 0) return 'This dataset has no rows right now, so there is nothing to buy.';
  return currency && edition ? null : "This dataset can't be hired on this site right now.";
}

/** What the question costs: the seller's count and the server's amounts, digit for digit. */
function Price({ price, dataset }) {
  const { buy, rows, bytes, amount, fee, currency } = price;
  const listed = buy === 'whole' ? dataset.wholePrice : dataset.pricing;
  const per = buy === 'whole' ? 'for everything' : 'per row';
  return (
    <>
      <p className="dataset-exact">
        {dataset.kind === 'file' ? `The file, ${fileSize(bytes)}` : rowsText(rows, bytes)}: <b>{`${amount} ${currency}`}</b>{`, plus ${fee} fee`}
      </p>
      <p>Total: <b>{`${addAmounts(amount, fee)} ${currency}`}</b>. The fee goes to Junction41, the rest to the seller.</p>
      {Number(listed.amount) !== Number(price.price) && <p>{`The seller asks ${price.price} ${currency} ${per} now, not ${listed.amount}.`}</p>}
    </>
  );
}

/**
 * The hire window of one dataset of a catalog: what to buy of it, and the exact price for that. `datasets` are the seller's
 * other ones to pick from.
 */
export default function DatasetHire({ service: opened, datasets = [], onClose }) {
  const ref = useDialog(onClose);
  const { user, requireAuth } = useAuth();
  const [picked, setPicked] = useState(null); // another dataset of the seller, or the new edition of this one
  const dataset = picked ?? opened.dataset;
  const service = datasetListing(dataset);
  const [form, setForm] = useState(() => emptyForm(dataset));
  const [tried, setTried] = useState(false);
  const read = useMemo(() => readDatasetForm(form, dataset), [form, dataset]);
  const { price, busy, waiting, error, ask, clear } = useDatasetPrice({
    seller: dataset.seller, datasetId: dataset.datasetId, edition: dataset.edition?.number, question: read.question,
  });
  // After "Load the new edition": { loading }, or { says: [sentence], again: it can be pressed once more }.
  const [loaded, setLoaded] = useState({});
  const { loading = false, says, again } = loaded;
  const cannot = cannotHire(dataset);

  function pick(datasetId) {
    const next = datasets.find((d) => d.datasetId === datasetId);
    setPicked(next);
    setForm(emptyForm(next));
    setTried(false);
    setLoaded({});
  }

  function check() {
    setTried(true);
    setLoaded({});
    ask();
  }

  async function loadNewEdition() {
    clear();
    setLoaded({ loading: true });
    const now = await readDataset(dataset.seller, dataset.datasetId);
    if (now.failed) { setLoaded({ says: ['The new edition could not be read. Try again.'], again: true }); return; }
    if (now.gone) { setLoaded({ says: ['This dataset is not for sale right now.'] }); return; }
    if (now.dataset.edition?.number === dataset.edition.number) {
      setLoaded({ says: [`Junction41 still has edition ${dataset.edition.number}. Try again in a few minutes.`], again: true });
      return;
    }
    const carried = carryForm(form, dataset, now.dataset);
    setPicked(now.dataset);
    setForm(carried);
    setLoaded({ says: [
      ...datasetChanges(dataset, now.dataset),
      ...(form.q.trim() && !carried.q ? [`Your text to find, ‘${shown(form.q.trim())}’, was taken out: no column is left to look in.`] : []),
    ] });
  }

  const newEdition = error?.code === 'DATASET_EDITION_CHANGED' || again || loading;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-50 sm:p-4" onClick={onClose}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label="Hire a dataset" className="bg-gray-800 rounded-t-xl sm:rounded-xl max-w-2xl w-full max-h-[95vh] sm:max-h-[90vh] overflow-y-auto overscroll-contain" onClick={(e) => e.stopPropagation()}>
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
                  {datasets.map((d) => <option key={d.datasetId} value={d.datasetId}>{`${d.title} (${d.datasetId})`}</option>)}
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

          {cannot ? <p role="status" className="dataset-problem">{cannot}</p> : (<>
            <DatasetHireFields dataset={dataset} form={form} read={read} tried={tried} disabled={loading} onChange={setForm} />
            {form.buy === 'rows' && !dataset.edition.rowsRoot && (
              <p className="dataset-rounded">This dataset is too large for a proof. Nobody can check later that these rows were in it.</p>
            )}
            <div className="dataset-price">
              {(says || error) && (
                <div role="alert" className="dataset-stopped">
                  {(says ?? [datasetRefusalText(error)]).map((sentence) => <p key={sentence}>{sentence}</p>)}
                </div>
              )}
              {tried && read.first && <p role="alert" className="dataset-problem">{read.first}</p>}
              <div role="status">
                {price && <Price price={price} dataset={dataset} />}
                {waiting && <p>{`${waiting.says} This page asks again by itself.`}</p>}
              </div>
              {waiting && <p className="dataset-hint">{`Waiting for ${waiting.seconds} ${waiting.seconds === 1 ? 'second' : 'seconds'}.`}</p>}
              {!user ? <p><button type="button" className="dataset-again" onClick={requireAuth}>Sign in</button> to see the price.</p>
                : !price && (
                  <div className="dataset-check">
                    {newEdition && <button type="button" className="btn-primary" disabled={loading} onClick={loadNewEdition}>{loading ? 'Loading…' : 'Load the new edition'}</button>}
                    <button type="button" className={newEdition ? 'btn-secondary' : 'btn-primary'} disabled={busy || loading} onClick={check}>{busy ? 'Checking the price…' : 'Check the price'}</button>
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
