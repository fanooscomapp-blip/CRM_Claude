import { errorText } from './i18n.js';

const TOKEN_KEY = 'crm_token';
// The session lives in this browser window only (gone when the browser closes) unless the person ticked
// "remember me", in which case it is kept on the device.
export const getToken = () => { try { return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = (t, remember = false) => {
  try {
    sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY);
    if (t) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t);
  } catch { /* private mode */ }
};

export async function api(path, { method = 'GET', body } = {}) {
  const token = getToken();
  const res = await fetch('/api' + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && token && !path.startsWith('/auth/log')) {
    setToken(null);
    window.location.reload();
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(errorText(data?.error)), { status: res.status }); // status lets callers tell "expired" from other failures
  return data;
}

// Authenticated file download (the token lives in a header, so a plain link cannot be used).
export async function download(path, filename) {
  const res = await fetch('/api' + path, { headers: { authorization: `Bearer ${getToken()}` } });
  if (!res.ok) throw new Error(errorText(''));
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

// Fetches a protected file (e.g. a WhatsApp attachment) and returns a temporary object URL for it.
export async function blobUrl(path) {
  const res = await fetch('/api' + path, { headers: { authorization: `Bearer ${getToken()}` } });
  if (!res.ok) throw new Error(errorText(''));
  return URL.createObjectURL(await res.blob());
}

// Sends one file as the request body itself (documents can be bigger than what JSON requests allow).
export async function upload(path, file) {
  const res = await fetch('/api' + path, { method: 'POST', headers: { 'content-type': 'application/octet-stream', authorization: `Bearer ${getToken()}` }, body: file });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(errorText(data?.error)), { status: res.status });
  return data;
}
