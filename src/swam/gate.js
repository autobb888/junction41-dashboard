// What a visitor gets at a browse address (the kinds, a listing) or a swam address (spec 2026-12-15 §9.4).
//   public       the site's normal page            spinner   not known yet
//   browse-full  Browse filling the page            shell     the swam manager
//   signin       sign in first
// `sessionUnknown`: nobody can say who is signed in, so nobody is asked to sign in. The page says that (SwamSignedOut).
export function swamView({ authLoading, user, sessionUnknown = false, status, hasProjects, savedTabs, path }) {
  const swam = path === '/swam' || path.startsWith('/swam/');
  if (authLoading) return swam || savedTabs ? 'spinner' : 'public';
  if (!user) return swam && !sessionUnknown ? 'signin' : 'public';
  if (hasProjects) return 'shell';
  if (status === 'idle' || status === 'loading') return 'spinner';
  // No hires yet: a swam address still opens the swam manager, empty.
  if (swam) return 'shell';
  return status === 'error' ? 'public' : 'browse-full';
}
