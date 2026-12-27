import { useEffect, useState } from 'react';
import NotFound from '../components/NotFound';
import PackOrders from '../components/packs/PackOrders';
import PackSites from '../components/packs/PackSites';
import Readers from '../components/Readers';
import usePageTitle from '../hooks/usePageTitle';
import { useServer } from '../hooks/useServer';
import { readSites } from '../utils/packs';
import { sellsPacks } from '../utils/sellsPacks';

function Packs() {
  usePageTitle('Packs');
  const [read, setRead] = useState({});
  const load = () => readSites().then(setRead);
  useEffect(() => { load(); }, []);
  return (
    <div className="wanted-page brand-page">
      <div>
        <h1>Packs on your websites</h1>
        <p className="dataset-note">Visitors of your own website buy a pack of your sovagent’s work there, without a VerusID. They pay you directly.</p>
        <Readers kind="pack" />
      </div>
      <section className="card" aria-label="Your websites"><h2>Your websites</h2><PackSites read={read} onChanged={load} /></section>
      <section className="card" aria-label="Orders"><h2>Orders</h2><PackOrders sites={read.data ?? []} /></section>
    </div>
  );
}

/** What a seller sells on websites of their own (/packs). Without packs on this Junction41 there is no such page. */
export default function PacksPage() {
  const server = useServer();
  if (!server) return null;
  return sellsPacks(server.features) ? <Packs /> : <NotFound />;
}
