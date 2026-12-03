// Loads Meta's JavaScript SDK on demand and runs WhatsApp Embedded Signup.
// Resolves with { code, waba_id, phone_number_id, business_id, coexistence } or rejects with an Error.
let sdkPromise;
const loadSdk = (appId, version) => {
  if (!sdkPromise) {
    sdkPromise = new Promise((resolve, reject) => {
      window.fbAsyncInit = () => { window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version }); resolve(window.FB); };
      const s = document.createElement('script');
      s.src = 'https://connect.facebook.net/en_US/sdk.js'; s.async = true; s.defer = true; s.crossOrigin = 'anonymous';
      s.onerror = () => { sdkPromise = null; reject(new Error('sdk_blocked')); };
      document.head.appendChild(s);
    });
  }
  return sdkPromise;
};

export async function runEmbeddedSignup({ app_id: appId, config_id: configId, graph_version: version }) {
  const FB = await loadSdk(appId, version);
  return new Promise((resolve, reject) => {
    let session = null; let code = null; let settled = false;
    const finish = () => {
      if (settled || !code || !session) return;
      settled = true; window.removeEventListener('message', onMessage);
      resolve({ code, ...session });
    };
    // Meta reports which account and number were chosen through a window message from facebook.com only.
    const onMessage = (event) => {
      let host = '';
      try { host = new URL(event.origin).hostname; } catch { return; }
      if (host !== 'facebook.com' && !host.endsWith('.facebook.com')) return;
      let data;
      try { data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data; } catch { return; }
      if (data?.type !== 'WA_EMBEDDED_SIGNUP') return;
      if (data.event === 'FINISH' || data.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING') {
        session = { waba_id: String(data.data?.waba_id || ''), phone_number_id: data.data?.phone_number_id ? String(data.data.phone_number_id) : undefined,
          business_id: data.data?.business_id ? String(data.data.business_id) : undefined, coexistence: data.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' };
        finish();
      } else if (data.event === 'ERROR') {
        settled = true; window.removeEventListener('message', onMessage); reject(new Error(data.data?.error_message || 'signup_error'));
      }
    };
    window.addEventListener('message', onMessage);
    FB.login((response) => {
      if (response?.authResponse?.code) {
        code = response.authResponse.code; finish();
        // The window message normally arrives first; give it a moment before giving up.
        setTimeout(() => { if (!settled) { settled = true; window.removeEventListener('message', onMessage); reject(new Error('no_session')); } }, 8000);
      } else if (!settled) { settled = true; window.removeEventListener('message', onMessage); reject(new Error('cancelled')); }
    }, {
      config_id: configId, response_type: 'code', override_default_response_type: true,
      extras: { setup: {}, featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' },
    });
  });
}
