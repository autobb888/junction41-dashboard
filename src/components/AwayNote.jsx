import { useStep } from '../hooks/useStep';
import { AWAY } from '../utils/paymentState';

/** In an open payment while no news of it comes. It comes into view: on a phone the code fills the screen. */
export default function AwayNote(props) {
  return <p {...useStep(true)} {...props} className="sale-warning text-sm">{AWAY.paying}</p>;
}
