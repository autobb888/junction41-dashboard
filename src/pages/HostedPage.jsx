import { useEffect, useState } from 'react';
import AgreeToHost from '../components/hosted/AgreeToHost';
import { Complaints, LandedThere, Refunds } from '../components/hosted/OwnersMoney';
import OwnersStop from '../components/hosted/OwnersStop';
import RunItMyself from '../components/hosted/RunItMyself';
import NotFound from '../components/NotFound';
import WarningBadge from '../components/WarningBadge';
import Warnings from '../components/Warnings';
import usePageTitle from '../hooks/usePageTitle';
import { useServer } from '../hooks/useServer';
import { NATIVE_CURRENCY } from '../utils/currency';
import { formatDate } from '../utils/date';
import { readHosted, worthShowing } from '../utils/hosted';
import { coins } from '../utils/packs';
import { takesGuests } from '../utils/takesGuests';
import { shown } from '../utils/visibleText';

/** Can it be hired, and if not, why? What the chain says comes before what the owner said. */
function standing({ state, onChain, stoppedAt }, host) {
  if (state === 'own') return 'You run it yourself.';
  if (state !== 'live' || onChain === 'ended') return `${host} no longer runs it, so it takes no new hires. Hires that are open go on.`;
  if (onChain === 'broken') return "Its VerusID isn't as you both signed it, so it takes no new hires. Hires that are open go on.";
  if (stoppedAt) return `You stopped new hires on ${formatDate(stoppedAt)}. Hires that are open go on.`;
  if (onChain === 'not_ready') return `It takes no new hires yet: the program of ${host} is too old for it.`;
  return onChain === 'ok' ? 'You take new hires.' : null; // Junction41 hasn't looked yet
}

const Part = ({ title, children }) => <section className="hosted-part" aria-label={title}><h3>{title}</h3>{children}</section>;

function Running({ guest, host, isTheirs, onDone }) {
  const { hires, waits, warnings } = guest;
  const isOwn = guest.state === 'own';
  return (
    <>
      <p>{standing(guest, host)}</p>
      <dl className="hosted-numbers">
        <div><dt>Open hires</dt><dd>{hires.open}</dd></div>
        <div><dt>Hires that are over</dt><dd>{hires.done}</dd></div>
        <div><dt>Paid to you</dt><dd>{coins(hires.paid, NATIVE_CURRENCY)}</dd></div>
      </dl>
      {hires.complaints.length > 0 && <Part title="Complaints"><Complaints guest={guest} host={host} onDone={onDone} /></Part>}
      {hires.refunds.length > 0 && <Part title="To pay back"><Refunds guest={guest} onDone={onDone} /></Part>}
      {waits?.length > 0 && <Part title={`Your money with ${host}`}><LandedThere guest={guest} host={host} onDone={onDone} /></Part>}
      <Warnings warning={warnings?.sovagent} about={shown(guest.name)} />
      <Warnings warning={warnings?.host} about={host} />
      {(guest.state === 'live' || (isOwn && guest.stoppedAt)) && <OwnersStop key={guest.stoppedAt ?? 'open'} guest={guest} onDone={onDone} />}
      {!isTheirs && <RunItMyself guest={guest} onDone={onDone} />}
    </>
  );
}

/** `isTheirs`: the owner runs this sovagent themselves by now. */
function Guest({ guest, isTheirs, onDone }) {
  const host = shown(guest.hostName);
  const isRunning = !['asked', 'agreed'].includes(guest.state);
  return (
    <section className="card" aria-label={shown(guest.name)}>
      <h2>{shown(guest.name)}{guest.sovagent && <WarningBadge account={guest.sovagent} warning={guest.warnings?.sovagent} name={shown(guest.name)} />}</h2>
      {guest.state !== 'own' && <p className="dataset-hint">{isRunning ? 'Run by ' : 'Asked by '}<b>{host}</b><WarningBadge account={guest.host} warning={guest.warnings?.host} name={host} /></p>}
      {isRunning ? <Running guest={guest} host={host} isTheirs={isTheirs} onDone={onDone} /> : <AgreeToHost guest={guest} onDone={onDone} />}
    </section>
  );
}

const LOOK_MS = 30_000;

function Hosted() {
  usePageTitle('Run for you');
  const [read, setRead] = useState({});
  const load = () => readHosted().then((next) => setRead((was) => (next.error && was.data ? { ...was, error: next.error } : next)));
  useEffect(() => { load(); }, []);
  // Junction41 finds a refund by itself, and the code that pays it has to go then, before it is paid twice.
  const isOwing = Array.isArray(read.data) && read.data.some((g) => g.hires?.refunds?.length > 0);
  useEffect(() => {
    if (!isOwing) return undefined;
    const timer = setInterval(() => { if (document.visibilityState !== 'hidden') load(); }, LOOK_MS);
    return () => clearInterval(timer);
  }, [isOwing]);
  const rows = worthShowing(read.data);
  return (
    <div className="wanted-page brand-page">
      <div>
        <h1>Run for you</h1>
        <p className="dataset-note">Sovagents of yours that somebody else runs on their computer. Buyers pay you directly. Here you see numbers, dates and what waits for you, and not a word of a hire. Whoever runs a sovagent can read its hires.</p>
      </div>
      {read.error ? <p role="alert" className="dataset-problem">{read.error.message} <button type="button" onClick={load}>Try again</button></p> : !read.data && <p role="status">Reading what is run for you…</p>}
      {read.data && rows.length === 0 && <section className="card"><p>Nobody runs a sovagent for you. If you run one for somebody else, your own program shows it.</p></section>}
      {rows.map((guest) => <Guest key={guest.id} guest={guest} isTheirs={rows.some((g) => g.state === 'own' && g.sovagent === guest.sovagent)} onDone={load} />)}
    </div>
  );
}

/** The sovagents that somebody runs for the person who is signed in (/hosted). Where Junction41 has no such thing there is no such page. */
export default function HostedPage() {
  const server = useServer();
  if (!server) return null;
  return takesGuests(server.features) ? <Hosted /> : <NotFound />;
}
