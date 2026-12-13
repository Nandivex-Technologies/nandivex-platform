import { api, apiUpload, apiBlob } from './api.js';

export async function listAnnouncements() {
  const { announcements } = await api('/announcements');
  return announcements;
}
export const postAnnouncement = (values) => api('/announcements', { method: 'POST', body: values });
export const markAnnouncementsRead = (ids) => api('/announcements/read', { method: 'POST', body: { ids } });
export const deleteAnnouncement = (id) => api(`/announcements/${id}`, { method: 'DELETE' });

export async function listActivity() {
  const { activity } = await api('/activity');
  return activity;
}

/** Task counts per person. days = 0 means all time. */
export async function getTaskReport(days) {
  const { people } = await api(`/reports/tasks?days=${days}`);
  return people;
}

/** Returns { areas, issues }. */
export const listIssues = () => api('/issues');
export const createIssue = (values) => api('/issues', { method: 'POST', body: values });
export async function getIssue(id) {
  const { issue } = await api(`/issues/${id}`);
  return issue;
}
export async function sendIssueFix(id, note) {
  const { issue } = await api(`/issues/${id}/fix`, { method: 'POST', body: { note } });
  return issue;
}
export const withdrawIssueFix = (id) => issueCall(`/issues/${id}/withdraw`, { method: 'POST' });
export async function reviewIssue(id, decision, note) {
  const { issue } = await api(`/issues/${id}/review`, { method: 'POST', body: { decision, note } });
  return issue;
}

// Issue areas (managers). Each call returns the whole list.
const areas = (path, options) => api(path, options).then((r) => r.areas);
export const listIssueAreas = () => areas('/issues/areas');
export const addIssueArea = (name) => areas('/issues/areas', { method: 'POST', body: { name } });
export const renameIssueArea = (id, name) => areas(`/issues/areas/${id}`, { method: 'PATCH', body: { name } });
export const setAreaHandlers = (id, userIds) => areas(`/issues/areas/${id}/handlers`, { method: 'PUT', body: { userIds } });
export const removeIssueArea = (id) => areas(`/issues/areas/${id}`, { method: 'DELETE' });

export async function addIssueImage(id, file) {
  const { issue } = await apiUpload(`/issues/${id}/images?name=${encodeURIComponent(file.name)}`, file);
  return issue;
}
export async function removeIssueImage(id, imageId) {
  const { issue } = await api(`/issues/${id}/images/${imageId}`, { method: 'DELETE' });
  return issue;
}

const issueCall = (path, options) => api(path, options).then((r) => r.issue);
export const editIssue = (id, values) => issueCall(`/issues/${id}`, { method: 'PUT', body: values });
export const setIssuePriority = (id, priority) => issueCall(`/issues/${id}/priority`, { method: 'PUT', body: { priority } });
export const addIssueComment = (id, body) => issueCall(`/issues/${id}/comments`, { method: 'POST', body: { body } });
export const searchAll = (q) => api(`/search?q=${encodeURIComponent(q)}`).then((r) => r.results);

// Daily standup
export const getStandups = (date) => api(`/standups${date ? `?date=${date}` : ''}`);
export const saveStandup = (values) => api('/standups/today', { method: 'PUT', body: values });
export const addStandupImage = (file) => apiUpload(`/standups/today/images?name=${encodeURIComponent(file.name)}`, file);
export const removeStandupImage = (id) => api(`/standups/today/images/${id}`, { method: 'DELETE' });

// Meetings
export const listMeetings = (past) => api(`/meetings${past ? '?past=1' : ''}`).then((r) => r.meetings);
export const getMeeting = (id) => api(`/meetings/${id}`).then((r) => r.meeting);
export const meetingRoomStatus = () => api('/meetings/room-status').then((r) => r.enabled);
export const joinMeeting = (id) => api(`/meetings/${id}/join`, { method: 'POST' });
export const endMeeting = (id) => api(`/meetings/${id}/end`, { method: 'POST' });
export const muteInMeeting = (id, identity) => api(`/meetings/${id}/mute`, { method: 'POST', body: { identity } });
export const removeFromMeeting = (id, identity) => api(`/meetings/${id}/remove`, { method: 'POST', body: { identity } });
export const meetingRecording = (id, recordingId) => apiBlob(`/meetings/${id}/recordings/${recordingId}`);
export const listMeetingPeople = () => api('/meetings/people').then((r) => r.people);
export const saveMeeting = (id, values) => api(id ? `/meetings/${id}` : '/meetings', { method: id ? 'PUT' : 'POST', body: values });
export const setMeetingControls = (id, patch) => api(`/meetings/${id}/controls`, { method: 'POST', body: patch }).then((r) => r.controls);
export const setMeetingSound = (id, patch) => api(`/meetings/${id}/sound`, { method: 'POST', body: patch }).then((r) => r.controls);
export const inviteToMeeting = (id, userIds) => api(`/meetings/${id}/invite`, { method: 'POST', body: { userIds } }).then((r) => r.added);
export const saveMeetingChat = (id, text) => api(`/meetings/${id}/chat`, { method: 'POST', body: { text } });
export const getMeetingChat = (id) => api(`/meetings/${id}/chat`).then((r) => r.messages);
export const saveMeetingBoard = (id, page, items) => api(`/meetings/${id}/board/${page}`, { method: 'PUT', body: { items } });
export const getMeetingBoard = (id) => api(`/meetings/${id}/board`).then((r) => r.pages);
export const getMeetingPolls = (id) => api(`/meetings/${id}/polls`);
export const startMeetingPoll = (id, question, options) => api(`/meetings/${id}/polls`, { method: 'POST', body: { question, options } });
export const voteMeetingPoll = (id, pollId, option) => api(`/meetings/${id}/polls/${pollId}/vote`, { method: 'POST', body: { option } });
export const closeMeetingPoll = (id, pollId) => api(`/meetings/${id}/polls/${pollId}/close`, { method: 'POST' });
export const cancelMeeting = (id) => api(`/meetings/${id}`, { method: 'DELETE' });
export const approveMeeting = (id) => api(`/meetings/${id}/approve`, { method: 'POST' });
export const rejectMeeting = (id, note) => api(`/meetings/${id}/reject`, { method: 'POST', body: { note } });

