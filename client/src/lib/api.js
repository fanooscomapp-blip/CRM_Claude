import { errorText } from './i18n.js';

const TOKEN_KEY = 'crm_token';
export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* private mode */ } };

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
