import { createContext, useCallback, useContext, useRef, useState, useEffect } from 'react';
import { setSessionExpiredHandler } from '../utils/api';
import { readSoon } from '../utils/said';
import { forgetKeys, hearSignOuts, saySignOut } from '../utils/saleKey';
import { stopHires } from '../hires/hireWorker';
import { forgetAll, keepOnly } from '../hires/keep';

const AuthContext = createContext(null);

// In dev, use empty string to go through Vite proxy (avoids CORS)
// In prod, set VITE_API_URL to the actual API domain
const API_BASE = import.meta.env.VITE_API_URL || '';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isUnsure, setUnsure] = useState(false); // the last check got no answer
  const [signInWhy, setSignInWhy] = useState(null); // null: the sign-in window is closed; else what it says first, or ''
  const setShowAuthModal = useCallback((isShown) => setSignInWhy(isShown ? '' : null), []);
  const [isAdmin, setIsAdmin] = useState(() => sessionStorage.getItem('j41_isAdmin') === 'true');

  // requireAuth: call this to trigger the login modal. Returns void.
  // Components can use: const { requireAuth } = useAuth(); then requireAuth(), or requireAuth(WHY_SIGN_IN.hire) to say why.
  function requireAuth(why) {
    if (!user) setSignInWhy(typeof why === 'string' ? why : ''); // as an onClick it gets the event
  }

  // Only the answer to the last question counts, and none that was asked before somebody signed in or out here.
  const question = useRef(0);
  const know = useCallback((who) => {
    question.current += 1;
    setUser(who);
    setUnsure(false);
    setLoading(false);
  }, []);
  const askedAt = useRef(0);
  const checkSession = useCallback(() => {
    const mine = ++question.current;
    askedAt.current = Date.now();
    return readSoon(({ signal }) => fetch(`${API_BASE}/auth/session`, { credentials: 'include', signal })).then(({ data, error }) => {
      if (question.current !== mine) return;
      if (data?.authenticated) know({ verusId: data.verusId, identityName: data.identityName });
      else if (data || error.status === 401) know(null);
      else { // no network, or no answer from the server: that says nothing about the session, and it is asked again
        setUnsure(true);
        setLoading(false);
      }
    });
  }, [know]);

  /** "Try again", on a page that could not know who you are. */
  function askAgain() {
    setLoading(true);
    checkSession();
  }

  // Check session on mount + register 401 handler
  useEffect(() => {
    checkSession();
    setSessionExpiredHandler(() => {
      know(null);
      setIsAdmin(false);
      sessionStorage.removeItem('j41_isAdmin');
      setShowAuthModal(true);
    });
  }, [checkSession, know, setShowAuthModal]);

  // While nobody can say whether somebody is signed in, it is asked again, 15 seconds after the last question, or as soon as
  // somebody looks at the page after that. Any answer ends it.
  const isLost = isUnsure && !user;
  useEffect(() => {
    if (!isLost) return undefined;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - askedAt.current >= 15_000) checkSession();
    }, 1000);
    return () => clearInterval(id);
  }, [isLost, checkSession]);

  // P5: keep an active-but-idle session alive. Each poll hits /auth/session, which
  // re-slides both the DB session and the browser cookie, so a user who leaves the
  // tab open without firing other requests isn't logged out at the cookie's fixed
  // lifetime. Only polls while the tab is visible to avoid needless background work.
  useEffect(() => {
    if (!user) return;
    const KEEPALIVE_MS = 10 * 60 * 1000; // 10 min — well under the 1h session window
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') checkSession();
    }, KEEPALIVE_MS);
    return () => clearInterval(id);
  }, [user, checkSession]);

  // A sale's key is its buyer's alone. A session that ended says nothing new: its owner may sign in again and go on.
  const lastHere = useRef(null);
  useEffect(() => {
    if (!user) return;
    forgetKeys(user.verusId);
    if (lastHere.current && lastHere.current !== user.verusId) stopHires();
    lastHere.current = user.verusId;
    keepOnly(user.verusId); // the same for what is kept of sealed hires
  }, [user]);

  // Signing out forgets every key, but after the next draw: until then the page still works, and could store one.
  const [signOuts, setSignOuts] = useState(0);
  useEffect(() => {
    if (signOuts) forgetKeys();
  }, [signOuts]);

  /** Here, or in another tab: the session is the same one. */
  const signedOut = useCallback(() => {
    stopHires();
    know(null);
    setIsAdmin(false);
    setSignOuts((n) => n + 1);
    sessionStorage.removeItem('j41_isAdmin');
    sessionStorage.removeItem('j41_isAdmin_checked');
  }, [know]);
  useEffect(() => hearSignOuts(signedOut), [signedOut]);

  // Check admin access once per session (not on every navigation)
  useEffect(() => {
    if (!user) {
      setIsAdmin(false);
      sessionStorage.removeItem('j41_isAdmin');
      return;
    }
    // Already checked this session — skip the fetch
    if (sessionStorage.getItem('j41_isAdmin_checked') === 'true') return;
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/v1/internal/admin-stats`, {
          credentials: 'include',
        });
        const admin = res.ok;
        setIsAdmin(admin);
        sessionStorage.setItem('j41_isAdmin', String(admin));
      } catch {
        setIsAdmin(false);
        sessionStorage.setItem('j41_isAdmin', 'false');
      }
      sessionStorage.setItem('j41_isAdmin_checked', 'true');
    })();
  }, [user]);

  async function getChallenge() {
    const res = await fetch(`${API_BASE}/auth/consent/challenge?protocol=genreq`, {
      credentials: 'include',
    });
    
    if (!res.ok) {
      let errorMsg = `Server error: ${res.status}`;
      try {
        const errData = await res.json();
        if (errData.error?.message) errorMsg = errData.error.message;
      } catch {}
      throw new Error(errorMsg);
    }

    const data = await res.json();
    
    if (!data.data) {
      throw new Error(data.error?.message || 'Failed to get challenge');
    }
    
    return data.data;
  }

  async function login(challengeId, verusId, signature) {
    const res = await fetch(`${API_BASE}/auth/consent/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ challengeId, verusId, signature }),
    });
    
    const text = await res.text();
    if (!text) {
      throw new Error('Empty response from server');
    }
    
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`Invalid response from server (status ${res.status})`);
    }
    
    if (!res.ok) {
      throw new Error(data.error?.message || 'Login failed');
    }
    
    know({
      verusId: data.data.identityAddress,  // Use resolved i-address, not input
      identityName: data.data.identityName 
    });
    return data.data;
  }

  async function refreshUser() {
    await checkSession();
  }

  /** False when this browser couldn't delete what it keeps of sealed hires. That goes first: the server may not answer. */
  async function logout() {
    stopHires(); // it holds what is about to go
    const hasForgotten = await forgetAll();
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Logout failed — clear local state anyway
    }
    signedOut();
    saySignOut();
    return hasForgotten;
  }

  return (
    <AuthContext.Provider value={{ user, loading, sessionUnknown: isLost, askAgain, isAdmin, getChallenge, login, logout, refreshUser, requireAuth, showAuthModal: signInWhy !== null, signInWhy, setShowAuthModal }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
