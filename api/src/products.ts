import { config } from './config';

/* The Android apps NandiVex sells with activation codes. Each has its own Firebase project for the codes and phones,
   and shares the same purchase, trial and manager screens on this platform. */

export type ProductKey = 'nandi' | 'vasuki';

export interface Product {
  key: ProductKey;
  name: 'Nandi' | 'Vasuki';
  /** The word in front of a shown code: NANDI-XXXX-XXXX-XXXX. */
  prefix: 'NANDI' | 'VASUKI';
  /** This product's row in NandiSettings. */
  settingsId: number;
  /** What the settings row starts with, before a manager changes it. */
  defaults: { pricePaise: number; offerPricePaise?: number; offerEndsAt?: Date };
  firebaseProject: string;
  /** How long the free trial lasts, counted from when its code is made. */
  trialDays: number;
  serviceAccountVar: 'NANDI_FIREBASE_SERVICE_ACCOUNT' | 'VASUKI_FIREBASE_SERVICE_ACCOUNT';
  /** The download page sent in the code email. */
  downloadPage: string;
  /** Where releases are published. Undefined while there is nothing to download, which keeps buying and trials closed. */
  updatesUrl: string | undefined;
  /** The S3 bucket behind updatesUrl, for apps whose builds are tested before release from the portal. */
  updatesBucket?: string;
}

export const nandi: Product = {
  key: 'nandi',
  name: 'Nandi',
  prefix: 'NANDI',
  settingsId: 1,
  defaults: { pricePaise: 19900 },
  firebaseProject: 'nandi-assistant',
  trialDays: 7,
  serviceAccountVar: 'NANDI_FIREBASE_SERVICE_ACCOUNT',
  downloadPage: config.NANDI_DOWNLOAD_URL,
  updatesUrl: 'https://updates.nandivex.com',
  updatesBucket: 'nandi-updates-143920986615',
};

export const vasuki: Product = {
  key: 'vasuki',
  name: 'Vasuki',
  prefix: 'VASUKI',
  settingsId: 2,
  defaults: { pricePaise: 39900, offerPricePaise: 19900, offerEndsAt: new Date('2026-12-31T23:59:59+05:30') },
  firebaseProject: 'vasuki-nandivex',
  trialDays: 1,
  serviceAccountVar: 'VASUKI_FIREBASE_SERVICE_ACCOUNT',
  downloadPage: config.VASUKI_DOWNLOAD_URL,
  updatesUrl: config.VASUKI_UPDATES_URL,
};

export const products: Record<ProductKey, Product> = { nandi, vasuki };

/** The product of a stored order. Orders made before there was a second product are Nandi's. */
export const productOf = (key: string): Product => (key === 'vasuki' ? vasuki : nandi);
