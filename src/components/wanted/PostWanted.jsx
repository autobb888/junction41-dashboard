import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import useDebounce from '../../hooks/useDebounce';
import { WANTED } from '../../sovdata/shared/index.ts';
import { NATIVE_CURRENCY } from '../../utils/currency';
import { shown } from '../../utils/visibleText';
import { COLUMN_TYPES, COUNTRIES, emptyCard, postCard, readCard, readCards } from '../../utils/wanted';
import WantedReaders from './WantedReaders';
import WantedWindow from './WantedWindow';

/** Up to three open cards with these words in the topic: joining one says more to a seller than a second card. */
function useAlike(topic) {
  const q = useDebounce(topic.trim(), 400);
  const [read, setRead] = useState({}); // { q, cards }
  useEffect(() => {
    let current = true;
    if (q.length >= 3) readCards(new URLSearchParams({ q, limit: '3' })).then(({ data = [] }) => { if (current) setRead({ q, cards: data }); });
    return () => { current = false; };
  }, [q]);
  return read.q === q ? read.cards : [];
}

/** The form for a new card. */
export default function PostWanted({ onClose }) {
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyCard);
  const [wrong, setWrong] = useState(null); // { field, message }; field is null for what is wrong with none of them
  const [busy, setBusy] = useState(false);
  const alike = useAlike(form.topic);
  const change = (over) => { setForm({ ...form, ...over }); setWrong(null); };
  const changeColumn = (id, over) => change({ columns: form.columns.map((c) => (c.id === id ? { ...c, ...over } : c)) });

  async function send() {
    const { card, ...fault } = readCard(form);
    if (!card) { setWrong(fault); return; }
    setBusy(true);
    const { data, error } = await postCard(card);
    setBusy(false);
    if (error) { setWrong({ field: null, message: error.message }); return; }
    onClose();
    navigate(`/wanted/${data.id}`);
  }

  const said = (field) => wrong?.field === field && <p id={`wanted-${field}-wrong`} role="alert" className="dataset-problem">{wrong.message}</p>;
  const marked = (field) => (wrong?.field === field ? { 'aria-invalid': true, 'aria-describedby': `wanted-${field}-wrong` } : {});
  const text = (field, label, over = {}) => (
    <div>
      <label htmlFor={`wanted-${field}`}>{label}</label>
      <input id={`wanted-${field}`} type="text" autoComplete="off" className="dataset-field" value={form[field]} onChange={(e) => change({ [field]: e.target.value })} {...marked(field)} {...over} />
      {said(field)}
    </div>
  );

  return (
    <WantedWindow title="Ask for data" onClose={onClose}>
      <div className="dataset-form">
        <p>Others see the card, how many people ask for it, and how many of them have bought here before. They don’t see who. Only Junction41 knows that.</p>
        <WantedReaders />
        {text('topic', 'Which data?', { placeholder: 'Second-hand prices of e-bikes' })}
        {alike.length > 0 && (
          <div className="dataset-asks">
            <p>Is it one of these? Then join it: the more people ask, the more it is worth a seller’s time.</p>
            <ul>{alike.map((card) => <li key={card.id}><Link to={`/wanted/${card.id}`} onClick={onClose}>{shown(card.topic)}</Link></li>)}</ul>
          </div>
        )}
        <div className="wanted-pair">
          <div>
            <label htmlFor="wanted-country">Country</label>
            <select id="wanted-country" className="dataset-field" value={form.country} onChange={(e) => change({ country: e.target.value })}>
              <option value="world">Anywhere</option>
              {COUNTRIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </div>
          {text('place', 'Place (optional)', { placeholder: 'Berlin' })}
        </div>
        {form.place.trim() !== '' && (
          <div>
            <label className="wanted-tick">
              <input id="wanted-place-hidden" type="checkbox" aria-describedby="wanted-place-says" checked={form.placeFrom5} onChange={(e) => change({ placeFrom5: e.target.checked })} />
              <span>{`Hide the place until ${WANTED.placeFrom} people ask who have bought here before.`}</span>
            </label>
            <p id="wanted-place-says" className="dataset-hint">Hidden, it can’t be read in passing, but somebody who is set on it can still find it out. If the place would give you away, leave it out.</p>
          </div>
        )}
        <fieldset>
          <legend>Which columns it needs</legend>
          {form.columns.map((column, i) => (
            <div key={column.id} className="wanted-column">
              <input type="text" autoComplete="off" aria-label={`Column ${i + 1}`} placeholder={i === 0 ? 'model' : ''} className="dataset-field" value={column.name} onChange={(e) => changeColumn(column.id, { name: e.target.value })} {...marked('columns')} />
              <select aria-label={`Type of column ${i + 1}`} className="dataset-field" value={column.type} onChange={(e) => changeColumn(column.id, { type: e.target.value })}>
                {COLUMN_TYPES.map(([type, label]) => <option key={type} value={type}>{label}</option>)}
              </select>
              <button type="button" className="dataset-remove" aria-label={`Remove column ${i + 1}`} disabled={form.columns.length === 1} onClick={() => change({ columns: form.columns.filter((c) => c !== column) })}>×</button>
            </div>
          ))}
          {said('columns')}
          <button type="button" className="btn-secondary" disabled={form.columns.length >= WANTED.columns} onClick={() => change({ columns: [...form.columns, { id: form.columns.at(-1).id + 1, name: '', type: 'string' }] })}>Add a column</button>
        </fieldset>
        {text('maxPrice', `The most you would pay for one row, in ${NATIVE_CURRENCY}`, { inputMode: 'decimal', placeholder: '0.01' })}
        <div className="wanted-pair">
          {text('rows', 'How many rows you want', { inputMode: 'numeric', placeholder: '1000' })}
          {text('freshDays', 'At most how many days old (optional)', { inputMode: 'numeric' })}
        </div>
        {wrong && !wrong.field && <p role="alert" className="dataset-problem">{wrong.message}</p>}
        <p className="dataset-hint">{`Others see the card from the next full hour. It stays up for ${WANTED.endsAfterDays} days after the last person joins. It can’t be changed, but you can take yourself off.`}</p>
        <div className="dataset-check"><button type="button" className="btn-primary" disabled={busy} onClick={send}>{busy ? 'Putting it up…' : 'Put it up'}</button></div>
      </div>
    </WantedWindow>
  );
}
