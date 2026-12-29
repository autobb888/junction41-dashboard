import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { sha256 } from '@noble/hashes/sha2.js';
import { useAuth } from '../../context/AuthContext';
import { useDatasetPrice } from '../../hooks/useDatasetPrice';
import { datasetKey, readDataset } from '../../hooks/useDatasets';
import { useDialog } from '../../hooks/useDialog';
import { useHeldWindow } from '../../hooks/useHeldWindow';
import { usePromises } from '../../hooks/usePromises';
import { sellerPicks, SELLER_PICKS } from '../../utils/salesMode';
import { here } from '../../hooks/useReopenedHire';
import useSaleHire from '../../hooks/useSaleHire';
import { browserProblem } from '../../sovdata/saleWorker.js';
import { saleTerms } from '../../sovdata/shared/index.ts';
import { addAmounts, canPayIn, NATIVE_CURRENCY } from '../../utils/currency';
import { payeeText } from '../../utils/payee';
import { askedBefore, carryForm, datasetChanges, datasetRefusalText, emptyForm, isFilled, keptQuestion, readDatasetForm, takenOut } from '../../utils/datasetForm';
import { fileSize, isMuchForPhone } from '../../utils/chatMessage';
import { isSkill, saidOf } from '../../utils/goods';
import { contentsText, datasetListing, editionText, listingPrice, rowsText } from '../../utils/listing';
import { forgetKey, numberIsUsed, recall, refusalText, remember } from '../../utils/saleKey';
import { SALE_WORDS, SKILL_WORDS } from '../../utils/saleStage';
import AuthenticityCard from '../AuthenticityCard';
import Readers from '../Readers';
import { useToast } from '../Toast';
import DatasetHireFields from './DatasetHireFields';
import PaidDirectly from '../PaidDirectly';
import RunBy from '../RunBy';
import SaleHireStep from './SaleHireStep';
import SaleKeyStep from './SaleKeyStep';
import WarningBadge from '../WarningBadge';

// What was refused because the page has an older dataset than the server: the button that reads it again.
const READ_AGAIN = {
  DATASET_EDITION_CHANGED: 'Load the new edition', VALIDATION_ERROR: 'Load the new edition',
  DATASET_NOT_PRICED: 'Load the new price', CURRENCY_NOT_ACCEPTED: 'Load the new price', DATASET_PRICE_CHANGED: 'Load the new price',
};

/** Why this dataset cannot be bought here at all, or null. */
function cannotHire({ kind, rows, edition, pricing, wholePrice }) {
  const prices = [pricing, wholePrice].filter(Boolean);
  const other = prices.find((price) => !canPayIn(price.currency));
  if (other) return `This dataset is priced in ${other.currency}. Only ${NATIVE_CURRENCY} can be paid on Junction41, so it cannot be hired here.`;
  if (!['file', 'package'].includes(kind) && rows === 0) return 'This dataset has no rows right now, so there is nothing to buy.';
  return prices.length > 0 && edition ? null : "This dataset can't be hired on this site right now.";
}

/**
 * Keeps the focus in `window`. An element that has it can go with an answer; then it moves to `came`, which is what came in its
 * place. Whoever is elsewhere in the window stays there.
 */
function useFocusInside(window, came) {
  useLayoutEffect(() => {
    if (document.activeElement === document.body) (came.current ?? window.current)?.focus();
  });
}

/** What the question costs: the seller's count and the server's amounts, digit for digit. */
function Price({ price, dataset, runBy, came }) {
  const { buy, rows, bytes, amount, fee, currency } = price;
  const listed = buy === 'whole' ? dataset.wholePrice : dataset.pricing;
  const per = buy === 'whole' ? 'for everything' : 'per row';
  return (
    <div ref={came} tabIndex={-1}>
      <p className="dataset-exact">
        {{ file: `The file, ${fileSize(bytes)}`, package: `The skill, ${fileSize(bytes)}` }[dataset.kind] ?? rowsText(rows, bytes)}: <b>{`${amount} ${currency}`}</b>{`, plus ${fee} fee`}
      </p>
      <p>Total: <b>{`${addAmounts(amount, fee)} ${currency}`}</b>. The fee goes to Junction41, the rest to {payeeText(runBy, 'the seller')}. If a dispute ends in a refund, the fee comes back only {`when Junction41's check found the ${isSkill(dataset) ? 'skill' : 'data'} wrong.`}</p>
      {isMuchForPhone(bytes) && <p>That is a lot to open on a phone, and it may stop halfway. Buy it on a computer, with your phone as the wallet.</p>}
      {Number(listed.amount) !== Number(price.price) && <p>{`The seller asks ${price.price} ${currency} ${per} now, not ${listed.amount}.`}</p>}
    </div>
  );
}

/** This buyer's order for what is on the screen, as POST /v1/jobs/consent/challenge takes it. Without a price or a key there is none. */
function orderOf(dataset, question, price, key) {
  if (!price) return null;
  const { edition, editionSha256, rows, price: each, amount, currency } = price;
  const asked = { v: 2, dataset: dataset.datasetId, edition, editionSha256, ...question, ...(question.buy === 'rows' && { rows }), price: each, ...key };
  const { terms } = saleTerms(asked, dataset, { sha256 });
  return terms ? { sellerVerusId: dataset.seller, serviceId: dataset.serviceId, description: isSkill(dataset) ? SKILL_WORDS : SALE_WORDS, amount, currency, protocol: 'genreq', datasetTerms: terms } : null;
}

/**
 * The hire window of one dataset of a catalog: what to buy of it, the exact price for that, a key from the buyer's phone, and
 * the hire that the phone approves. `datasets` are the seller's other ones to pick from. What was asked is kept in this tab for
 * each dataset (utils/saleKey.js), so a window that is opened again goes on where it was.
 */
export default function DatasetHire({ service: opened, datasets = [], onClose, onSuccess }) {
  const { user, requireAuth } = useAuth();
  const addToast = useToast();
  const hires = `${user?.verusId}/hire`;

  /** Closed on purpose: the question stays for the next time, but the page doesn't open the window by itself. */
  function close() {
    if (user) remember(hires, { ...recall(hires), at: null });
    onClose();
  }

  const came = useRef(null);
  const pressedOn = useRef(null); // where the mouse went down
  const [picked, setPicked] = useState(opened.dataset);
  const [newer, setNewer] = useState({}); // datasets that were read again here, by id
  const dataset = newer[picked.datasetId] ?? picked;
  const service = datasetListing(dataset);
  const goods = isSkill(dataset) ? 'skill' : 'data';
  const title = isSkill(dataset) ? 'Buy a skill' : 'Hire a dataset';
  const promised = usePromises(service);
  /** The question to start with on a dataset: the one that was asked here before, or none. */
  function startOn(one) {
    const kept = user && recall(`${hires}/${datasetKey(one)}`);
    return kept ? askedBefore(kept, one) : { form: emptyForm(one) };
  }
  const [before] = useState(() => startOn(dataset));
  const [form, setForm] = useState(before.form);
  const [tried, setTried] = useState(false);
  const read = useMemo(() => readDatasetForm(form, dataset), [form, dataset]);
  const { price, busy, waiting, error, ask, clear, refuse } = useDatasetPrice({
    seller: dataset.seller, datasetId: dataset.datasetId, edition: dataset.edition?.number, question: read.question, kept: before.price,
  });
  useEffect(() => {
    if (!user) return;
    remember(hires, { at: here(), seller: dataset.seller, datasetId: dataset.datasetId, ...(isSkill(dataset) && { isSkill: true }) });
    const name = `${hires}/${datasetKey(dataset)}`;
    if (price || isFilled(form, dataset)) remember(name, keptQuestion(form, price, dataset));
    else forgetKey(name);
  }, [user, hires, dataset, form, price]);

  const [key, setKey] = useState(null); // { sale, sealTo }, while this tab has a key that waits for a hire
  const [newKey, setNewKey] = useState({ times: 0 }); // `says` why the last one was no good, to the one who had it
  const [earlierSays, setEarlierSays] = useState(null); // what became of a hire that was asked about first
  const order = useMemo(() => orderOf(dataset, read.question, price, key), [dataset, read.question, price, key]);
  const hire = useSaleHire({
    seller: dataset.seller, order, isSkill: isSkill(dataset),
    onBack: ({ error, now }) => {
      if (error) { refuse(error); return; }
      clear();
      const changes = datasetChanges(dataset, now);
      take(now, changes.length > 0 ? changes : ['The seller has changed this dataset. Check the price again.']);
    },
    onNewKey: (says) => {
      numberIsUsed(user.verusId, dataset.seller);
      setNewKey({ times: newKey.times + 1, says, to: user.verusId });
    },
    onEarlier: setEarlierSays,
    onJob: (job, { existing, datasetId }) => {
      // One that was open before may have a number of its own. Then this key still waits for its hire.
      if (!existing || job.sale?.sale === key.sale) numberIsUsed(user.verusId, dataset.seller);
      forgetKey(hires);
      forgetKey(`${hires}/${datasetKey({ seller: dataset.seller, datasetId })}`);
      addToast?.(existing ? 'You already have this one open.' : `The seller has your order. You pay once your ${goods} is ready.`);
      onSuccess?.(job);
      onClose();
    },
  });

  // Once the hire is sent there is nothing to take back, and × closes the window.
  const sent = () => false;
  const { aside, cross } = useHeldWindow(close, { waiting: hire.takeBack, approved: hire.takeBack, confirming: sent, sending: sent }[hire.phase]);
  const ref = useDialog(aside);
  useFocusInside(ref, came);

  // Once it is read again: { readAgain: the button, loading } while it is on its way, { says: [sentence] } after it, with the
  // button if it can be pressed once more.
  const [loaded, setLoaded] = useState({ says: before.says });
  const { loading = false, says, readAgain = READ_AGAIN[error?.code] } = loaded;
  const locked = loading || ['confirming', 'checking', 'sending'].includes(hire.phase); // a hire on its way is told about, so it stays here
  const [lacks] = useState(browserProblem);
  const cannot = lacks ? refusalText(lacks) : cannotHire(dataset);
  const stopped = says || error;

  // What comes above the buttons would push them out of a small window. Whoever went on to another field is not taken along.
  const answerRef = useRef(null);
  const isLong = waiting?.seconds > 0; // it says for how long already
  const problem = tried && read.first;
  useLayoutEffect(() => {
    if (answerRef.current?.contains(document.activeElement)) answerRef.current.scrollIntoView({ block: 'nearest' });
  }, [stopped, problem, waiting?.says, isLong]); // `says` is undefined again once there is an answer
  // It stands at the top, and a step further down that was open before comes into view with it.
  const earlierRef = useRef(null);
  useLayoutEffect(() => { if (earlierSays) earlierRef.current?.scrollIntoView({ block: 'nearest' }); }, [earlierSays]);

  function pick(datasetId) {
    const next = datasets.find((d) => d.datasetId === datasetId);
    const { form: asked, says: changed } = startOn(newer[datasetId] ?? next);
    setPicked(next);
    setForm(asked);
    setTried(false);
    setLoaded({ says: changed });
  }

  // Both buttons take the focus when they are pressed: some browsers don't give it to them.
  function check(e) {
    e.currentTarget.focus();
    if (busy || loading) return;
    setTried(true);
    setLoaded({});
    setEarlierSays(null);
    ask();
  }

  async function load(e) {
    e.currentTarget.focus();
    if (loading) return;
    clear();
    setLoaded({ readAgain, loading: true });
    const now = await readDataset(dataset.seller, dataset.datasetId, isSkill(dataset));
    if (now.failed) { setLoaded({ says: ['The dataset could not be read. Try again.'], readAgain }); return; }
    if (now.gone) { setLoaded({ says: ['This dataset is not for sale right now.'] }); return; }
    const changes = datasetChanges(dataset, now.dataset);
    if (changes.length === 0) {
      setLoaded({ says: [`Junction41 still has edition ${dataset.edition.number}, as it is here. Try again in a few minutes.`], readAgain });
      return;
    }
    take(now.dataset, changes);
  }

  /** Shows the dataset as it is `now`, with what still fits of the question. */
  function take(now, changes) {
    setNewer({ ...newer, [dataset.datasetId]: now });
    setForm(carryForm(form, dataset, now));
    setLoaded({ says: [...changes, ...takenOut(form, dataset, now)] });
  }

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-50 sm:p-4"
      // Text that is selected with the mouse and let go beside the window is no press beside it.
      onMouseDown={(e) => { pressedOn.current = e.target; }} onClick={(e) => { if (pressedOn.current === e.currentTarget) aside(); }}
    >
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="bg-gray-800 rounded-t-xl sm:rounded-xl max-w-2xl w-full max-h-[95vh] sm:max-h-[90vh] overflow-y-auto overscroll-contain" onClick={(e) => e.stopPropagation()}>
        <div className="p-6 border-b border-gray-700 flex justify-between items-start">
          <h2 className="text-xl font-bold text-white">{title}</h2>
          <button type="button" onClick={cross} className="text-gray-400 hover:text-white text-2xl" aria-label="Close">×</button>
        </div>
        <div className="p-6 space-y-6">
          {hire.earlier && <div className="dataset-price"><SaleHireStep hire={hire} dataset={dataset} /></div>}
          {earlierSays && <div ref={earlierRef} role="alert" className="dataset-stopped"><p>{earlierSays}</p></div>}
          {/* The seller's authenticity card: information only, it never blocks the hire, and it says so itself */}
          <AuthenticityCard identity={dataset.seller} role="seller" compact />
          <RunBy runBy={promised.found?.runBy} says={false} />
          <Readers kind={goods} runBy={promised.found?.runBy} />
          {datasets.length > 1 && (
            <div className="dataset-form">
              <div>
                <label htmlFor="hire-dataset">Dataset</label>
                <select id="hire-dataset" className="dataset-field" value={dataset.datasetId} disabled={locked} onChange={(e) => pick(e.target.value)}>
                  {datasets.map((d) => newer[d.datasetId] ?? d).map((d) => <option key={d.datasetId} value={d.datasetId}>{`${d.title} (${d.datasetId})`}</option>)}
                </select>
              </div>
            </div>
          )}
          <div className="dataset-sold">
            <h3>{dataset.title}</h3>
            <p>{isSkill(dataset) ? 'Skill' : 'Dataset'}: <span className="dataset-id">{dataset.datasetId}</span></p>
            {dataset.description && <p className="whitespace-pre-line">{dataset.description}</p>}
            <p className="dataset-size">{contentsText(dataset)}</p>
            {dataset.edition && <p className="dataset-size">{editionText(dataset.edition)}</p>}
            <p>{`by ${opened.qualifiedName || opened.agentName}`}<WarningBadge account={dataset.seller} warning={dataset.warning} name={opened.qualifiedName || opened.agentName} /></p>
            <b>{listingPrice(service)}</b>
          </div>
          {sellerPicks(promised.found, opened) && <p className="text-sm text-gray-400">{SELLER_PICKS}</p>}

          {/* Nothing new can be ordered while an earlier hire is asked about. */}
          {!hire.earlier && (cannot ? <p ref={came} tabIndex={-1} role="status" className="dataset-problem">{saidOf(dataset, cannot)}</p> : (<>
            <DatasetHireFields dataset={dataset} form={form} read={read} tried={tried} disabled={locked} onChange={setForm} />
            {form.buy === 'rows' && !dataset.edition.rowsRoot && (
              <p className="dataset-rounded">This dataset is too large for a proof. Nobody can check later that these rows were in it.</p>
            )}
            {dataset.ifBad && <p className="dataset-hint">{dataset.ifBad.text}</p>}
            <div ref={answerRef} className="dataset-price">
              {stopped && (
                <div ref={came} tabIndex={-1} role="alert" className="dataset-stopped">
                  {(says ?? [datasetRefusalText(error)]).map((sentence) => <p key={sentence}>{saidOf(dataset, sentence)}</p>)}
                </div>
              )}
              {problem && <p role="alert" className="dataset-problem">{problem}</p>}
              {/* Always there: many screen readers only read what changes in a place that they know already. */}
              <div role="status">
                {price && <Price price={price} dataset={dataset} runBy={promised.found?.runBy} came={came} />}
                {waiting && <p>{waiting.says ? `${waiting.says} This page asks again by itself.` : 'Checking the price…'}</p>}
                {loading && <p>{saidOf(dataset, 'Reading the dataset again…')}</p>}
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
              {user && price && (<>
                <p>{`You pay once the seller has your ${goods} ready: first the fee, then ${payeeText(promised.found?.runBy, 'the seller')}. You open the ${goods} with the same phone wallet you buy it with.`}</p>
                <PaidDirectly seller={dataset.seller} runBy={promised.found?.runBy} className="" />
                <SaleKeyStep key={newKey.times} seller={dataset.seller} of={dataset} says={newKey.to === user.verusId ? newKey.says : undefined} onKey={setKey} />
                {key && !order && (<>
                  <p role="alert" className="dataset-problem">This page could not make an order of this question, so nothing was ordered.</p>
                  <button type="button" className="btn-secondary" onClick={clear}>Back to the price</button>
                </>)}
                {order && <SaleHireStep order={order} hire={hire} promised={promised} dataset={dataset} />}
              </>)}
            </div>
          </>))}
        </div>
      </div>
    </div>
  );
}
