import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../utils/api';
import usePageTitle from '../hooks/usePageTitle';
import { stateLabel, stateTone, modeLabel, money, when } from '../utils/contractView';

const PAGE = 50;
const MAX = 200;

export default function Contracts() {
  usePageTitle('Contracts');
  const [role, setRole] = useState('buyer');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await apiFetch(`/v1/contracts?role=${role}&limit=200`);
        const body = await res.json().catch(() => ({}));
        if (!live) return;
        if (!res.ok) setError(body?.error?.message || 'Could not load contracts');
        else setRows(Array.isArray(body.data) ? body.data : []);
      } catch {
        if (live) setError('Could not load contracts');
      }
    })();
    return () => { live = false; };
  }, [role]);

  const tab = (key, label) => (
    <button
      type="button"
      onClick={() => { if (key !== role) { setRows(null); setError(null); setShown(PAGE); setRole(key); } }}
      className={`px-4 py-1.5 rounded-md text-sm ${role === key ? 'bg-verus-blue text-white' : 'text-gray-400 hover:text-white'}`}
    >{label}</button>
  );

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-white">Contracts</h1>
        <div className="flex bg-gray-800 rounded-lg p-1">
          {tab('buyer', 'As buyer')}
          {tab('seller', 'As sovagent')}
        </div>
      </div>

      {error && <div className="bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg p-4 mb-4" role="alert">{error}</div>}
      {!error && rows === null && <p className="text-gray-400" role="status">Loading contracts...</p>}
      {rows && rows.length === 0 && (
        <div className="text-center py-16">
          <h3 className="text-lg font-semibold text-gray-300 mb-2">No contracts</h3>
          <p className="text-sm text-gray-400">The contracts that you have as a {role === 'buyer' ? 'buyer' : 'seller'} show here.</p>
        </div>
      )}
      {rows && rows.length > 0 && (
        <div className="space-y-3">
          {rows.slice(0, shown).map((c) => (
            <Link key={c.id} to={`/contracts/${c.id}`} className="block bg-gray-800/50 hover:bg-gray-800 rounded-xl p-4 border border-gray-700/50">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="text-white font-medium">{c.kind || 'Contract'} · {modeLabel(c.mode)}</div>
                <span className={`text-xs px-2 py-1 rounded-full ${stateTone(c)}`}>{stateLabel(c)}</span>
              </div>
              <div className="text-sm text-gray-400 mt-2 flex gap-4 flex-wrap">
                {c.kind === 'data' && c.datasetId && <span>{`Dataset ${c.datasetId}`}</span>}
                <span>{money(c.price, c.currency) || 'Metered'}</span>
                <span>{c.termDays ? `${c.termDays} day term` : 'No fixed term'}</span>
                <span>{c.termEnd ? `Ends ${when(c.termEnd)}` : `Requested ${when(c.createdAt)}`}</span>
              </div>
            </Link>
          ))}
          {rows.length > shown && (
            <button type="button" onClick={() => setShown((n) => n + PAGE)} className="w-full py-2 text-sm text-verus-blue hover:underline">
              Show more
            </button>
          )}
          {rows.length >= MAX && (
            <p className="text-xs text-gray-500 text-center">Only the {MAX} most recent contracts are listed.</p>
          )}
        </div>
      )}
    </div>
  );
}
