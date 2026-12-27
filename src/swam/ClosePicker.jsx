import Panel from './Panel';
import { MAX_TABS } from './tabs';
import { useSellerName } from './useSellerName';
import WarningBadge from '../components/WarningBadge';

function Choice({ project, onPick }) {
  const { short } = useSellerName(project.root);
  return (
    <button type="button" className="swam-pick" onClick={() => onPick(project.id)}>
      <span className="swam-dot" data-state={project.state} aria-hidden="true" />
      <b>{project.title}</b>
      <span>{project.needs?.label ?? <>{short}<WarningBadge account={project.root.verusId} name={short} /></>}</span>
    </button>
  );
}

/** Ten projects are open and another wants a tab: which one to close. The closed one is in History, still running. */
export default function ClosePicker({ opening, projects, onPick, onKeep }) {
  return (
    <Panel title="Close one to open this" onClose={onKeep}>
      <p className="swam-pick-note">
        {MAX_TABS} projects can be open at once. Closing one only takes its tab away: the work goes on, and you find it in History.
        {opening && <> You are opening <b>{opening.title}</b>.</>}
      </p>
      {projects.map((p) => <Choice key={p.id} project={p} onPick={onPick} />)}
      <button type="button" className="btn-secondary text-sm mt-3" onClick={onKeep}>Keep all ten</button>
    </Panel>
  );
}
