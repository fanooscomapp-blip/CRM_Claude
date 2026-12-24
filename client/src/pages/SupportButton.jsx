import { useEffect, useState } from 'react';
import { t } from '../lib/i18n.js';

// The floating WhatsApp button to the platform's support. Shown on every screen once the platform has set a number.
let cached; // one lookup per visit
const load = () => cached || (cached = fetch('/api/public/support').then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
export const supportLink = (number, who) => `https://wa.me/${number}?text=${encodeURIComponent(who ? `${t('sup.hello')} (${who})` : t('sup.hello'))}`;
export function useSupport() {
  const [n, setN] = useState('');
  useEffect(() => { let on = true; load().then((d) => { if (on) setN(d.whatsapp || ''); }); return () => { on = false; }; }, []);
  return n;
}

export default function SupportButton({ who, lifted = false }) {
  const number = useSupport();
  if (!number) return null;
  return (
    <a className={lifted ? 'support-fab lifted' : 'support-fab'} href={supportLink(number, who)} target="_blank" rel="noopener noreferrer" aria-label={t('sup.label')} title={t('sup.label')}>
      <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true"><path fill="currentColor" d="M16 3C8.8 3 3 8.7 3 15.8c0 2.5.7 4.8 2 6.800L3 29l6.700-1.900c1.900 1 4 1.500 6.300 1.500 7.200 0 13-5.700 13-12.800S23.200 3 16 3zm0 23.300c-2 0-3.900-.5-5.600-1.500l-.4-.2-4 1.100 1.100-3.800-.3-.4c-1.100-1.700-1.700-3.700-1.700-5.700C5.100 10 10 5.200 16 5.200S26.900 10 26.900 15.800 22 26.300 16 26.300zm6-7.900c-.3-.2-1.900-.9-2.200-1-.3-.1-.5-.2-.7.2-.2.300-.8 1-1 1.200-.2.200-.4.200-.7.100-1.900-.9-3.200-1.700-4.400-3.800-.3-.6.300-.5.900-1.700.1-.2 0-.4 0-.5-.1-.2-.7-1.700-1-2.300-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.100-.8.400-.3.300-1.100 1-1.100 2.500s1.100 2.900 1.200 3.100c.2.200 2.200 3.300 5.300 4.600 2 .8 2.700.9 3.700.800.600-.1 1.900-.8 2.100-1.500.3-.7.300-1.400.2-1.500-.1-.1-.3-.2-.6-.3z"/></svg>
      <span className="support-text">{t('sup.short')}</span>
    </a>
  );
}
