import type { Request } from 'express';

/**
 * The body of a raw upload (express.raw). Returns a non-empty Buffer, or null when the request did not carry one.
 * Anything that is not a byte buffer (for example a string or array from a mis-typed request) is rejected here, so
 * callers never run `.length` or indexing on a value of unknown type.
 */
export function rawBody(req: Request): Buffer | null {
  const value: unknown = req.body;
  if (!(value instanceof Uint8Array) || value.byteLength === 0) return null;
  return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
}
