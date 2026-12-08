/* Roles are not a fixed list. They come from the API: an admin picks one that was used before or types a
   new name when adding someone, and it is saved for next time. Only the names below carry extra rights,
   and the API enforces them too. */
const key = (role) => String(role || '').trim().toLowerCase();

/** May add, reset and remove employees. */
export const isManagerRole = (role) => ['founder', 'co-founder', 'admin'].includes(key(role));

/** The Founder is the Super Admin. */
export const isSuperAdminRole = (role) => key(role) === 'founder';

/** Tasks are never given to the Super Admin or to an Admin. */
export const canHaveTasks = (role) => !isSuperAdminRole(role) && key(role) !== 'admin';

/** Highlighted in the employee list. */
export const isLeadership = (role) => ['founder', 'co-founder'].includes(key(role));
/** What the screen shows for a role. The Founder is saved as "Founder" and shown as "Super Admin". */
export const roleLabel = (role) => (isSuperAdminRole(role) ? 'Super Admin' : role);
