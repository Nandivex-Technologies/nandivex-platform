import { z } from 'zod';

/* Roles are free text, created by admins as they add people (see the Role table).
   Only these names carry extra rights. Keep in step with src/data/roles.js in the web app. */
const MANAGER_KEYS = ['founder', 'co-founder', 'admin'];

export const roleKey = (role: string) => role.trim().toLowerCase();

/** Roles that may add, reset and remove employees. */
export const isManagerRole = (role: string) => MANAGER_KEYS.includes(roleKey(role));

/** The Founder is the Super Admin. Only they manage manager accounts, remove people and see payments,
 *  activation codes and the activity log. */
export const isSuperAdmin = (role: string) => roleKey(role) === 'founder';

/** The Company files list is for the Founder and the Co-Founder only. */
export const seesCompanyFiles = (role: string) => ['founder', 'co-founder'].includes(roleKey(role));

/** Who may restart the app server from the Control center. Only the Founder can give anyone these roles. */
export const canRestartServer = (role: string) => ['founder', 'co-founder'].includes(roleKey(role));

/** HR as a job title, e.g. "HR" or "HR Manager". HR work can also be given to anyone (User.isHr). */
export const isHrRole = (role: string) => /\b(hr|human resources)\b/i.test(role);

/** Letters for admin and HR people are written and sent by the Founder alone. */
export const founderWrites = (p: { role: string; isHr?: boolean }) => isManagerRole(p.role) || isHrRole(p.role) || Boolean(p.isHr);

/** The letters that must be ready before a person with this role can be added. The Founder needs none. */
export const lettersFor = (role: string): string[] => (isSuperAdmin(role) ? [] : ['offer', 'appointment']);

/** Tasks are never given to the Super Admin. */
export const canHaveTasks = (role: string) => !isSuperAdmin(role);

/** Built-in roles. They are always in the role list, whether or not anyone has them yet. */
export const SYSTEM_ROLES = ['Founder', 'Co-Founder', 'Admin'];

/** The same names, used for the "at least one admin must remain" check. */
export const MANAGER_ROLE_NAMES = SYSTEM_ROLES;

/** Gives a typed role its proper spelling when it is a built-in one ("founder" becomes "Founder"). */
export const canonicalRole = (role: string) => SYSTEM_ROLES.find((r) => roleKey(r) === roleKey(role)) ?? role;

/** A role name as typed by an admin: trimmed, single spaces, 2 to 40 characters of letters, digits and & / . - + ( ). */
export const roleNameSchema = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(2, 'Role name must be at least 2 characters.')
      .max(40, 'Role name is too long.')
      .regex(/^[\p{L}\p{N} &/.+()-]+$/u, 'Role name has characters that are not allowed.'),
  );

/** Who approves meetings before they are published, and needs no approval for their own: the Super Admin, Co-Founders and Admins. Keep in step with src/data/roles.js. */
export const isMeetingApprover = (role: string) => isManagerRole(role);
