import { useEffect, useLayoutEffect, useRef } from 'react';
import AlertBanner from '../components/AlertBanner';
import HeldMessageIndicator from '../components/HeldMessageIndicator';
import ChatComposer from '../components/chat/ChatComposer';
import ChatMessage from '../components/chat/ChatMessage';
import { useDisplayName } from '../context/IdentityContext';
import { useAttach } from '../context/AttachContext';
import { canWrite, chatIsLive } from '../utils/chatReconnect';
import { extensionAwaitingBanner, paymentBanner } from '../utils/paymentState';
import { shouldFollow } from './follow';
import RecordCard from './RecordCard';
import { recordCards, streamItems } from './stream';
import { useSellerName } from './useSellerName';

function TypingName({ verusId }) {
  return useDisplayName(verusId);
}

function composerHint(status, name, attached) {
  if (attached > 0 && canWrite(status)) return `What should ${name} do with ${attached > 1 ? 'these' : 'this'}?`;
  if (status === 'paused') return 'Paused. Resume it to write again.';
  return chatIsLive(status) ? `Message ${name}…` : 'This hire has ended.';
}

/** The open project: what it is waiting on from the chain, its conversation, and where you type. */
export default function ProjectStream({ session, chat, job, project, user, draft, onDraft, onLookInside, extensions, onChanged, children }) {
  const { short } = useSellerName(project.root);
  const { messages, heldMessages, typingUser, readReceipts, sessionWarning, hasEarlier, loadEarlier } = chat;
  const logRef = useRef(null);
  const follow = useRef(true);
  // How far from the end you were when you asked for earlier messages, so they do not push you away from your place.
  const fromEnd = useRef(null);

  const items = streamItems(messages, recordCards(job, { review: session.review, extensions }));
  const banners = [paymentBanner(job, true), extensionAwaitingBanner(job, true)].filter(Boolean);
  const status = chat.jobStatus ?? job.status;
  const closed = !canWrite(status) || chat.endPanel === 'done';
  const attached = useAttach()?.listings(job.id).length ?? 0;

  const last = messages.at(-1);
  const mineJustSent = Boolean(last?.pending);
  const contents = `${items.at(-1)?.key}|${items.length}|${last?.id}|${heldMessages.length}`;
  useLayoutEffect(() => {
    const el = logRef.current;
    if (!el) return;
    if (fromEnd.current !== null) {
      el.scrollTop = el.scrollHeight - fromEnd.current;
      fromEnd.current = null;
    } else if (follow.current || mineJustSent) {
      follow.current = true;
      el.scrollTop = el.scrollHeight;
    }
  }, [contents, mineJustSent]);

  // Cards fill in after they appear, pictures load, and the composer grows: stay at the end through all of it.
  useEffect(() => {
    const el = logRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => { if (follow.current) el.scrollTop = el.scrollHeight; });
    observer.observe(el);
    observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, []);

  function earlier() {
    const el = logRef.current;
    if (el) fromEnd.current = el.scrollHeight - el.scrollTop;
    loadEarlier();
  }

  return (
    <>
      <div className="swam-notices">
        <AlertBanner jobId={job.id} />
        {banners.map((b) => <p key={b.text} role="status" data-tone={b.tone}>{b.text}</p>)}
      </div>

      <div
        ref={logRef} className="swam-log" role="log" aria-live="polite" aria-label="Conversation" tabIndex={0}
        onScroll={(e) => { follow.current = shouldFollow(e.currentTarget); }}
      >
        <div className="swam-stream">
          {hasEarlier && <button type="button" className="swam-earlier" onClick={earlier}>Earlier messages</button>}
          {items.map((item) => (item.kind === 'card' ? (
            <RecordCard key={item.key} card={item.card} job={job} session={session} user={user} node={project.root} onLookInside={onLookInside} />
          ) : (
            <div key={item.key} className="swam-message" data-mine={item.message.senderVerusId === user?.verusId || undefined}>
              <ChatMessage msg={item.message} job={job} user={user} readReceipts={readReceipts} jobId={job.id} />
            </div>
          )))}
          {heldMessages.map((h) => <HeldMessageIndicator key={h.id} />)}
        </div>
      </div>

      <div className="swam-foot">
        {sessionWarning && <p className="swam-status" data-tone="warn" role="status">{sessionWarning}</p>}
        {typingUser && <p className="swam-status"><TypingName verusId={typingUser} /> is typing…</p>}
        {children}
        <div className="swam-composer">
          <ChatComposer
            chat={chat} job={job} user={user} onJobStatusChanged={onChanged}
            disabled={closed} draft={draft} onDraft={onDraft} placeholder={composerHint(status, short, attached)}
          />
        </div>
      </div>
    </>
  );
}
