import { useId } from 'react';

/** One of a few answers, each in words. `words`: { answer: its words }; `value`: the one that is picked, or null. */
export default function Choices({ legend, words, value, onChange }) {
  const id = useId();
  return (
    <fieldset className="choices">
      <legend>{legend}</legend>
      {Object.entries(words).map(([key, label]) => (
        <div key={key}>
          <input id={`${id}-${key}`} type="radio" name={id} checked={value === key} onChange={() => onChange(key)} />
          <label htmlFor={`${id}-${key}`}>{label}</label>
        </div>
      ))}
    </fieldset>
  );
}
