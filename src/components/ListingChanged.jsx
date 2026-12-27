/** The listing isn't the one that the person has seen: what is different, and whether they still want it. `nothing`: what wasn't done with it. */
export default function ListingChanged({ rows, onGoOn, onLeave, nothing = 'Nothing was ordered.' }) {
  return (
    <div role="alert" className="rounded-lg border border-amber-700/60 bg-amber-900/20 p-4 space-y-3 text-sm text-gray-200">
      <p className="font-medium text-amber-300">{`The seller has changed this listing. ${nothing}`}</p>
      {rows.length === 0 ? <p>What is different can&apos;t be shown here. Look at the listing on the seller&apos;s page before you go on.</p> : (
        <dl className="space-y-2">
          {rows.map(({ what, was, is }) => (
            <div key={what}>
              <dt className="text-xs text-gray-400">{what}</dt>
              <dd className="break-words"><span className="text-gray-400">It was: {was}</span><br />It is now: {is}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary text-sm" onClick={onGoOn}>Go on with what it is now</button>
        {onLeave && <button type="button" className="btn-secondary text-sm" onClick={onLeave}>Don&apos;t order</button>}
      </div>
    </div>
  );
}
