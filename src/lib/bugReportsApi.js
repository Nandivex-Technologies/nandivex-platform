import { api } from './api.js';

/** Bug reports sent from inside the apps, newest first. */
export async function getBugReports() {
  const { reports } = await api('/bug-reports');
  return reports;
}

/** status: 'new', 'in_progress' or 'resolved'. Returns the saved report. */
export async function setBugStatus(id, status) {
  const { report } = await api(`/bug-reports/${id}`, { method: 'PATCH', body: { status } });
  return report;
}

export function deleteBugReport(id) {
  return api(`/bug-reports/${id}`, { method: 'DELETE' });
}

/** Makes a team issue from a report; returns the report with its issue. */
export async function createIssueFromReport(id) {
  const { report } = await api(`/bug-reports/${id}/issue`, { method: 'POST' });
  return report;
}
