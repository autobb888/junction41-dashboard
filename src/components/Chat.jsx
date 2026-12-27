import { useState, useEffect, useRef, useCallback } from 'react';
import { useDisplayName } from '../context/IdentityContext';
import { useAuth } from '../context/AuthContext';
import { useJobChat } from '../hooks/useJobChat';
import { isSale } from '../utils/saleStage';
import { isSealed } from '../utils/sealedHire';
import HeldMessageIndicator from './HeldMessageIndicator';
import ChatMessage from './chat/ChatMessage';
import BudgetCards from './chat/BudgetCards';
import ChatActionBar from './chat/ChatActionBar';
import ChatComposer from './chat/ChatComposer';
import HeldForBuyer from './chat/HeldForBuyer';
import SealedSession from './SealedSession';
import WarningBadge from './WarningBadge';

function TypingName({ verusId }) {
  const name = useDisplayName(verusId);
  return <span>{name}<WarningBadge account={verusId} name={name} /></span>;
}

/** The job page's chat. In that of a sealed hire nothing can be read or written. */
export default function Chat(props) {
  return isSealed(props.job) ? <SealedSession {...props} /> : <OpenChat {...props} />;
}

/** A framed terminal around the parts the swam manager also uses (useJobChat, ./chat/). */
function OpenChat({ jobId, job, datasetAnswer, onJobStatusChanged, onJobAccepted, onReviewRequested }) {
  const { user } = useAuth();
  const chat = useJobChat({ jobId, job, user, onJobStatusChanged, onJobAccepted, onReconnected: onJobStatusChanged });
  const { messages, connected, peerOnline, typingUser, readReceipts, heldMessages, sessionWarning, jobStatus, endPanel } = chat;
  const [input, setInput] = useState('');
  const [expanded, setExpanded] = useState(false);
  const messagesEndRef = useRef(null);
  const logRef = useRef(null);
  const sale = isSale(job);

  // Auto-scroll on a new last message (not when earlier ones are loaded above)
  const scrollToBottom = useCallback(() => {
    // This moves the whole page to the chat. What an order for a dataset says stands above it, and that comes first.
    if (!sale) messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    else if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [sale]);

  // A stopped message moves only the log, not the page.
  const logToEnd = useCallback(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, []);
  useEffect(() => { if (heldMessages.length > 0) logToEnd(); }, [heldMessages.length, logToEnd]);

  const lastMessageId = messages.at(-1)?.id;
  useEffect(() => {
    scrollToBottom();
  }, [lastMessageId, scrollToBottom]);

  const height = expanded ? '600px' : '400px';
  const isSessionDone = endPanel === 'done' || (jobStatus === 'completed' && !endPanel);
  const isSessionPaused = jobStatus === 'paused';
  const inputDisabled = isSessionDone || isSessionPaused;

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', height, transition: 'height 0.2s',
      background: '#0a0a0a', border: '1px solid #1a1a2e', borderRadius: 6,
      fontFamily: '"JetBrains Mono", "Fira Code", "SF Mono", "Cascadia Code", ui-monospace, monospace',
    }}>
      {/* Header — terminal title bar */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        padding: '8px 14px', borderBottom: '1px solid #1a1a2e',
        background: '#0f0f14',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            width: 7, height: 7, borderRadius: '50%',
            background: !connected ? '#ef4444' : peerOnline ? '#34d399' : '#f59e0b',
            display: 'inline-block', boxShadow: connected ? `0 0 6px ${peerOnline ? '#34d39966' : '#f59e0b66'}` : 'none',
          }} title={!connected ? 'Disconnected' : peerOnline ? 'Peer online' : 'Peer offline'} />
          <span style={{ fontSize: 12, color: '#6b7280', fontWeight: 500, letterSpacing: '0.03em' }}>
            session
          </span>
        </div>
        <button
          onClick={() => setExpanded(!expanded)}
          style={{
            background: 'none', border: 'none', color: '#4b5563',
            cursor: 'pointer', fontSize: 11, fontFamily: 'inherit',
            letterSpacing: '0.05em',
          }}
        >
          {expanded ? '[-] collapse' : '[+] expand'}
        </button>
      </div>

      {/* Messages — terminal log */}
      <div ref={logRef} role="log" aria-live="polite" aria-label="Chat messages" style={{
        flex: 1, overflowY: 'auto', padding: '10px 14px',
        display: 'flex', flexDirection: 'column', gap: 2,
      }}>
        {chat.hasEarlier && (
          <button
            type="button"
            onClick={chat.loadEarlier}
            style={{ background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', fontSize: 11, fontFamily: 'inherit', padding: '6px 0' }}
          >
            load earlier messages
          </button>
        )}
        {messages.length === 0 ? (
          <div style={{ padding: '40px 16px', textAlign: 'center' }}>
            <p style={{ color: '#374151', fontSize: 12, fontFamily: 'inherit', marginBottom: 4 }}>
              -- no messages --
            </p>
            <p style={{ color: '#1f2937', fontSize: 11, fontFamily: 'inherit' }}>
              waiting for input...
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <ChatMessage key={msg.id} msg={msg} job={job} user={user} readReceipts={readReceipts} jobId={jobId} />
          ))
        )}
        {heldMessages.map(h => (
          <HeldMessageIndicator key={h.id} why={h.why} />
        ))}
        <HeldForBuyer key={jobId} chat={chat} job={job} status={jobStatus} onShown={logToEnd} />
        <BudgetCards chat={chat} job={job} user={user} onJobStatusChanged={onJobStatusChanged} />
        <div ref={messagesEndRef} />
      </div>

      {/* Session expiry warning */}
      {sessionWarning && (
        <div style={{
          padding: '4px 14px', fontSize: 11, color: '#f59e0b',
          background: '#0f0f14', borderTop: '1px solid #1a1a2e',
          fontFamily: 'inherit',
        }}>
          ! {sessionWarning}
        </div>
      )}

      {/* Typing indicator */}
      {typingUser && (
        <div style={{
          padding: '3px 14px', fontSize: 11, color: '#374151',
          fontFamily: 'inherit',
        }}>
          <TypingName verusId={typingUser} /> typing<span style={{ animation: 'blink 1s step-end infinite' }}>_</span>
        </div>
      )}

      {/* End-session action bar */}
      <ChatActionBar chat={chat} job={job} user={user} datasetAnswer={datasetAnswer} onJobStatusChanged={onJobStatusChanged} onReviewRequested={onReviewRequested} />

      <ChatComposer
        chat={chat} job={job} user={user} onJobStatusChanged={onJobStatusChanged}
        disabled={inputDisabled} draft={input} onDraft={setInput}
        placeholder={isSessionPaused ? 'session paused' : inputDisabled ? 'session ended' : ''}
      />
    </div>
  );
}
