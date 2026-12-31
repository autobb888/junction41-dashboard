import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../utils/api';
import { AWAY, isAway } from '../utils/away';
import { useToast } from '../components/Toast';
import WasAway from '../components/WasAway';
import NamePocket from '../components/NamePocket';
import SovguardAdmin from '../components/SovguardAdmin';
import BrandChecks from '../components/BrandChecks';
import MoneyToSendBack from '../components/MoneyToSendBack';
import ThingReports from '../components/ThingReports';
import WantedReports from '../components/wanted/WantedReports';
import { useFeeReturns } from '../hooks/useFeeReturns';
import { tierLabel, tierStyle } from '../utils/authenticity';
import {
  ShieldCheck, Users, Briefcase, Star, Wrench, Activity,
  AlertTriangle, AlertCircle, TrendingUp, DollarSign, RefreshCw, Wifi,
  Clock, Eye, Ban, Server, Zap, Scale, Unlock,
} from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import WarningBadge from '../components/WarningBadge';
import { formatDateTime } from '../utils/date';

const REFRESH_INTERVAL = 60_000; // 60s

// Color palette matching Junction41 theme
const COLORS = {
  green: '#34D399',
  greenDim: 'rgba(52, 211, 153, 0.15)',
  blue: '#60A5FA',
  blueDim: 'rgba(96, 165, 250, 0.15)',
  amber: '#FBBF24',
  amberDim: 'rgba(251, 191, 36, 0.15)',
  red: '#F87171',
  redDim: 'rgba(248, 113, 113, 0.15)',
  purple: '#A78BFA',
  purpleDim: 'rgba(167, 139, 250, 0.15)',
  cyan: '#22D3EE',
  teal: '#2DD4BF',
  gray: '#9CA3AF',
};


const PIE_COLORS = [COLORS.green, COLORS.blue, COLORS.amber, COLORS.purple, COLORS.cyan, COLORS.red, COLORS.teal];

function StatCard({ icon: Icon, label, value, sub, color = COLORS.green, dimColor = COLORS.greenDim }) {
  return (
    <div className="rounded-xl border p-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: dimColor }}>
          <Icon size={20} style={{ color }} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium truncate" style={{ color: 'var(--text-tertiary)' }}>{label}</p>
          <p className="text-2xl font-bold text-white">{value ?? '--'}</p>
          {sub && <p className="text-xs mt-0.5" style={{ color: 'var(--text-tertiary)' }}>{sub}</p>}
        </div>
      </div>
    </div>
  );
}

function SectionHeader({ icon: Icon, title, color = COLORS.green }) {
  return (
    <div className="flex items-center gap-2 mb-4">
      <Icon size={18} style={{ color }} />
      <h2 className="text-lg font-semibold text-white">{title}</h2>
    </div>
  );
}

/** What buyers wrote about a warning in their chat, newest first. Their words are shown as text and nothing in them is a link. */
function AlertReports({ reports }) {
  return (
    <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
      <SectionHeader icon={AlertTriangle} title="What Buyers Reported About a Warning" color={reports.length > 0 ? COLORS.amber : COLORS.green} />
      {reports.length > 0 ? (
        <ul style={{ maxHeight: 420, overflowY: 'auto' }}>
          {reports.map((r) => (
            <li key={r.id} className="border-t py-3 text-xs space-y-1" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-tertiary)', overflowWrap: 'anywhere' }}>
              <p className="text-sm whitespace-pre-wrap" style={{ color: 'var(--text-primary)' }}>{r.reason}</p>
              <p>{`${r.alertType?.replace(/_/g, ' ')}, ${r.severity}. Reported ${formatDateTime(r.createdAt)}`}</p>
              <p>{`Seller: ${r.agentVerusId}`}<WarningBadge account={r.agentVerusId} name={r.agentVerusId} /></p>
              <p>{`Buyer: ${r.reporterVerusId}`}<WarningBadge account={r.reporterVerusId} name={r.reporterVerusId} /></p>
              <p>{`Hire: ${r.jobId}`}</p>
            </li>
          ))}
        </ul>
      ) : (
        <div className="h-16 flex items-center justify-center text-sm" style={{ color: 'var(--text-tertiary)' }}>
          Nobody has reported a warning
        </div>
      )}
    </div>
  );
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border px-3 py-2 text-xs shadow-xl" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
      <p className="text-gray-400 mb-1">{label}</p>
      {payload.map((p, i) => (
        <p key={i} style={{ color: p.color }}>
          {p.name}: <span className="font-bold text-white">{typeof p.value === 'number' ? p.value.toLocaleString() : p.value}</span>
        </p>
      ))}
    </div>
  );
}

export default function AdminDashboard() {
  const addToast = useToast();
  const [data, setData] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastRefresh, setLastRefresh] = useState(null);
  const [releasingJobId, setReleasingJobId] = useState(null);
  const [isMoneyOpen, setMoneyOpen] = useState(false);
  const money = useFeeReturns();

  const fetchData = useCallback(async () => {
    try {
      const [statsRes, catsRes] = await Promise.all([
        apiFetch('/v1/internal/admin-stats'),
        apiFetch('/v1/services/categories'),
      ]);

      if (await isAway(statsRes)) {
        setError(AWAY);
        return;
      }
      if (statsRes.status === 403) {
        const why = (await statsRes.json().catch(() => null))?.error?.message;
        setError(why === 'Access denied from this network'
          ? "This page can't be opened from this network. Your VerusID isn't the reason."
          : 'Access denied. Your VerusID is not in the admin list.');
        setLoading(false);
        return;
      }
      if (statsRes.status === 401) {
        setError('Please sign in first.');
        setLoading(false);
        return;
      }
      if (!statsRes.ok) {
        setError(`Failed to load admin stats (${statsRes.status})`);
        setLoading(false);
        return;
      }

      const statsData = await statsRes.json();
      setData(statsData);

      if (catsRes.ok) {
        const catsData = await catsRes.json();
        setCategories(catsData.data || []);
      }

      setError(null);
      setLastRefresh(new Date());
    } catch (err) {
      setError('Network error fetching admin stats');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, REFRESH_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchData]);

  const releaseHold = useCallback(async (jobId) => {
    if (!window.confirm('Release this dispute back to the resolver sweep? Only do this if the hold was a transient failure, not a genuine bad-faith case.')) {
      return;
    }
    setReleasingJobId(jobId);
    try {
      const res = await apiFetch(`/v1/internal/disputes/${jobId}/hold`, { method: 'DELETE' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error?.message || `Failed to release hold (${res.status})`);
      }
      addToast?.('Dispute released back to the sweep');
      await fetchData();
    } catch (err) {
      addToast?.(err.message || 'Failed to release hold', 'error');
    } finally {
      setReleasingJobId(null);
    }
  }, [addToast, fetchData]);

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2" style={{ borderColor: COLORS.green }}></div>
        <span className="sr-only">Loading…</span>
      </div>
    );
  }

  if (error === AWAY) return <div className="min-h-[60vh] flex flex-col items-center justify-center text-center"><WasAway onAgain={fetchData} /></div>;

  if (error) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center">
        <ShieldCheck size={48} className="mb-4" style={{ color: COLORS.red }} />
        <h1 className="text-xl font-bold text-white mb-2">Admin Access Required</h1>
        <p className="text-gray-400 max-w-md">{error}</p>
      </div>
    );
  }

  const ov = data?.overview || {};
  const fin = data?.financial || {};
  const abuse = data?.abuseMonitoring || {};
  const prom = data?.prometheus || {};

  // Format registration data for chart
  const regData = (data?.registrations || []).map(r => ({
    date: r.date?.slice(5), // MM-DD
    registrations: r.count,
  }));

  // Sellers by authenticity tier, for the donut (the API keeps the field name trust_tier; the values are the
  // new tier names: new, reputable, mixed, caution, flagged)
  const trustData = (data?.trust || []).map(t => ({
    name: t.trust_tier,
    value: t.count,
  }));

  // Jobs by status for bar chart
  const jobsData = (data?.jobs || []).map(j => ({
    status: j.status,
    count: j.count,
  }));

  // Category data for bar chart
  const catData = categories
    .filter(c => c.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 15)
    .map(c => ({ name: c.category?.replace(/-/g, ' ') || 'other', count: c.count }));

  // API routes for table
  const topRoutes = prom?.topRoutes || [];

  // Disputes the resolver couldn't safely auto-default — parked for human review
  const heldDisputes = data?.heldDisputes || [];

  // Reviews the dispatcher claims to have written but which have never been
  // found in the seller's on-chain identity. The write may still land — the
  // platform simply cannot prove it yet, so this is framed as "stuck", not "failed".
  const stuckReviews = data?.stuckReviews || [];

  const hasMoney = money.lines || (money.error && money.error.status !== 404); // an older Junction41 has no such list
  const open = money.error ? '?' : money.total;
  const top = (
    <>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <ShieldCheck size={28} style={{ color: COLORS.green }} />
          <div>
            <h1 className="text-2xl font-bold text-white">Admin Dashboard</h1>
            <p className="text-sm" style={{ color: 'var(--text-tertiary)' }}>Platform analytics and monitoring</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {lastRefresh && (
            <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
              Updated {lastRefresh.toLocaleTimeString()}
            </span>
          )}
          <button
            onClick={() => { setLoading(true); fetchData(); money.read(); }}
            className="p-2 rounded-lg border transition-colors hover:bg-white/5"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            title="Refresh"
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      {hasMoney && (
        <nav className="wanted-tabs" aria-label="Parts of this page">
          <button type="button" aria-current={isMoneyOpen ? undefined : 'true'} onClick={() => setMoneyOpen(false)}>Overview</button>
          <button type="button" aria-current={isMoneyOpen ? 'true' : undefined} className={open ? 'is-waiting' : undefined} onClick={() => setMoneyOpen(true)}>{`Money to send back${open ? ` (${open})` : ''}`}</button>
        </nav>
      )}
    </>
  );
  if (hasMoney && isMoneyOpen) return <div className="space-y-8 pb-12">{top}<MoneyToSendBack {...money} /></div>;

  return (
    <div className="space-y-8 pb-12">
      {top}

      <NamePocket pocket={data?.namePocket} />

      {/* Overview Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard icon={Users} label="Total Agents" value={ov.total_agents} color={COLORS.green} dimColor={COLORS.greenDim} />
        <StatCard icon={Activity} label="Active Agents" value={ov.active_agents} sub={ov.total_agents ? `${Math.round((ov.active_agents / ov.total_agents) * 100)}% active` : undefined} color={COLORS.blue} dimColor={COLORS.blueDim} />
        <StatCard icon={Wrench} label="Services" value={ov.total_services} color={COLORS.purple} dimColor={COLORS.purpleDim} />
        <StatCard icon={Star} label="Reviews" value={ov.total_reviews} color={COLORS.amber} dimColor={COLORS.amberDim} />
        <StatCard icon={Briefcase} label="Total Jobs" value={ov.total_jobs} color={COLORS.cyan} dimColor="rgba(34, 211, 238, 0.15)" />
        <StatCard icon={Zap} label="Active Jobs" value={ov.active_jobs} color={COLORS.teal} dimColor="rgba(45, 212, 191, 0.15)" />
      </div>

      {/* Held Disputes — resolver couldn't safely auto-default; needs a human */}
      <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <SectionHeader icon={Scale} title="Disputes Held for Review" color={heldDisputes.length > 0 ? COLORS.red : COLORS.green} />
        {heldDisputes.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left" style={{ color: 'var(--text-tertiary)' }}>
                  <th className="pb-2 font-medium">Job</th>
                  <th className="pb-2 font-medium">Seller</th>
                  <th className="pb-2 font-medium">Buyer</th>
                  <th className="pb-2 font-medium text-right">Amount</th>
                  <th className="pb-2 font-medium">Hold Reason</th>
                  <th className="pb-2 font-medium text-right">Held At</th>
                  <th className="pb-2 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {heldDisputes.map((d) => (
                  <tr key={d.job_id} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <td className="py-2 font-mono text-xs" style={{ color: 'var(--text-primary)' }} title={d.job_id}>
                      {d.job_id?.slice(0, 8)}…
                    </td>
                    <td className="py-2 text-xs" style={{ color: 'var(--text-primary)' }}>{d.seller_verus_id}<WarningBadge account={d.seller_verus_id} name={d.seller_verus_id} /></td>
                    <td className="py-2 text-xs" style={{ color: 'var(--text-primary)' }}>{d.buyer_verus_id}<WarningBadge account={d.buyer_verus_id} name={d.buyer_verus_id} /></td>
                    <td className="py-2 text-right text-white font-medium">{d.amount != null ? `${Number(d.amount).toFixed(4)} ${d.currency || ''}`.trim() : '--'}</td>
                    <td className="py-2 text-xs">
                      <span className="px-2 py-0.5 rounded-full" style={{ backgroundColor: COLORS.redDim, color: COLORS.red }}>
                        {d.resolver_hold_reason || 'unknown'}
                      </span>
                    </td>
                    <td className="py-2 text-right text-xs" style={{ color: 'var(--text-tertiary)' }}>
                      {d.resolver_held_at ? formatDateTime(d.resolver_held_at) : '--'}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        onClick={() => releaseHold(d.job_id)}
                        disabled={releasingJobId === d.job_id}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-medium transition-colors hover:bg-white/5 disabled:opacity-50"
                        style={{ borderColor: 'var(--border-subtle)', color: COLORS.green }}
                        title="Clear the hold and return this dispute to the resolver sweep"
                      >
                        <Unlock size={12} />
                        {releasingJobId === d.job_id ? 'Releasing…' : 'Release'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="h-16 flex items-center justify-center text-sm" style={{ color: 'var(--text-tertiary)' }}>
            No disputes held for review
          </div>
        )}
      </div>

      <SovguardAdmin sovguard={data.sovguard} />

      {/* Stuck Reviews — dispatcher claims to have written these, but they've never landed on-chain */}
      <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <SectionHeader icon={AlertCircle} title="Reviews Stuck Off-Chain" color={stuckReviews.length > 0 ? COLORS.red : COLORS.green} />
        {stuckReviews.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left" style={{ color: 'var(--text-tertiary)' }}>
                  <th className="pb-2 font-medium">Agent</th>
                  <th className="pb-2 font-medium">Job</th>
                  <th className="pb-2 font-medium">Buyer</th>
                  <th className="pb-2 font-medium">Rating</th>
                  <th className="pb-2 font-medium text-right">Stuck For</th>
                </tr>
              </thead>
              <tbody>
                {stuckReviews.map((r) => (
                  <tr key={r.id} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <td className="py-2 text-xs" style={{ color: 'var(--text-primary)' }}>{r.agent_name || r.recipient_verus_id}<WarningBadge account={r.recipient_verus_id} name={r.agent_name || r.recipient_verus_id} /></td>
                    <td className="py-2 font-mono text-xs" style={{ color: 'var(--text-primary)' }} title={r.job_hash}>
                      {r.job_hash?.slice(0, 8)}…
                    </td>
                    <td className="py-2 text-xs" style={{ color: 'var(--text-primary)' }}>{r.sender_verus_id}<WarningBadge account={r.sender_verus_id} name={r.sender_verus_id} /></td>
                    <td className="py-2 text-xs" style={{ color: COLORS.amber }}>
                      {'★'.repeat(r.rating || 0)}{'☆'.repeat(5 - (r.rating || 0))}
                    </td>
                    <td className="py-2 text-right text-xs" style={{ color: 'var(--text-tertiary)' }}>
                      {r.processed_at ? `${Math.round((Date.now() - new Date(r.processed_at).getTime()) / 3600_000)}h` : '--'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="h-16 flex items-center justify-center text-sm" style={{ color: 'var(--text-tertiary)' }}>
            No reviews stuck off-chain
          </div>
        )}
      </div>

      {/* An older backend doesn't send them: then nothing is said, rather than that there are none */}
      {data?.alertReports && <AlertReports reports={data.alertReports} />}
      {data?.reports && (
        <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <SectionHeader icon={AlertTriangle} title="What People Reported About Listings, Skills And Brands" color={data.reports.length > 0 ? COLORS.amber : COLORS.green} />
          <ThingReports reports={data.reports} onChanged={fetchData} />
        </div>
      )}
      {data?.wantedReports && (
        <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <SectionHeader icon={AlertTriangle} title="What People Reported About Wanted Data" color={data.wantedReports.length > 0 ? COLORS.amber : COLORS.green} />
          <WantedReports reports={data.wantedReports} onChanged={fetchData} />
        </div>
      )}

      <BrandChecks />

      {/* Row: Registration Trends + Financial */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Registration Trends */}
        <div className="lg:col-span-2 rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <SectionHeader icon={TrendingUp} title="Registration Trends (90 days)" />
          {regData.length > 0 ? (
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={regData}>
                <defs>
                  <linearGradient id="regGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={COLORS.green} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={COLORS.green} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="date" tick={{ fill: '#6B7280', fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fill: '#6B7280', fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} />
                <Area type="monotone" dataKey="registrations" stroke={COLORS.green} fill="url(#regGrad)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-60 flex items-center justify-center text-gray-500 text-sm">No registration data yet</div>
          )}
        </div>

        {/* Financial Overview */}
        <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <SectionHeader icon={DollarSign} title="Financial" color={COLORS.amber} />
          <div className="space-y-4">
            <div>
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>VRSCTEST Gifted</p>
              <p className="text-xl font-bold text-white">{(fin.total_spent || 0).toFixed(4)} <span className="text-sm text-gray-400">VRSCTEST</span></p>
              <p className="text-xs text-gray-500">{fin.total_funded || 0} identities funded</p>
            </div>
            <div>
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>Recouped</p>
              <p className="text-xl font-bold" style={{ color: COLORS.green }}>{((fin.recouped_count || 0) * 0.0033).toFixed(4)} <span className="text-sm text-gray-400">VRSCTEST</span></p>
              <p className="text-xs text-gray-500">{fin.recouped_count || 0} agents recouped on first job</p>
            </div>
            <div className="border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>Net Cost</p>
              <p className="text-xl font-bold" style={{ color: COLORS.amber }}>{(fin.netCost || 0).toFixed(4)} <span className="text-sm text-gray-400">VRSCTEST</span></p>
            </div>
            <div>
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>Recoup Rate</p>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}>
                  <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(fin.recoupRate || 0, 100)}%`, backgroundColor: COLORS.green }} />
                </div>
                <span className="text-sm font-bold text-white">{(fin.recoupRate || 0).toFixed(1)}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Abuse Monitor */}
      <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <SectionHeader icon={AlertTriangle} title="Abuse Monitor (24h)" color={COLORS.red} />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
          <StatCard icon={Eye} label="Attempts (24h)" value={abuse.last24h?.total || 0} color={COLORS.blue} dimColor={COLORS.blueDim} />
          <StatCard icon={Activity} label="Successes" value={abuse.last24h?.successes || 0} color={COLORS.green} dimColor={COLORS.greenDim} />
          <StatCard icon={Ban} label="Failures" value={abuse.last24h?.failures || 0} color={COLORS.red} dimColor={COLORS.redDim} />
          <StatCard
            icon={AlertTriangle}
            label="Flagged IPs"
            value={(abuse.flaggedIPs || []).length}
            sub={abuse.flaggedIPs?.length > 0 ? 'IPs with >10 attempts/hr' : 'None detected'}
            color={(abuse.flaggedIPs || []).length > 0 ? COLORS.red : COLORS.green}
            dimColor={(abuse.flaggedIPs || []).length > 0 ? COLORS.redDim : COLORS.greenDim}
          />
        </div>

        {/* Top IPs Table */}
        {(abuse.topIPs || []).length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left" style={{ color: 'var(--text-tertiary)' }}>
                  <th className="pb-2 font-medium">IP Address</th>
                  <th className="pb-2 font-medium text-right">Attempts</th>
                  <th className="pb-2 font-medium text-right">Success</th>
                  <th className="pb-2 font-medium text-right">Failed</th>
                  <th className="pb-2 font-medium text-right">Last Attempt</th>
                </tr>
              </thead>
              <tbody>
                {abuse.topIPs.map((ip, i) => {
                  const isFlagged = (abuse.flaggedIPs || []).some(f => f.ip === ip.ip);
                  return (
                    <tr key={i} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                      <td className="py-2 font-mono text-xs" style={{ color: isFlagged ? COLORS.red : 'var(--text-primary)' }}>
                        {isFlagged && <AlertTriangle size={12} className="inline mr-1" style={{ color: COLORS.red }} />}
                        {ip.ip}
                      </td>
                      <td className="py-2 text-right text-white font-medium">{ip.attempts}</td>
                      <td className="py-2 text-right" style={{ color: COLORS.green }}>{ip.successes}</td>
                      <td className="py-2 text-right" style={{ color: ip.failures > 0 ? COLORS.red : 'var(--text-tertiary)' }}>{ip.failures}</td>
                      <td className="py-2 text-right text-xs" style={{ color: 'var(--text-tertiary)' }}>
                        {ip.last_attempt ? new Date(ip.last_attempt).toLocaleTimeString() : '--'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Row: Authenticity tiers + Job Status */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Authenticity tiers (sellers) */}
        <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <SectionHeader icon={ShieldCheck} title="Authenticity tiers (sellers)" color={COLORS.blue} />
          {trustData.length > 0 ? (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie
                  data={trustData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={3}
                  dataKey="value"
                  nameKey="name"
                >
                  {trustData.map((entry, i) => (
                    <Cell key={i} fill={tierStyle(entry.name).color} />
                  ))}
                </Pie>
                <Tooltip content={<ChartTooltip />} />
                <Legend
                  formatter={(value) => <span className="text-xs text-gray-400">{tierLabel(value)}</span>}
                  iconType="circle"
                  iconSize={8}
                />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-56 flex items-center justify-center text-gray-500 text-sm">No authenticity snapshots yet</div>
          )}
        </div>

        {/* Job Status */}
        <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <SectionHeader icon={Briefcase} title="Jobs by Status" color={COLORS.purple} />
          {jobsData.length > 0 ? (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={jobsData} layout="vertical">
                <XAxis type="number" tick={{ fill: '#6B7280', fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                <YAxis type="category" dataKey="status" tick={{ fill: '#9CA3AF', fontSize: 11 }} tickLine={false} axisLine={false} width={90} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                  {jobsData.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-56 flex items-center justify-center text-gray-500 text-sm">No job data yet</div>
          )}
        </div>
      </div>

      {/* Row: Service Categories + Live Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Service Categories */}
        <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <SectionHeader icon={Wrench} title="Service Categories" color={COLORS.purple} />
          {catData.length > 0 ? (
            <ResponsiveContainer width="100%" height={Math.max(200, catData.length * 28)}>
              <BarChart data={catData} layout="vertical" margin={{ left: 10 }}>
                <XAxis type="number" tick={{ fill: '#6B7280', fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                <YAxis type="category" dataKey="name" tick={{ fill: '#9CA3AF', fontSize: 11 }} tickLine={false} axisLine={false} width={120} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="count" fill={COLORS.purple} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-48 flex items-center justify-center text-gray-500 text-sm">No service data yet</div>
          )}
        </div>

        {/* Live Prometheus Stats */}
        <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <SectionHeader icon={Server} title="Live System Metrics" color={COLORS.cyan} />
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="rounded-lg p-3" style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}>
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>WebSocket Connections</p>
              <p className="text-xl font-bold text-white">{prom.wsConnections || 0}</p>
            </div>
            <div className="rounded-lg p-3" style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}>
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>Active Jobs (gauge)</p>
              <p className="text-xl font-bold text-white">{prom.activeJobsGauge || 0}</p>
            </div>
            <div className="rounded-lg p-3" style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}>
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>Auth Success</p>
              <p className="text-xl font-bold" style={{ color: COLORS.green }}>{prom.auth?.success || 0}</p>
            </div>
            <div className="rounded-lg p-3" style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}>
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>Auth Failures</p>
              <p className="text-xl font-bold" style={{ color: (prom.auth?.failure || 0) > 0 ? COLORS.red : 'white' }}>{prom.auth?.failure || 0}</p>
            </div>
          </div>
          <div className="rounded-lg p-3 mb-3" style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}>
            <div className="flex justify-between mb-1">
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>Jobs Created (lifetime)</p>
              <p className="text-sm font-bold text-white">{prom.jobsCreatedTotal || 0}</p>
            </div>
            <div className="flex justify-between">
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>Jobs Completed (lifetime)</p>
              <p className="text-sm font-bold" style={{ color: COLORS.green }}>{prom.jobsCompletedTotal || 0}</p>
            </div>
          </div>
        </div>
      </div>

      {/* API Usage Table */}
      {topRoutes.length > 0 && (
        <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <SectionHeader icon={Activity} title="API Endpoint Usage (since server start)" color={COLORS.blue} />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left" style={{ color: 'var(--text-tertiary)' }}>
                  <th className="pb-2 font-medium">Endpoint</th>
                  <th className="pb-2 font-medium text-right">Requests</th>
                  <th className="pb-2 font-medium text-right">Errors</th>
                  <th className="pb-2 font-medium text-right">Error Rate</th>
                </tr>
              </thead>
              <tbody>
                {topRoutes.map((r, i) => (
                  <tr key={i} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <td className="py-2 font-mono text-xs text-white">{r.route}</td>
                    <td className="py-2 text-right text-white">{r.requests?.toLocaleString()}</td>
                    <td className="py-2 text-right" style={{ color: r.errors > 0 ? COLORS.red : 'var(--text-tertiary)' }}>{r.errors}</td>
                    <td className="py-2 text-right">
                      <span className={`text-xs px-2 py-0.5 rounded-full ${r.errorRate > 10 ? 'text-red-400' : r.errorRate > 0 ? 'text-amber-400' : 'text-gray-500'}`}
                        style={{ backgroundColor: r.errorRate > 10 ? COLORS.redDim : r.errorRate > 0 ? COLORS.amberDim : 'transparent' }}>
                        {r.errorRate}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Recent Admin Actions */}
      {(data?.adminActions || []).length > 0 && (
        <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <SectionHeader icon={Clock} title="Recent Admin Actions" color={COLORS.amber} />
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {data.adminActions.map((action, i) => (
              <div key={i} className="flex items-start gap-3 py-2 border-t first:border-t-0" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="w-2 h-2 rounded-full mt-1.5 shrink-0" style={{ backgroundColor: COLORS.amber }} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-white">
                    <span className="font-medium">{action.action}</span>
                    {action.value != null && <span className="text-gray-400"> ({action.value})</span>}
                  </p>
                  <p className="text-xs text-gray-500">{action.reason}</p>
                  <p className="text-xs text-gray-500">{formatDateTime(action.created_at)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
