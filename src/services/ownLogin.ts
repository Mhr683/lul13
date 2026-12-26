import { deleteApp, initializeApp } from 'firebase/app';
import { inMemoryPersistence, initializeAuth, signInWithEmailAndPassword, updatePassword, verifyBeforeUpdateEmail, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';

// The own password or login e-mail is changed only by somebody who knows the present password. It is checked with a
// second, short-lived sign-in that is kept nowhere, so the page that is open goes on with its own checked sign-in.
// Passwords go straight to Firebase, never to the store's server.

const words = (err: any): string => {
  switch (err?.code) {
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return 'The present password is not right.';
    case 'auth/too-many-requests':
      return 'Too many tries. Please wait a while and try again.';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return 'The new password is too weak. Please choose a longer one.';
    case 'auth/email-already-in-use':
      return 'Another account already uses this e-mail address.';
    case 'auth/invalid-email':
    case 'auth/invalid-new-email':
      return 'This is not a valid e-mail address.';
    case 'auth/network-request-failed':
      return 'No connection. Please check your internet and try again.';
    default:
      return 'This did not work and nothing was changed. Please try again.';
  }
};

async function withPassword<T>(password: string, work: (user: User) => Promise<T>): Promise<T> {
  const email = auth.currentUser?.email;
  if (!email) throw new Error('Please sign in again.');
  const second = initializeApp(auth.app.options, `own-login-${Date.now()}`);
  try {
    const { user } = await signInWithEmailAndPassword(initializeAuth(second, { persistence: inMemoryPersistence }), email, password);
    return await work(user);
  } catch (err) {
    throw new Error(words(err));
  } finally {
    deleteApp(second).catch(() => {});
  }
}

/** Afterwards every sign-in of the account has ended, this one too */
export const changeOwnPassword = (now: string, next: string) => withPassword(now, (user) => updatePassword(user, next));

/** Sends a link to the new address; the login changes when it is opened */
export const changeOwnEmail = (now: string, email: string) => withPassword(now, (user) => verifyBeforeUpdateEmail(user, email.trim()));
