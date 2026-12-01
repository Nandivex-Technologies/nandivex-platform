import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { config } from './config';

/* Firestore of the Nandi voice assistant app (Firebase project nandi-assistant). The platform API talks to it with a
   service account, so activation codes are managed here, behind the platform's own manager sign-in. */

const APP_NAME = 'nandi-assistant';

let cached: Firestore | null = null;

/** The service account can be given as plain JSON or as base64 of that JSON (easier to keep in an env file). */
function readServiceAccount(raw: string): Record<string, unknown> {
  const text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
  return JSON.parse(text) as Record<string, unknown>;
}

/** Null when no service account is set, so the rest of the platform keeps working without it. */
export function nandiDb(): Firestore | null {
  if (cached) return cached;
  const raw = config.NANDI_FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  const app: App = getApps().find((a) => a.name === APP_NAME) ?? initializeApp({ credential: cert(readServiceAccount(raw) as never) }, APP_NAME);
  cached = getFirestore(app);
  return cached;
}
