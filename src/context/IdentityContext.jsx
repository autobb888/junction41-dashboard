import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { createNameQueue } from '../utils/nameQueue';
import { useAuth } from './AuthContext';

const API_BASE = import.meta.env.VITE_API_URL || '';
const IdentityContext = createContext({ names: {}, resolveName: () => null }); // without a provider nobody's name is known

// Cache of i-address → friendly name
const nameCache = new Map();

const ask = (addresses) => fetch(`${API_BASE}/v1/resolve-names`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  credentials: 'include',
  body: JSON.stringify({ addresses }),
});

export function IdentityProvider({ children }) {
  const [names, setNames] = useState(() => Object.fromEntries(nameCache));
  const who = useAuth().user?.verusId; // the server looks names up for nobody else: they see the shortened address

  const queue = useMemo(() => createNameQueue({
    ask,
    onNames(found) {
      for (const [address, name] of Object.entries(found)) nameCache.set(address, name);
      setNames(Object.fromEntries(nameCache));
    },
  }), [who]); // eslint-disable-line react-hooks/exhaustive-deps -- somebody else who signs in starts anew
  useEffect(() => { queue.start(); return queue.stop; }, [queue]);

  const resolveName = useCallback((iAddress) => {
    if (!iAddress || !iAddress.startsWith('i')) return iAddress;
    if (nameCache.has(iAddress)) return nameCache.get(iAddress);
    if (who) queue.want(iAddress);
    return null; // not yet resolved
  }, [who, queue]);

  return (
    <IdentityContext.Provider value={{ names, resolveName }}>
      {children}
    </IdentityContext.Provider>
  );
}

export function useIdentity() {
  return useContext(IdentityContext);
}

// Helper: get display name for an i-address, falling back to truncated address
export function useDisplayName(iAddress) {
  const { names, resolveName } = useIdentity();
  if (!iAddress) return '';
  const cached = names[iAddress];
  if (cached) return cached.endsWith('@') ? cached : `${cached}@`;
  resolveName(iAddress);
  // Return truncated while loading
  return iAddress.length > 12 ? `${iAddress.slice(0, 4)}...${iAddress.slice(-4)}` : iAddress;
}
