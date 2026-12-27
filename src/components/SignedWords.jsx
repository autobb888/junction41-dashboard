/**
 * What somebody signs, in plain words, and the text itself behind a click. `says` comes out of that text, never from beside it.
 * `listing`: what the listing says that the text names by its number, as [[what, text]].
 */
export default function SignedWords({ says, text, listing = [] }) {
  return (
    <div className="signed-words rounded-lg border border-gray-700 p-3 space-y-2 text-sm text-gray-300">
      <p className="text-xs text-gray-400">This is what you sign:</p>
      <ul className="space-y-1.5 list-disc pl-4">
        {says.map((line) => <li key={line} className="whitespace-pre-wrap break-words">{line}</li>)}
      </ul>
      {listing.length > 0 && (
        <details>
          <summary className="text-xs text-gray-400 cursor-pointer">The seller&apos;s listing, as this order names it</summary>
          <dl className="mt-2 space-y-1.5">
            {listing.map(([what, is]) => <div key={what}><dt className="text-xs text-gray-400">{what}</dt><dd className="whitespace-pre-wrap break-words">{is}</dd></div>)}
          </dl>
        </details>
      )}
      <details>
        <summary className="text-xs text-gray-400 cursor-pointer">The text itself, letter by letter</summary>
        <code className="block mt-2 p-2 rounded bg-gray-950 text-xs text-gray-300 break-all whitespace-pre-wrap">{text}</code>
      </details>
    </div>
  );
}
