import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  // 32-byte key as 64 hex characters. Encrypts PAN and bank account numbers. Generate with: openssl rand -hex 32
  DATA_ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, 'DATA_ENCRYPTION_KEY must be 64 hex characters'),
  // Where the web app lives. Used for CORS and for the sign-in link inside emails.
  WEB_URL: z.string().url().default('http://localhost:5180'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_SECURE: z.enum(['true', 'false']).default('false'),
  MAIL_FROM: z.string().default('NandiVex <support@nandivex.com>'),
  // Web Push (phone / desktop alerts). Generate once with: npx web-push generate-vapid-keys. Without them push is simply off.
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:support@nandivex.com'),
  // Storage files. With S3_BUCKET they go to that private bucket (credentials come from the server's AWS role);
  // without it they go to STORAGE_DIR on disk, which is for local development only.
  S3_BUCKET: z.string().optional(),
  AWS_REGION: z.string().default('ap-south-1'),
  STORAGE_DIR: z.string().default('./storage-data'),
  // Service account JSON (or base64 of it) of the Firebase project nandi-assistant. Lets managers manage Nandi app
  // activation codes. Without it the Nandi codes page says the app is not connected.
  NANDI_FIREBASE_SERVICE_ACCOUNT: z.string().optional(),
  // Selling the Nandi app on nandivex.com (one-time Razorpay payments; price and days are set on the platform).
  // Without the key pair the Buy button says it is not open yet.
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  // Where buyers download the app. Sent in the code email.
  NANDI_DOWNLOAD_URL: z.string().url().default('https://nandivex.com/nandi'),
  // Optional first admin, created only while there are no users yet.
  SEED_ADMIN_NAME: z.string().optional(),
  SEED_ADMIN_EMAIL: z.string().email().optional(),
  SEED_ADMIN_PASSWORD: z.string().optional(),
});

export const config = schema.parse(process.env);
export const isProd = config.NODE_ENV === 'production';
