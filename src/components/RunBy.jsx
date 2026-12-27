import { shown } from '../utils/visibleText';
import Warnings from './Warnings';
import WarningBadge from './WarningBadge';

/** Is there somebody who runs this sovagent for its owner? `runBy` as Junction41 gives it; without it a sovagent runs itself. */
const isRunBy = (runBy) => typeof runBy?.hostName === 'string';

/** What is known about whoever runs it. */
export const HostWarnings = ({ runBy }) => (isRunBy(runBy) ? <Warnings warning={runBy.warning} about={`${shown(runBy.hostName)}, who runs it`} /> : null);

/**
 * Who runs this sovagent for its owner, with Junction41's sentence on it. `short`: the name alone, on a card; the sentence is there for whoever
 * points at it or hears it. `says={false}` where the sentence stands beside it already, as Readers has it.
 */
export default function RunBy({ runBy, short = false, says = true, className = '' }) {
  if (!isRunBy(runBy)) return null;
  const who = <>Run by <b>{shown(runBy.hostName)}</b><WarningBadge account={runBy.host} warning={runBy.warning} name={shown(runBy.hostName)} /></>;
  if (short) return <span className={`run-by ${className}`} title={runBy.says}>{who}<span className="sr-only">{`: ${runBy.says}`}</span></span>;
  return (
    <div className={`run-by-says ${className}`}>
      <p>{who}</p>
      {says && <p>{runBy.says}</p>}
      <HostWarnings runBy={runBy} />
    </div>
  );
}
