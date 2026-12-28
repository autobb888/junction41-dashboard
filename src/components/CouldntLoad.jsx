/**
 * What stands where something couldn't be loaded: `what` it is, as in "the listings". It stands instead of "there is nothing":
 * nobody knows that then. `error` is said()'s.
 */
export default function CouldntLoad({ what, error, onRetry }) {
  return (
    <div className="dataset-none" role="alert">
      <p>{`Couldn't load ${what}.${error?.status === 429 ? ' Many requests came from here in the last minute: wait a moment.' : ''}`}</p>
      <button type="button" className="btn-secondary" onClick={onRetry}>Try again</button>
    </div>
  );
}
