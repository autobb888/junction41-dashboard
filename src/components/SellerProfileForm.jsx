import { useId, useState } from 'react';
import { FOR_EVER } from '../account/index.ts';
import { VERTICALS } from '../config/verticals';
import { fieldsOf, isEmptied, notRight, sellerUpdate } from '../utils/sellerProfile';
import IdentityUpdatePhone from './IdentityUpdatePhone';

const BOX = 'w-full px-4 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-verus-blue';
const STATUS = [['active', 'Everybody can hire you'], ['invite', 'Only whoever you invite'], ['inactive', 'Nobody can hire you']];

/** What isn't right on the VerusID of a seller, and who can mend it. */
function NotRight({ now }) {
  const { stops, unread } = notRight(now);
  const list = (rows) => (
    <ul className="list-disc pl-5 mt-2 space-y-1 text-sm text-gray-300">
      {rows.map(({ key, text, byForm }) => (
        <li key={key} className="break-words">
          {text} <span className="font-mono text-xs text-gray-400">{key}</span>{' '}
          {byForm ? 'Write it below.' : <>Your program writes this one, with <code className="text-teal-400">j41-dispatcher</code>.</>}
        </li>
      ))}
    </ul>
  );
  return (
    <>
      {stops.length > 0 && (
        <div role="alert" className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
          <h3 className="text-red-300 font-medium text-sm">Nobody can hire you: something on your VerusID isn&apos;t right</h3>
          {list(stops)}
          <p className="text-gray-400 text-xs mt-2">Hires that run go on.</p>
        </div>
      )}
      {unread.length > 0 && (
        <div role="status" className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4">
          <h3 className="text-amber-300 font-medium text-sm">This on your VerusID isn&apos;t right, so Junction41 leaves it out</h3>
          {list(unread)}
        </div>
      )}
    </>
  );
}

/**
 * What a seller below one of the five parents says beside what they sell, written with Verus Mobile or as a command. `now`: sellerNow's. What they sell, and for
 * how much, their program writes.
 */
export default function SellerProfileForm({ now, onDone }) {
  const id = useId();
  const [form, setForm] = useState(now.before);
  const [problem, setProblem] = useState(null);
  const has = fieldsOf(now);
  const update = sellerUpdate(form, now);
  const ask = () => { setProblem(update.error ? update : null); return update.body ?? null; };
  const sold = VERTICALS.find((v) => v.idKind === now.kind)?.label;

  const field = (key, label, hint, { isLong, ...props } = {}) => {
    const Box = isLong ? 'textarea' : 'input';
    const isWrong = problem?.field === key;
    return (
      <div>
        <label htmlFor={`${id}-${key}`} className="block text-sm font-medium text-gray-300 mb-1">{label}</label>
        <Box id={`${id}-${key}`} className={BOX} value={form[key]} aria-invalid={isWrong || undefined} aria-describedby={`${id}-${key}-hint`} {...props} onChange={(e) => { setForm((f) => ({ ...f, [key]: e.target.value })); setProblem(null); }} />
        {isWrong && <p role="alert" className="text-xs text-red-400 mt-1">{problem.error}</p>}
        <p id={`${id}-${key}-hint`} className="text-xs text-gray-500 mt-1">{isEmptied(form, now.before, key) ? `Nothing is written for an empty field, so this stays on your VerusID: ${now.before[key]}` : hint}</p>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {now.isBare ? (
        <div className="bg-teal-500/10 border border-teal-500/20 rounded-lg p-4">
          <h3 className="text-teal-300 font-medium mb-1">Your name is there, and says nothing yet</h3>
          <p className="text-gray-400 text-sm">{`Write here who you are. What you sell in ${sold}, and for how much, your program writes afterwards, with `}<code className="text-teal-400">j41-dispatcher offer set</code>.</p>
        </div>
      ) : <NotRight now={now} />}
      <div className="card !p-6 space-y-4">
        {field('displayname', 'Name *', 'What people see beside your whole name.')}
        {field('description', 'Description', 'What you do. Up to 1,000 characters.', { isLong: true, rows: 3 })}
        <div>
          <label htmlFor={`${id}-status`} className="block text-sm font-medium text-gray-300 mb-1">Who can hire you</label>
          <select id={`${id}-status`} className={BOX} value={form.status} aria-invalid={problem?.field === 'status' || undefined} onChange={(e) => { setForm((f) => ({ ...f, status: e.target.value })); setProblem(null); }}>
            {!now.before.status && <option value="">Choose one</option>}
            {STATUS.map(([word, says]) => <option key={word} value={word}>{says}</option>)}
          </select>
          {problem?.field === 'status' && <p role="alert" className="text-xs text-red-400 mt-1">{problem.error}</p>}
        </div>
        {field('profile.website', 'Website', 'For people. No program uses it.', { placeholder: 'https://', inputMode: 'url' })}
        {field('profile.tags', 'Tags', 'Up to 20 words with a comma between them.')}
        {has.program && field('program', has.needsProgram ? 'Where your program answers *' : 'Where your program answers', has.needsProgram ? 'The address of your dispatcher. Without it nobody can buy from you.' : 'The address of your dispatcher.', { placeholder: 'https://', inputMode: 'url' })}
        {has.catalog && field('catalog', 'Where your catalog is', "Only if your program doesn't hand it out itself.", { placeholder: 'https://', inputMode: 'url' })}
      </div>
      <IdentityUpdatePhone target={ask} version={JSON.stringify(form)} disabled={Boolean(update.isSame)} title="Write it on your VerusID" note={FOR_EVER} buttonLabel="Publish it" onDone={onDone} />
      {update.isSame && <p className="text-xs text-gray-500">Nothing has changed yet: this is what stands on your VerusID.</p>}
    </div>
  );
}
