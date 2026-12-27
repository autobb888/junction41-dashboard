import { shown } from '../../utils/visibleText';
import WarningBadge from '../WarningBadge';

/** Whoever runs the sovagent, in a sentence on the page of its owner: the name, and the mark right after it if there is a warning about them. */
export default function HostName({ guest }) {
  const name = shown(guest.hostName);
  return <>{name}<WarningBadge isMark account={guest.host} warning={guest.warnings?.host} name={name} /></>;
}
