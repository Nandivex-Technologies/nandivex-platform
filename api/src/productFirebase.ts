import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { config } from './config';
import type { Product } from './products';

/* Firestore of each app sold with activation codes (see products.ts). The platform API talks to it with a service
   account, so codes are managed here, behind the platform's own manager sign-in. The account may belong to another
   project (Vasuki reuses Nandi's) as long as it has Cloud Datastore User on the product's project. */

const cached = new Map<string, Firestore>();

/** The service account can be given as plain JSON or as base64 of that JSON (easier to keep in an env file). */
function readServiceAccount(raw: string): Record<string, unknown> {
  const text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
  return JSON.parse(text) as Record<string, unknown>;
}

/** Null when no service account is set, so the rest of the platform keeps working without it. */
export function productDb(product: Product): Firestore | null {
  const ready = cached.get(product.key);
  if (ready) return ready;
  const raw = config[product.serviceAccountVar];
  if (!raw) return null;
  const name = product.firebaseProject;
  const app: App = getApps().find((a) => a.name === name) ?? initializeApp({ credential: cert(readServiceAccount(raw) as never), projectId: product.firebaseProject }, name);
  const firestore = getFirestore(app);
  cached.set(product.key, firestore);
  return firestore;
}
