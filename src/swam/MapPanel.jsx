import { mapLayout } from './mapLayout';
import Panel from './Panel';
import { KIND_LABELS, stateLabel } from './project';
import { useSellerName } from './useSellerName';
import WarningBadge from '../components/WarningBadge';

const curve = (from, to) => {
  const bend = (from.x + to.x) / 2;
  return `M${from.x} ${from.y} C${bend} ${from.y} ${bend} ${to.y} ${to.x} ${to.y}`;
};

function MapNode({ node, at, root = false, onNode }) {
  const seller = useSellerName(node);
  return (
    <div className="swam-map-node" data-root={root || undefined} style={{ left: `${at.x}%`, top: at.y }}>
      <button type="button" className="swam-map-press" title={seller} onClick={() => onNode(node.id)}>
        <span className="swam-map-stop" data-state={node.state} aria-hidden="true" />
        <span className="swam-map-label">
          <b>{seller}</b>
          <small>{`${KIND_LABELS[node.kind]}, ${stateLabel(node).toLowerCase()}`}</small>
        </span>
      </button>
      <WarningBadge account={node.verusId} name={seller} isMark />
    </div>
  );
}

/** Who is in the open project and who hired whom. Pressing one opens Look inside. */
export default function MapPanel({ project, onNode, onClose }) {
  const { you, root, children, height } = mapLayout(project);
  const nodes = new Map(project.root.children.map((n) => [n.id, n]));
  return (
    <Panel title="Map" onClose={onClose}>
      <div className="swam-map" style={{ height }}>
        <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">
          <path d={curve(you, root)} data-state={project.root.state} />
          {children.map((c) => <path key={c.id} d={curve(root, c)} data-state={nodes.get(c.id).state} />)}
        </svg>
        <span className="swam-map-you" style={{ left: `${you.x}%`, top: you.y }}>You</span>
        <MapNode node={project.root} at={root} root onNode={onNode} />
        {children.map((c) => <MapNode key={c.id} node={nodes.get(c.id)} at={c} onNode={onNode} />)}
      </div>
    </Panel>
  );
}
