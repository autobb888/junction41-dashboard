import { useRef } from 'react';
import { datasetQuestionText } from '../../utils/datasetAnswer';
import { addCondition, changeCondition, OP_LABELS, opsFor } from '../../utils/datasetForm';
import { MAX_CONDITIONS, MAX_ROWS_PER_HIRE, priceOfRows } from '../../utils/hirePrice';

const number = (n) => n.toLocaleString('en-US');
const rowsText = (n) => `${number(n)} ${n === 1 ? 'row' : 'rows'}`;

/** What the value of a condition is typed or chosen with, for the column's type. */
function Value({ name, field, condition: { op, text, picked }, onChange, wrong }) {
  const control = { 'aria-label': `Value for ${name}`, className: 'dataset-field', ...wrong };
  if (op === 'in' && field.type === 'enum') {
    const toggle = (v, on) => onChange({ picked: field.values.filter((x) => (x === v ? on : picked.includes(x))) });
    return (
      <div role="group" {...control} className="dataset-field dataset-ticks">
        {field.values.map((v) => (
          <label key={v}>
            <input type="checkbox" aria-label={`${v} for ${name}`} checked={picked.includes(v)} onChange={(e) => toggle(v, e.target.checked)} /> {v}
          </label>
        ))}
      </div>
    );
  }
  if (op === 'in') {
    return <textarea {...control} rows={3} placeholder="One value per line" value={text} onChange={(e) => onChange({ text: e.target.value })} />;
  }
  if (field.type === 'enum' || field.type === 'boolean') {
    const choices = field.type === 'enum' ? field.values.map((v) => [v, v]) : [['true', 'yes'], ['false', 'no']];
    return (
      <select {...control} value={text} onChange={(e) => onChange({ text: e.target.value })}>
        <option value="">Choose…</option>
        {choices.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    );
  }
  // No inputMode for a number: the phone's number pad has no minus sign.
  return <input {...control} type="text" autoComplete="off" value={text} onChange={(e) => onChange({ text: e.target.value })} />;
}

function Condition({ at, condition, fields, onChange, onRemove, problem }) {
  const name = `condition ${at}`;
  const field = fields.find((f) => f.name === condition.field);
  const problemId = `hire-condition-${condition.id}-problem`;
  const wrong = problem ? { 'aria-invalid': true, 'aria-describedby': problemId } : {};
  return (
    <div role="group" aria-label={`Condition ${at}`} className="dataset-condition">
      {/* A new condition takes the focus: it appears because you asked for it. */}
      <select autoFocus aria-label={`Column for ${name}`} className="dataset-field" value={condition.field} onChange={(e) => onChange({ field: e.target.value })}>
        {fields.map((f) => <option key={f.name} value={f.name}>{f.name}</option>)}
      </select>
      <select aria-label={`Comparison for ${name}`} className="dataset-field" value={condition.op} onChange={(e) => onChange({ op: e.target.value })}>
        {opsFor(field).map((op) => <option key={op} value={op}>{OP_LABELS[op]}</option>)}
      </select>
      <Value name={name} field={field} condition={condition} onChange={onChange} wrong={wrong} />
      <button type="button" className="dataset-remove" aria-label={`Remove ${name}`} onClick={onRemove}>×</button>
      {problem && <p id={problemId} className="dataset-problem">{problem}</p>}
    </div>
  );
}

/**
 * Which rows of a dataset to buy, and for how much. `form` and `read` are from utils/datasetForm.js; a problem of a condition
 * shows once you `tried` to go on, a problem of an amount as soon as one is typed.
 */
export default function DatasetHireFields({ dataset, form, read, tried, onChange }) {
  const addRef = useRef(null);
  const { fields, pricing } = dataset;
  const { problems, pays, terms } = read;
  const shown = (key) => (tried ? problems[key] : undefined);
  const whole = dataset.rows > 0 ? priceOfRows(dataset.rows, pricing.amount) : null;
  const exact = pays && priceOfRows(pays.rows, pricing.amount);
  const amountProblem = (tried || form.amount.trim() !== '') && problems.amount;

  return (
    <div className="dataset-form">
      <fieldset>
        <legend>Which rows</legend>
        {form.conditions.length === 0 && <p className="dataset-hint">{fields.length > 0 ? 'Every row. Add a condition to ask for some of them.' : 'Every row.'}</p>}
        {form.conditions.map((c, i) => (
          <Condition
            key={c.id} at={i + 1} condition={c} fields={fields} problem={shown(c.id)}
            onChange={(change) => onChange(changeCondition(form, c.id, change, fields))}
            onRemove={() => { onChange({ ...form, conditions: form.conditions.filter((x) => x !== c) }); addRef.current?.focus(); }}
          />
        ))}
        {fields.length > 0 && (
          <button ref={addRef} type="button" className="btn-secondary" disabled={form.conditions.length >= MAX_CONDITIONS} onClick={() => onChange(addCondition(form, fields))}>
            Add a condition
          </button>
        )}
        <label htmlFor="hire-dataset-text">Text to find in the rows (optional)</label>
        <input
          id="hire-dataset-text" type="text" autoComplete="off" maxLength={200} className="dataset-field" value={form.q}
          onChange={(e) => onChange({ ...form, q: e.target.value })}
          {...(shown('q') ? { 'aria-invalid': true, 'aria-describedby': 'hire-dataset-text-problem' } : {})}
        />
        {shown('q') && <p id="hire-dataset-text-problem" className="dataset-problem">{problems.q}</p>}
        {shown('filter') && <p className="dataset-problem">{problems.filter}</p>}
        {terms && (form.conditions.length > 0 || terms.q) && (
          <p className="dataset-asks" role="status">You ask for: <b>{datasetQuestionText(terms)}</b></p>
        )}
        <p className="dataset-hint">
          &quot;is&quot; needs the seller&apos;s exact spelling, capitals too; &quot;contains&quot; does not mind capitals. Your phone shows the same filter before you approve.
        </p>
      </fieldset>

      <div>
        <label htmlFor="hire-dataset-amount">{`Amount to pay the seller, in ${pricing.currency}`}</label>
        <input
          id="hire-dataset-amount" type="text" inputMode="decimal" autoComplete="off" className="dataset-field" value={form.amount}
          onChange={(e) => onChange({ ...form, amount: e.target.value })}
          aria-describedby="hire-dataset-rows" {...(amountProblem ? { 'aria-invalid': true } : {})}
        />
        <p id="hire-dataset-rows" role="status" className={amountProblem ? 'dataset-problem' : 'dataset-buys'}>
          {amountProblem || (pays ? `Buys up to ${rowsText(pays.rows)}.${exact < pays.amount ? ` ${exact} ${pricing.currency} is enough for that.` : ''}`
            : `One row costs ${pricing.amount} ${pricing.currency}.`)}
        </p>
        <p className="dataset-hint">
          {whole !== null && `The whole dataset is ${rowsText(dataset.rows)} and costs ${whole} ${pricing.currency}. `}
          {`One hire buys at most ${number(MAX_ROWS_PER_HIRE)} rows. You get the first rows that match, up to the number you pay for. If fewer rows match, you get those and the price stays the same.`}
        </p>
      </div>
    </div>
  );
}
