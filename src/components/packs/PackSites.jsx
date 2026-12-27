import { useEffect, useId, useState } from 'react';
import { addSite, readOwnListings, siteAddress, switchSite } from '../../utils/packs';
import CopyButton from '../CopyButton';

const NOT_AN_ADDRESS = 'It starts with https:// and has nothing after the name, as in https://shop.example.';
const EMPTY = { origin: '', serviceId: '', chatOrigin: '' };

function AddSite({ listings, onChanged }) {
  const id = useId();
  const [form, setForm] = useState(EMPTY);
  const [{ busy, field, problem }, setStep] = useState({});
  const listing = form.serviceId || listings[0]?.id;
  const change = (key) => (e) => { setForm((now) => ({ ...now, [key]: e.target.value })); setStep({}); };
  async function add() {
    const site = { origin: siteAddress(form.origin), serviceId: listing, chatOrigin: siteAddress(form.chatOrigin) };
    const wrong = ['origin', 'chatOrigin'].find((key) => !site[key]);
    if (wrong) { setStep({ field: wrong, problem: NOT_AN_ADDRESS }); return; }
    setStep({ busy: true });
    const { error } = await addSite(site);
    setStep(error ? { problem: error.message } : {});
    if (!error) { setForm(EMPTY); onChanged(); }
  }
  const address = (key, label, hint) => (
    <div>
      <label htmlFor={`${id}-${key}`}>{label}</label>
      <input id={`${id}-${key}`} type="text" inputMode="url" className="dataset-field" placeholder="https://" value={form[key]} aria-invalid={field === key || undefined} onChange={change(key)} />
      {field === key ? <p role="alert" className="dataset-problem">{problem}</p> : <p className="dataset-hint">{hint}</p>}
    </div>
  );
  if (listings.length === 0) return <p>You have no listing yet. Packs belong to one.</p>;
  return (
    <div className="dataset-form">
      <h3>Add a website</h3>
      {address('origin', 'Address of the website', 'The one that your visitors see in their browser.')}
      <div>
        <label htmlFor={`${id}-listing`}>Listing whose packs are sold there</label>
        <select id={`${id}-listing`} className="dataset-field" value={listing} onChange={change('serviceId')}>
          {listings.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </div>
      {address('chatOrigin', 'Address where your program answers', 'Your visitors ask your sovagent there, and not Junction41. It is the public address of your dispatcher.')}
      {problem && !field && <p role="alert" className="dataset-problem">{problem}</p>}
      <div className="dataset-check"><button type="button" className="btn-primary" disabled={busy} onClick={add}>{busy ? 'Adding…' : 'Add the website'}</button></div>
    </div>
  );
}

function Site({ site, listing, onChanged }) {
  const [{ busy, problem }, setStep] = useState({});
  const isOn = site.state === 'on';
  async function turn() {
    setStep({ busy: true });
    const { error } = await switchSite(site.id, isOn ? 'off' : 'on');
    setStep({ problem: error?.message });
    if (!error) onChanged();
  }
  return (
    <li>
      <p><b>{site.origin}</b></p>
      <p>{`${listing ? `Sells the packs of ${listing}` : 'Its listing is gone'}. Your program answers at ${site.chatOrigin}.`}</p>
      {isOn && !site.line && <p>There is no line to put into the website yet. Look here again later.</p>}
      {isOn && site.line && <><p>{site.lineIsOld ? 'The chat has a new address, so the line in your website doesn’t work any more. Put this one in its place:' : 'Put this line into the website, where the button for the chat should be:'}</p><div className="dispatcher-command"><code>{site.line}</code><CopyButton text={site.line} label="Copy" /></div></>}
      {!isOn && <p>Nothing new is sold there. Whoever has bought a pack can use it up.</p>}
      {problem && <p role="alert" className="dataset-problem">{problem}</p>}
      <button type="button" className="btn-secondary" disabled={busy} aria-label={isOn ? `Stop selling there: ${site.origin}` : `Sell there again: ${site.origin}`} onClick={turn}>{isOn ? 'Stop selling there' : 'Sell there again'}</button>
    </li>
  );
}

/** The websites on which this seller sells packs. `read`: the answer of GET /v1/me/placements, or its error. */
export default function PackSites({ read, onChanged }) {
  const [listings, setListings] = useState({});
  useEffect(() => { readOwnListings().then(({ data, error }) => setListings({ rows: data, error })); }, []);
  if (read.error) return <p role="alert" className="dataset-problem">{read.error.message} <button type="button" className="dataset-again" onClick={onChanged}>Try again</button></p>;
  if (!read.data) return <p role="status">Loading…</p>;
  return (
    <>
      {read.data.length === 0 && <p>You sell on no website yet.</p>}
      <ul className="pack-rows">{read.data.map((site) => <Site key={site.id} site={site} listing={listings.rows ? listings.rows.find((l) => l.id === site.serviceId)?.name : 'your listing'} onChanged={onChanged} />)}</ul>
      {listings.error && <p role="alert" className="dataset-problem">{listings.error.message}</p>}
      {listings.rows && <AddSite listings={listings.rows} onChanged={onChanged} />}
    </>
  );
}
