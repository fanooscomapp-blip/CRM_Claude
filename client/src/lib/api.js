const TOKEN_KEY = 'crm_token';
export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* private mode */ } };

const MESSAGES = {
  'Invalid email or password': 'البريد أو كلمة المرور غير صحيحة',
  'Email already registered': 'هذا البريد مسجّل من قبل',
  'Invalid input': 'تأكد من البيانات المدخلة (كلمة المرور 8 أحرف على الأقل)',
  Forbidden: 'ليس لديك صلاحية لهذا الإجراء',
  'Move the leads out of this stage first': 'انقل العملاء من هذه المرحلة أولاً',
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
  if (!res.ok) throw new Error(MESSAGES[data?.error] || data?.error || 'حدث خطأ، حاول مرة أخرى');
  return data;
}
