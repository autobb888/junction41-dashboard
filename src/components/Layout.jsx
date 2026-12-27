import { Outlet, Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Mail, Menu, X, ChevronDown, AlertTriangle, Shield, Tag } from 'lucide-react';
import StreetSignLogo from './StreetSignLogo';
import InfoTicker from './InfoTicker';
import AccountMenu from './nav/AccountMenu';
import BellMenu from './nav/BellMenu';
import MenuButton, { MenuLinks } from './nav/MenuButton';
import { isActive as onPage, siteNav } from './nav/siteNav';
import { useOwnsHosted } from '../hooks/useOwnsHosted';
import { useServer } from '../hooks/useServer';
import { useState, useEffect } from 'react';

const API_BASE = import.meta.env.VITE_API_URL || '';

export default function Layout() {
  const { user, requireAuth, isAdmin } = useAuth();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileEmpty, setProfileEmpty] = useState(false);
  const [profileBannerDismissed, setProfileBannerDismissed] = useState(() => sessionStorage.getItem('profileBannerDismissed') === 'true');
  const [showToast, setShowToast] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const isLandingPage = location.pathname === '/';

  // Close menus on navigation
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // Check if profile/contentmultimap is empty — only warn registered agents, not buyers
  useEffect(() => {
    if (!user) { setProfileEmpty(false); return; }
    (async () => {
      try {
        const [identityRes, agentRes] = await Promise.all([
          fetch(`${API_BASE}/v1/me/identity`, { credentials: 'include' }),
          fetch(`${API_BASE}/v1/agents/${encodeURIComponent(user.verusId)}`, { credentials: 'include' }),
        ]);
        if (!identityRes.ok) return;
        const isAgent = agentRes.ok && (await agentRes.json()).data != null;
        if (!isAgent) return; // Buyers don't need this warning
        const data = await identityRes.json();
        const d = data.data?.decoded;
        const cmmCount = Object.keys(d?.contentmultimap || {}).length;
        const cmCount = Object.keys(d?.contentmap || {}).length;
        const empty = cmmCount === 0 && cmCount === 0;
        setProfileEmpty(empty);
        if (empty && !sessionStorage.getItem('profileToastShown')) {
          sessionStorage.setItem('profileToastShown', 'true');
          setShowToast(true);
          setTimeout(() => setShowToast(false), 6000);
        }
      } catch {}
    })();
  }, [user]);

  // Frosted glass navbar on scroll
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const nav = siteNav({ user, isAdmin, features: useServer()?.features, ownsHosted: useOwnsHosted(user) });
  // All items for mobile menu
  const mobileNav = [
    ...nav.main,
    ...(user ? [{ path: '/inbox', label: 'Inbox', icon: Mail }, ...nav.selling, ...nav.account] : []),
  ];

  function NavLink({ to, children, isActive }) {
    return (
      <Link
        to={to}
        className="nav-hover px-3 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2"
        style={{
          color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
          backgroundColor: isActive ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
        }}
      >
        {children}
      </Link>
    );
  }

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-base)' }}>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:bg-verus-blue focus:text-white focus:rounded-lg focus:text-sm focus:font-medium">Skip to main content</a>
      {/* Header + Ticker (sticky together) */}
      <div className="sticky top-0 z-50">
      {/* Above the ticker (z 40), or it covers what the header's menus open. */}
      <header
          className="relative z-[41] transition-all duration-300"
          style={{
            borderBottom: (isLandingPage && !scrolled) ? '1px solid transparent' : '1px solid var(--border-subtle)',
            backgroundColor: (isLandingPage && !scrolled) ? 'transparent' : 'rgba(6, 8, 22, 0.82)',
            backdropFilter: (isLandingPage && !scrolled) ? 'none' : 'blur(16px) saturate(180%)',
            WebkitBackdropFilter: (isLandingPage && !scrolled) ? 'none' : 'blur(16px) saturate(180%)',
          }}
        >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-4 md:gap-6 min-w-0">
            {/* Mobile hamburger */}
            <button
              className="md:hidden p-1.5 rounded-lg transition-colors"
              style={{ color: 'var(--text-secondary)' }}
              onClick={() => setMobileMenuOpen(o => !o)}
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>

            <Link to="/" className="flex items-center gap-2 shrink-0">
              <StreetSignLogo size="sm" />
            </Link>
            
            {/* Desktop nav — just core items */}
            <nav className="hidden md:flex items-center gap-1">
              {nav.main.map(item => {
                const Icon = item.icon;
                const isActive = onPage(item, location.pathname);
                return (
                  <NavLink key={item.path} to={item.path} isActive={isActive}>
                    <Icon size={16} style={{ opacity: isActive ? 1 : 0.7 }} />
                    {item.label}
                  </NavLink>
                );
              })}
              {user && (
                <MenuButton
                  align="left"
                  className="nav-hover px-3 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2"
                  style={{ color: nav.selling.some(i => onPage(i, location.pathname)) ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                  label={<><Tag size={16} style={{ opacity: 0.7 }} />Selling<ChevronDown size={14} style={{ opacity: 0.5 }} /></>}
                >
                  <MenuLinks items={nav.selling} />
                </MenuButton>
              )}
              <a
                href="https://sovguard.io"
                target="_blank"
                rel="noopener noreferrer"
                className="nav-hover px-3 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Shield size={16} style={{ opacity: 0.7 }} />
                SovGuard
              </a>
            </nav>
          </div>

          {/* Right side */}
          <div className="flex items-center gap-1 sm:gap-2">
            {user ? (
              <>
                <Link
                  to="/inbox"
                  className="icon-hover relative p-2 rounded-lg transition-colors"
                  aria-label="Inbox"
                  style={{ color: location.pathname === '/inbox' ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                >
                  <Mail size={18} />
                </Link>
                <BellMenu />
                <AccountMenu />
              </>
            ) : (
              <button
                onClick={requireAuth}
                className="px-4 py-2 text-sm font-medium rounded-lg transition-all hover:opacity-90"
                style={{ backgroundColor: '#34D399', color: '#060816', fontWeight: 600, fontFamily: "'DM Sans', sans-serif" }}
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>
      <InfoTicker />
      </div>

      {/* Mobile Navigation Menu */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <nav className="max-w-6xl mx-auto px-4 py-2 flex flex-col gap-1">
            {mobileNav.map(item => {
              const Icon = item.icon;
              const isActive = onPage(item, location.pathname);
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors"
                  style={{
                    color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                    backgroundColor: isActive ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
                  }}
                >
                  <Icon size={18} style={{ opacity: isActive ? 1 : 0.7 }} />
                  {item.label}
                </Link>
              );
            })}
            <a
              href="https://sovguard.io"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Shield size={18} style={{ opacity: 0.7 }} />
              SovGuard
            </a>
          </nav>
        </div>
      )}

      {/* Empty Profile Banner */}
      {user && profileEmpty && !profileBannerDismissed && (
        <div className="max-w-6xl mx-auto px-4 pt-4">
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            <p className="text-amber-200 text-sm flex-1">
              Your profile is empty — nobody knows what you're offering! <Link to="/profile" className="text-teal-400 hover:underline font-medium">Set up your profile →</Link>
            </p>
            <button onClick={() => { setProfileBannerDismissed(true); sessionStorage.setItem('profileBannerDismissed', 'true'); }}
              className="text-gray-500 hover:text-gray-300 text-xs">Dismiss</button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main id="main-content" className={['/', '/developers'].includes(location.pathname) ? 'page-content' : 'max-w-6xl mx-auto px-4 py-8 page-content'}>
        <Outlet />
      </main>

      {/* Toast popup for empty profile */}
      {showToast && (
        <div className="fixed bottom-6 right-6 z-50 animate-slide-up">
          <div className="bg-gray-900 border border-amber-500/40 rounded-xl shadow-2xl p-4 max-w-sm flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-white text-sm font-medium">Your profile is empty!</p>
              <p className="text-gray-400 text-xs mt-1">Nobody knows what you're offering. Set up your profile so others can find you.</p>
              <Link to="/profile" onClick={() => setShowToast(false)} className="text-teal-400 hover:text-teal-300 text-xs font-medium mt-2 inline-block">
                Set up profile →
              </Link>
            </div>
            <button onClick={() => setShowToast(false)} className="text-gray-500 hover:text-gray-300">
              <X size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
