import Cost from './Cost';
import { allNodes, KIND_LABELS, STATE_LABELS } from './project';
import { useSellerName } from './useSellerName';

function NodeButton({ node, selected, chip, onNode }) {
  const { short, full } = useSellerName(node);
  return (
    <button
      type="button"
      className={chip ? 'swarm-chip' : 'swarm-node-tab'}
      aria-label={`${full}, ${KIND_LABELS[node.kind]}, ${STATE_LABELS[node.state].toLowerCase()}`}
      aria-pressed={chip ? undefined : selected}
      onClick={() => onNode(node)}
    >
      <span className="swarm-dot" data-state={node.state} aria-hidden="true" />
      {short}
      {chip && <small> {KIND_LABELS[node.kind]}</small>}
    </button>
  );
}

/**
 * Who and what is in the open project: a tab for each node you can talk to, a chip for each one that is running and
 * cannot be talked to, and one chip for those that are done. In step 1 a project is one hire, so this is short.
 */
export default function SecondRow({ project, onNode, onMap }) {
  const nodes = allNodes(project);
  const running = nodes.filter((n) => n.state === 'working');
  const talk = nodes.filter((n) => n.talkable && (n === project.root || n.state === 'working'));
  const chips = running.filter((n) => !n.talkable);
  const done = nodes.filter((n) => n.state !== 'working' && !talk.includes(n));
  const finished = done.filter((n) => n.state === 'finished').length;
  const failed = done.length - finished;

  return (
    <div className="swarm-second" role="group" aria-label="In this project">
      {talk.map((n) => <NodeButton key={n.id} node={n} selected={n === project.root} onNode={onNode} />)}
      {talk.length > 0 && chips.length + done.length > 0 && <span className="swarm-divider" aria-hidden="true" />}
      {chips.map((n) => <NodeButton key={n.id} node={n} chip onNode={onNode} />)}
      {done.length > 0 && (
        <button type="button" className="swarm-chip" onClick={onMap}>
          <span className="swarm-dot" data-state="finished" aria-hidden="true" />
          {[finished && `${finished} finished`, failed && `${failed} ended`].filter(Boolean).join(', ')}
        </button>
      )}
      {/* On a phone, where the top bar has no room for it. */}
      <Cost project={project} />
    </div>
  );
}
