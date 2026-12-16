/** The file chosen for the next message. */
export default function StagedFile({ staged: { file, preview }, onDrop }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px',
      borderTop: '1px solid var(--chat-line, #1a1a2e)', background: 'var(--chat-bar, #0f0f14)',
    }}>
      {preview ? (
        <img src={preview} alt="preview" style={{
          width: 36, height: 36, objectFit: 'cover', borderRadius: 3,
          border: '1px solid var(--chat-line, #1a1a2e)',
        }} />
      ) : (
        <div style={{
          width: 36, height: 36, borderRadius: 3, display: 'flex',
          alignItems: 'center', justifyContent: 'center', fontSize: 14,
          background: 'var(--chat-bg, #0a0a0a)', border: '1px solid var(--chat-line, #1a1a2e)', color: 'var(--chat-dim, #4b5563)',
        }}>
          f
        </div>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 12, color: 'var(--chat-dim, #9ca3af)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'inherit' }}>
          {file.name}
        </p>
        <p style={{ fontSize: 10, color: 'var(--chat-dim, #374151)', margin: 0, fontFamily: 'inherit' }}>
          {(file.size / 1024).toFixed(1)} KB
        </p>
      </div>
      <button
        type="button"
        onClick={onDrop}
        style={{
          background: 'none', border: 'none', cursor: 'pointer',
          color: 'var(--chat-dim, #4b5563)', fontSize: 11, fontFamily: 'inherit',
        }}
        onMouseEnter={e => e.target.style.color = '#ef4444'}
        onMouseLeave={e => e.target.style.color = 'var(--chat-dim, #4b5563)'}
        title="Remove attachment"
        aria-label={`Remove ${file.name}`}
      >
        [x]
      </button>
    </div>
  );
}
