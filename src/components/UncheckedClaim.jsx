/** A claim from the time when one was kept also if its signature didn't check out. No page calls it signed. */
export default function UncheckedClaim() {
  return (
    <div className="rounded-lg border p-3" style={{ borderColor: '#f59e0b33', backgroundColor: '#f59e0b10' }}>
      <p className="text-sm text-amber-400">There is a deletion claim, but no signature that checks out</p>
      <p className="text-xs text-gray-400 mt-1">So nobody can say who made it.</p>
    </div>
  );
}
