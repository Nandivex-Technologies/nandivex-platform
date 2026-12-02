import { createHash } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { User } from '@prisma/client';
import { config, isProd } from './config';
import { prisma } from './db';
import { isManagerRole } from './roles';

export const COOKIE = 'nvx_session';
const SESSION_HOURS = 12;

declare module 'express-serve-static-core' {
  interface Request {
    user?: User;
  }
}

/** Changes whenever the password does, so every session signed before a password change stops working. */
const passwordVersion = (u: Pick<User, 'passwordHash'>) => createHash('sha256').update(u.passwordHash).digest('hex').slice(0, 16);

export function setSession(res: Response, user: Pick<User, 'id' | 'passwordHash'>) {
  const token = jwt.sign({ sub: user.id, pwv: passwordVersion(user) }, config.JWT_SECRET, { algorithm: 'HS256', expiresIn: `${SESSION_HOURS}h` });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: SESSION_HOURS * 3600 * 1000,
    path: '/',
  });
}

export const clearSession = (res: Response) => res.clearCookie(COOKIE, { path: '/' });

/** Friendly employee ID shown in the app, e.g. NVX-0001. */
export const formatEmployeeId = (u: Pick<User, 'employeeNo'>) => `NVX-${String(u.employeeNo).padStart(4, '0')}`;

/** Public shape of a user. Never includes the password hash. */
export const toDto = (u: User) => ({
  id: u.id,
  employeeId: formatEmployeeId(u),
  name: u.name,
  email: u.email,
  role: u.role,
  status: u.status === 'ACTIVE' ? 'active' : 'invited',
  mustChangePassword: u.mustChangePassword,
  createdAt: u.createdAt.toISOString(),
  lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
  lastActiveAt: (u.lastActiveAt ?? u.lastLoginAt)?.toISOString() ?? null,
  // Changes whenever the picture does; null when there is none.
  photoVersion: u.photoUpdatedAt ? u.photoUpdatedAt.getTime() : null,
});

const ACTIVE_WRITE_MS = 2 * 60 * 1000;

/** Loads the signed-in user from the cookie. The user is read from the database on every request,
 *  so removing an account signs that person out immediately. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (!token) return res.status(401).json({ error: 'Please sign in.' });
  try {
    const payload = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] }) as { sub: string; pwv?: string };
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    // A session signed before the last password change is no longer valid.
    if (!user || payload.pwv !== passwordVersion(user)) {
      clearSession(res);
      return res.status(401).json({ error: 'Please sign in.' });
    }
    req.user = user;
    // Remember when they were last here, but write at most once every 2 minutes.
    const now = Date.now();
    if (!user.lastActiveAt || now - user.lastActiveAt.getTime() > ACTIVE_WRITE_MS) {
      void prisma.user.updateMany({ where: { id: user.id }, data: { lastActiveAt: new Date(now) } }).catch(() => {});
    }
    return next();
  } catch {
    clearSession(res);
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
}

export function requireManager(req: Request, res: Response, next: NextFunction) {
  if (!req.user || !isManagerRole(req.user.role)) {
    return res.status(403).json({ error: 'You do not have access to this.' });
  }
  return next();
}
