import { api, apiBlob, apiUpload, API_BASE, ApiError } from './api.js';

export const listTemplates = async () => (await api('/documents/templates')).templates;
export const listDocuments = async () => (await api('/documents')).documents;
export const listMyDocuments = async () => (await api('/documents/mine')).documents;

/** Creates a draft, or changes one when id is given. Returns the saved document. */
export async function saveDocument(id, body) {
  const { document } = await api(id ? `/documents/${id}` : '/documents', { method: id ? 'PUT' : 'POST', body });
  return document;
}

export const sendDocument = async (id) => (await api(`/documents/${id}/send`, { method: 'POST' })).document;
export const withdrawDocument = async (id) => (await api(`/documents/${id}/withdraw`, { method: 'POST' })).document;
export const deleteDocument = (id) => api(`/documents/${id}`, { method: 'DELETE' });
/** A PDF from the API as a Blob, for showing inside the app. */
async function pdfBlob(path, init) {
  const res = await fetch(`${API_BASE}${path}`, { credentials: 'include', ...init })
    .catch(() => { throw new ApiError('Cannot reach the server. Check your connection and try again.', 0); });
  if (!res.ok) throw new ApiError((await res.json().catch(() => ({}))).error || 'Could not open the PDF.', res.status);
  return res.blob();
}

/** The PDF of what is in the editor. Nothing is saved. */
export const previewDocument = (body) => pdfBlob('/documents/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
export const documentPdf = (id) => pdfBlob(`/documents/${id}/pdf`);
export const linkPdf = (token) => pdfBlob(`/document-links/${encodeURIComponent(token)}/pdf`);

/** { people, roles }: registered people, and the roles a new joiner can be given. */
export const listPeople = () => api('/documents/people');
export const listJoiners = async () => (await api('/documents/joiners')).joiners;
/** Accept or decline from inside the portal. Returns { removed }: true when declining closed a new joiner's account. */
export const answerMine = (id, body) => api(`/documents/${id}/respond`, { method: 'POST', body });

/* The emailed link: no sign-in needed. */
export const openDocumentLink = async (token) => (await api(`/document-links/${encodeURIComponent(token)}`)).document;
export const answerDocument = async (token, body) => (await api(`/document-links/${encodeURIComponent(token)}/respond`, { method: 'POST', body })).document;

/** The terms and conditions new letters start from: { terms, custom, builtIn }. */
export const getTerms = () => api('/documents/terms');
export const saveTerms = (terms) => api('/documents/terms', { method: 'PUT', body: { terms } });
export const resetTerms = () => api('/documents/terms', { method: 'DELETE' });
export const listRoleResponsibilities = async () => (await api('/documents/role-responsibilities')).roles;
export const saveRoleResponsibilities = (role, responsibilities) => api('/documents/role-responsibilities', { method: 'PUT', body: { role, responsibilities } });
export const responsibilityRoleKey = (role) => role.trim().replace(/\s+/g, ' ').toLowerCase();
export const getSignature = () => apiBlob('/documents/signature', { cache: 'no-store' });
export const uploadSignature = (file) => apiUpload('/documents/signature', file);
