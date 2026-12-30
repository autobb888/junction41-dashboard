import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { isSoon, PRESSED_LONG_AGO, whatWaits } from '../utils/away';
import { later } from '../utils/later';
import { WindowPart } from './Part';
import { useToast } from './Toast';

const AuthModal = later(() => import('./AuthModal'));

/** The sign-in window, which any part of the site opens: requireAuth() of the context, or a call that Junction41 refused because they were away. */
export default function SignInWindow() {
  const { showAuthModal, setShowAuthModal, signInWhy, only, signedInAgain, refreshUser } = useAuth();
  const addToast = useToast();
  const [wasOpened, setOpened] = useState(false); // it is loaded when it is first opened, and stays from then on
  if (showAuthModal && !wasOpened) setOpened(true);
  if (!showAuthModal && !wasOpened) return null;
  const close = () => setShowAuthModal(false);
  return (
    <WindowPart shown={showAuthModal} onClose={close}>
      <AuthModal
        isOpen={showAuthModal}
        why={signInWhy}
        only={only}
        onClose={close}
        onSuccess={(scannedAt) => {
          // Said here too: not every page says why a call was refused.
          if (whatWaits().some((one) => !isSoon(one, scannedAt))) addToast(PRESSED_LONG_AGO.message, 'info');
          signedInAgain(scannedAt);
          close();
          refreshUser();
        }}
      />
    </WindowPart>
  );
}
