import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import { getAuth, initializeAuth, inMemoryPersistence, type Auth } from 'firebase/auth';
import { getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import { app as sharedApp, analytics, firebaseConfig } from '../../firebase';

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.authDomain
);

const primaryApp: FirebaseApp = sharedApp;
const authInstance: Auth = getAuth(primaryApp);

function createFirestore(app: FirebaseApp): Firestore {
  try {
    return initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
      ignoreUndefinedProperties: true,
    });
  } catch {
    return getFirestore(app);
  }
}

const dbInstance: Firestore = createFirestore(primaryApp);
const storageInstance: FirebaseStorage | null = firebaseConfig.storageBucket
  ? getStorage(primaryApp)
  : null;

export {
  primaryApp as firebaseApp,
  authInstance as auth,
  dbInstance as db,
  storageInstance as storage,
  analytics,
};

/**
 * Creates a temporary secondary Firebase Auth instance so a Super Admin can
 * provision new employee logins without signing out of their own session.
 */
export async function withSecondaryAuth<T>(fn: (secondaryAuth: Auth) => Promise<T>): Promise<T> {
  const appName = `employee-provision-${Date.now()}`;
  const secondaryApp = initializeApp(firebaseConfig, appName);
  const secondaryAuth =
    typeof window !== 'undefined'
      ? initializeAuth(secondaryApp, { persistence: inMemoryPersistence })
      : getAuth(secondaryApp);
  try {
    return await fn(secondaryAuth);
  } finally {
    await deleteApp(secondaryApp).catch(() => {});
  }
}
