import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  databaseId?: string;
}

const env = import.meta.env || {};

const buildTimeConfig: FirebaseClientConfig = {
  apiKey: String(env.VITE_FIREBASE_API_KEY || '').trim(),
  authDomain: String(env.VITE_FIREBASE_AUTH_DOMAIN || '').trim(),
  projectId: String(env.VITE_FIREBASE_PROJECT_ID || '').trim(),
  storageBucket: String(env.VITE_FIREBASE_STORAGE_BUCKET || '').trim(),
  messagingSenderId: String(env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim(),
  appId: String(env.VITE_FIREBASE_APP_ID || '').trim(),
  databaseId: String(env.VITE_FIREBASE_DATABASE_ID || '(default)').trim(),
};

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;
let firestoreDb: Firestore | null = null;
let runtimeInitPromise: Promise<boolean> | null = null;

function isConfigValid(cfg: Partial<FirebaseClientConfig> | null): cfg is FirebaseClientConfig {
  return Boolean(cfg && cfg.apiKey && cfg.projectId && cfg.appId);
}

function initializeFirebaseWithConfig(cfg: FirebaseClientConfig): boolean {
  if (firebaseApp && firebaseAuth && firestoreDb) {
    return true;
  }
  if (!isConfigValid(cfg)) {
    return false;
  }
  try {
    firebaseApp = initializeApp({
      apiKey: cfg.apiKey,
      authDomain: cfg.authDomain,
      projectId: cfg.projectId,
      storageBucket: cfg.storageBucket,
      messagingSenderId: cfg.messagingSenderId,
      appId: cfg.appId,
    });
    firebaseAuth = getAuth(firebaseApp);
    const dbId = (cfg.databaseId || '(default)').trim();
    firestoreDb =
      dbId && dbId !== '(default)'
        ? getFirestore(firebaseApp, dbId)
        : getFirestore(firebaseApp);
    return true;
  } catch {
    return false;
  }
}

// Immediately initialize when build-time VITE_FIREBASE_* env vars exist (local dev)
export const isFirebaseConfigured = initializeFirebaseWithConfig(buildTimeConfig);

export function isFirebaseReady(): boolean {
  return Boolean(firebaseAuth && firestoreDb);
}

/**
 * Fetches public Firebase Web Config from /api/firebase-config when not baked at build time
 * (Cloud Run deployments keep .env excluded from Docker).
 */
export async function initFirebaseRuntime(): Promise<boolean> {
  if (isFirebaseReady()) {
    return true;
  }
  if (runtimeInitPromise) {
    return runtimeInitPromise;
  }
  runtimeInitPromise = (async () => {
    try {
      const res = await fetch('/api/firebase-config', { cache: 'no-store' });
      if (!res.ok) return false;
      const data = (await res.json()) as {
        enabled?: boolean;
        config?: FirebaseClientConfig | null;
      };
      if (!data.enabled || !data.config) {
        return false;
      }
      return initializeFirebaseWithConfig(data.config);
    } catch {
      return false;
    }
  })();

  const result = await runtimeInitPromise;
  if (!result) {
    runtimeInitPromise = null;
  }
  return result;
}

export function getFirestoreInstance(): Firestore | null {
  return firestoreDb;
}

export function subscribeAuthUser(
  callback: (user: User | null) => void
): () => void {
  if (!firebaseAuth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(firebaseAuth, callback);
}

export async function signInWithGooglePopup(): Promise<User | null> {
  if (!firebaseAuth) {
    throw new Error('Firebase Authentication is not configured yet.');
  }
  const provider = new GoogleAuthProvider();
  const cred = await signInWithPopup(firebaseAuth, provider);
  return cred.user;
}

export async function signOutFirebaseUser(): Promise<void> {
  if (!firebaseAuth) return;
  await firebaseSignOut(firebaseAuth);
}
