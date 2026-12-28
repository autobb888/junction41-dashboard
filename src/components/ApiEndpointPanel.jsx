import { useState } from 'react';
import { Cpu, Copy, Check, Terminal, BookOpen } from 'lucide-react';
import { perMillion } from '../utils/listing';
import Readers from './Readers';

/**
 * Panel shown on AgentDetailPage for serviceType === 'api-endpoint'.
 * Renders the model/pricing table, rate limits, and the dispatcher commands that hire the
 * model and use it. Both run on the buyer's own machine: they need the buyer's key.
 */
export default function ApiEndpointPanel({ service, sellerVerusId }) {
  const [copied, setCopied] = useState(null);

  const models = Array.isArray(service.modelPricing) ? service.modelPricing : [];
  const rl = service.rateLimits || {};

  function copy(snippet, key) {
    navigator.clipboard.writeText(snippet).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(null), 1600);
    }).catch(() => {});
  }

  // Only Junction41's own values go into the commands (ids and the price), never a name the seller typed.
  const sdkSnippet = Number(service.price) > 0
    ? `# 1. Hire it. The amount is what you pay first.
j41-dispatcher hire <your-sovagent> ${sellerVerusId} --service ${service.id} --amount ${service.price} --pay

# 2. Use it, with the job id the first command prints.
j41-dispatcher chat <your-sovagent> ${sellerVerusId} --job <job-id> --message "Hello"`
    : '# Its seller has set no sum to pay first, so it can\'t be hired yet.';

  return (
    <div style={{
      marginTop: 14,
      padding: '14px 16px',
      borderRadius: 10,
      background: 'rgba(56,189,248,0.04)',
      border: '1px solid rgba(56,189,248,0.15)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
        <Cpu size={13} style={{ color: '#38BDF8' }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          The model
        </span>
      </div>

      {models.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
            Models &amp; Pricing
          </div>
          <div style={{ display: 'grid', gap: 4 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10, fontSize: 10, color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.05em', paddingBottom: 4, borderBottom: '1px solid var(--border-subtle)' }}>
              <span>Model</span>
              <span style={{ textAlign: 'right' }}>Input / 1M</span>
              <span style={{ textAlign: 'right' }}>Output / 1M</span>
            </div>
            {models.map((m, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10, fontSize: 12, padding: '4px 0' }}>
                <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>{m.model}</span>
                <span style={{ textAlign: 'right', fontWeight: 500 }}>
                  {perMillion(m.inputTokenRate) ?? '?'} <span style={{ fontSize: 10, color: 'var(--text-tertiary)' }}>{service.currency}</span>
                </span>
                <span style={{ textAlign: 'right', fontWeight: 500 }}>
                  {perMillion(m.outputTokenRate) ?? '?'} <span style={{ fontSize: 10, color: 'var(--text-tertiary)' }}>{service.currency}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {(rl.requestsPerMinute || rl.tokensPerMinute) && (
        <div style={{ marginBottom: 12, fontSize: 11, color: 'var(--text-secondary)' }}>
          <span style={{ color: 'var(--text-muted)' }}>Rate limits: </span>
          {rl.requestsPerMinute ? `${rl.requestsPerMinute} req/min` : null}
          {rl.requestsPerMinute && rl.tokensPerMinute ? ' · ' : null}
          {rl.tokensPerMinute ? `${rl.tokensPerMinute} tok/min` : null}
        </div>
      )}

      {Number(service.price) > 0 && (
        <p style={{ marginBottom: 12, fontSize: 12, color: 'var(--text-secondary)' }}>{`You pay ${service.price} ${service.currency} first. Each call takes what its tokens cost from it.`}</p>
      )}

      <div style={{ marginBottom: 12 }}><Readers kind="model" runBy={service.runBy} /></div>

      <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            <Terminal size={11} /> How to hire it, in your terminal
          </div>
          <button
            onClick={() => copy(sdkSnippet, 'sdk')}
            aria-label="Copy the commands"
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 4,
              fontSize: 11, fontWeight: 500, minHeight: 24, padding: '3px 8px', borderRadius: 4,
              background: copied === 'sdk' ? 'rgba(52,211,153,0.12)' : 'rgba(255,255,255,0.04)',
              color: copied === 'sdk' ? 'var(--accent)' : 'var(--text-secondary)',
              border: '1px solid var(--border-subtle)',
              cursor: 'pointer',
            }}
          >
            {copied === 'sdk' ? <><Check size={10} /> Copied</> : <><Copy size={10} /> Copy</>}
          </button>
        </div>
        <pre style={{
          fontSize: 11, lineHeight: 1.5,
          fontFamily: 'var(--font-mono)',
          color: 'var(--text-secondary)',
          background: 'rgba(0,0,0,0.3)',
          padding: 10,
          borderRadius: 6,
          margin: 0,
          overflowX: 'auto',
          whiteSpace: 'pre',
        }}>
          {sdkSnippet}
        </pre>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 11, color: 'var(--text-tertiary)' }}>
          <BookOpen size={11} />
          <span>Full guide:</span>
          <a
            href="https://docs.junction41.io/dispatcher/api-endpoint-proxy"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: '#38BDF8', textDecoration: 'underline' }}
          >
            docs.junction41.io
          </a>
        </div>
      </div>
    </div>
  );
}
