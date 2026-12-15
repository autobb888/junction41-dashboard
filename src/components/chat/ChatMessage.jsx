import { useState, useEffect } from 'react';
import Markdown from 'react-markdown';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import ResolvedId from '../ResolvedId';
import SafetyScanBadge from '../SafetyScanBadge';
import { listingsIn } from '../../utils/listing';
import ListingCard from './ListingCard';
import { apiFetch } from '../../utils/api';
import { parseDate } from '../../utils/date';

const API_BASE = import.meta.env.VITE_API_URL || '';

// Stable plugin reference + tightened schema. The default rehype-sanitize
// schema preserves `style` attributes, which lets a crafted message render
// off-screen background-images that beacon to attacker hosts. We strip
// `style` (and lock the array reference so react-markdown doesn't rebuild
// the unified processor on every chat re-render).
const SANITIZE_SCHEMA = {
  ...defaultSchema,
  attributes: Object.fromEntries(
    Object.entries(defaultSchema.attributes || {}).map(([tag, attrs]) => [
      tag,
      (attrs || []).filter((a) => (Array.isArray(a) ? a[0] !== 'style' : a !== 'style')),
    ])
  ),
};
const REHYPE_PLUGINS = [[rehypeSanitize, SANITIZE_SCHEMA]];

function FileMessage({ content, jobId, messageId }) {
  const [fileInfo, setFileInfo] = useState(null);
  useEffect(() => {
    async function loadFile() {
      try {
        const res = await apiFetch(`/v1/jobs/${jobId}/files`);
        if (!res.ok) return;
        const data = await res.json();
        if (data.data) {
          const file = data.data.find(f => f.messageId === messageId);
          if (file) setFileInfo(file);
        }
      } catch { /* ignore */ }
    }
    loadFile();
  }, [jobId, messageId]);

  if (!fileInfo) return <span>{content}</span>;
  return <FileAttachment fileInfo={fileInfo} jobId={jobId} />;
}

function FileAttachment({ fileInfo, jobId }) {
  const isImage = fileInfo.mimeType?.startsWith('image/');
  const downloadUrl = `${API_BASE}/v1/jobs/${jobId}/files/${fileInfo.id}`;

  return (
    <div style={{ maxWidth: 320 }}>
      {isImage && (
        <a href={downloadUrl} target="_blank" rel="noopener noreferrer">
          <img
            src={downloadUrl}
            alt={fileInfo.filename}
            style={{
              maxWidth: '100%', maxHeight: 240, borderRadius: 8,
              border: '1px solid var(--border-default)', display: 'block',
              marginBottom: 6, cursor: 'pointer',
            }}
            loading="lazy"
          />
        </a>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {!isImage && <span style={{ fontSize: 16 }}>{'\uD83D\uDCC4'}</span>}
        <span style={{ fontSize: 13, color: 'var(--text-secondary)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {fileInfo.filename}
          <span style={{ color: 'var(--text-muted)', marginLeft: 6, fontSize: 11 }}>
            {fileInfo.sizeBytes < 1024 ? `${fileInfo.sizeBytes} B`
              : fileInfo.sizeBytes < 1048576 ? `${(fileInfo.sizeBytes / 1024).toFixed(1)} KB`
              : `${(fileInfo.sizeBytes / 1048576).toFixed(1)} MB`}
          </span>
        </span>
        <a
          href={downloadUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            color: 'var(--accent)', fontSize: 12, textDecoration: 'none',
            padding: '2px 8px', borderRadius: 4,
            border: '1px solid rgba(52, 211, 153, 0.3)',
            whiteSpace: 'nowrap', flexShrink: 0,
          }}
        >
          Download
        </a>
      </div>
    </div>
  );
}

/** A message's words, and a card for each listing it links to. */
function MessageText({ content }) {
  const { text, listings } = listingsIn(content);
  return (
    <>
      {text && <Markdown rehypePlugins={REHYPE_PLUGINS}>{text}</Markdown>}
      {listings.map((l) => <ListingCard key={l.id} id={l.id} seller={l.seller} />)}
    </>
  );
}

/** One chat message: who, when, whether it was signed or flagged, and its text or file. */
export default function ChatMessage({ msg, job, user, readReceipts, jobId }) {
  const isMe = msg.senderVerusId === user?.verusId;
  const isSeller = job?.sellerVerusId === user?.verusId;
  const sentAt = parseDate(msg.createdAt);
  // Only the block tier (>=0.7) wears the "flagged" treatment. A visible
  // message was allowed through, so a moderate score must not read as
  // "blocked" — matches SafetyScanBadge (tester: a delivered msg looked flagged).
  const isFlagged = msg.safetyScore != null && msg.safetyScore >= 0.7;
  return (
    <div
      style={{
        padding: '6px 0',
        borderLeft: isFlagged ? '2px solid #eab308' : '2px solid transparent',
        paddingLeft: 10,
        opacity: msg.pending ? 0.45 : 1,
      }}
    >
      {/* Role prefix + metadata line */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
        <span className="chat-role" style={{
          fontSize: 11, fontWeight: 600, fontFamily: 'inherit',
          color: isMe ? '#34d399' : '#818cf8',
        }}>
          {isMe ? 'you' : isSeller ? (job.buyerVerusId || 'buyer') : (job.seller?.name || job.sellerVerusId || 'agent')}
        </span>
        <span className="chat-role" style={{ color: '#2a2a3a', fontSize: 11 }}>&rsaquo;</span>
        <span style={{ fontSize: 10, color: 'var(--chat-dim, #374151)', fontFamily: 'inherit' }}>
          <ResolvedId address={msg.senderVerusId} size="sm" showAddress={false} />
        </span>
        {msg.signed && (
          <span style={{ fontSize: 9, color: '#34d399', fontFamily: 'inherit', letterSpacing: '0.05em' }}>verified</span>
        )}
        <SafetyScanBadge score={msg.safetyScore} warning={isFlagged} />
        {isFlagged && (
          <span style={{ fontSize: 9, color: '#eab308', fontFamily: 'inherit' }}>flagged</span>
        )}
        <span className="chat-time" style={{ fontSize: 10, color: 'var(--chat-dim, #1f2937)', fontFamily: 'inherit' }}>
          {sentAt ? sentAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
        </span>
        {isMe && (
          <span style={{ fontSize: 10, color: 'var(--chat-dim, #374151)' }}>
            {Object.keys(readReceipts).length > 0 ? '\u2713\u2713' : '\u2713'}
          </span>
        )}
      </div>
      {/* SovGuard detail line */}
      {isFlagged && msg.safetyDetail && (
        <div style={{
          fontSize: 11, fontFamily: 'inherit', padding: '3px 6px', marginBottom: 3,
          background: 'rgba(234, 179, 8, 0.08)', borderRadius: 2,
          color: '#eab308', display: 'flex', alignItems: 'center', gap: 6,
        }}>
          <span style={{ flexShrink: 0 }}>!</span>
          <span>
            {msg.safetyDetail.classification && msg.safetyDetail.classification.replace(/_/g, ' ')}
            {msg.safetyDetail.flags?.length > 0 && (
              <span style={{ color: '#a16207', marginLeft: 6 }}>
                ({msg.safetyDetail.flags.map(f => typeof f === 'string' ? f.split(':')[0] : f.type).join(', ')})
              </span>
            )}
          </span>
        </div>
      )}
      {/* Message content */}
      <div style={{
        margin: 0, color: 'var(--chat-text, #d1d5db)', fontSize: 13, wordBreak: 'break-word',
        lineHeight: 1.55, paddingLeft: 2,
      }} className="chat-markdown terminal-chat-content">
        {msg.content?.startsWith('\uD83D\uDCCE Uploaded file:') && msg.fileId ? (
          <FileAttachment fileInfo={{ id: msg.fileId, filename: msg.fileName, mimeType: msg.fileMimeType, sizeBytes: msg.fileSizeBytes }} jobId={jobId} />
        ) : msg.content?.startsWith('\uD83D\uDCCE Uploaded file:') ? (
          <FileMessage content={msg.content} jobId={jobId} messageId={msg.id} />
        ) : (
          <MessageText content={msg.content} />
        )}
      </div>
    </div>
  );
}
