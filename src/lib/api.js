/* Tiny fetch wrapper for the NandiVex API. Sends the session cookie and turns failures into Errors
   with a readable message. In dev, /api is proxied to the API container (see vite.config.js). */
const BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
/** For links the browser opens itself, such as a PDF. */
export const API_BASE = BASE;

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0);
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || 'Something went wrong. Please try again.', res.status);
  return data;
}

/** Downloads a file (the profile picture) as a Blob. Returns null when there is none. */
export async function apiBlob(path, { cache } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { credentials: 'include', cache });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0);
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new ApiError('Could not load the picture.', res.status);
  return res.blob();
}

/** Sends a file as the raw request body (profile picture, storage). onProgress, when given, gets 0 to 1 while it uploads. */
export async function apiUpload(path, blob, onProgress) {
  if (onProgress) return xhrUpload(path, blob, onProgress);
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': blob.type }, body: blob });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || 'Could not upload the picture.', res.status);
  return data;
}

function xhrUpload(path, blob, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', `${BASE}${path}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', blob.type);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onerror = () => reject(new ApiError('Cannot reach the server. Check your connection and try again.', 0));
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* no body */ }
      if (xhr.status >= 200 && xhr.status < 300) { onProgress(1); resolve(data); } else reject(new ApiError(data.error || 'Could not upload the file.', xhr.status));
    };
    xhr.send(blob);
  });
}
