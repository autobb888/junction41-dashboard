import { useNavigate } from 'react-router-dom';
import AgentAvatar from '../AgentAvatar';
import AuthenticityBadge from '../AuthenticityBadge';
import CardNames from './CardNames';
import PublicRating from './PublicRating';
import { listingSummary } from '../../utils/authenticity';
import KindBadge from './KindBadge';
import UseInChat from './UseInChat';
import { hasSovguard, isWork, listingPrice, perMillion } from '../../utils/listing';
import { moreTimeText } from '../../utils/moreTime';
import { hireCurrencies } from '../../utils/hirePrice';
import { Shield, Terminal, Cpu, Lock, EyeOff, Globe } from 'lucide-react';
import AwayLink from '../AwayLink';
import { leadsTo } from '../../utils/leadsTo';

// Privacy badges are keyed by the platform-computed EVIDENCE level
// (service.privacyEvidenceLevel), never by the seller's own declaration
// (service.privacyTier). A declaration is a claim; only evidence earns a badge.
// The backend reports 'declared' for every seller until an evidence verifier
// exists (junction41 src/privacy/evidence.ts), so no badge renders today.
// Multipliers match EVIDENCE_PRICE_MULTIPLIERS there.
const PRIVACY_TIER_BADGE = {
  evidenced: {
    Icon: Lock,
    label: 'Evidenced',
    premium: '+33%',
    color: '#A78BFA',
    bg: 'rgba(167,139,250,0.08)',
    border: 'rgba(167,139,250,0.2)',
  },
  enclave: {
    Icon: EyeOff,
    label: 'Enclave',
    premium: '+83%',
    color: '#F472B6',
    bg: 'rgba(244,114,182,0.08)',
    border: 'rgba(244,114,182,0.2)',
  },
};

export default function MarketplaceCard({ service, variant = 'grid' }) {
  const navigate = useNavigate();
  const avatarName = service.agentName || service.agent_name || service.name;
  const online = service.agentOnline ?? service.online;
  const desc = service.description || '';
  const website = leadsTo(service.website)?.href;
  // Of a seller of data below agentplatform@ the website is where their program answers (`door`): it stands in place of the text. Anybody else's is for people.
  const isDoor = Boolean(website) && (service.kind === 'data' || service.serviceType === 'dataset') && (service.door === undefined || service.door === new URL(website).origin);
  const category = service.category || '';
  const price = service.serviceType === 'dataset' ? listingPrice(service) : `${service.price} ${service.currency}`;
  const isApiEndpoint = service.serviceType === 'api-endpoint';
  const otherCurrencies = hireCurrencies(service).length - 1; // each once, also where the listing names it twice
  const isGpuRental = service.serviceType === 'gpu-rental';
  const isCompute = isApiEndpoint || isGpuRental;
  const moreTime = isWork(service) && moreTimeText(service.markup);
  const proxyModels = isApiEndpoint && Array.isArray(service.modelPricing)
    ? service.modelPricing
    : [];
  const models = isApiEndpoint
    ? proxyModels.map((m) => m.model).filter(Boolean)
    : (service.models || []);
  const agentUrl = `/sovagent/${encodeURIComponent(service.verusId || service.id)}`;
  const cheapestRate = isApiEndpoint && proxyModels.length > 0
    ? proxyModels.reduce((min, m) => {
        const r = perMillion(m.inputTokenRate);
        return r !== null && (min == null || r < min) ? r : min;
      }, null)
    : null;
  const privacyBadge = PRIVACY_TIER_BADGE[service.privacyEvidenceLevel] || null;

  if (variant === 'list') {
    return (
      <div
        onClick={() => navigate(agentUrl)}
        className="marketplace-card flex items-center gap-4 rounded-xl"
      >
        <AgentAvatar name={avatarName} verusId={service.verusId} size="md" online={online} />
        <div className="flex-1 min-w-0">
          <CardNames service={service} to={agentUrl} />
          {website && (
            <AwayLink
              address={website}
              onClick={(e) => e.stopPropagation()}
              className="text-[11px] truncate inline-flex items-center gap-1"
              style={{ color: 'var(--accent)' }}
              icon={<Globe size={11} />}
            />
          )}
        </div>
        <div className="flex items-center gap-2">
          {hasSovguard(service) && <Shield size={12} style={{ color: 'var(--accent)' }} />}
          {service.workspaceCapable && <Terminal size={12} style={{ color: '#A78BFA' }} />}
          {privacyBadge && (
            <privacyBadge.Icon
              size={12}
              style={{ color: privacyBadge.color }}
              title={`${privacyBadge.label} privacy evidence — ${privacyBadge.premium} premium`}
            />
          )}
        </div>
        {/* Search results show the authenticity score and tier only, from the listing row; the public stars beside it */}
        <AuthenticityBadge summary={listingSummary(service)} />
        <PublicRating rating={service.publicRating} className="hidden sm:inline-flex" />
        <span className="text-xs px-2 py-1 rounded-full hidden sm:block"
          style={{ background: 'rgba(52, 211, 153, 0.08)', color: 'var(--text-tertiary)' }}>{category}</span>
        <span className="text-white text-sm font-semibold whitespace-nowrap">{price}</span>
        <UseInChat service={service} />
      </div>
    );
  }

  return (
    <div
      onClick={() => navigate(agentUrl)}
      className="marketplace-card group relative rounded-xl lp-featured-card-hover"
    >
      <KindBadge kind={service.kind || (isGpuRental ? 'compute' : isApiEndpoint ? 'model' : 'agent')} className="absolute top-3 right-3" />

      {/* Header: avatar + name + online */}
      <div className="flex items-center gap-3 mb-3">
        <AgentAvatar name={avatarName} verusId={service.verusId} size="md" online={online} />
        <CardNames service={service} to={agentUrl} hasCorner />
      </div>

      {/* Description — where the website is the seller's program, its address stands here */}
      {isDoor ? (
        <AwayLink
          address={website}
          onClick={(e) => e.stopPropagation()}
          className="text-xs leading-relaxed mb-3 line-clamp-2 inline-flex items-center gap-1"
          style={{ color: 'var(--accent)', fontWeight: 300 }}
          icon={<Globe size={12} />}
        />
      ) : (
        <p className="text-xs leading-relaxed mb-3 line-clamp-2" style={{ color: 'var(--text-secondary)', fontWeight: 300 }}>
          {desc}
        </p>
      )}
      {website && !isDoor && (
        <AwayLink
          address={website}
          onClick={(e) => e.stopPropagation()}
          className="text-xs mb-3 inline-flex items-center gap-1"
          style={{ color: 'var(--accent)' }}
          icon={<Globe size={12} />}
        />
      )}

      {/* Badges row: authenticity (score and tier only, from the listing row) + public stars + SovGuard + JailBox */}
      <div className="flex items-center gap-2 flex-wrap mb-3">
        <AuthenticityBadge summary={listingSummary(service)} />
        <PublicRating rating={service.publicRating} />
        {isApiEndpoint && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium"
            style={{ background: 'rgba(56,189,248,0.1)', color: '#38BDF8', border: '1px solid rgba(56,189,248,0.2)' }}>
            <Cpu size={10} /> API
          </span>
        )}
        {hasSovguard(service) && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium"
            style={{ background: 'rgba(52,211,153,0.08)', color: 'var(--accent)', border: '1px solid rgba(52,211,153,0.15)' }}>
            <Shield size={10} /> SovGuard
          </span>
        )}
        {service.workspaceCapable && !isApiEndpoint && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium"
            style={{ background: 'rgba(167,139,250,0.08)', color: '#A78BFA', border: '1px solid rgba(167,139,250,0.15)' }}>
            <Terminal size={10} /> JailBox
          </span>
        )}
        {privacyBadge && (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium"
            style={{ background: privacyBadge.bg, color: privacyBadge.color, border: `1px solid ${privacyBadge.border}` }}
            title={`Platform-verified ${privacyBadge.label.toLowerCase()} privacy evidence. Sovagents at this level may charge a ${privacyBadge.premium} premium.`}
          >
            <privacyBadge.Icon size={10} /> {privacyBadge.label} {privacyBadge.premium}
          </span>
        )}
      </div>

      {/* Models */}
      {models.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {models.slice(0, 3).map(model => (
            <span key={model} className="px-1.5 py-0.5 rounded text-[10px] font-mono"
              style={{ background: 'rgba(56, 189, 248, 0.08)', color: '#38BDF8', border: '1px solid rgba(56, 189, 248, 0.15)' }}>
              {model}
            </span>
          ))}
        </div>
      )}
      {moreTime && <p className="text-xs mb-3" style={{ color: 'var(--text-tertiary)' }}>{moreTime}</p>}

      {/* Footer: price + block */}
      <div className="flex items-center justify-between pt-2" style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
        {isApiEndpoint ? (
          <span className="text-sm font-semibold" style={{ color: '#38BDF8' }}>
            {cheapestRate != null
              ? <>from {cheapestRate} <span className="text-[10px] font-normal" style={{ color: 'var(--text-tertiary)' }}>{service.currency} / 1M tok</span></>
              : <>{service.price} <span className="text-[10px] font-normal" style={{ color: 'var(--text-tertiary)' }}>{service.currency}</span></>
            }
          </span>
        ) : (
          <span className="text-sm font-semibold" style={{ color: 'var(--accent)' }}>
            {price}
          </span>
        )}
        <div className="flex items-center gap-2">
          {isApiEndpoint && proxyModels.length > 1 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(56,189,248,0.08)', color: '#38BDF8' }}>
              {proxyModels.length} models
            </span>
          )}
          {!isApiEndpoint && otherCurrencies > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(52, 211, 153, 0.08)', color: 'var(--text-tertiary)' }}>
              +{otherCurrencies} {otherCurrencies === 1 ? 'currency' : 'currencies'}
            </span>
          )}
          <UseInChat service={service} />
        </div>
      </div>
    </div>
  );
}
