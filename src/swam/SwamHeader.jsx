import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Network, Plus, Store, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import StreetSignLogo from '../components/StreetSignLogo';
import WarningBadge from '../components/WarningBadge';
import AccountMenu from '../components/nav/AccountMenu';
import BellMenu from '../components/nav/BellMenu';
import MenuButton, { MenuLinks } from '../components/nav/MenuButton';
import { siteNav } from '../components/nav/siteNav';
import { useOwnsHosted } from '../hooks/useOwnsHosted';
import { useServer } from '../hooks/useServer';
import { useWarning } from '../hooks/useWarning';
import { stateLabel, waitsOnYou } from './project';
import { useSwam } from './SwamContext';
import { useSellerName } from './useSellerName';

/** What a background tab wants you to know, or null. The open project says it on its own screen. */
function badgeText(project, unread) {
  const waits = waitsOnYou(project);
  if (waits) return `Needs you: ${waits}`;
  if (unread > 0) return unread === 1 ? '1 new message' : `${unread} new messages`;
  return null;
}

function ProjectTab({ project, active, unread, onClose }) {
  const seller = useSellerName(project.root);
  const badge = active ? null : badgeText(project, unread);
  const ref = useRef(null);
  const warning = useWarning(project.root.verusId);
  useEffect(() => {
    const el = ref.current;
    if (!active || !el) return undefined;
    const show = () => el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    show();
    if (typeof ResizeObserver === 'undefined') return undefined;
    // A phone that is turned gives the strip another width, and what stands at its end covers more or less of it.
    const strip = el.parentElement;
    const observer = new ResizeObserver(show);
    for (const part of [strip, strip.lastElementChild]) observer.observe(part);
    return () => observer.disconnect();
  }, [active, warning]); // the mark makes it wider
  return (
    <div ref={ref} className="swam-tab-wrap" data-active={active || undefined}>
      <Link to={`/swam/${project.id}`} className="swam-tab" aria-current={active ? 'page' : undefined} title={`${seller}: ${project.title}`}>
        <span className="swam-tab-name">
          <span className="swam-dot" data-state={project.state} aria-hidden="true" />
          <span className="truncate">{seller}</span>
          <WarningBadge account={project.root.verusId} warning={warning} name={seller} isMark />
          <span className="sr-only">{stateLabel(project)}</span>
          {badge && <span className="swam-badge" role="img" aria-label={badge} title={badge}>{waitsOnYou(project) ? '!' : unread}</span>}
        </span>
        <span className="swam-tab-title">{project.title}</span>
      </Link>
      <button type="button" className="swam-tab-close" aria-label={`Close ${project.title}`} onClick={() => onClose(project.id)}>
        <X size={13} />
      </button>
    </div>
  );
}

/** The swam manager's top bar. It is the site's top bar here: the normal one and its ticker are not shown. */
export default function SwamHeader({ project, onMap, mayClose }) {
  const { user, isAdmin } = useAuth();
  const { projects, ids, extras, close } = useSwam();
  const navigate = useNavigate();
  const byId = new Map(projects.map((p) => [p.id, p]));
  const nav = siteNav({ user, isAdmin, features: useServer()?.features, ownsHosted: useOwnsHosted(user) });
  const elsewhere = projects.filter((p) => !ids.includes(p.id) && waitsOnYou(p)).length;

  async function closeProject(id) {
    if (!(await mayClose(id))) return;
    const next = close(id);
    if (id === project?.id) navigate(next ? `/swam/${next}` : '/swam');
  }

  return (
    <header className="swam-header">
      <MenuButton ariaLabel="Junction41 menu" align="left" className="swam-logo" label={<StreetSignLogo size="sm" />}>
        <MenuLinks
          items={[
            { path: '/', label: 'Welcome page' },
            ...nav.main.filter((i) => i.path !== '/swam'),
            { path: '/swam/history', label: 'History' },
          ]}
        />
        <div className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <p className="px-4 pt-3 text-xs" style={{ color: 'var(--text-tertiary)' }}>Selling</p>
          <MenuLinks items={nav.selling} />
        </div>
      </MenuButton>

      <nav className="swam-tabs" aria-label="Projects">
        {ids.map((id) => byId.has(id) && (
          <ProjectTab key={id} project={byId.get(id)} active={id === project?.id} unread={extras[id]?.unread ?? 0} onClose={closeProject} />
        ))}
        <div className="swam-tabs-end">
          {elsewhere > 0 && (
            <Link to="/swam/history" className="swam-tab-more" aria-label={`${elsewhere} ${elsewhere === 1 ? 'project without a tab needs' : 'projects without a tab need'} you. Open History`}>
              {`${elsewhere} ${elsewhere === 1 ? 'needs' : 'need'} you`}
            </Link>
          )}
          <Link to="/listings" className="swam-tab-new" aria-label="New project">
            <Plus size={16} />
          </Link>
        </div>
      </nav>

      <div className="swam-tools">
        <Link to="/listings" className="swam-tool" aria-label="Browse"><Store size={16} /><span>Browse</span></Link>
        <button type="button" className="swam-tool" aria-label="Map" onClick={onMap} disabled={!project}><Network size={16} /><span>Map</span></button>
        <BellMenu />
        <Link to="/inbox" className="icon-hover p-2 rounded-lg" aria-label="Inbox" style={{ color: 'var(--text-secondary)' }}><Mail size={18} /></Link>
        <AccountMenu compact />
      </div>
    </header>
  );
}
