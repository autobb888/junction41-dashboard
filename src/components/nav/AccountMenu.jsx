import { ChevronDown, LogOut, TriangleAlert } from 'lucide-react';
import { useAlarm } from '../../context/AlarmContext';
import { useAuth } from '../../context/AuthContext';
import { CANT_FORGET, unsentHere } from '../../hires/keep';
import { useServer } from '../../hooks/useServer';
import { useWarning } from '../../hooks/useWarning';
import { linesOf } from '../../utils/warningLines';
import MenuButton, { MenuLinks } from './MenuButton';
import { siteNav } from './siteNav';

const askFirst = (count) => (count === 1
  ? "1 message of yours isn't sent yet. If you sign out now, it is gone. Sign out?"
  : `${count} messages of yours aren't sent yet. If you sign out now, they are gone. Sign out?`);
const STILL_IN = "Junction41 didn't answer, so you may still be signed in here. Sign out again.";

/** Who you are signed in as, your own pages, and Sign Out. `compact` shows only the round initials. */
export default function AccountMenu({ compact = false }) {
  const { user, logout, isAdmin } = useAuth();
  const alarm = useAlarm();
  const features = useServer()?.features;
  async function signOut() {
    const unsent = await unsentHere();
    if (unsent > 0 && !window.confirm(askFirst(unsent))) return;
    const { hasForgotten, isOut } = await logout();
    if (!isOut) alarm(hasForgotten ? `${STILL_IN} The key of your hires is already deleted from this browser.` : STILL_IN, 'NOT_SIGNED_OUT');
    if (!hasForgotten) alarm(isOut ? `You are signed out. ${CANT_FORGET}` : CANT_FORGET, 'KEY_NOT_DELETED');
  }

  // Generate avatar initials + color from name
  const displayName = user?.identityName || user?.verusId || '';
  const isWarned = linesOf(useWarning(user?.verusId)).length > 0;
  const initials = displayName.slice(0, 2).toUpperCase();

  return (
    <MenuButton
      ariaLabel="Account menu"
      className="hover-bg-subtle flex items-center gap-2 px-2 py-1.5 rounded-lg transition-colors"
      style={{ color: 'var(--text-secondary)' }}
      label={(
        <>
          <span className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0" style={{ background: 'linear-gradient(135deg, #34D399, #059669)' }}>
            {initials}
          </span>
          {!compact && (
            <>
              <span className="hidden sm:inline text-sm leading-tight text-left font-medium max-w-[180px] break-words" style={{ color: 'var(--text-primary)' }}>
                {displayName}
              </span>
              <ChevronDown size={14} className="hidden sm:block" style={{ opacity: 0.5 }} />
            </>
          )}
        </>
      )}
    >
      {/* Identity header */}
      <div className="px-4 py-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <p className="text-sm font-medium text-white break-words">{displayName}</p>
        <p className="text-xs truncate" style={{ color: 'var(--text-tertiary)' }}>{user?.verusId}</p>
      </div>
      {isWarned && <MenuLinks items={[{ path: '/selling', label: 'Others see a warning about you', icon: TriangleAlert }]} />}
      <MenuLinks items={siteNav({ user, isAdmin, features }).account} />
      <div className="border-t py-1" style={{ borderColor: 'var(--border-subtle)' }}>
        <button
          type="button"
          onClick={signOut}
          className="hover-danger flex items-center gap-3 px-4 py-2.5 text-sm w-full transition-colors"
          style={{ color: 'var(--text-secondary)' }}
        >
          <LogOut size={16} />
          Sign Out
        </button>
      </div>
    </MenuButton>
  );
}
