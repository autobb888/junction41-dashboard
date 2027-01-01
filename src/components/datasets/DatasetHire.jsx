import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAlarm } from '../../context/AlarmContext';
import { useAuth } from '../../context/AuthContext';
import { hireProblem } from '../../hires/hireWorker.js';
import { codeText, endedText, hireWords, isAboutWho, isAlarm, isOfAccount, isToOrderAgain, orderWords } from '../../hires/words.js';
import { isReadable, readDataset } from '../../hooks/useDatasets';
import { useDialog } from '../../hooks/useDialog';
import { useHeldWindow } from '../../hooks/useHeldWindow';
import useHireKey from '../../hooks/useHireKey';
import useLockedDraft from '../../hooks/useLockedDraft';
import useNoOrders from '../../hooks/useNoOrders';
import usePhoneOrder from '../../hooks/usePhoneOrder';
import { usePromises } from '../../hooks/usePromises';
import { here } from '../../hooks/useReopenedHire';
import { useSalePrice } from '../../hooks/useSalePrice';
import { sellerPicks, SELLER_PICKS } from '../../utils/salesMode';
import { addAmounts, canPayIn, NATIVE_CURRENCY } from '../../utils/currency';
import { payeeText } from '../../utils/payee';
import { askedBefore, carryForm, datasetChanges, emptyForm, isFilled, keptQuestion, readDatasetForm, takenOut } from '../../utils/datasetForm';
import { fileSize, isMuchForPhone } from '../../utils/chatMessage';
import { isSkill, saidOf, toBuyer } from '../../utils/goods';
import { contentsText, datasetListing, editionText, listingPrice, rowsText } from '../../utils/listing';
import { rowsBetween } from '../../utils/orderChanged';
import { forgetKey, remember } from '../../utils/saleKey';
import AuthenticityCard from '../AuthenticityCard';
import AccountBars from '../AccountBars';
import HireKey from '../hires/HireKey';
import ListingChanged from '../ListingChanged';
import Readers from '../Readers';
import RequestGone from '../RequestGone';
import SellerPromises from '../SellerPromises';
import { useToast } from '../Toast';
import DatasetHireFields from './DatasetHireFields';
import DatasetRequest from './DatasetRequest';
import PaidDirectly from '../PaidDirectly';
import RunBy from '../RunBy';
import WarningBadge from '../WarningBadge';

// What was refused because the page has an older dataset than is sold now: the button that reads it again.
const READ_AGAIN = {
  DATASET_EDITION_CHANGED: 'Load the new edition', DATASET_QUESTION_INVALID: 'Load the new edition', SALE_QUESTION: 'Load the new edition',
  SALE_NOT_SOLD_SO: 'Load the new price', SELLER_PRICE: 'Load the new price',
};
const UNREAD = 'The dataset could not be read. Try again.';
const CHANGED = 'The seller has changed this dataset. Check the price again.';
const NOTHING_ASKED = { asked: null };
/** An order that was refused with one of these takes the price with it. Whatever else goes wrong with one leaves it, also a new key of the seller. */
const isOfPrice = ({ code }) => /^(SALE|DATASET)_/.test(code) || ['SELLER_PRICE', 'LISTING_GONE'].includes(code);

/** Why this dataset cannot be bought here at all, or null. */
function cannotHire({ kind, rows, edition, pricing, wholePrice, free }) {
  const prices = [pricing, wholePrice].filter(Boolean);
  const other = prices.find((price) => !canPayIn(price.currency));
  if (other) return `This dataset is priced in ${other.currency}. Only ${NATIVE_CURRENCY} can be paid on Junction41, so it cannot be hired here.`;
  if (free) return 'This is free now, so there is nothing to order. Get it from its page.';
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

/** What the question costs: `sale` as the worker counted it, digit for digit. */
function Price({ sale, buy, dataset, runBy, came }) {
  const { rows, bytes, amount, fee, currency } = sale;
  const listed = buy === 'whole' ? dataset.wholePrice : dataset.pricing;
  const per = buy === 'whole' ? 'for everything' : 'per row';
  return (
    <div ref={came} tabIndex={-1}>
      <p className="dataset-exact">
        {{ file: `The file, ${fileSize(bytes)}`, package: `The skill, ${fileSize(bytes)}` }[dataset.kind] ?? rowsText(rows, bytes)}: <b>{`${amount} ${currency}`}</b>{`, plus ${fee} fee`}
      </p>
      <p>Total: <b>{`${addAmounts(amount, fee)} ${currency}`}</b>. The fee goes to Junction41, the rest to {payeeText(runBy, 'the seller')}. If a dispute ends in a refund, the fee comes back only {`when Junction41's check found the ${isSkill(dataset) ? 'skill' : 'data'} wrong.`}</p>
      {isMuchForPhone(bytes) && <p>That is a lot to open on a phone, and it may stop halfway. Buy it on a computer, with your phone as the wallet.</p>}
      {Number(listed.amount) !== Number(sale.price) && <p>{`The seller asks ${sale.price} ${currency} ${per} now, not ${listed.amount}.`}</p>}
    </div>
  );
}

/**
 * The hire window of one dataset of a catalog, or of a skill: what to buy of it, the exact price for that, and the order, which this browser locks for the seller
 * and the phone signs. `datasets` are the seller's other ones to pick from. What is asked stays in this tab as the worker locked it, so a window that is opened
 * again goes on where it was. Nobody has to be signed in to look; what they ask then goes along when they sign in.
 */
export default function DatasetHire(props) {
  const { user } = useAuth();
  const [typed, setTyped] = useState(null);
  return <HireOf key={user?.verusId ?? ''} user={user} typed={typed} onTyped={setTyped} {...props} />;
}

function HireOf({ user, typed, onTyped, service: opened, datasets = [], onClose, onSuccess }) {
  const { requireAuth, refreshUser } = useAuth();
  const alarm = useAlarm();
  const addToast = useToast();
  // A phone's browser may drop the page while the wallet is in front. Then the page that comes anew opens this window again; one that somebody closed stays closed.
  const openName = user && `${user.verusId}/hire`;
  const close = () => { if (user) forgetKey(openName); onClose(); };

  const came = useRef(null);
  const pressedOn = useRef(null); // where the mouse went down
  const [picked, setPicked] = useState(typed?.picked ?? opened.dataset);
  const [newer, setNewer] = useState(typed?.newer ?? {}); // datasets that were read again here, by id
  const dataset = newer[picked.datasetId] ?? picked;
  const service = datasetListing(dataset);
  const goods = isSkill(dataset) ? 'skill' : 'data';
  const title = isSkill(dataset) ? 'Buy a skill' : 'Hire a dataset';
  const promised = usePromises(service);
  const [form, setForm] = useState(() => typed?.form ?? emptyForm(dataset));
  const [tried, setTried] = useState(false);
  // Once it is read again: { readAgain: the button, loading } while it is on its way, { says: [sentence] } after it, with the
  // button if it can be pressed once more.
  const [loaded, setLoaded] = useState({});

  /** What was asked of each of the seller's datasets, by its id. */
  const [kept, keep, forgetKept] = useLockedDraft(dataset.serviceId, { empty: NOTHING_ASKED, onBack: ({ asked }) => startOn(dataset, asked) });
  function startOn(one, asked) {
    const before = asked?.[one.datasetId];
    const { form: now, says } = before ? askedBefore(before, one) : { form: emptyForm(one) };
    setForm(now);
    setLoaded({ says });
  }
  /** `one`: the dataset that it is about, where that is another one than the page had until now. */
  function fill(next, one = dataset) {
    setForm(next);
    if (!user) { onTyped({ picked, newer: { ...newer, ...(one !== picked && { [one.datasetId]: one }) }, form: next }); return; }
    const { [one.datasetId]: _, ...others } = kept.asked ?? {};
    const asked = { ...others, ...(isFilled(next, one) && { [one.datasetId]: keptQuestion(next, one) }) };
    keep({ asked: Object.keys(asked).length > 0 ? asked : null });
  }
  useEffect(() => { // what they asked before they signed in
    if (!user || !typed) return;
    fill(typed.form);
    onTyped(null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const read = useMemo(() => readDatasetForm(form, dataset), [form, dataset]);
  const which = {
    serviceId: dataset.serviceId, seller: dataset.seller, question: read.question,
    item: { datasetId: dataset.datasetId, isSkill: isSkill(dataset), edition: dataset.edition && { number: dataset.edition.number, sha256: dataset.edition.sha256 } },
  };
  const { price, busy, waiting, error, ask, clear, refuse, take: takePrice } = useSalePrice(read.question && user ? which : null, { onChanged: (now) => take(now) });
  const [rows, setRows] = useState(null); // what is different at the seller since the price was asked
  const [problem, setProblem] = useState(null); // why the last order didn't go, where the price still stands
  const [ordered, setOrdered] = useState(null); // { title, lines }: what the phone has

  const hireKey = useHireKey();
  function tell(why) {
    if (isAlarm(why)) alarm(hireWords(why), codeText(why));
    if (isAboutWho(why)) refreshUser();
  }
  useEffect(() => { if (error) tell(error); }, [error]); // eslint-disable-line react-hooks/exhaustive-deps
  const { order, make, takeBack } = usePhoneOrder({
    find: user && { serviceId: dataset.serviceId, datasetId: dataset.datasetId },
    onFound({ title: name, lines, ...asked }) {
      startOn(dataset, { [dataset.datasetId]: asked });
      setOrdered({ title: name, lines });
    },
    onPlaced(jobId) {
      forgetKept();
      addToast?.(`Your order is sent. You pay once your ${goods} is ready.`);
      onSuccess?.({ id: jobId });
      close();
    },
    onFailed(why) {
      // The last moment of a month: the key that was here is that of the month before.
      if (['NO_KEY', 'KEY_NUMBER_OTHER'].includes(why.code)) hireKey.look();
      if (isOfPrice(why)) { refuse(why); return; } // and that is told as any answer to the question
      setProblem(why);
      tell(why);
    },
  });
  const isAsked = order?.is === 'asked';
  const isMaking = order?.is === 'making';
  useEffect(() => {
    if (openName) remember(openName, { at: here(), seller: dataset.seller, datasetId: dataset.datasetId, ...(isSkill(dataset) && { isSkill: true }) });
  }, [openName, dataset]);

  // What their own account says: asked before they write anything, and again by whoever makes the price or the order.
  const account = useNoOrders(user?.verusId);
  const bars = isAsked ? null : account.problem ?? [error, problem].find((why) => why && isOfAccount(why));
  const isOpen = !isAsked && !bars && !account.isReading;
  function askAgain() {
    clear();
    setProblem(null);
    account.again();
  }

  const { aside, cross } = useHeldWindow(close, isAsked ? takeBack : null);
  const ref = useDialog(aside);
  useFocusInside(ref, came);

  const { loading = false, says, readAgain = READ_AGAIN[error?.code] } = loaded;
  const locked = loading || isMaking;
  const [lacks] = useState(hireProblem);
  const name = user && (user.identityName ? `${user.identityName}@` : user.verusId);
  const cannot = lacks ? hireWords({ code: lacks }) : cannotHire(dataset);
  const stopped = says ?? (error && [hireWords(error, name)]);
  const runBy = price?.facts.runBy ?? promised.found?.runBy;

  // What comes above the buttons would push them out of a small window. Whoever went on to another field is not taken along.
  const answerRef = useRef(null);
  const isLong = waiting?.seconds > 0; // it says for how long already
  const wrong = tried && read.first;
  useLayoutEffect(() => {
    if (answerRef.current?.contains(document.activeElement)) answerRef.current.scrollIntoView({ block: 'nearest' });
  }, [says, error, problem, rows, wrong, waiting?.code, isLong]);

  function pick(datasetId) {
    const next = datasets.find((d) => d.datasetId === datasetId);
    setPicked(next);
    setTried(false);
    setProblem(null);
    startOn(newer[datasetId] ?? next, kept.asked);
  }

  // The buttons take the focus when they are pressed: some browsers don't give it to them.
  function check(e) {
    e.currentTarget.focus();
    if (busy || loading) return;
    setTried(true);
    setLoaded({});
    setProblem(null);
    ask();
  }

  async function load(e) {
    e.currentTarget.focus();
    if (loading) return;
    clear();
    setLoaded({ readAgain, loading: true });
    const now = await readDataset(dataset.seller, dataset.datasetId, isSkill(dataset));
    if (now.failed) { setLoaded({ says: [UNREAD], readAgain }); return; }
    if (now.gone) { setLoaded({ says: ['This dataset is not for sale right now.'] }); return; }
    if (datasetChanges(dataset, now.dataset).length === 0) {
      setLoaded({ says: [`Junction41 still has edition ${dataset.edition.number}, as it is here. Try again in a few minutes.`], readAgain });
      return;
    }
    take(now.dataset);
  }

  /** Shows the dataset as it is `now`, with what still fits of the question. */
  function take(now) {
    if (!isReadable(now)) { setLoaded({ says: [UNREAD], readAgain: 'Load the new edition' }); return; }
    const changes = datasetChanges(dataset, now);
    setNewer({ ...newer, [dataset.datasetId]: now });
    fill(carryForm(form, dataset, now), now);
    setLoaded({ says: [...(changes.length > 0 ? changes : [CHANGED]), ...takenOut(form, dataset, now)] });
  }

  async function send(e) {
    e.currentTarget.focus();
    if (isMaking) return;
    setProblem(null);
    const what = { title: dataset.title, lines: price.sale.lines };
    setOrdered(what);
    const now = await make('orderSale', { ...which, draft: { ...keptQuestion(form, dataset), ...what }, seen: price });
    if (!now) return;
    if (!now.sale || datasetChanges(dataset, now.now).length > 0) { clear(); take(now.now); return; }
    // What is sold is the same, and something about the seller isn't.
    setRows(rowsBetween(price, now));
    takePrice({ ...now, is: 'priced' });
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
          {bars && <AccountBars ref={came} problem={bars} onAgain={askAgain} />}
          {/* At the top: what stands below grows while it loads, and would push them out of view. */}
          {order?.is === 'dropped' && <RequestGone className="dataset-problem">The request to your phone is taken back, so nothing was ordered. Your question is still here.</RequestGone>}
          {order?.is === 'ended' && <RequestGone role="alert" className="dataset-problem">{`${endedText(order)} Your question is still here.`}</RequestGone>}
          {/* The seller's authenticity card: information only, it never blocks the hire, and it says so itself */}
          {!isAsked && <AuthenticityCard identity={dataset.seller} role="seller" compact />}
          {!isAsked && <RunBy runBy={runBy} says={false} />}
          {!bars && <Readers kind={`browser-${goods}`} runBy={runBy} />}
          {isAsked && <DatasetRequest came={came} order={order} ordered={ordered} name={name} onTakeBack={takeBack} />}
          {isOpen && datasets.length > 1 && (
            <div className="dataset-form">
              <div>
                <label htmlFor="hire-dataset">Dataset</label>
                <select id="hire-dataset" className="dataset-field" value={dataset.datasetId} disabled={locked} onChange={(e) => pick(e.target.value)}>
                  {datasets.map((d) => newer[d.datasetId] ?? d).map((d) => <option key={d.datasetId} value={d.datasetId}>{`${d.title} (${d.datasetId})`}</option>)}
                </select>
              </div>
            </div>
          )}
          {!isAsked && (
            <div className="dataset-sold">
              <h3>{dataset.title}</h3>
              <p>{isSkill(dataset) ? 'Skill' : 'Dataset'}: <span className="dataset-id">{dataset.datasetId}</span></p>
              {dataset.description && <p className="whitespace-pre-line">{dataset.description}</p>}
              <p className="dataset-size">{contentsText(dataset)}</p>
              {dataset.edition && <p className="dataset-size">{editionText(dataset.edition)}</p>}
              <p>{`by ${opened.qualifiedName || opened.agentName}`}<WarningBadge account={dataset.seller} warning={dataset.warning} name={opened.qualifiedName || opened.agentName} /></p>
              <b>{listingPrice(service)}</b>
            </div>
          )}
          {!isAsked && sellerPicks(promised.found, opened) && <p className="text-sm text-gray-400">{SELLER_PICKS}</p>}

          {!isAsked && account.isReading && <p role="status" className="dataset-hint">Looking at what your account says…</p>}
          {isOpen && (cannot ? <p ref={came} tabIndex={-1} role="status" className="dataset-problem">{saidOf(dataset, cannot)}</p> : (<>
            <DatasetHireFields dataset={dataset} form={form} read={read} tried={tried} disabled={locked} onChange={(next) => fill(next)} />
            {form.buy === 'rows' && !dataset.edition.rowsRoot && (
              <p className="dataset-rounded">This dataset is too large for a proof. Nobody can check later that these rows were in it.</p>
            )}
            {dataset.ifBad && <p className="dataset-hint">{toBuyer(dataset, dataset.ifBad.text)}</p>}
            <div ref={answerRef} className="dataset-price">
              {stopped && (
                <div ref={came} tabIndex={-1} role="alert" className="dataset-stopped">
                  {stopped.map((sentence) => <p key={sentence}>{saidOf(dataset, sentence)}</p>)}
                </div>
              )}
              {wrong && <p role="alert" className="dataset-problem">{wrong}</p>}
              {rows && <ListingChanged rows={rows} onGoOn={() => setRows(null)} onLeave={close} />}
              {/* Always there: many screen readers only read what changes in a place that they know already. */}
              <div role="status">
                {price && <Price sale={price.sale} buy={read.question.buy} dataset={dataset} runBy={runBy} came={came} />}
                {waiting && <p>{waiting.code ? `${hireWords(waiting)} This page asks again by itself.` : 'Checking the price…'}</p>}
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
              {price && !rows && (<>
                <p>{`You pay once the seller has your ${goods} ready: first the fee, then ${payeeText(runBy, 'the seller')}. Once that is confirmed, you open the ${goods} here. No other scan is needed for that.`}</p>
                <SellerPromises of={promised.ofOrder(price.facts)} />
                <PaidDirectly seller={dataset.seller} runBy={runBy} className="" />
                <HireKey hireKey={hireKey} />
                {hireKey.is !== 'here' && <p className="dataset-hint">Buying here needs Verus Mobile. Without it, <a href="https://docs.junction41.io/sealed-hires/hire" target="_blank" rel="noopener noreferrer">buy with a dispatcher</a>.</p>}
                {problem && (
                  <p role="alert" className="dataset-problem">
                    {saidOf(dataset, orderWords(problem, name))}
                    {problem.code === 'TOO_MANY_UNPAID_SALES' && <>{' '}<Link to="/swam" className="dataset-again">Go to your open jobs</Link></>}
                  </p>
                )}
                {hireKey.is === 'here' && (
                  <div className="dataset-check">
                    <button type="button" className="btn-primary" aria-disabled={isMaking} onClick={send}>{isMaking ? 'Locking your order…' : isToOrderAgain({ order, problem }) ? 'Order again' : 'Order'}</button>
                  </div>
                )}
              </>)}
            </div>
          </>))}
        </div>
      </div>
    </div>
  );
}
