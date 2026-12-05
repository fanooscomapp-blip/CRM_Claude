// Signing in at Meta through a full-page trip and back, for WhatsApp Embedded Signup and for connecting Pages.
// Meta ties the one-time code to the exact return address, so the address is ours and known
// (a code from Meta's JavaScript popup is tied to an address the page cannot see, and the exchange is refused).
const KEY = 'meta_signin_state';
const PATHS = { whatsapp: '/connect/whatsapp', meta: '/connect/meta' };
export const signupRedirectUri = (kind = 'whatsapp') => window.location.origin + PATHS[kind];

export function startSignup({ app_id: appId, config_id: configId, graph_version: version }, kind = 'whatsapp') {
  const state = crypto.randomUUID();
  sessionStorage.setItem(KEY, state);
  const qs = new URLSearchParams({ client_id: appId, redirect_uri: signupRedirectUri(kind), config_id: configId, response_type: 'code', override_default_response_type: 'true', state });
  if (kind === 'whatsapp') qs.set('extras', JSON.stringify({ setup: {}, featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' }));
  window.location.assign(`https://www.facebook.com/${version ? `${version}/` : ''}dialog/oauth?${qs}`);
}

// WhatsApp sign-in runs in a small window instead: while it is open, Meta tells the page that opened it which
// account and number were chosen (Meta no longer reports them inside the token, so this is the only reliable source).
// The window comes back to our own address with the code and hands it over through localStorage.
// Resolves to { code, redirect_uri, waba_id?, phone_number_id?, business_id?, coexistence? } or { error }.
// If the browser refuses to open a window, falls back to the full-page trip (returns null; the page navigates away).
const POPUP_KEY = 'meta_signin_popup';
const ID = /^\d{5,25}$/; // what Meta's ids look like; anything else is ignored rather than sent on
export function startWhatsAppSignup({ app_id: appId, config_id: configId, graph_version: version }) {
  const state = `p.${crypto.randomUUID()}`;
  const qs = new URLSearchParams({ client_id: appId, redirect_uri: signupRedirectUri('whatsapp'), config_id: configId, response_type: 'code', override_default_response_type: 'true', state, display: 'popup' });
  qs.set('extras', JSON.stringify({ setup: {}, featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' }));
  const url = `https://www.facebook.com/${version ? `${version}/` : ''}dialog/oauth?${qs}`;
  try { localStorage.removeItem(POPUP_KEY); } catch { /* private mode */ }
  const w = Math.min(680, window.screen.width); const h = Math.min(820, window.screen.height);
  const win = window.open(url, 'meta_signin', `width=${w},height=${h},left=${Math.max(0, (window.screen.width - w) / 2)},top=${Math.max(0, (window.screen.height - h) / 2)}`);
  if (!win) { startSignup({ app_id: appId, config_id: configId, graph_version: version }, 'whatsapp'); return null; }

  return new Promise((resolve) => {
    const session = {};
    let done = false; let closedAt = 0;
    const finish = (result) => { if (done) return; done = true; window.removeEventListener('message', onMessage); window.removeEventListener('storage', onStorage); clearInterval(timer); try { localStorage.removeItem(POPUP_KEY); } catch { /* ignore */ } resolve(result); };
    const take = (raw) => {
      let r; try { r = JSON.parse(raw); } catch { return; }
      if (!r || r.state !== state) return;
      finish(r.error ? { error: r.error } : { code: r.code, redirect_uri: signupRedirectUri('whatsapp'), ...session });
    };
    // Meta's window reports progress to the page that opened it.
    function onMessage(e) {
      if (!/(^|\.)facebook\.com$/.test(new URL(e.origin).hostname)) return;
      let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
      if (d?.type !== 'WA_EMBEDDED_SIGNUP') return;
      if (ID.test(String(d.data?.waba_id ?? ''))) session.waba_id = String(d.data.waba_id);
      if (ID.test(String(d.data?.phone_number_id ?? ''))) session.phone_number_id = String(d.data.phone_number_id);
      if (ID.test(String(d.data?.business_id ?? ''))) session.business_id = String(d.data.business_id);
      if (d.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING') session.coexistence = true;
      if (d.event === 'CANCEL' && d.data?.error_message) session.meta_error = String(d.data.error_message).slice(0, 300);
    }
    function onStorage(e) { if (e.key === POPUP_KEY && e.newValue) take(e.newValue); }
    window.addEventListener('message', onMessage);
    window.addEventListener('storage', onStorage);
    // Closed without coming back = cancelled (after a moment, in case the handover is still on its way).
    const timer = setInterval(() => {
      let raw = null; try { raw = localStorage.getItem(POPUP_KEY); } catch { /* ignore */ }
      if (raw) return take(raw);
      let closed = false; try { closed = win.closed; } catch { /* cross-origin while at Meta */ }
      if (!closed) { closedAt = 0; return undefined; }
      if (!closedAt) closedAt = Date.now();
      if (Date.now() - closedAt > 1500) finish({ error: session.meta_error || 'cancelled' });
      return undefined;
    }, 400);
  });
}

// Read once when the app loads: what Meta sent back, if this page load is the return trip.
const readReturn = () => {
  const here = window.location.pathname.replace(/\/$/, '');
  const kind = Object.keys(PATHS).find((k) => PATHS[k] === here);
  if (!kind) return null;
  const p = new URLSearchParams(window.location.search);
  const expected = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  window.history.replaceState(null, '', '/');
  const failure = p.get('error') ? (p.get('error') === 'access_denied' ? 'cancelled' : (p.get('error_description') || p.get('error'))) : null;
  // This page load is the small sign-in window coming back: hand the result to the page that opened it and close.
  if ((p.get('state') || '').startsWith('p.')) {
    try { localStorage.setItem(POPUP_KEY, JSON.stringify({ state: p.get('state'), code: p.get('code') || undefined, error: failure || (p.get('code') ? undefined : 'cancelled') })); } catch { /* ignore */ }
    setTimeout(() => window.close(), 300);
    return { popup: true };
  }
  if (failure) return { kind, error: failure };
  if (!p.get('code')) return null;
  if (!expected || p.get('state') !== expected) return { kind, error: 'state' };
  return { kind, code: p.get('code') };
};
let returned = readReturn();
export const isPopupReturn = Boolean(returned?.popup); // this window only carries the result back; it shows nothing of the app
if (isPopupReturn) returned = null;
export const signupReturnKind = returned?.kind || null; // which integration the person is coming back to finish
export const hasSignupReturn = Boolean(returned);
// Hands the result to the integration it belongs to, once.
export const takeSignupReturn = (kind = 'whatsapp') => { if (returned?.kind !== kind) return null; const r = returned; returned = null; return r; };
