import { useId, useState } from 'react';
import { BRAND_PROFILE_MAX_BYTES, writeBrandProfile } from '../../brands/index.ts';
import IdentityUpdatePhone from '../IdentityUpdatePhone';
import Readers from '../Readers';

const many = (n) => n.toLocaleString('en-US');
const WRONG = {
  name: 'Give your brand a name, on one line and not too long.', tagline: 'This line is too long.', about: 'This text is too long.', contact: 'This is too long. One address or one name is enough.',
  website: 'A website starts with https://, as in https://example.com.', links: 'A link needs a short word in small letters for what it is, as in git, and an address that starts with https://.',
  languages: 'Languages are written as short codes with a comma between them, as in en, nl. Each once.',
};
const bytesOf = (profile) => new TextEncoder().encode(JSON.stringify({ v: 1, ...profile })).length;

/** What is wrong with it, by the rules that every reader of the chain has: { field, text }, or null. */
function wrongWith(profile) {
  try { writeBrandProfile({ v: 1, ...profile }); return null; } catch (err) {
    const field = String(err.field ?? '').split(/[.[]/)[0];
    if (field === 'size') return { text: `It is too long: ${many(bytesOf(profile))} of ${many(BRAND_PROFILE_MAX_BYTES)} bytes. Everything together has to fit on your VerusID.` };
    return { field, text: WRONG[field] ?? 'This can’t be written on a VerusID.' };
  }
}

const formOf = (p) => ({ name: p?.name ?? '', tagline: p?.tagline ?? '', about: p?.about ?? '', website: p?.website ?? '', contact: p?.contact ?? '', links: (p?.links ?? []).map((l, i) => ({ ...l, id: i })), languages: (p?.languages ?? []).join(', ') });
/** As it is written: what the form doesn't show stays as it was, and an empty field is none. */
function profileOf(form, before) {
  const languages = form.languages.split(/[\s,]+/).filter(Boolean);
  const links = form.links.map(({ kind, url }) => ({ kind: kind.trim().toLowerCase(), url: url.trim() })).filter((l) => l.kind || l.url);
  const typed = { name: form.name.trim(), tagline: form.tagline.trim(), about: form.about.trim(), website: form.website.trim(), contact: form.contact.trim(), links, languages };
  return JSON.parse(JSON.stringify({ ...before, ...Object.fromEntries(Object.entries(typed).map(([k, v]) => [k, v.length > 0 ? v : undefined])) }));
}

/** The brand's own page: what it says about itself, written into the VerusID of the main account. `profile`: how it is now, or null. `onGone` once it is taken away. */
export default function BrandPageForm({ profile, onGone }) {
  const id = useId();
  const [form, setForm] = useState(() => formOf(profile));
  const [wrong, setWrong] = useState(null);
  const [isGoing, setIsGoing] = useState(false);
  const [published, setPublished] = useState({ times: 0 });
  const change = (more) => { setForm((now) => ({ ...now, ...more })); setWrong(null); };
  const written = profileOf(form, profile);
  const text = JSON.stringify(written);
  const target = () => {
    const found = wrongWith(written);
    setWrong(found);
    return found ? null : { kind: 'brand_profile', profile: written };
  };
  const field = (key, label, props = {}) => {
    const Box = props.rows ? 'textarea' : 'input';
    return (
      <div>
        <label htmlFor={`${id}-${key}`}>{label}</label>
        <Box id={`${id}-${key}`} className="dataset-field" value={form[key]} aria-invalid={wrong?.field === key || undefined} onChange={(e) => change({ [key]: e.target.value })} {...props} />
        {wrong?.field === key && <p role="alert" className="dataset-problem">{wrong.text}</p>}
      </div>
    );
  };
  const link = (at, more) => change({ links: form.links.map((l) => (l.id === at ? { ...l, ...more } : l)) });
  return (
    <div className="dataset-form">
      {profile && profile.name === null && <p className="dataset-first">The name on your VerusID is not shown: it is one of Junction41 or of its partners, or looks like one. Take another.</p>}
      {field('name', 'Name')}
      {field('tagline', 'One line about it')}
      {field('about', 'About it', { rows: 4 })}
      {field('website', 'Website', { placeholder: 'https://', inputMode: 'url' })}
      {field('contact', 'How to reach you')}
      <fieldset>
        <legend>Links</legend>
        {form.links.map((l, i) => (
          <div key={l.id} className="brand-link-row">
            <input className="dataset-field" aria-label={`Link ${i + 1}: what it is`} placeholder="git" value={l.kind} onChange={(e) => link(l.id, { kind: e.target.value })} />
            <input className="dataset-field" aria-label={`Link ${i + 1}: address`} placeholder="https://" value={l.url} onChange={(e) => link(l.id, { url: e.target.value })} />
            <button type="button" className="dataset-remove" aria-label={`Remove link ${i + 1}`} onClick={() => change({ links: form.links.filter((x) => x.id !== l.id) })}>×</button>
          </div>
        ))}
        {wrong?.field === 'links' && <p role="alert" className="dataset-problem">{wrong.text}</p>}
        <button type="button" className="btn-secondary" onClick={() => change({ links: [...form.links, { id: Math.max(-1, ...form.links.map((l) => l.id)) + 1, kind: '', url: '' }] })}>Add a link</button>
      </fieldset>
      {field('languages', 'Languages', { placeholder: 'en, nl' })}
      <div>
        <Readers kind="public-words" />
        <p className="dataset-hint">{`${many(bytesOf(written))} of ${many(BRAND_PROFILE_MAX_BYTES)} bytes`}</p>
      </div>
      {wrong && !['name', 'tagline', 'about', 'website', 'contact', 'links', 'languages'].includes(wrong.field) && <p role="alert" className="dataset-problem">{wrong.text}</p>}
      <IdentityUpdatePhone key={published.times} target={target} version={text} title="Write the page into your VerusID" buttonLabel="Publish it" showLines onDone={() => setPublished((p) => ({ text, times: p.times + 1 }))} />
      {published.text === text && <p role="status">Your page is on your VerusID. Everybody sees it here in about a minute.</p>}
      {profile && (isGoing ? <IdentityUpdatePhone target={{ kind: 'brand_profile', profile: null }} title="Take the page away" note="The links to your accounts stay." buttonLabel="Take it away" showLines onDone={onGone} />
        : <div className="dataset-check"><button type="button" className="btn-secondary" onClick={() => setIsGoing(true)}>Take the page away</button></div>)}
    </div>
  );
}
