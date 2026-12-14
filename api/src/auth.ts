import { createHash } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { User } from '@prisma/client';
import { config, isProd } from './config';
import { prisma } from './db';
import { isManagerRole, isSuperAdmin } from './roles';

export const COOKIE = 'nvx_session';
const SESSION_HOURS = 12;
// "Keep me signed in on this device": a persistent cookie that lasts this long.
const REMEMBER_DAYS = 30;

declare module 'express-serve-static-core' {
  interface Request {
    user?: User;
    /** True when the current session was created with "Keep me signed in". */
    remembered?: boolean;
  }
}

/** Changes whenever the password does, so every session signed before a password change stops working. */
const passwordVersion = (u: Pick<User, 'passwordHash'>) => createHash('sha256').update(u.passwordHash).digest('hex').slice(0, 16);

export function setSession(res: Response, user: Pick<User, 'id' | 'passwordHash' | 'sessionVersion'>, remember = false) {
  const hours = remember ? REMEMBER_DAYS * 24 : SESSION_HOURS;
  const token = jwt.sign({ sub: user.id, pwv: passwordVersion(user), sv: user.sessionVersion, ...(remember ? { rem: 1 } : {}) }, config.JWT_SECRET, { algorithm: 'HS256', expiresIn: `${hours}h` });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: hours * 3600 * 1000,
    path: '/',
  });
}

export const clearSession = (res: Response) => res.clearCookie(COOKIE, { path: '/' });

/** Friendly employee ID shown in the app, e.g. NVX-0001. */
export const formatEmployeeId = (u: Pick<User, 'employeeNo'>) => `NVX-${String(u.employeeNo).padStart(4, '0')}`;

export const accessStatus = (u: User) => {
  if (u.deactivatedAt) return 'deactivated';
  if (u.inviteRequired) return u.inviteExpiresAt && u.inviteExpiresAt > new Date() ? 'invited' : 'invite-needed';
  if (u.offerPending) return 'offer-pending';
  return u.status === 'ACTIVE' ? 'active' : 'invited';
};

/** Public shape of a user. Never includes the password hash. */
export const toDto = (u: User) => ({
  id: u.id,
  employeeId: formatEmployeeId(u),
  name: u.name,
  email: u.email,
  role: u.role,
  status: accessStatus(u),
  mustChangePassword: u.mustChangePassword,
  // Whether this person may give tasks: managers always, anyone else when a manager allowed it.
  canAssignTasks: isManagerRole(u.role) || u.canAssignTasks,
  isHr: u.isHr,
  // Looking only: managers always, anyone else when a manager allowed it.
  canViewControlCenter: isManagerRole(u.role) || u.canViewControlCenter,
  offerPending: u.offerPending,
  createdAt: u.createdAt.toISOString(),
  lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
  lastActiveAt: (u.lastActiveAt ?? u.lastLoginAt)?.toISOString() ?? null,
  // Changes whenever the picture does; null when there is none.
  photoVersion: u.photoUpdatedAt ? u.photoUpdatedAt.getTime() : null,
});

const ACTIVE_WRITE_MS = 2 * 60 * 1000;

/** Loads the signed-in user from the cookie. The user is read from the database on every request,
 *  so deactivating an account signs that person out immediately. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (!token) return res.status(401).json({ error: 'Please sign in.' });
  try {
    const payload = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] }) as { sub: string; pwv?: string; rem?: number; sv?: number };
    req.remembered = payload.rem === 1;
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    // A session signed before the last password change is no longer valid.
    if (!user || user.deactivatedAt || user.inviteRequired || (payload.sv ?? 0) !== user.sessionVersion || payload.pwv !== passwordVersion(user)) {
      clearSession(res);
      return res.status(401).json({ error: 'Please sign in.' });
    }
    req.user = user;
    // A new joiner who has not accepted the offer reaches only their account and their own letters.
    if (user.offerPending && !['/auth', '/documents'].includes(req.baseUrl)) {
      return res.status(403).json({ error: 'Accept your offer letter to use the portal.' });
    }
    // Remember when they were last here, but write at most once every 2 minutes.
    const now = Date.now();
    if (!user.lastActiveAt || now - user.lastActiveAt.getTime() > ACTIVE_WRITE_MS) {
      void prisma.user.updateMany({ where: { id: user.id }, data: { lastActiveAt: new Date(now) } }).catch(() => {});
    }
    return next();
  } catch (err) {
    // Only a bad or expired token ends the session. A database that is briefly away (a deploy) must not.
    if (!(err instanceof jwt.JsonWebTokenError)) throw err;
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

/** Letters are handled by managers and by whoever a manager gave HR work to. */
export function requireHr(req: Request, res: Response, next: NextFunction) {
  if (!req.user || req.user.offerPending || !(isManagerRole(req.user.role) || req.user.isHr)) {
    return res.status(403).json({ error: 'You do not have access to this.' });
  }
  return next();
}

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user || !isSuperAdmin(req.user.role)) return res.status(403).json({ error: 'Only the Super Admin can do this.' });
  return next();
}
