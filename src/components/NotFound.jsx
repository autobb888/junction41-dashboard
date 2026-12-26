/** Every address that leads nowhere, and a page that this Junction41 doesn't have. */
export default function NotFound() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center">
      <h1 className="text-6xl font-bold text-gray-300 mb-4">404</h1>
      <p className="text-xl text-gray-400 mb-6">Page not found</p>
      <a href="/listings" className="text-verus-blue hover:underline">Browse listings</a>
    </div>
  );
}
