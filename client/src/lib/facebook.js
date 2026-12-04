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

// Read once when the app loads: what Meta sent back, if this page load is the return trip.
const readReturn = () => {
  const here = window.location.pathname.replace(/\/$/, '');
  const kind = Object.keys(PATHS).find((k) => PATHS[k] === here);
  if (!kind) return null;
  const p = new URLSearchParams(window.location.search);
  const expected = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  window.history.replaceState(null, '', '/');
  if (p.get('error')) return { kind, error: p.get('error') === 'access_denied' ? 'cancelled' : (p.get('error_description') || p.get('error')) };
  if (!p.get('code')) return null;
  if (!expected || p.get('state') !== expected) return { kind, error: 'state' };
  return { kind, code: p.get('code') };
};
let returned = readReturn();
export const signupReturnKind = returned?.kind || null; // which integration the person is coming back to finish
export const hasSignupReturn = Boolean(returned);
// Hands the result to the integration it belongs to, once.
export const takeSignupReturn = (kind = 'whatsapp') => { if (returned?.kind !== kind) return null; const r = returned; returned = null; return r; };
