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

export async function runEmbeddedSignup({ app_id: appId, config_id: configId, graph_version: version }, onStatus = () => {}) {
  const FB = await loadSdk(appId, version);
  return new Promise((resolve, reject) => {
    let session = null; let code = null; let settled = false; let timer = null;
    const done = (fn, value) => { if (settled) return; settled = true; clearTimeout(timer); window.removeEventListener('message', onMessage); fn(value); };
    const finish = () => { if (code) done(resolve, { code, ...(session || {}) }); };
    // Meta reports which account and number were chosen through a window message from facebook.com only.
    const onMessage = (event) => {
      let host = '';
      try { host = new URL(event.origin).hostname; } catch { return; }
      if (host !== 'facebook.com' && !host.endsWith('.facebook.com')) return;
      let data;
      try { data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data; } catch { return; }
      if (data?.type !== 'WA_EMBEDDED_SIGNUP') return;
      console.info('[whatsapp signup] window event:', data.event, data.data?.current_step || '');
      if (data.event === 'FINISH' || data.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING') {
        session = { waba_id: data.data?.waba_id ? String(data.data.waba_id) : undefined, phone_number_id: data.data?.phone_number_id ? String(data.data.phone_number_id) : undefined,
          business_id: data.data?.business_id ? String(data.data.business_id) : undefined, coexistence: data.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' };
        onStatus('finishing');
        if (code) finish();
        // The sign-in code normally follows at once; if it never does, say so instead of waiting forever.
        else { clearTimeout(timer); timer = setTimeout(() => done(reject, new Error('no_code')), 45000); }
      } else if (data.event === 'CANCEL') {
        onStatus(`step:${data.data?.current_step || ''}`);
      } else if (data.event === 'ERROR') {
        done(reject, new Error(data.data?.error_message || 'signup_error'));
      }
    };
    window.addEventListener('message', onMessage);
    onStatus('waiting');
    FB.login((response) => {
      console.info('[whatsapp signup] login callback:', response?.status, response?.authResponse ? 'code received' : 'no code');
      if (response?.authResponse?.code) {
        code = response.authResponse.code;
        if (session) finish();
        // No account details from the window yet: wait briefly, then let the server read them from the token.
        else { clearTimeout(timer); timer = setTimeout(finish, 4000); }
      } else done(reject, new Error('cancelled'));
    }, {
      config_id: configId, response_type: 'code', override_default_response_type: true,
      extras: { setup: {}, featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' },
    });
  });
}
