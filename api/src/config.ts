import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  // 32-byte key as 64 hex characters. Encrypts PAN and bank account numbers. Generate with: openssl rand -hex 32
  DATA_ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, 'DATA_ENCRYPTION_KEY must be 64 hex characters'),
  // Where the web app lives. Used for CORS and for the sign-in link inside emails. Several origins can be listed,
  // separated by commas (during a domain move); the first one is used in email links.
  WEB_URL: z
    .string()
    .min(1)
    .default('http://localhost:5180')
    .refine((v) => v.split(',').every((u) => URL.canParse(u.trim())), 'WEB_URL must be one or more URLs separated by commas'),
  // Sites allowed to call the public website endpoints (contact, Nandi purchase) from a browser.
  PUBLIC_ORIGINS: z
    .string()
    .default('https://nandivex.com,https://www.nandivex.com')
    .refine((v) => v.split(',').every((u) => URL.canParse(u.trim())), 'PUBLIC_ORIGINS must be one or more URLs separated by commas'),
  // smtp: SMTP_* below (Resend or any SMTP server). ses: Amazon SES through the server's AWS role (no password needed).
  MAIL_TRANSPORT: z.enum(['smtp', 'ses']).default('smtp'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_SECURE: z.enum(['true', 'false']).default('false'),
  // Sign-in and password-reset emails.
  MAIL_FROM: z.string().default('NandiVex <accounts@nandivex.com>'),
  // Receipts and access codes for the Nandi app.
  MAIL_FROM_BILLING: z.string().default('Nandi <billing@nandivex.com>'),
  // Offer letters and other HR documents.
  MAIL_FROM_DOCUMENTS: z.string().default('NandiVex <support@nandivex.com>'),
  // Where replies go.
  MAIL_REPLY_TO: z.string().default('support@nandivex.com'),
  // Web Push (phone / desktop alerts). Generate once with: npx web-push generate-vapid-keys. Without them push is simply off.
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:support@nandivex.com'),
  // Storage files. With S3_BUCKET they go to that private bucket (credentials come from the server's AWS role);
  // without it they go to STORAGE_DIR on disk, which is for local development only.
  S3_BUCKET: z.string().optional(),
  NANDIRANK_FILES_BUCKET: z.string().default('parakh-production-files-143920986615'),
  AWS_REGION: z.string().default('ap-south-1'),
  STORAGE_DIR: z.string().default('./storage-data'),
  // Service account JSON (or base64 of it) of the Firebase project nandi-assistant. Lets managers manage Nandi app
  // activation codes. Without it the Nandi codes page says the app is not connected.
  NANDI_FIREBASE_SERVICE_ACCOUNT: z.string().optional(),
  // The same for the Vasuki app (Firebase project vasuki-nandivex).
  VASUKI_FIREBASE_SERVICE_ACCOUNT: z.string().optional(),
  // Selling the apps on nandivex.com (one-time Razorpay payments; price, offer and days are set on the platform).
  // Without the key pair the Buy button says it is not open yet.
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  // Where buyers download the app. Sent in the code email.
  NANDI_DOWNLOAD_URL: z.string().url().default('https://nandivex.com/nandi'),
  VASUKI_DOWNLOAD_URL: z.string().url().default('https://nandivex.com/vasuki'),
  // Where Vasuki releases are published (latest.json and apk/). Until it is set, Vasuki cannot be bought or tried.
  VASUKI_UPDATES_URL: z.preprocess((v) => v || undefined, z.string().url().optional()),
  // Video meetings inside the platform (our own LiveKit server). Without all three, a meeting needs a joining link.
  // LIVEKIT_URL is the address the browser connects to (ws:// or wss://).
  LIVEKIT_URL: z.preprocess((v) => v || undefined, z.string().url().optional()),
  LIVEKIT_API_KEY: z.string().optional(),
  LIVEKIT_API_SECRET: z.string().optional(),
  // Where this API reaches LiveKit, when that differs from the browser's address.
  LIVEKIT_API_URL: z.preprocess((v) => v || undefined, z.string().url().optional()),
  // Folder shared with the LiveKit recorder. Without it meetings are not recorded.
  RECORDINGS_DIR: z.string().optional(),
  // NandiRank's totals on the Control center. The key is the same as NandiRank's PORTAL_SUMMARY_KEY; without it that
  // section says it is not connected.
  NANDIRANK_SUMMARY_URL: z.string().url().default('https://rank.nandivex.com/api/portal/summary'),
  NANDIRANK_SUMMARY_KEY: z.preprocess((v) => v || undefined, z.string().min(32).optional()),
  // Records NandiRank payouts and refunds. The same as NandiRank's PORTAL_ACTIONS_KEY.
  NANDIRANK_ACTIONS_KEY: z.preprocess((v) => v || undefined, z.string().min(32).optional()),
  // CPU, memory and disk of the two Supabase projects on the Control center, each as "projectref:sb_secret_...".
  // Without it that database shows no such readings.
  SUPABASE_METRICS_PORTAL: z.preprocess((v) => v || undefined, z.string().regex(/^[a-z0-9]+:sb_secret_\S+$/).optional()),
  SUPABASE_METRICS_NANDIRANK: z.preprocess((v) => v || undefined, z.string().regex(/^[a-z0-9]+:sb_secret_\S+$/).optional()),
  // Optional first admin, created only while there are no users yet.
  SEED_ADMIN_NAME: z.string().optional(),
  SEED_ADMIN_EMAIL: z.string().email().optional(),
  SEED_ADMIN_PASSWORD: z.string().optional(),
});

export const config = schema.parse(process.env);
/** Every origin that may use the web app (CORS and CSRF check). */
export const webOrigins = config.WEB_URL.split(',').map((u) => new URL(u.trim()).origin);
/** Origins of the marketing website. In development the web app's own origins are allowed too. */
export const publicOrigins = [...new Set([...config.PUBLIC_ORIGINS.split(',').map((u) => new URL(u.trim()).origin), ...(config.NODE_ENV === 'production' ? [] : webOrigins)])];
/** The main web address, used in links inside emails. */
export const primaryWebUrl = config.WEB_URL.split(',')[0].trim().replace(/\/$/, '');
export const isProd = config.NODE_ENV === 'production';
