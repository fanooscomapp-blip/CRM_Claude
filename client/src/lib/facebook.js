// WhatsApp Embedded Signup through a full-page trip to Meta and back.
// Meta ties the one-time code to the exact return address, so the address is ours and known
// (a code from Meta's JavaScript popup is tied to an address the page cannot see, and the exchange is refused).
const KEY = 'wa_signup_state';
export const SIGNUP_PATH = '/connect/whatsapp';
export const signupRedirectUri = () => window.location.origin + SIGNUP_PATH;

export function startSignup({ app_id: appId, config_id: configId, graph_version: version }) {
  const state = crypto.randomUUID();
  sessionStorage.setItem(KEY, state);
  const qs = new URLSearchParams({
    client_id: appId, redirect_uri: signupRedirectUri(), config_id: configId, response_type: 'code', override_default_response_type: 'true', state,
    extras: JSON.stringify({ setup: {}, featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' }),
  });
  window.location.assign(`https://www.facebook.com/${version ? `${version}/` : ''}dialog/oauth?${qs}`);
}

// Read once when the app loads: what Meta sent back, if this page load is the return trip.
const readReturn = () => {
  if (window.location.pathname.replace(/\/$/, '') !== SIGNUP_PATH) return null;
  const p = new URLSearchParams(window.location.search);
  const expected = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  window.history.replaceState(null, '', '/');
  if (p.get('error')) return { error: p.get('error') === 'access_denied' ? 'cancelled' : (p.get('error_description') || p.get('error')) };
  if (!p.get('code')) return null;
  if (!expected || p.get('state') !== expected) return { error: 'state' };
  return { code: p.get('code') };
};
let returned = readReturn();
export const hasSignupReturn = Boolean(returned);
export const takeSignupReturn = () => { const r = returned; returned = null; return r; };
