import type { Response } from 'express';
import { prisma } from './db';

/* Task files, standup images and issued HR letters are all kept, and together they may use this much. */

export const COMPANY_QUOTA_BYTES = 5 * 1024 * 1024 * 1024;

export async function companyBytes() {
  const [files, letters] = await Promise.all([
    prisma.companyFile.aggregate({ _sum: { size: true } }),
    prisma.hrIssuedPdf.aggregate({ _sum: { size: true } }),
  ]);
  return (files._sum.size ?? 0) + (letters._sum.size ?? 0);
}

/** False, with the answer already sent, when this many more bytes would not fit. */
export async function companyRoom(res: Response, adding: number) {
  if ((await companyBytes()) + adding <= COMPANY_QUOTA_BYTES) return true;
  res.status(413).json({ error: 'Company file space (5 GB) is full. Please tell the Founder.' });
  return false;
}
