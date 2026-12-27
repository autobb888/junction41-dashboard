import { shown } from '../utils/visibleText';
import { linesOf } from '../utils/warningLines';
import { GivenWarnings } from './Warnings';
import WarningBadge from './WarningBadge';

/** Is there somebody who runs this sovagent for its owner? `runBy` as Junction41 gives it; without it a sovagent runs itself. */
const isRunBy = (runBy) => typeof runBy?.hostName === 'string';

const Host = ({ runBy }) => <WarningBadge account={runBy.host} warning={runBy.warning} name={shown(runBy.hostName)} />;
const Owner = ({ runBy }) => <WarningBadge account={runBy.owner} warning={runBy.ownerWarning} name={shown(runBy.ownerName)} />;

/** What is known about whoever runs it, and about its owner, who is paid. */
export const RunByWarnings = ({ runBy }) => (isRunBy(runBy) ? <>
  <GivenWarnings warning={runBy.warning} about={`${shown(runBy.hostName)}, who runs it`} />
  <GivenWarnings warning={runBy.ownerWarning} about={`${shown(runBy.ownerName)}, who is paid`} />
</> : null);

/** `text`: Junction41's sentence on who runs it, which names the host first and then the owner. Each has the badge right after the name. */
export function RunBySays({ text, runBy }) {
  if (!isRunBy(runBy)) return text;
  const after = (name, from) => { const at = text.indexOf(name, from); return at < 0 ? text.length : at + name.length; };
  const host = after(shown(runBy.hostName), 0);
  const owner = after(shown(runBy.ownerName), host);
  return <>{text.slice(0, host)}<Host runBy={runBy} />{text.slice(host, owner)}<Owner runBy={runBy} />{text.slice(owner)}</>;
}

/**
 * Who runs this sovagent for its owner, with Junction41's sentence on it. `short`: the name alone, on a card; the sentence is there for whoever
 * points at it or hears it, and the owner is named beside it only if there is a warning about them. `says={false}` where the sentence stands beside it already, as Readers has it.
 */
export default function RunBy({ runBy, short = false, says = true, className = '' }) {
  if (!isRunBy(runBy)) return null;
  const who = <>Run by <b>{shown(runBy.hostName)}</b><Host runBy={runBy} />{linesOf(runBy.ownerWarning).length > 0 && <>{' '}<span className="inline-block">for <b>{shown(runBy.ownerName)}</b><Owner runBy={runBy} /></span></>}</>;
  if (short) return <span className={`run-by ${className}`} title={runBy.says}>{who}<span className="sr-only">{`: ${runBy.says}`}</span></span>;
  return (
    <div className={`run-by-says ${className}`}>
      <p>{who}</p>
      {says && <p>{runBy.says}</p>}
      <RunByWarnings runBy={runBy} />
    </div>
  );
}
