/** What the open project costs. The working-funds meter takes this place in step 2. */
export default function Cost({ project }) {
  return (
    <span className="swarm-cost">
      {project.root.record?.agentTxid ? 'Paid' : 'Price'} <b>{project.paid.amount} {project.paid.currency}</b>
    </span>
  );
}
