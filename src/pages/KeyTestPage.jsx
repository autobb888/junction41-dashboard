// /key-test: does somebody's phone give the same key for their sealed hires when it is asked again? Linked from nowhere; the owner tries it with a real
// phone before the first real hire. Below it, folded: the same for the key of a sale (SaleKeyTest).
import { useState } from 'react';
import { Check, X } from 'lucide-react';
import CopyButton from '../components/CopyButton';
import HireKey from '../components/hires/HireKey';
import SaleKeyTest from '../components/SaleKeyTest';
import { useAuth } from '../context/AuthContext';
import { hireWords, monthOf } from '../hires/words';
import useHireKey from '../hooks/useHireKey';
import usePageTitle from '../hooks/usePageTitle';

/** "1a2b 3c4d 5e6f 7081" */
const inFours = (mark) => mark.match(/.{1,4}/g).join(' ');
const sameSaid = (count) => `Your phone gave the same key ${count === 2 ? 'both times' : `all ${count} times`}.`;
const OTHER = "Your phone didn't give the same key each time. A hire of today couldn't be opened after a new scan. Don't order anything yet, and tell us.";
const OPENED = 'A made-up order that was sealed with the first key opened with the last one.';
const NOT_OPENED = "A made-up order that was sealed with the first key didn't open with the last one.";

function Line({ isGood = true, children }) {
  const Icon = isGood ? Check : X;
  return (
    <li className="flex items-start gap-2.5">
      <Icon size={16} className="mt-0.5 shrink-0" style={{ color: isGood ? 'var(--status-success)' : 'var(--status-error)' }} aria-hidden="true" />
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
}

export default function KeyTestPage() {
  usePageTitle('Key test');
  const { user } = useAuth();
  const hireKey = useHireKey({ isTry: true });
  const { is, number, marks = [], opens, problem, ask } = hireKey;
  const [isSaleOpen, setIsSaleOpen] = useState(false); // it tries 16 MB as soon as it is there
  const isTwice = marks.length > 1;
  const isSame = marks.every((mark) => mark === marks[0]);
  const verdict = isSame ? sameSaid(marks.length) : OTHER;
  const name = user?.identityName ? `${user.identityName}@` : user?.verusId;
  const said = (mark) => `Your phone made the key for ${monthOf(number)}. Its mark: ${inFours(mark)}`;
  const report = [
    'Junction41 key test, for sealed hires', `Browser: ${navigator.userAgent}`, `Signed in as: ${name}`, '',
    ...marks.map((mark, i) => `Scan ${i + 1}: ${said(mark)}`), ...(isTwice ? [verdict, opens ? OPENED : NOT_OPENED] : []), ...(problem ? [`${hireWords(problem, name)} (${problem.code})`] : []),
  ].join('\n');

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <header className="space-y-2">
        <h1>Test the key from your phone</h1>
        <p className="text-sm text-gray-300">
          Sealed hires open with a key that your wallet makes, one for each month. This page asks for just that key, twice, and looks whether your phone gives the
          same one both times. Nothing is ordered or paid. The key isn&apos;t shown, and it is gone when you leave this page.
        </p>
        <p className="text-sm text-gray-300">You are signed in as <strong className="text-white break-words">{name}</strong>. Answer with that identity.</p>
      </header>

      <section className="rounded-xl border border-white/10 bg-white/5 p-5 space-y-4">
        <h2>Two scans</h2>
        <ul className="space-y-2 text-sm text-gray-300" aria-live="polite">
          {marks.map((mark, i) => <Line key={i}>{said(mark)}</Line>)}
          {isTwice && <Line isGood={isSame}><strong className="text-white">{verdict}</strong></Line>}
          {isTwice && <Line isGood={opens}>{opens ? OPENED : NOT_OPENED}</Line>}
        </ul>
        <HireKey hireKey={hireKey} isTry />
        {is === 'here' && <button type="button" className="btn-primary" onClick={() => ask()}>{isTwice ? 'Scan once more' : 'Scan again'}</button>}
      </section>

      {marks.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <CopyButton text={report} label="Copy this report" variant="pill" />
          <p className="text-xs text-gray-400">There is no key in the report. A mark only tells one key from another.</p>
        </div>
      )}

      <details onToggle={(e) => setIsSaleOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer text-sm text-gray-400">The same for the key of data that you buy</summary>
        {isSaleOpen && <div className="mt-4"><SaleKeyTest /></div>}
      </details>
    </div>
  );
}
