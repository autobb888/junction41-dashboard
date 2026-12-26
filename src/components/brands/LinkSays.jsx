import Readers from '../Readers';

/** All that a link means, in the words of Junction41 (GET /v1/me/brand/links/…/effect). It stands before every place to sign one. */
export default function LinkSays({ says }) {
  return (
    <div className="brand-says">
      <p>Read this first:</p>
      <ul>{says.map((line) => <li key={line}>{line}</li>)}</ul>
      <Readers kind="public-words" />
    </div>
  );
}
