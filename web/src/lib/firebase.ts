"use client";

import { FirebaseApp, getApp, getApps, initializeApp } from "firebase/app";
import {
  Auth,
  GoogleAuthProvider,
  User,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
} from "firebase/auth";
import { Database, getDatabase } from "firebase/database";
import {
  clearNativeSession,
  isTauri,
  loadNativeSession,
  saveNativeSession,
} from "./platform";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "vyuha-fd566.firebaseapp.com",
  databaseURL:
    process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ??
    "https://vyuha-fd566-default-rtdb.firebaseio.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "vyuha-fd566",
  storageBucket:
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? "vyuha-fd566.firebasestorage.app",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID ?? "",
};

export const firebasePublicConfig = {
  apiKey: firebaseConfig.apiKey,
  authDomain: firebaseConfig.authDomain,
  appId: firebaseConfig.appId,
  projectId: firebaseConfig.projectId,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.apiKey !== "your_api_key_here" &&
    firebaseConfig.appId &&
    firebaseConfig.appId !== "your_app_id_here" &&
    firebaseConfig.databaseURL
);

export const FIREBASE_AUTH_STORAGE_KEY = `firebase:authUser:${firebaseConfig.apiKey}:[DEFAULT]`;
export const CACHED_PROFILE_STORAGE_KEY = "vyuha_cached_profile_v1";

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Database | null = null;
let cachedGoogle: GoogleAuthProvider | null = null;
let hydratedOnce = false;
let hydratePromise: Promise<void> | null = null;

/**
 * Restores persisted Firebase Auth + cached profile entries from Tauri's native
 * `app_data_dir()/auth-session.json` into `localStorage` BEFORE `initializeAuth`
 * runs, so signed-in sessions survive WebView evictions, restarts, and app updates.
 */
export function hydrateNativeAuthStorage(): Promise<void> {
  if (typeof window === "undefined" || !isTauri() || !isFirebaseConfigured) {
    return Promise.resolve();
  }
  if (hydratedOnce) return Promise.resolve();
  if (!hydratePromise) {
    hydratePromise = (async () => {
      try {
        const entries = await loadNativeSession();
        for (const { key, value } of entries) {
          if (
            value &&
            (key.startsWith("firebase:authUser:") || key === CACHED_PROFILE_STORAGE_KEY)
          ) {
            if (!window.localStorage.getItem(key)) {
              window.localStorage.setItem(key, value);
            }
          }
        }
        // Fallback: if disk has a firebase:authUser record under a slightly different key,
        // ensure our active FIREBASE_AUTH_STORAGE_KEY also receives it when missing.
        if (!window.localStorage.getItem(FIREBASE_AUTH_STORAGE_KEY)) {
          const authEntry = entries.find(
            (e) => e.value && e.key.startsWith("firebase:authUser:")
          );
          if (authEntry) {
            window.localStorage.setItem(FIREBASE_AUTH_STORAGE_KEY, authEntry.value);
          }
        }
      } catch {
        // Non-fatal: continue with whatever WebView storage already holds.
      } finally {
        hydratedOnce = true;
      }
    })();
  }
  return hydratePromise;
}

/**
 * Mirrors the active Firebase Auth user directly via `user.toJSON()` (zero race with
 * async localStorage writes) plus any `firebase:authUser:*` keys to Tauri's native
 * disk store (`app_data_dir()/auth-session.json`) so login stays durable forever.
 */
export async function mirrorAuthToNative(user?: User | null): Promise<void> {
  if (typeof window === "undefined" || !isTauri() || !isFirebaseConfigured) return;
  const writes: Array<Promise<void>> = [];
  try {
    if (user) {
      const json = JSON.stringify(user.toJSON());
      window.localStorage.setItem(FIREBASE_AUTH_STORAGE_KEY, json);
      writes.push(saveNativeSession(FIREBASE_AUTH_STORAGE_KEY, json));
    } else {
      const raw = window.localStorage.getItem(FIREBASE_AUTH_STORAGE_KEY);
      if (raw) {
        writes.push(saveNativeSession(FIREBASE_AUTH_STORAGE_KEY, raw));
      }
    }
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith("firebase:authUser:") && k !== FIREBASE_AUTH_STORAGE_KEY) {
        const v = window.localStorage.getItem(k);
        if (v) writes.push(saveNativeSession(k, v));
      }
    }
    await Promise.all(writes);
  } catch (err) {
    console.warn("[vyuha-auth] mirrorAuthToNative error:", err);
  }
}

export async function clearNativeAuth(): Promise<void> {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(FIREBASE_AUTH_STORAGE_KEY);
      window.localStorage.removeItem(CACHED_PROFILE_STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
  await clearNativeSession();
}

export function getFirebaseClient(): {
  app: FirebaseApp;
  auth: Auth;
  db: Database;
  googleProvider: GoogleAuthProvider;
} | null {
  if (typeof window === "undefined" || !isFirebaseConfigured) return null;
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    try {
      cachedAuth = initializeAuth(cachedApp, {
        // Use browserLocalPersistence inside Tauri so localStorage mirrors reliably to
        // native app_data_dir()/auth-session.json; prefer IndexedDB + localStorage on web.
        persistence: isTauri()
          ? [browserLocalPersistence]
          : [indexedDBLocalPersistence, browserLocalPersistence],
        popupRedirectResolver: browserPopupRedirectResolver,
      });
    } catch {
      // Already initialized (e.g., Next.js HMR).
      cachedAuth = getAuth(cachedApp);
    }
    cachedDb = getDatabase(cachedApp, firebaseConfig.databaseURL);
    cachedGoogle = new GoogleAuthProvider();
    cachedGoogle.setCustomParameters({ prompt: "select_account" });
  }
  return {
    app: cachedApp,
    auth: cachedAuth!,
    db: cachedDb!,
    googleProvider: cachedGoogle!,
  };
}
