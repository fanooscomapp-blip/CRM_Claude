// Meta Pixel on the PUBLIC pages only (landing, sign-up, legal): lets an ad campaign count visits and
// completed sign-ups. Nothing is loaded unless the platform has set a Pixel ID, and nothing inside the
// CRM itself is ever reported: the pixel's own automatic collection (button clicks, page text) is off.
let started = null;
let lookup;
const publicSettings = () => lookup || (lookup = fetch('/api/public/support').then((r) => (r.ok ? r.json() : {})).catch(() => ({})));

function start(id) {
  if (started || !/^\d{8,20}$/.test(id || '')) return;
  started = id;
  // The standard queue stub, written out here because the page's security policy allows no inline script.
  const fbq = function fbq(...args) { if (fbq.callMethod) fbq.callMethod(...args); else fbq.queue.push(args); };
  fbq.push = fbq; fbq.loaded = true; fbq.version = '2.0'; fbq.queue = [];
  fbq.disablePushState = true; // no automatic page views as the person moves around after signing in
  window.fbq = fbq; if (!window._fbq) window._fbq = fbq;
  const s = document.createElement('script');
  s.async = true; s.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.appendChild(s);
  fbq('set', 'autoConfig', false, id);
  fbq('init', id);
  fbq('track', 'PageView');
}

// Call on a public page. Safe to call many times.
export const pixelOnPublicPage = () => publicSettings().then((d) => start(d.pixel));
// A standard event, such as CompleteRegistration after a sign-up. Does nothing when no pixel is set.
export const pixelTrack = (event, data) => publicSettings().then((d) => { start(d.pixel); if (started && window.fbq) window.fbq('track', event, data || {}); });
