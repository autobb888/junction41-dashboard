import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../utils/api';
import { formatDateTime } from '../../utils/date';
import { unreadCountFrom } from '../../utils/notifications';
import { useSwam } from '../../swam/SwamContext';
import MenuButton from './MenuButton';
import Told from './Told';
import { marksOf } from '../../utils/noticeMarks';

const API_BASE = import.meta.env.VITE_API_URL || '';
/** Whoever runs a sovagent for somebody else does it with their program, and has no page here. */
const ONLY_FOR_HOSTS = ['guest.agreed', 'guest.stopped', 'guest.resumed'];

/**
 * The bell: how many notifications are new, and the list of them. One is marked read when you press it or press
 * "Mark all read", never by opening the list: MCP clients signed in as the same identity read the same rows.
 */
export default function BellMenu() {
  const { user } = useAuth();
  const me = user?.verusId;
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState(null); // null: not read yet
  const [failed, setFailed] = useState(false);
  const { jobsById, refresh } = useSwam();
  const lastCount = useRef(null);

  useEffect(() => {
    if (!me) return undefined;
    const fetchUnread = async () => {
      try {
        // Plain fetch: a poll in an idle window must not open the sign-in window when the session ends.
        const res = await fetch(`${API_BASE}/v1/me/notifications?limit=1`, { credentials: 'include' });
        if (res.ok) {
          const count = unreadCountFrom(await res.json());
          setUnreadCount(count);
          // Something happened: one of your hires may need you now, also one without a tab.
          if (lastCount.current !== null && count > lastCount.current) refresh();
          lastCount.current = count;
        }
      } catch { /* the next 30 s poll tries again */ }
    };
    fetchUnread();
    const interval = setInterval(fetchUnread, 30000);
    return () => clearInterval(interval);
  }, [me, refresh]);

  async function loadList() {
    setFailed(false);
    try {
      const res = await apiFetch('/v1/me/notifications');
      const data = res.ok ? await res.json() : null;
      if (!Array.isArray(data?.data)) { setFailed(true); return; }
      setItems(data.data);
      setUnreadCount(unreadCountFrom(data));
    } catch {
      setFailed(true);
    }
  }

  async function markRead(ids) {
    setItems((prev) => (prev || []).filter((n) => !ids.includes(n.id)));
    setUnreadCount((n) => Math.max(0, n - ids.length));
    try {
      await apiFetch('/v1/me/notifications/ack', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }),
      });
    } catch { /* the read below shows them again */ }
    loadList();
  }

  // Your own hire opens inside the swam manager. Going round by /jobs/:id would close it, and everything open in it.
  const jobLink = (id) => (jobsById[id] ? `/swam/${id}` : `/jobs/${id}`);

  /** Where a notice goes: to the page of the owner of a hosted sovagent, who can't open its hires, to its job, to one's own brand, to one's profile where the VerusID isn't right, to the card of wanted data that was answered, or to the dataset that it is about (a new edition). null: nowhere. */
  function noticeLink({ type, jobId, data }) {
    if (type?.startsWith('guest.')) return ONLY_FOR_HOSTS.includes(type) ? null : '/hosted';
    if (jobId) return jobLink(jobId);
    if (type?.startsWith('brand.')) return '/my-brand';
    if (type === 'listing.profile_refused') return '/profile';
    if (data?.cardId) return `/wanted/${encodeURIComponent(data.cardId)}`;
    if (!data?.sellerVerusId || !data.datasetId) return null;
    return `/sovagent/${encodeURIComponent(data.sellerVerusId)}?dataset=${encodeURIComponent(data.datasetId)}`;
  }

  const row = (n) => {
    const marks = marksOf(n, me);
    const told = (part) => <Told text={n[part] ?? ''} marks={marks.filter((m) => m.in === part)} />;
    return (<>
      <span className="block text-sm" style={{ color: 'var(--text-primary)' }}>{told('title')}</span>
      {n.body && <span className="block text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>{told('body')}</span>}
      <span className="block text-xs mt-0.5" style={{ color: 'var(--text-tertiary)' }}>{formatDateTime(n.createdAt, '')}</span>
    </>);
  };
  const rowClass = 'hover-bg-subtle block w-full text-left px-4 py-2.5 border-b';
  const rowStyle = { borderColor: 'var(--border-subtle)' };

  return (
    <MenuButton
      ariaLabel={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
      className="icon-hover relative p-2 rounded-lg transition-colors"
      style={{ color: 'var(--text-secondary)' }}
      width="min(340px, calc(100vw - 24px))"
      onOpen={() => { setItems(null); loadList(); }}
      label={(
        <>
          <Bell size={18} />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] flex items-center justify-center rounded-full text-[10px] font-bold" style={{ backgroundColor: 'var(--accent-blue)', color: 'var(--bg-base)' }}>
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </>
      )}
    >
      <div className="flex items-center justify-between px-4 py-3 border-b" style={rowStyle}>
        <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Notifications</p>
        {items?.length > 0 && (
          <button type="button" className="text-xs" style={{ color: 'var(--accent)' }} onClick={() => markRead(items.map((n) => n.id))}>
            Mark all read
          </button>
        )}
      </div>
      <div style={{ maxHeight: 'min(420px, 60vh)', overflowY: 'auto' }}>
        {failed && (
          <div className="px-4 py-4 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Couldn't load your notifications.{' '}
            <button type="button" style={{ color: 'var(--accent)' }} onClick={loadList}>Try again</button>
          </div>
        )}
        {!failed && !items && <p className="px-4 py-4 text-sm" style={{ color: 'var(--text-tertiary)' }}>Loading…</p>}
        {!failed && items?.length === 0 && <p className="px-4 py-4 text-sm" style={{ color: 'var(--text-tertiary)' }}>Nothing new</p>}
        {!failed && items?.map((n) => (noticeLink(n) ? (
          <Link key={n.id} to={noticeLink(n)} className={rowClass} style={rowStyle} onClick={() => markRead([n.id])}>{row(n)}</Link>
        ) : (
          <button key={n.id} type="button" className={rowClass} style={rowStyle} onClick={() => markRead([n.id])}>{row(n)}</button>
        )))}
      </div>
    </MenuButton>
  );
}
