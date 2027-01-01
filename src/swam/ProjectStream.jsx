import { useContext, useEffect, useLayoutEffect, useRef } from 'react';
import AlertBanner from '../components/AlertBanner';
import HeldForBuyer from '../components/chat/HeldForBuyer';
import { HireReaders } from '../components/Readers';
import JobSessionLine from '../components/JobSessionLine';
import SealedContents from '../components/SealedContents';
import SettleHire from '../components/SettleHire';
import SovguardAway from '../components/SovguardAway';
import HireOpener from '../components/hires/HireOpener';
import { useAttach } from '../context/AttachContext';
import { HireContext } from '../context/HireContext';
import { PausedContext } from '../context/PausedContext';
import { hireWords, isAlarm, waitWords } from '../hires/words';
import { isWritable, talkOf, whyNotWritable } from '../hires/talk';
import { useMessageFiles } from '../hooks/useMessageFiles';
import { useTimeOver } from '../hooks/useTimeOver';
import { canWrite, chatIsLive } from '../utils/chatReconnect';
import { isDatasetHire } from '../utils/datasetOpen';
import { areAllowed } from '../utils/helpers';
import { extensionAwaitingBanner, paymentBanner } from '../utils/paymentState';
import { isSale, saleView } from '../utils/saleStage';
import { yesWords } from '../utils/rentalTime';
import { isRental, isRented, isSealed, kindOfService } from '../utils/sealedHire';
import { workIsLate } from '../utils/disputeNext';
import { settling } from '../utils/settling';
import { commandsFor } from './commands';
import Cost from './Cost';
import { shouldFollow } from './follow';
import Prompt from './Prompt';
import RecordCard from './RecordCard';
import Step from './Step';
import { foldSteps, recordCards, streamItems } from './stream';
import Turn from './Turn';
import { useSellerName } from './useSellerName';
import { waitingOn } from './waiting';
import Working from './Working';

/** `isWork`: nobody is told what to do who sells data, a computer or the use of a model. */
function composerHint(status, name, attached, sale, isWork) {
  if (attached > 0 && canWrite(status)) return isWork ? `What should ${name} do with ${attached > 1 ? 'these' : 'this'}?` : `Write to ${name} about ${attached > 1 ? 'these' : 'this'}`;
  if (status === 'paused') return 'Paused. Resume it to write again.';
  if (chatIsLive(status)) return isWork ? `Tell ${name} what to do` : `Write to ${name}`;
  return sale && !sale.over ? 'No messages now.' : 'This hire has ended.';
}

const ROOM = 12;

/** The conversation of a sealed hire that is open here, in the shape of any other's (hooks/useJobChat.js). */
const sealedTalk = (chat, hire, people) => ({
  ...chat, messages: talkOf(hire, people), messagesRead: true, hasEarlier: false, readReceipts: {}, typingUser: null, connected: true, takesAnyFile: true,
  uploading: Boolean(hire.upload), send: hire.say, sendFile: hire.sendFile, notifyTyping() {},
});

/** Of the file that goes, or of the last one that didn't. */
function FileOnItsWay({ upload, trouble }) {
  if (upload) return <p className="swam-status" role="status">{`Locking and sending ${upload.name}${upload.of > 1 ? `: part ${upload.sent + 1} of ${upload.of}` : ''}…`}</p>;
  if (!trouble) return null;
  return trouble.isWaiting ? <p className="swam-status" role="status">{`The file is there, but the seller hasn't got its key yet. ${waitWords(trouble)} It goes by itself.`}</p>
    : <p className="swam-status" data-tone="warn" role="alert">{`The file didn't go. ${hireWords(trouble)}`}</p>;
}

const StoppedStep = ({ title, children }) => <Step verb={title} tone="wait"><div className="swam-step-body">{children}</div></Step>;

/**
 * Where a step begins in which data is opened. Or further on, for what matters in it to be whole in view, if the view is tall
 * enough: a code to scan, or what came of it down to the buttons that save it.
 */
function startOf(step, el) {
  const above = el.scrollTop - el.getBoundingClientRect().top;
  const start = above + step.getBoundingClientRect().top - ROOM;
  const code = step.querySelector('.wallet-code');
  const last = code ?? step.querySelector('.sale-files');
  if (!last) return start;
  const { top } = (code ?? step.querySelector('h3')).getBoundingClientRect();
  const { bottom } = last.getBoundingClientRect();
  return bottom - top + ROOM <= el.clientHeight ? Math.max(start, above + bottom + ROOM - el.clientHeight) : start;
}

/** The end. But a step in which data is opened may be taller than the view: then its start, or where you have read on to in it. */
function toEnd(el, place, isOrder) {
  const step = isOrder && el.querySelector('.sale-open');
  const start = step ? startOf(step, el) : Infinity;
  el.scrollTop = start < el.scrollHeight - el.clientHeight ? Math.max(el.scrollTop, start) : el.scrollHeight;
  place.current = { following: true, top: el.scrollTop };
}

/**
 * The open project: what it is waiting on from the chain, its conversation, and where you type. The conversation is a
 * transcript: what you typed, what the sovagent said, and between them the steps that were done (spec 2026-12-15 §14.6).
 */
export default function ProjectStream({ session, chat: given, job, project, user, draft, onDraft, onLookInside, extensions, canReview, onCommand, children }) {
  const seller = useSellerName(project.root);
  const { hire } = useContext(HireContext);
  const isOpenHere = hire?.is === 'open';
  const chat = isOpenHere ? sealedTalk(given, hire, { me: user?.verusId, seller: job.sellerVerusId }) : given;
  const { messages, typingUser, readReceipts, sessionWarning, hasEarlier, loadEarlier } = chat;
  const logRef = useRef(null);
  const place = useRef({ following: true, top: 0 });
  // How far from the end you were when you asked for earlier messages, so they do not push you away from your place.
  const fromEnd = useRef(null);

  const items = streamItems(messages, recordCards(job, { review: session.review, extensions }));
  const banners = [paymentBanner(job, true), extensionAwaitingBanner(job, true)].filter(Boolean);
  const status = chat.jobStatus ?? job.status;
  const closed = !canWrite(status) || chat.endPanel === 'done';
  const isOrder = isSale(job);
  const sealed = isSealed(job);
  const canWriteHere = isWritable(hire);
  const hasHelpers = isOpenHere && areAllowed(job);
  const sale = isOrder ? saleView(job) : null;
  const isOver = useTimeOver(job);
  const settles = settling(job, user?.verusId, session.dispute);
  const needs = project.needs ?? (chat.budgetPayment ? { label: 'Pay for the extra budget' } : null);
  const waiting = waitingOn({ messages, read: chat.messagesRead, receipts: readReceipts, me: user?.verusId, job, status, needs });
  const fileOf = useMessageFiles(job.id, given.messages);
  const unseen = useContext(PausedContext);
  const attached = useAttach()?.listings(job.id).length ?? 0;

  const last = messages.at(-1);
  const mineJustSent = Boolean(last?.pending);
  const contents = `${items.at(-1)?.key}|${items.length}|${last?.id}`;
  useLayoutEffect(() => {
    const el = logRef.current;
    if (!el) return;
    if (fromEnd.current !== null) {
      el.scrollTop = el.scrollHeight - fromEnd.current;
      fromEnd.current = null;
    } else if (place.current.following || mineJustSent) toEnd(el, place, isOrder);
  }, [contents, mineJustSent, isOrder]);

  // Cards fill in after they appear, pictures load, and the composer grows: stay at the end through all of it.
  useEffect(() => {
    const el = logRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => { if (place.current.following) toEnd(el, place, isOrder); });
    observer.observe(el);
    observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [isOrder]);

  function earlier() {
    const el = logRef.current;
    if (el) fromEnd.current = el.scrollHeight - el.scrollTop;
    loadEarlier();
  }

  return (
    <>
      <div className="swam-notices">
        {!isOrder && <HireReaders job={job} />}
        <AlertBanner jobId={job.id} />
        <SovguardAway job={job} />
        {isOpenHere && hire.problem && <p role="status" data-tone="warn">{hireWords(hire.problem)} {!isAlarm(hire.problem) && 'What you see is how it was before.'}</p>}
        {banners.map((b) => <p key={b.text} role="status" data-tone={b.tone}>{b.text}</p>)}
      </div>

      <div
        ref={logRef} className="swam-log" role="log" aria-live="polite" aria-label="Conversation" tabIndex={0}
        onScroll={({ currentTarget: el }) => { place.current = { following: shouldFollow(el, place.current), top: el.scrollTop }; }}
      >
        <div className="swam-stream">
          {/* It says more of an order, which would leave a phone no room for the order itself. So there it goes with the conversation. */}
          {isOrder && <HireReaders job={job} />}
          {hasEarlier && <button type="button" className="swam-earlier" onClick={earlier}>Earlier messages</button>}
          {foldSteps(items).map((item) => (item.kind === 'card' ? (
            <RecordCard key={item.key} card={item.card} more={item.more} job={job} session={session} node={project.root} onLookInside={onLookInside} onCommand={onCommand} />
          ) : (
            <Turn key={item.key} msg={item.message} mine={item.message.senderVerusId === user?.verusId} name={seller} file={fileOf(item.message)} jobId={job.id} onAgain={hire?.again} hasHelpers={hasHelpers} />
          )))}
          {sealed && !isOpenHere && <Step verb="Conversation" what="sealed"><div className="swam-step-body"><SealedContents job={job} me={user?.verusId} news={chat.news} opener={hire && <HireOpener job={job} hire={hire} />} /></div></Step>}
          <HeldForBuyer chat={chat} job={job} status={status} frame={StoppedStep} />
          {settles && <Step verb="Settled" what={settles === 'said' ? 'between you and the seller' : 'between you and the seller?'}><div className="swam-step-body"><SettleHire job={job} dispute={session.dispute} me={user?.verusId} onSettled={session.refresh} /></div></Step>}
        </div>
      </div>

      <div className="swam-foot">
        {sessionWarning && <p className="swam-status" data-tone="warn" role="status">{sessionWarning}</p>}
        {children}
        {hire && <FileOnItsWay {...hire} />}
        {!closed && (!sealed || canWriteHere) && <Working name={seller} connected={chat.connected} writing={Boolean(typingUser)} waiting={waiting} />}
        <Prompt
          chat={chat} disabled={closed || (sealed && !canWriteHere)} note={sealed && !closed ? whyNotWritable(hire) : null} draft={draft} onDraft={onDraft} placeholder={composerHint(status, seller, attached, sale, !sale && !isRented(job))}
          commands={commandsFor({ status, needs, canReview, dataset: isDatasetHire(job), choices: sale?.choices, sale: job.sale, sealed, isWritable: !sealed || canWriteHere, isLate: workIsLate(job, session.dispute), isRental: isRental(job), isModel: kindOfService(job.serviceType) === 'model', ends: yesWords(job, job.extensionsAwaitingConfirmation), isOver })} onCommand={onCommand}
        >
          <Cost project={project} />
          {!sale && <JobSessionLine job={job} onRefresh={unseen ? undefined : session.refresh} />}
        </Prompt>
      </div>
    </>
  );
}
