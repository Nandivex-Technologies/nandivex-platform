import { api } from './api.js';

export async function listEmployees() {
  const { employees } = await api('/employees');
  return employees;
}

/** Creates the account; the API emails the login details. Returns { employee, emailSent }. */
export function createEmployee({ name, email, role, password }) {
  return api('/employees', { method: 'POST', body: { name, email, role, password } });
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
export async function setHr(id, allowed) {
  const { employee } = await api(`/employees/${id}/hr`, { method: 'PUT', body: { allowed } });
  return employee;
}

export function removeEmployee(id) {
  return api(`/employees/${id}`, { method: 'DELETE' });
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
