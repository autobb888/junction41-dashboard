import { Link } from 'react-router-dom';

const SAYS = {
  asks: "Your account asks for Junction41's SovGuard on everything that comes in when you buy, so this order has it. It can't be left out here.",
  unreadable: "What your account says about SovGuard can't be read, so this order has Junction41's. Write the word again.",
  refused: "This seller takes no buyer for whom Junction41's SovGuard reads what comes in, and your account asks for it. So you can't order this. Take another seller, or change what your account says.",
};
const NONE_THERE = ' At the moment there is none, so nothing is checked.';

export const ToYourPage = () => <Link to="/my-brand" className="underline">What your account says</Link>;

/** What the buyer's own account does to an order (`of`: useAccountSovguard's). Nothing where it asks for nothing. `isThere`: false where Junction41 has no SovGuard for such a hire. */
export default function AccountSovguardNote({ of, isThere }) {
  if (of.is === 'failed') {
    return (
      <p role="alert" className="text-sm text-amber-300">
        Junction41 can&apos;t say now what your account says about SovGuard, so nothing can be ordered.{' '}
        <button type="button" className="underline" onClick={of.again}>Look again</button>
      </p>
    );
  }
  if (!SAYS[of.is]) return null;
  return <p role={of.is === 'asks' ? undefined : 'alert'} className={`text-sm ${of.is === 'asks' ? 'text-gray-400' : 'text-amber-300'}`}>{SAYS[of.is]}{of.hasIt && of.canOrder && isThere === false && NONE_THERE} <ToYourPage /></p>;
}
