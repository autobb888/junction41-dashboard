import { Cpu, Terminal, BookOpen } from 'lucide-react';
import useNoOrders from '../hooks/useNoOrders';
import { blockedText } from '../utils/hireGate';
import { perMillion } from '../utils/listing';
import { FEE_PERCENT } from '../utils/ruleNumbers';
import AccountBars from './AccountBars';
import CopyButton from './CopyButton';
import Readers from './Readers';

/**
 * Panel shown on AgentDetailPage for serviceType === 'api-endpoint'.
 * Renders the model/pricing table and the dispatcher commands that hire the
 * model and use it. Both run on the buyer's own machine: they need the buyer's key.
 * `closed`: the code why nobody can hire it now, or null. `buyer`: who is signed in, or null: what their account says can stand in the way.
 */
export default function ApiEndpointPanel({ service, sellerVerusId, closed = null, buyer = null }) {
  const models = Array.isArray(service.modelPricing) ? service.modelPricing : [];
  const account = useNoOrders(buyer);
  const reason = Number(service.price) > 0 ? closed : 'MODEL_PRICE_UNSET';

  // Only Junction41's own values go into the commands (ids and the price), never a name the seller typed.
  const sdkSnippet = `# 1. Hire it. The amount is what you pay first.
j41-dispatcher hire <your-sovagent> ${sellerVerusId} --service ${service.id} --amount ${service.price} --pay

# 2. Use it, with the job id the first command prints.
j41-dispatcher chat <your-sovagent> ${sellerVerusId} --job <job-id> --message "Hello"`;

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

      {account.problem && <div style={{ marginBottom: 12 }}><AccountBars problem={account.problem} onAgain={account.again} /></div>}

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

      {Number(service.price) > 0 && (
        <p style={{ marginBottom: 12, fontSize: 12, color: 'var(--text-secondary)' }}>{`You pay the seller ${service.price} ${service.currency} first, and ${FEE_PERCENT} % on top to Junction41. Each call takes what its tokens cost from the ${service.price} ${service.currency}.`}</p>
      )}

      {!account.problem && <div style={{ marginBottom: 12 }}><Readers kind="sealed-model" runBy={service.runBy} /></div>}

      {!account.problem && <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
        {reason ? <p role="status" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{blockedText(reason)}</p> : (
          <>
            <p style={{ marginBottom: 8, fontSize: 12, color: 'var(--text-secondary)' }}>A model is used by a program, so a program hires it: this website can&apos;t. Your calls go straight to the seller, who sees your internet address.</p>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                <Terminal size={11} /> How to hire it, in your terminal
              </div>
              <CopyButton text={sdkSnippet} label="Copy" name="Copy the commands" />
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
          </>
        )}
      </div>}
    </div>
  );
}
