import { later } from '../utils/later';
import { isGoods } from '../utils/listing';
import { WindowPart } from './Part';

const HireModal = later(() => import('./HireModal'));
const SealedHire = later(() => import('./hires/SealedHire'));

/** The hire window, loaded when the first one is opened. Data and skills have one of their own. */
export default function HireWindow(props) {
  const Hire = isGoods(props.service) ? HireModal : SealedHire;
  return <WindowPart onClose={props.onClose}><Hire {...props} /></WindowPart>;
}
