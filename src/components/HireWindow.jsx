import { later } from '../utils/later';
import { WindowPart } from './Part';

const HireModal = later(() => import('./HireModal'));

/** The hire window, loaded when the first one is opened. */
export default function HireWindow(props) {
  return <WindowPart onClose={props.onClose}><HireModal {...props} /></WindowPart>;
}
