import { randomUUID } from 'node:crypto';
import { getBlob, putBlob } from './blobStore';

/* Attachments that belong to a record: standup and issue images, task files, profile pictures, issued HR PDFs.
   The bytes live in the private bucket under app-data/, which the Storage screen never lists. The record keeps only
   the key, and the record's own route still decides who may read it. Rows written before this keep their bytes in
   the database until scripts/move-files-to-s3 has copied them. */

export const APP_DATA_PREFIX = 'app-data/';

/** Saves the bytes and returns what the record should hold. The database copy is left empty. */
export async function storeFile(area: string, bytes: Uint8Array, contentType: string) {
  const storageKey = `${APP_DATA_PREFIX}${area}/${randomUUID()}`;
  await putBlob(storageKey, Buffer.from(bytes), contentType);
  return { storageKey, data: null };
}

/** The bytes of a record, wherever they are. Null when there are none. */
export async function readStoredFile(storageKey: string | null, data: Uint8Array | null) {
  if (storageKey) return getBlob(storageKey);
  return data ? Buffer.from(data) : null;
}
