import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Network, Plus, Store, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import StreetSignLogo from '../components/StreetSignLogo';
import AccountMenu from '../components/nav/AccountMenu';
import BellMenu from '../components/nav/BellMenu';
import MenuButton, { MenuLinks } from '../components/nav/MenuButton';
import { siteNav } from '../components/nav/siteNav';
import Cost from './Cost';
import { STATE_LABELS } from './project';
import { useSwarm } from './SwarmContext';
import { useSellerName } from './useSellerName';

/** What a background tab wants you to know, or null. The open project says it on its own screen. */
function badgeText(project, unread) {
  if (project.needs) return `Needs you: ${project.needs.label}`;
  if (unread > 0) return unread === 1 ? '1 new message' : `${unread} new messages`;
  return null;
}

function ProjectTab({ project, active, unread, onClose }) {
  const { short, full } = useSellerName(project.root);
  const badge = active ? null : badgeText(project, unread);
  const ref = useRef(null);
  useEffect(() => { if (active) ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [active]);
  return (
    <div ref={ref} className="swarm-tab-wrap" data-active={active || undefined}>
      <Link to={`/swarm/${project.id}`} className="swarm-tab" aria-current={active ? 'page' : undefined} title={`${full}: ${project.title}`}>
        <span className="swarm-tab-name">
          <span className="swarm-dot" data-state={project.state} aria-hidden="true" />
          <span className="truncate">{short}</span>
          <span className="sr-only">{STATE_LABELS[project.state]}</span>
          {badge && <span className="swarm-badge" role="img" aria-label={badge} title={badge}>{project.needs ? '!' : unread}</span>}
        </span>
        <span className="swarm-tab-title">{project.title}</span>
      </Link>
      <button type="button" className="swarm-tab-close" aria-label={`Close ${project.title}`} onClick={() => onClose(project.id)}>
        <X size={13} />
      </button>
    </div>
  );
}

/** The swarm manager's top bar. It is the site's top bar here: the normal one and its ticker are not shown. */
export default function SwarmHeader({ project, onMap }) {
  const { user, isAdmin } = useAuth();
  const { projects, ids, extras, close } = useSwarm();
  const navigate = useNavigate();
  const byId = new Map(projects.map((p) => [p.id, p]));
  const nav = siteNav({ user, isAdmin });

  function closeProject(id) {
    const next = close(id);
    if (id === project?.id) navigate(next ? `/swarm/${next}` : '/swarm');
  }

  return (
    <header className="swarm-header">
      <MenuButton ariaLabel="Junction41 menu" align="left" className="swarm-logo" label={<StreetSignLogo size="sm" />}>
        <MenuLinks
          items={[
            { path: '/', label: 'Welcome page' },
            ...nav.main.filter((i) => i.path !== '/swarm'),
            { path: '/swarm/history', label: 'History' },
          ]}
        />
        <div className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <p className="px-4 pt-3 text-xs" style={{ color: 'var(--text-tertiary)' }}>Selling</p>
          <MenuLinks items={nav.selling} />
        </div>
      </MenuButton>

      <nav className="swarm-tabs" aria-label="Projects">
        {ids.map((id) => byId.has(id) && (
          <ProjectTab key={id} project={byId.get(id)} active={id === project?.id} unread={extras[id]?.unread ?? 0} onClose={closeProject} />
        ))}
        <Link to="/listings" className="swarm-tab-new" aria-label="New project">
          <Plus size={16} />
        </Link>
      </nav>

      <div className="swarm-tools">
        {project && <Cost project={project} />}
        <Link to="/listings" className="swarm-tool" aria-label="Browse"><Store size={16} /><span>Browse</span></Link>
        <button type="button" className="swarm-tool" aria-label="Map" onClick={onMap} disabled={!project}><Network size={16} /><span>Map</span></button>
        <BellMenu />
        <Link to="/inbox" className="icon-hover p-2 rounded-lg" aria-label="Inbox" style={{ color: 'var(--text-secondary)' }}><Mail size={18} /></Link>
        <AccountMenu compact />
      </div>
    </header>
  );
}
