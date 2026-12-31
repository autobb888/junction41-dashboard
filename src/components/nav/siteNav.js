import { Briefcase, Code2, Cpu, FileText, LayoutDashboard, Link2, Network, Package, Plus, Server, Settings, ShieldCheck, Store, UserCircle, Wrench } from 'lucide-react';
import { MARKETPLACE_MATCH } from '../../config/verticals.js';
import { sellsPacks } from '../../utils/sellsPacks.js';

/** What an account can say about itself, each once Junction41 has it: its links, its page, and its word about SovGuard. */
const OF_AN_ACCOUNT = ['brands.v1', 'account-page.v1', 'account-sovguard.v1'];

/** What /my-brand is called. A Junction41 from before there were pages has only the accounts there that belong together. `features`: undefined while nobody knows them. */
export const accountTitle = (features) => (!features || features.includes('account-page.v1') || features.includes('account-sovguard.v1') ? 'Your page' : 'Your accounts');

/** The site's menus, shared by the normal top bar and the swam manager's. `features`: what this Junction41 can do (useServer). `ownsHosted`: useOwnsHosted's. */
export function siteNav({ user, isAdmin, features, ownsHosted }) {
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
    main: [{ path: '/swam', label: 'SWAM', icon: Network, match: ['/swam', ...MARKETPLACE_MATCH] }, developers],
    selling: [
      { path: '/selling', label: 'Overview', icon: LayoutDashboard },
      { path: '/services', label: 'Services', icon: Wrench },
      { path: '/register', label: 'Register', icon: Plus },
      { path: '/jobs', label: 'Jobs', icon: Briefcase },
      ...(sellsPacks(features) ? [{ path: '/packs', label: 'Packs', icon: Package }] : []),
      ...(ownsHosted ? [{ path: '/hosted', label: 'Run for you', icon: Server }] : []),
    ],
    account: [
      { path: '/profile', label: 'Profile', icon: UserCircle },
      ...(OF_AN_ACCOUNT.some((one) => features?.includes(one)) ? [{ path: '/my-brand', label: accountTitle(features), icon: Link2 }] : []),
      { path: '/contracts', label: 'Contracts', icon: FileText, match: ['/contracts'] },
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
