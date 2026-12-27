import { useLayoutEffect, useRef } from 'react';
import { MAX_SALE_ROWS } from '../../sovdata/shared/index.ts';
import { addCondition, changeCondition, hasSeen, OP_LABELS, opsFor, questionLines, searchedColumns, sortableColumns } from '../../utils/datasetForm';
import { MAX_CONDITIONS, roundedNumbers } from '../../utils/hirePrice';
import { shown, spaced } from '../../utils/visibleText';
import HiddenCharacters from './HiddenCharacters';

const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

/** A seller's list can hold an empty value: it cannot be asked for, and would look like nothing chosen. */
const choicesOf = (field) => field.values.filter((v) => v !== '');

/** What the value of a condition is typed or chosen with, for the column's type. */
function Value({ name, field, condition: { op, text, picked }, onChange, wrong, fieldRef }) {
  const control = { ref: fieldRef, 'aria-label': `Value for ${name}`, className: 'dataset-field', ...wrong };
  if (op === 'in' && field.type === 'enum') {
    const toggle = (v, on) => onChange({ picked: choicesOf(field).filter((x) => (x === v ? on : picked.includes(x))) });
    return (
      <div role="group" {...control} className="dataset-field dataset-ticks">
        {choicesOf(field).map((v) => (
          <label key={v}>
            <input type="checkbox" aria-label={`${shown(v)} for ${name}`} checked={picked.includes(v)} onChange={(e) => toggle(v, e.target.checked)} /> {shown(v)}
          </label>
        ))}
      </div>
    );
  }
  if ((field.type === 'enum' || field.type === 'boolean') && op !== 'in') {
    const choices = field.type === 'enum' ? choicesOf(field).map((v) => [v, shown(v)]) : [['true', 'yes'], ['false', 'no']];
    return (
      <select {...control} value={text} onChange={(e) => onChange({ text: e.target.value })}>
        <option value="">Choose…</option>
        {choices.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    );
  }
  // Spaces that look alike become one when the field is left: what stands there is what is sent.
  const typed = { ...control, value: text, onChange: (e) => onChange({ text: e.target.value }), onBlur: () => { if (spaced(text) !== text) onChange({ text: spaced(text) }); } };
  if (op === 'in') return <textarea {...typed} rows={3} placeholder="One value per line" />;
  // No inputMode for a number: the phone's number pad has no minus sign.
  return <input {...typed} type="text" autoComplete="off" />;
}

function Condition({ at, condition, fields, onChange, onRemove, problem, columnRef }) {
  const name = `condition ${at}`;
  const valueRef = useRef(null);
  const field = fields.find((f) => f.name === condition.field);
  const problemId = `hire-condition-${condition.id}-problem`;
  const wrong = problem ? { 'aria-invalid': true, 'aria-describedby': problemId } : {};
  return (
    <div role="group" aria-label={`Condition ${at}`} className="dataset-condition">
      <select ref={columnRef} aria-label={`Column for ${name}`} className="dataset-field" value={condition.field} onChange={(e) => onChange({ field: e.target.value })}>
        {!field && <option value={condition.field}>{`${shown(condition.field)} (gone)`}</option>}
        {fields.map((f) => <option key={f.name} value={f.name}>{shown(f.name)}</option>)}
      </select>
      {field ? (
        <>
          <select aria-label={`Comparison for ${name}`} className="dataset-field" value={condition.op} onChange={(e) => onChange({ op: e.target.value })}>
            {opsFor(field).map((op) => <option key={op} value={op}>{OP_LABELS[op]}</option>)}
          </select>
          <Value name={name} field={field} condition={condition} onChange={onChange} wrong={wrong} fieldRef={valueRef} />
        </>
      ) : <><span /><span /></>}
      <button type="button" className="dataset-remove" aria-label={`Remove ${name}`} onClick={onRemove}>×</button>
      {roundedNumbers(condition, field).map(({ typed, read }) => (
        <p key={typed} role="status" className="dataset-rounded">{`${typed} is read as ${read}: a number this long is rounded.`}</p>
      ))}
      {field?.type !== 'enum' && <HiddenCharacters text={condition.text} fieldRef={valueRef} onChange={(text) => onChange({ text })} />}
      {problem && <p id={problemId} className="dataset-problem">{problem}</p>}
    </div>
  );
}

const DIRECTIONS = { number: [['asc', 'Lowest first'], ['desc', 'Highest first']], text: [['asc', 'A to Z'], ['desc', 'Z to A']] };

/** The order of the rows: a column, and up or down. */
function Order({ fields, sort, problem, onChange }) {
  const columns = sortableColumns(fields);
  if (columns.length === 0 && !sort) return null;
  const isNumber = fields.some((f) => f.name === sort?.field && f.type === 'number');
  return (
    <div className="dataset-order">
      <label htmlFor="hire-dataset-sort">Order (optional)</label>
      <select
        id="hire-dataset-sort" className="dataset-field" value={sort?.field ?? ''} {...(problem ? { 'aria-invalid': true, 'aria-describedby': 'hire-dataset-sort-problem' } : {})}
        onChange={(e) => onChange(e.target.value ? { field: e.target.value, dir: sort?.dir ?? 'asc' } : null)}
      >
        <option value="">As the seller has them</option>
        {sort && !columns.includes(sort.field) && <option value={sort.field}>{`${shown(sort.field)} (gone)`}</option>}
        {columns.map((name) => <option key={name} value={name}>{shown(name)}</option>)}
      </select>
      {sort && (
        <select aria-label="Direction" className="dataset-field" value={sort.dir} onChange={(e) => onChange({ ...sort, dir: e.target.value })}>
          {DIRECTIONS[isNumber ? 'number' : 'text'].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      )}
      {sort && <p className="dataset-hint">{`${isNumber ? '' : 'Capital letters come before small ones. '}Rows without a value come last.`}</p>}
      {problem && <p id="hire-dataset-sort-problem" className="dataset-problem">{problem}</p>}
    </div>
  );
}

/**
 * What to buy of a dataset: everything, or which rows. `form` and `read` are from utils/datasetForm.js. A problem of what is
 * typed shows once you `tried` to go on.
 */
export default function DatasetHireFields({ dataset, form, read, tried, disabled, onChange }) {
  const addRef = useRef(null);
  const findRef = useRef(null);
  const newestRef = useRef(null);
  // A condition that you add takes the focus, and removing one gives it to the button that adds one, once that is on again:
  // it is off while there are eight. Conditions that come and go with another dataset, or a reload, leave it where it is.
  const count = form.conditions.length;
  const pressed = useRef(null);
  useLayoutEffect(() => {
    if (pressed.current === 'add') newestRef.current?.focus();
    if (pressed.current === 'remove') addRef.current?.focus();
    pressed.current = null;
  }, [count]);
  const { fields, pricing, wholePrice } = dataset;
  const { problems, question } = read;
  const searched = searchedColumns(fields);
  const said = (key) => (tried ? problems[key] : undefined);
  const limitProblem = form.limit.trim() !== '' && problems.limit;
  const lines = question ? questionLines(question) : [];

  return (
    <div className="dataset-form">
      {pricing && wholePrice && (
        <fieldset disabled={disabled}>
          <legend>What to buy</legend>
          {[['rows', 'Some rows', `${pricing.amount} ${pricing.currency} per row`], ['whole', 'Everything', `${wholePrice.amount} ${wholePrice.currency}`]].map(([buy, label, price]) => (
            <div key={buy} className="dataset-choice">
              <input id={`hire-dataset-${buy}`} type="radio" name="hire-dataset-buy" value={buy} checked={form.buy === buy} onChange={() => onChange({ ...form, buy })} />
              <label htmlFor={`hire-dataset-${buy}`}>{label}</label>
              <span className="dataset-hint">{price}</span>
            </div>
          ))}
        </fieldset>
      )}
      {form.buy === 'rows' && (
      <fieldset disabled={disabled}>
        <legend>Which rows</legend>
        {form.conditions.length === 0 && !form.since && <p className="dataset-hint">{fields.length > 0 ? 'Every row. Add a condition to ask for some of them.' : 'Every row.'}</p>}
        {form.conditions.map((c, i) => (
          <Condition
            key={c.id} at={i + 1} condition={c} fields={fields} problem={said(c.id)} columnRef={i === count - 1 ? newestRef : undefined}
            onChange={(change) => onChange(changeCondition(form, c.id, change, fields))}
            onRemove={() => { pressed.current = 'remove'; onChange({ ...form, conditions: form.conditions.filter((x) => x !== c) }); }}
          />
        ))}
        {fields.length > 0 && (
          <button ref={addRef} type="button" className="btn-secondary" disabled={form.conditions.length + (form.since ? 1 : 0) >= MAX_CONDITIONS} onClick={() => { pressed.current = 'add'; onChange(addCondition(form, fields)); }}>
            Add a condition
          </button>
        )}
        {hasSeen(fields) && (
          <>
            <label htmlFor="hire-dataset-since">New since (optional)</label>
            <input
              id="hire-dataset-since" type="date" className="dataset-field" value={form.since} onChange={(e) => onChange({ ...form, since: e.target.value })}
              aria-describedby={said('since') ? 'hire-dataset-since-problem' : 'hire-dataset-since-hint'} {...(said('since') ? { 'aria-invalid': true } : {})}
            />
            {said('since') ? <p id="hire-dataset-since-problem" className="dataset-problem">{problems.since}</p>
              : <p id="hire-dataset-since-hint" className="dataset-hint">Only rows that were seen on this day or later. The day begins at midnight UTC, and your phone shows it as a number of seconds. A row without a date doesn&apos;t come along.</p>}
          </>
        )}
        {searched.length > 0 && (<>
        <label htmlFor="hire-dataset-text">Text to find in the rows (optional)</label>
        <input
          ref={findRef} id="hire-dataset-text" type="text" autoComplete="off" maxLength={200} className="dataset-field" value={form.q}
          onChange={(e) => onChange({ ...form, q: e.target.value })} onBlur={() => { if (spaced(form.q) !== form.q) onChange({ ...form, q: spaced(form.q) }); }}
          aria-describedby={`hire-dataset-searched${said('q') ? ' hire-dataset-text-problem' : ''}`} {...(said('q') ? { 'aria-invalid': true } : {})}
        />
        <p id="hire-dataset-searched" className="dataset-hint">{`Looks in ${listed(searched.map(shown))}.`}</p>
        <HiddenCharacters text={form.q} fieldRef={findRef} onChange={(q) => onChange({ ...form, q })} />
        {said('q') && <p id="hire-dataset-text-problem" className="dataset-problem">{problems.q}</p>}
        </>)}
        <Order fields={fields} sort={form.sort} problem={problems.sort} onChange={(sort) => onChange({ ...form, sort })} />
        <label htmlFor="hire-dataset-limit">At most this many rows (optional)</label>
        <input
          id="hire-dataset-limit" type="text" inputMode="numeric" autoComplete="off" className="dataset-field" value={form.limit}
          onChange={(e) => onChange({ ...form, limit: e.target.value })}
          aria-describedby={limitProblem ? 'hire-dataset-limit-problem' : 'hire-dataset-limit-hint'} {...(limitProblem ? { 'aria-invalid': true } : {})}
        />
        {limitProblem ? <p id="hire-dataset-limit-problem" className="dataset-problem">{limitProblem}</p>
          : <p id="hire-dataset-limit-hint" className="dataset-hint">{`You get the first ones in this order. Bought by the row, one hire holds ${MAX_SALE_ROWS.toLocaleString('en-US')} rows at most.`}</p>}
        {said('filter') && <p className="dataset-problem">{problems.filter}</p>}
        {lines.length > 0 && (
          <div className="dataset-asks">
            <p>Your phone shows your question like this:</p>
            <ul>{lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
          </div>
        )}
        <p className="dataset-hint">&quot;is&quot; needs the seller&apos;s exact spelling, capitals too; &quot;contains&quot; does not mind capitals.</p>
      </fieldset>
      )}
    </div>
  );
}
