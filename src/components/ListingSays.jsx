/** All that a listing says, behind a click. `rows`: [[what, text]], as listingSays (utils/newOrder.js) makes them. */
export default function ListingSays({ rows, title }) {
  if (rows.length === 0) return null;
  return (
    <details>
      <summary className="text-xs text-gray-400 cursor-pointer">{title}</summary>
      <dl className="mt-2 space-y-1.5 text-sm text-gray-300">
        {rows.map(([what, is], i) => <div key={i}><dt className="text-xs text-gray-400 break-words">{what}</dt><dd className="whitespace-pre-wrap break-words">{is}</dd></div>)}
      </dl>
    </details>
  );
}
