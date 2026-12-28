import { later } from '../utils/later';
import { isWork } from '../utils/listing';
import { WindowPart } from './Part';

const HireModal = later(() => import('./HireModal'));
const SealedHire = later(() => import('./hires/SealedHire'));

/** The hire window, loaded when the first one is opened. A sovagent's work is only hired sealed. */
export default function HireWindow(props) {
  const Hire = isWork(props.service) ? SealedHire : HireModal;
  return <WindowPart onClose={props.onClose}><Hire {...props} /></WindowPart>;
}
