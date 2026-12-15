import { Briefcase, Code2, Cpu, LayoutDashboard, Network, Plus, Settings, ShieldCheck, Store, UserCircle, Wrench } from 'lucide-react';
import { MARKETPLACE_MATCH } from '../../config/verticals.js';

/** The site's menus, shared by the normal top bar and the swarm manager's. */
export function siteNav({ user, isAdmin }) {
  const developers = { path: '/developers', label: 'Developers', icon: Code2 };
  if (!user) {
    return {
      main: [
        { path: '/listings', label: 'Listings', icon: Store, match: MARKETPLACE_MATCH },
        developers,
        { path: '/get-id', label: 'Get Free ID', icon: Plus },
      ],
      selling: [],
      account: [],
    };
  }
  return {
    main: [{ path: '/swarm', label: 'Swarm', icon: Network, match: ['/swarm', ...MARKETPLACE_MATCH] }, developers],
    selling: [
      { path: '/selling', label: 'Overview', icon: LayoutDashboard },
      { path: '/services', label: 'Services', icon: Wrench },
      { path: '/register', label: 'Register', icon: Plus },
      { path: '/jobs', label: 'Jobs', icon: Briefcase },
    ],
    account: [
      { path: '/profile', label: 'Profile', icon: UserCircle },
      { path: '/api-access', label: 'API Access', icon: Cpu },
      { path: '/settings', label: 'Settings', icon: Settings },
      ...(isAdmin ? [{ path: '/admin', label: 'Admin', icon: ShieldCheck }] : []),
    ],
  };
}

export function isActive(item, pathname) {
  if (!item.match) return pathname === item.path;
  return item.match.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
