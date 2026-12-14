import { api } from './api.js';

export const accessLabel = {
  active: 'Active',
  invited: 'Invited',
  'invite-needed': 'Invite needed',
  'offer-pending': 'Offer pending',
  deactivated: 'Deactivated',
};

export async function listEmployees() {
  const { employees } = await api('/employees');
  return employees;
}

export function createEmployee(details) {
  return api('/employees', { method: 'POST', body: details });
}

/** Sets a new temporary password and emails it. Returns { emailSent, password }: the password is shown once to the admin. */
export function resetPassword(id) {
  return api(`/employees/${id}/reset-password`, { method: 'POST' });
}

/** A manager allows or stops someone giving tasks to others. */
export async function setTaskAssign(id, allowed) {
  const { employee } = await api(`/employees/${id}/task-assign`, { method: 'PUT', body: { allowed } });
  return employee;
}

/** A manager gives someone HR work (letters), or takes it away. */
export async function setControlCenter(id, allowed) {
  const { employee } = await api(`/employees/${id}/control-center`, { method: 'PUT', body: { allowed } });
  return employee;
}

export async function setHr(id, allowed) {
  const { employee } = await api(`/employees/${id}/hr`, { method: 'PUT', body: { allowed } });
  return employee;
}

export function setEmployeeAccess(id, active) {
  return api(`/employees/${id}/access`, { method: 'PUT', body: { active } });
}

export function resendEmployeeInvite(id) {
  return api(`/employees/${id}/invite`, { method: 'POST' });
}

export function updateEmployment(id, details) {
  return api(`/employees/${id}/employment`, { method: 'PUT', body: details });
}

/** One person's sign-in history, newest first: [{ id, success, ip, userAgent, at }]. */
export async function listLogins(id) {
  const { logins } = await api(`/employees/${id}/logins`);
  return logins;
}

/** Every role used so far, for the role dropdown. */
export async function listRoles() {
  const { roles } = await api('/roles');
  return roles;
}

/** Everything an employee has saved in their profile. The PAN and account number come back masked. */
export async function getEmployeeProfile(id) {
  const { profile } = await api(`/employees/${id}/profile`);
  return profile;
}

/** The full PAN or bank account number. Each call is recorded on the server. field: 'pan' | 'bankAccount' */
export async function revealSecret(id, field) {
  const { value } = await api(`/employees/${id}/profile/reveal`, { method: 'POST', body: { field } });
  return value;
}

/** Changes a person's name, email and role. Returns the updated employee. */
export async function updateEmployee(id, { name, email, role }) {
  const { employee } = await api(`/employees/${id}`, { method: 'PATCH', body: { name, email, role } });
  return employee;
}
