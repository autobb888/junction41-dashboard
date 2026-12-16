// /key-test: does this browser run the Verus library, and does a phone's wallet make the key of a sale, and the same one
// when it is asked again? Linked from nowhere; for the owner, before data sales use the same hook (useSaleKey).
import { useEffect, useState } from 'react';
import QRCode from 'react-qr-code';
import { Check, Loader2, X } from 'lucide-react';
import CopyButton from '../components/CopyButton';
import ExperimentalDeeplinksNote from '../components/ExperimentalDeeplinksNote';
import { useAuth } from '../context/AuthContext';
import usePageTitle from '../hooks/usePageTitle';
import useSaleKey from '../hooks/useSaleKey';
import { browserProblem, startSaleWorker } from '../sovdata/saleWorker.js';
import { outageText, refusalText } from '../utils/saleKey';

const PART_BYTES = 16 * 1024 * 1024; // the most one part of a sale holds
const KEPT = 'j41-key-test-browser';

/**
 * {loadMs}, then also {trip}; or {problem}, beside what worked before it. What worked is kept for this tab. `running`:
 * it is being tried; never beside a scan, because a phone may not have the memory for both.
 */
function useBrowserCheck(scanning) {
  const [check, setCheck] = useState(() => {
    const problem = browserProblem();
    return problem ? { problem } : JSON.parse(sessionStorage.getItem(KEPT)) ?? {};
  });
  const running = !scanning && !check.trip && !check.problem;
  useEffect(() => {
    if (!running) return undefined;
    const worker = startSaleWorker();
    async function run() {
      try {
        const { loadMs } = await worker.load();
        setCheck({ loadMs });
        const trip = await worker.roundTrip({ ...(await worker.newOneTimeKey()), bytes: PART_BYTES });
        if (trip.ok) sessionStorage.setItem(KEPT, JSON.stringify({ loadMs, trip }));
        setCheck(trip.ok ? { loadMs, trip } : { loadMs, problem: 'SEAL_OPEN_FAILED' });
      } catch (e) {
        if (e.code !== 'STOPPED') setCheck((c) => ({ ...c, problem: e.code })); // STOPPED: the page was left
      }
    }
    run();
    return () => worker.stop(); // also when it is done
  }, [running]);
  return { ...check, running };
}

const done = (text) => ({ mark: 'done', text });
const busy = (text) => ({ mark: 'busy', text });
const failed = (code, name, next) => ({ mark: 'failed', text: refusalText(code, name, next), code });

const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
const short = (addressHex) => `${addressHex.slice(0, 8)}…`;

function browserLines({ loadMs, trip, problem, running }) {
  const lines = [];
  if (loadMs !== undefined) lines.push(done(`The Verus library started in ${loadMs} ms.`));
  if (trip) lines.push(done(`16 MB closed with a test key in ${seconds(trip.sealMs)}, and opened again in ${seconds(trip.openMs)}.`));
  else if (problem) lines.push(failed(problem));
  else if (!running) lines.push(busy('The 16 MB test waits until the scan is done.'));
  else lines.push(busy(loadMs === undefined ? 'Starting the Verus library… If this takes long, reload the page.' : 'Trying it with 16 MB. This can take some seconds…'));
  return lines;
}

const OPEN_AGAIN = 'Open the answer again';
const BUSY = { making: 'Making the request…', waiting: 'Waiting for the wallet…', opening: 'Opening the answer…' };

/** One scan, step by step. `of` is the request or the answer it is about. */
function scanLines({ phase, problem, sealed, openAgain }, of, name) {
  const answered = phase === 'ready' || sealed;
  const lines = [];
  if (of) lines.push(done(`Junction41 made a request, for sale number ${of.sale}.`));
  if (of && answered) lines.push(done(`An answer came back. Junction41's server checked that ${name} signed it.`));
  if (phase === 'ready') {
    lines.push(
      done('This page opened it, and it answers this request.'),
      done(`The key in it fits its address, which starts with ${short(of.addressHex)}`),
    );
  }
  if (phase === 'failed') lines.push(failed(problem, name, openAgain ? `${OPEN_AGAIN}.` : 'Ask again.'));
  if (BUSY[phase]) lines.push(busy(BUSY[phase]));
  return lines;
}

const verdict = ({ before, addressHex }) => (before === addressHex
  ? { mark: 'done', text: 'The wallet gave the same key twice.', strong: true }
  : { mark: 'failed', text: 'The wallet gave a different key.', strong: true });

const MARKS = {
  done: { Icon: Check, color: 'var(--status-success)', said: 'Done:' },
  busy: { Icon: Loader2, color: 'var(--text-secondary)', said: 'Now:' },
  failed: { Icon: X, color: 'var(--status-error)', said: 'Failed:' },
};

function Step({ title, lines, children }) {
  return (
    <section className="rounded-xl border border-white/10 bg-white/5 p-5 space-y-4">
      <h2>{title}</h2>
      <ul className="space-y-2 text-sm text-gray-300" aria-live="polite">
        {lines.map(({ mark, text, strong }) => {
          const { Icon, color, said } = MARKS[mark];
          return (
            <li key={text} className={`flex items-start gap-2.5 ${strong ? 'pt-1 text-base font-semibold text-white' : ''}`}>
              <Icon size={16} className={`mt-0.5 shrink-0 ${mark === 'busy' ? 'animate-spin' : ''}`} style={{ color }} aria-hidden="true" />
              <span className="min-w-0 break-words"><span className="sr-only">{said} </span>{text}</span>
            </li>
          );
        })}
      </ul>
      {children}
    </section>
  );
}

/** What the wallet needs to see, while the page waits for it. `advice`: what to set in the wallet, unless the note says it. */
function WalletRequest({ deeplink, note, name, advice }) {
  return (
    <div className="flex flex-col items-start gap-3">
      {note && <p role="alert" className="text-sm text-amber-300 whitespace-pre-line break-words">{note}</p>}
      <div className="bg-white p-4 rounded-lg max-w-full">
        <QRCode value={deeplink} size={300} level="L" title="QR code for Verus Mobile" style={{ height: 'auto', maxWidth: '100%' }} />
      </div>
      {/* Above the code on a phone, where the wallet is on the same device. */}
      <a href={deeplink} className="btn-primary max-sm:-order-1">Open in Verus Mobile</a>
      <p className="text-sm text-gray-400">
        Scan the code, or press the button if the wallet is on this device, and come back here afterwards. This page waits.
      </p>
      {advice && (
        <>
          <p className="text-sm text-gray-400 break-words">
            {`First open the wallet profile that holds ${name}, on testnet. Otherwise the wallet's approve button stays off.`}
          </p>
          <ExperimentalDeeplinksNote why="Without it the wallet does nothing with this request." className="!mx-0" />
        </>
      )}
    </div>
  );
}

const asText = (title, lines) => [title, ...lines.map(({ mark, text, code }) => `[${mark}] ${text}${code ? ` (${code})` : ''}`), ''].join('\n');

export default function KeyTestPage() {
  usePageTitle('Key test');
  const { user } = useAuth();
  const key = useSaleKey({ seller: 'wallet-check' });
  const { phase, request, answer, problem, outage } = key;
  const check = useBrowserCheck(phase === 'making' || Boolean(request));

  const name = user?.identityName ? `${user.identityName}@` : user?.verusId;
  const usable = !check.problem || check.loadMs !== undefined; // only the library is needed for the scans
  const askButton = (label, onClick) => (usable
    ? <button type="button" className="btn-primary" disabled={check.running} onClick={onClick}>{label}</button>
    : <p className="text-sm text-gray-400">Step 1 has to work first.</p>);

  // The first answer stays in the first step while the second scan runs, and after it.
  const again = Boolean(answer) && (phase !== 'ready' || Boolean(answer.before));
  const first = again ? scanLines({ phase: 'ready' }, { ...answer, addressHex: answer.before ?? answer.addressHex }, name) : scanLines(key, request ?? answer, name);
  const second = again ? scanLines(key, phase === 'ready' ? answer : request, name) : [];
  if (answer?.before) second.push(verdict(answer));
  const browser = browserLines(check);

  const noteCode = phase === 'waiting' ? outage ?? problem : null;
  const note = noteCode && (outage ? outageText(outage) : refusalText(problem, name));

  const scan = (
    <>
      {phase === 'waiting' && <WalletRequest deeplink={request.deeplink} note={note} name={name} advice={noteCode !== 'NO_ANSWER'} />}
      {phase === 'failed' && (key.openAgain ? askButton(OPEN_AGAIN, key.openAgain) : askButton('Ask again', key.again))}
    </>
  );

  const report = [
    'Junction41 key test', `Browser: ${navigator.userAgent}`, `Signed in as: ${name}`,
    answer ? `Seller: ${answer.seller}. Form of the answer: ${answer.wrapped ? 'wrapped' : 'bare'}.` : '', '',
    asText('This browser', browser), asText('First scan', first), asText('Second scan', second),
    note ? `Note: ${note} (${noteCode})` : '',
  ].join('\n');

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <header className="space-y-2">
        <h1>Test the key from your phone</h1>
        <p className="text-sm text-gray-300">
          Data you buy here will open with a key that your wallet makes for that one sale. This page tries that with Verus Mobile,
          in two scans: does it make such a key, and the same one when it is asked again? Nothing is bought or paid.
        </p>
        <p className="text-sm text-gray-300">You are signed in as <strong className="text-white break-words">{name}</strong>. Answer with that identity.</p>
      </header>

      <Step title="1. This browser" lines={browser} />

      <Step title="2. First scan" lines={phase === 'idle' ? [] : first}>
        {phase === 'idle' && askButton('Show the QR code', key.start)}
        {!again && scan}
      </Step>

      <Step title="3. Second scan: the same key?" lines={second}>
        {!answer && <p className="text-sm text-gray-400">This comes after the first scan.</p>}
        {answer && !again && askButton('Scan again', key.again)}
        {again && scan}
      </Step>

      <div className="flex flex-wrap items-center gap-3">
        <CopyButton text={report} label="Copy this report" variant="pill" />
        <p className="text-xs text-gray-400">There is no key in the report.</p>
        {phase !== 'idle' && <button type="button" className="ml-auto text-xs text-gray-300 underline underline-offset-4 hover:text-white" onClick={key.clear}>Start over</button>}
      </div>
    </div>
  );
}
