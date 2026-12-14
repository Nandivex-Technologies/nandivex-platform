import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DeleteObjectCommand, DeleteObjectsCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { config } from './config';

/* Where the bytes of Storage files live. In production that is a private S3 bucket (S3_BUCKET); the app is the only
   way in, so every download goes through the access rules. Without S3_BUCKET, files go to a folder on disk
   (STORAGE_DIR), which is only meant for running on your own machine. The database keeps just the key. */

const s3 = config.S3_BUCKET ? new S3Client({ region: config.AWS_REGION }) : null;
const bucket = config.S3_BUCKET;
const dir = path.resolve(config.STORAGE_DIR);

export const newKey = () => `storage/${randomUUID()}`;

const diskPath = (key: string) => {
  const full = path.resolve(dir, key);
  if (!full.startsWith(dir + path.sep)) throw new Error('Bad storage key.');
  return full;
};

export async function putBlob(key: string, data: Buffer, contentType: string) {
  if (s3) {
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: data, ContentType: contentType, ServerSideEncryption: 'AES256' }));
    return;
  }
  const file = diskPath(key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, data);
}

export async function getBlob(key: string): Promise<Buffer | null> {
  try {
    if (s3) {
      const out = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      return out.Body ? Buffer.from(await out.Body.transformToByteArray()) : null;
    }
    return await readFile(diskPath(key));
  } catch (err) {
    const e = err as { name?: string; code?: string };
    if (e.name === 'NoSuchKey' || e.code === 'ENOENT') return null;
    throw err;
  }
}

/** Removes files. A missing key is not an error. */
export async function deleteBlobs(keys: string[]) {
  if (keys.length === 0) return;
  if (s3) {
    for (let i = 0; i < keys.length; i += 1000) {
      const batch = keys.slice(i, i + 1000);
      if (batch.length === 1) await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: batch[0] }));
      else await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true } }));
    }
    return;
  }
  await Promise.all(keys.map((k) => rm(diskPath(k), { force: true })));
}

/** Every stored file whose key starts with this folder-like prefix (ending in "/"). */
export async function listBlobs(prefix: string): Promise<{ key: string; modifiedAt: Date }[]> {
  const found: { key: string; modifiedAt: Date }[] = [];
  if (s3) {
    let token: string | undefined;
    do {
      const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }));
      for (const o of page.Contents ?? []) if (o.Key && o.LastModified) found.push({ key: o.Key, modifiedAt: o.LastModified });
      token = page.NextContinuationToken;
    } while (token);
    return found;
  }
  const names = await readdir(diskPath(prefix), { recursive: true }).catch(() => [] as string[]);
  for (const name of names) {
    const key = prefix + String(name).split(path.sep).join('/');
    const info = await stat(diskPath(key));
    if (info.isFile()) found.push({ key, modifiedAt: info.mtime });
  }
  return found;
}
