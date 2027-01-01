import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthenticityCard from '../components/AuthenticityCard';
import CopyButton from '../components/CopyButton';
import { DatasetTitle } from '../components/datasets/DatasetName';
import DeletionAttestationView from '../components/DeletionAttestationView';
import Panel from './Panel';
import { KIND_LABELS, stateLabel } from './project';
import { useSellerName } from './useSellerName';
import { sayReaders } from '../utils/readers';
import WarningBadge from '../components/WarningBadge';

function Row({ label, value, mono = false, empty = null }) {
  if (!value && !empty) return null;
  return (
    <div className="swam-fact">
      <dt>{label}</dt>
      <dd className={value && mono ? 'swam-hash' : undefined}>
        {value || empty}
        {value && mono && <CopyButton text={value} label="Copy" />}
      </dd>
    </div>
  );
}

/**
 * One node of a project: what Junction41's own record says about it. It does not ask for the signed job record, because
 * asking for that signs it. What the sovagent reports itself (`node.views`) arrives in step 2.
 */
export default function LookInsidePanel({ node, project, onClose }) {
  const { user } = useAuth();
  const seller = useSellerName(node);
  const { record, dataset } = node;
  return (
    <Panel title={seller} onClose={onClose}>
      <h3 className="swam-fact-head">On Junction41's record</h3>
      <dl className="swam-facts">
        <Row label="Seller" value={<>{seller}<WarningBadge account={node.verusId} name={seller} /></>} />
        <Row label="Identity" value={node.verusId} mono />
        <Row label="Kind" value={KIND_LABELS[node.kind]} />
        <Row label="State" value={stateLabel(node)} />
        <Row label="Project" value={project.title} />
        <Row label="Who can read it" value={project.readers && sayReaders(project.readers, user?.verusId).short} />
        {dataset?.id && node.kind !== 'skill' && <Row label="Dataset" value={<DatasetTitle seller={node.verusId} listing={node.listing} dataset={dataset.id} />} />}
        <Row label={node.kind === 'skill' ? 'Skill ID' : 'Dataset ID'} value={dataset?.id} mono />
        <Row label="You asked for" value={dataset?.asked} />
        <Row label="Rows" value={dataset?.rows?.toLocaleString('en-US')} />
        <Row label="Price" value={`${node.cost.amount} ${node.cost.currency}`} />
        <Row label="Listing" value={node.listing} mono />
        <Row label="Job" value={record.jobId} mono />
        <Row label="Job hash" value={record.jobHash} mono />
        <Row label={`Paid to ${record.payee}`} value={record.agentTxid} mono empty="Not yet" />
        <Row label="Junction41's fee" value={record.feeTxid} mono empty="Not yet" />
      </dl>
      <div className="swam-inside-more">
        <AuthenticityCard identity={node.verusId} role="seller" compact />
        {node.state === 'finished' && <DeletionAttestationView jobId={record.jobId} />}
        <p><Link to={`/sovagent/${node.verusId}`}>See {seller} and its listings</Link></p>
        <p>The signed receipt for a finished job arrives in your <Link to="/inbox">Inbox</Link>.</p>
      </div>
    </Panel>
  );
}
