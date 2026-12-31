import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ACCOUNT_PAGE_MAX_BYTES, FOR_EVER, PAGE_LINK_WORDS, writeAccountPage } from '../../account/index.ts';
import { formOf, isWritten, pageOf } from '../../utils/accountPage';
import IdentityUpdatePhone from '../IdentityUpdatePhone';

const many = (n) => n.toLocaleString('en-US');
const WRONG = {
  name: 'Write the name on one line, of up to 64 characters.', tagline: 'This line is too long.', about: 'This text is too long.', contact: 'This is too long. One address or one name is enough.',
  website: 'A website starts with https://, as in https://example.com.', links: 'A link needs a short word in small letters for what it is, as in git, and an address that starts with https://. Each word stands there once.',
  languages: 'Languages are written as short codes with a comma between them, as in en, nl. Each once.',
};
const bytesOf = (page) => new TextEncoder().encode(JSON.stringify({ v: 1, ...page })).length;

/** What is wrong with it, by the rules that every reader of the chain has: { field, text }, or null. */
function wrongWith(page) {
  try { writeAccountPage({ v: 1, ...page }); return null; } catch (err) {
    const field = String(err.field ?? '').split(/[.[]/)[0];
    if (field === 'size') return { text: `It is too long: it takes ${many(bytesOf(page))}, and your VerusID has room for ${many(ACCOUNT_PAGE_MAX_BYTES)}.` };
    return { field, text: WRONG[field] ?? 'This can’t be written on a VerusID.' };
  }
}

const NAME_WAITS = "Others don't see this name yet: it is one of Junction41 or of one of its partners, or looks like one, so somebody at Junction41 looks at it first. Take another if you don't want to wait.";
const WRITE_IT_AGAIN = "Others don't see the name on your VerusID yet: it is one of Junction41 or of one of its partners, or looks like one, so somebody at Junction41 looks at it first. Write it here again, or it is gone when you publish.";

/**
 * The page of an account, whoever it is: what it says about itself, written into its VerusID (account.page). `page`: how it is now, or null. `isSeller`: their name
 * and website stand with their listing, so they aren't here. `isNameHeld`: the name isn't shown to others yet, and only its owner hears of it. `onGone` once the page is
 * taken away.
 */
export default function AccountPageForm({ page, isSeller = false, isNameHeld = false, onGone }) {
  const id = useId();
  const [form, setForm] = useState(() => formOf(page));
  const [wrong, setWrong] = useState(null);
  const [isGoing, setIsGoing] = useState(false);
  const [published, setPublished] = useState({ times: 0 });
  const change = (more) => { setForm((now) => ({ ...now, ...more })); setWrong(null); };
  const written = pageOf(form, page, isSeller);
  const text = JSON.stringify(written);
  const isEmpty = Object.keys(written).length === 0;
  const isThere = isWritten(page, isSeller) || published.times > 0;
  const target = () => {
    const found = isEmpty && !isThere ? { text: 'Write something first.' } : wrongWith(written);
    setWrong(found);
    // An empty page takes the one that is there away.
    return found ? null : { kind: 'account_page', page: isEmpty ? null : written };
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
      {isNameHeld && !isSeller && form.name.trim() === (page?.name ?? '') && <p className="dataset-first">{page?.name ? NAME_WAITS : WRITE_IT_AGAIN}</p>}
      {isSeller ? <p>Your name and your website stand with your listing. <Link to="/profile">Change them there</Link></p> : field('name', 'Name')}
      {field('tagline', 'One line about it')}
      {field('about', 'About it', { rows: 4 })}
      {!isSeller && field('website', 'Website', { placeholder: 'https://', inputMode: 'url' })}
      {field('contact', 'How to reach you')}
      <fieldset>
        <legend>Links</legend>
        <p className="dataset-hint">{`Give each link a short word for what it is. Programs look for these: ${PAGE_LINK_WORDS.join(', ')}. For anything else take a word of your own.`}</p>
        <datalist id={`${id}-words`}>{PAGE_LINK_WORDS.map((word) => <option key={word} value={word} />)}</datalist>
        {form.links.map((l, i) => (
          <div key={l.id} className="brand-link-row">
            <input className="dataset-field" aria-label={`Link ${i + 1}: what it is`} placeholder="docs" list={`${id}-words`} value={l.kind} onChange={(e) => link(l.id, { kind: e.target.value })} />
            <input className="dataset-field" aria-label={`Link ${i + 1}: address`} placeholder="https://" value={l.url} onChange={(e) => link(l.id, { url: e.target.value })} />
            <button type="button" className="dataset-remove" aria-label={`Remove link ${i + 1}`} onClick={() => change({ links: form.links.filter((x) => x.id !== l.id) })}>×</button>
          </div>
        ))}
        {wrong?.field === 'links' && <p role="alert" className="dataset-problem">{wrong.text}</p>}
        <button type="button" className="btn-secondary" onClick={() => change({ links: [...form.links, { id: Math.max(-1, ...form.links.map((l) => l.id)) + 1, kind: '', url: '' }] })}>Add a link</button>
      </fieldset>
      {field('languages', 'Languages', { placeholder: 'en, nl' })}
      {written.picture && <p className="break-words">{`Your picture stays: ${written.picture.url}`}</p>}
      {written.featured?.length > 0 && <p className="break-words">{`Shown first: ${written.featured.join(', ')}`}</p>}
      <div>
        <p>{FOR_EVER}</p>
        <p className="dataset-hint">{`${many(bytesOf(written))} of ${many(ACCOUNT_PAGE_MAX_BYTES)} (the room that your VerusID has for it)`}</p>
      </div>
      {wrong && !['name', 'tagline', 'about', 'website', 'contact', 'links', 'languages'].includes(wrong.field) && <p role="alert" className="dataset-problem">{wrong.text}</p>}
      <IdentityUpdatePhone key={published.times} target={target} version={text} title="Write the page into your VerusID" buttonLabel={isEmpty && isThere ? 'Take the page away' : 'Publish it'} showLines onDone={isEmpty ? onGone : () => setPublished((p) => ({ text, times: p.times + 1 }))} />
      {published.text === text && !isEmpty && <p role="status">Your page is on your VerusID. Everybody sees it here in about a minute.</p>}
      {isThere && !isEmpty && (isGoing ? <IdentityUpdatePhone target={{ kind: 'account_page', page: null }} title="Take the page away" note="The links to your other accounts stay. What stood on it stays readable on the chain." buttonLabel="Take it away" showLines onDone={onGone} />
        : <div className="dataset-check"><button type="button" className="btn-secondary" onClick={() => setIsGoing(true)}>Take the page away</button></div>)}
    </div>
  );
}
