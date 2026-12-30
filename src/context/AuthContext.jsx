import { createContext, useCallback, useContext, useRef, useState, useEffect } from 'react';
import { setSessionExpiredHandler } from '../utils/api';
import { AWAY, NOT_FRESH, setScan } from '../utils/away';
import { tellOfUse } from '../utils/lastUse';
import { readSoon } from '../utils/said';
import { forgetKeys, hearSignOuts, isDraftInATab, sayDrafts, saySignOut } from '../utils/saleKey';
import { dropDraft } from '../utils/oldDraft';
import { stopHires } from '../hires/hireWorker';
import { forgetAll, keepOnly, waitsHere } from '../hires/keep';

const AuthContext = createContext(null);

// In dev, use empty string to go through Vite proxy (avoids CORS)
// In prod, set VITE_API_URL to the actual API domain
const API_BASE = import.meta.env.VITE_API_URL || '';

const readSession = () => readSoon(({ signal }) => fetch(`${API_BASE}/auth/session`, { credentials: 'include', signal }));
/** Junction41 says itself that nobody is signed in. No answer, or an error, says nothing about it. */
const isNobody = ({ data, error }) => (data ? !data.authenticated : error.status === 401);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isUnsure, setUnsure] = useState(false); // the last check got no answer
  const [signInWhy, setSignInWhy] = useState(null); // null: the sign-in window is closed; else what it says first, or ''
  // Who was away for a while (utils/away.js): the window takes only them then. What they pressed waits: { verusId, answer(whether they did) }.
  const [only, setOnly] = useState(null);
  const waits = useRef(null);
  const endOnly = useCallback((isDone) => {
    waits.current?.answer(isDone);
    waits.current = null;
    setOnly(null);
  }, []);
  const signedInAgain = useCallback(() => endOnly(true), [endOnly]);
  const setShowAuthModal = useCallback((isShown) => {
    endOnly(false);
    setSignInWhy(isShown ? '' : null);
  }, [endOnly]);
  const [isAdmin, setIsAdmin] = useState(() => sessionStorage.getItem('j41_isAdmin') === 'true');

  // requireAuth: call this to trigger the login modal. Returns void.
  // Components can use: const { requireAuth } = useAuth(); then requireAuth(), or requireAuth(WHY_SIGN_IN.hire) to say why.
  function requireAuth(why) {
    if (!user) setSignInWhy(typeof why === 'string' ? why : ''); // as an onClick it gets the event
  }

  // What the sign-in window says of this browser when a session has run out: { unsent: how many messages wait here, isOrder: whether an order does },
  // { isStuck: true } when it couldn't delete what it keeps, or null.
  const [leftHere, setLeftHere] = useState(null);

  // Only the answer to the last question counts, and none that was asked before somebody signed in or out here.
  const question = useRef(0);
  const know = useCallback((who) => {
    question.current += 1;
    if (waits.current && who?.verusId !== waits.current.verusId) setShowAuthModal(false); // it isn't theirs any more
    setLeftHere(null);
    setUser(who);
    setUnsure(false);
    setLoading(false);
  }, [setShowAuthModal]);

  // Signing out forgets every key of a sale and the draft of an order too, but after the next draw: until then the page still works, and could keep one.
  const [signOuts, setSignOuts] = useState(0);
  useEffect(() => {
    if (!signOuts) return;
    forgetKeys();
    dropDraft();
  }, [signOuts]);

  const lastHere = useRef(null); // who was signed in last, in this tab
  /** False when this browser couldn't delete what it keeps of sealed hires. */
  const emptyHere = useCallback(async () => {
    stopHires(); // it holds what is about to go
    const hasForgotten = await forgetAll();
    setSignOuts((n) => n + 1);
    return hasForgotten;
  }, []);
  const forgetHere = useCallback(async () => {
    const hasForgotten = await emptyHere();
    setLeftHere(hasForgotten || !lastHere.current ? null : { isStuck: true });
    if (!hasForgotten && lastHere.current) setShowAuthModal(true);
  }, [emptyHere, setShowAuthModal]);
  /** The session has run out: the browser keeps no more than after signing out. Something that was never sent goes only when somebody says so. */
  const ranOut = useCallback(async () => {
    const mine = question.current;
    const { unsent, orders } = await waitsHere();
    const isOrder = orders > 0 || await isDraftInATab();
    if (question.current !== mine) return; // it was asked again, or somebody signed in
    if (unsent === 0 && !isOrder) { await forgetHere(); return; }
    setLeftHere({ unsent, isOrder });
    setShowAuthModal(true);
  }, [forgetHere, setShowAuthModal]);

  const askedAt = useRef(0);
  const checkSession = useCallback(() => {
    const mine = ++question.current;
    askedAt.current = Date.now();
    return readSession().then((said) => {
      if (question.current !== mine) return;
      const { data } = said;
      if (data?.authenticated) know({ verusId: data.verusId, identityName: data.identityName });
      else if (isNobody(said)) {
        know(null);
        ranOut();
      } else { // no network, or no answer from the server: that says nothing about the session, and it is asked again
        setUnsure(true);
        setLoading(false);
      }
    });
  }, [know, ranOut]);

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
      // One route may refuse while the session goes on. So nothing is deleted before the session itself was asked for.
      const mine = question.current;
      readSession().then((said) => { if (question.current === mine && isNobody(said)) ranOut(); });
    });
  }, [checkSession, know, ranOut, setShowAuthModal]);

  const here = useRef(null);
  useEffect(() => { here.current = user; }, [user]);
  useEffect(() => {
    setScan(async () => {
      const who = here.current ?? (await readSession()).data;
      if (!who?.verusId) return false;
      return new Promise((answer) => {
        waits.current = { verusId: who.verusId, answer };
        setOnly({ verusId: who.verusId, identityName: who.identityName });
        setSignInWhy(AWAY);
      });
    });
    return () => setScan(null);
  }, []);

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
    const KEEPALIVE_MS = 10 * 60 * 1000; // 10 minutes: far less than the 12 hours a sign-in lasts without any use
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') checkSession();
    }, KEEPALIVE_MS);
    return () => clearInterval(id);
  }, [user, checkSession]);

  // Somebody who only reads or writes for long asks nothing, and is there all the same.
  useEffect(() => {
    if (!user) return undefined;
    tellOfUse(readSession);
    return () => tellOfUse(null);
  }, [user]);

  // A sale's key is its buyer's alone, and what is kept of sealed hires too.
  useEffect(() => {
    if (!user) return;
    forgetKeys(user.verusId);
    if (lastHere.current && lastHere.current !== user.verusId) {
      stopHires();
      dropDraft();
    }
    lastHere.current = user.verusId;
    keepOnly(user.verusId);
  }, [user]);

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
  useEffect(sayDrafts, []);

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
          credentials: 'include', isQuiet: true,
        });
        // Only an operator who was away hears that. Their page opens the window.
        const admin = res.ok || (res.status === 403 && (await res.json()).error?.code === NOT_FRESH);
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

  /**
   * `hasForgotten` is false when this browser couldn't delete what it keeps of sealed hires. That goes first, for the server may not answer. `isOut` is false
   * without a clear answer: the session may go on then, so the page doesn't look signed out.
   */
  async function logout() {
    const hasForgotten = await emptyHere();
    const { data, error } = await readSoon(({ signal }) => fetch(`${API_BASE}/auth/logout`, { method: 'POST', credentials: 'include', signal }));
    const isOut = Boolean(data) || error.status === 401;
    if (isOut) {
      signedOut();
      saySignOut();
    }
    return { hasForgotten, isOut };
  }

  return (
    <AuthContext.Provider value={{ user, loading, sessionUnknown: isLost, askAgain, isAdmin, getChallenge, login, logout, refreshUser, leftHere, forgetHere, requireAuth, showAuthModal: signInWhy !== null, signInWhy, setShowAuthModal, only, signedInAgain }}>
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
