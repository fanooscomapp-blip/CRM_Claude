import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-500.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css';
import '@fontsource/ibm-plex-sans-arabic/latin-400.css';
import '@fontsource/ibm-plex-sans-arabic/latin-500.css';
import '@fontsource/ibm-plex-sans-arabic/latin-600.css';
import '@fontsource/ibm-plex-sans-arabic/latin-700.css';
import App from './App.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(<App />);

// After an update the old script files are gone. A tab that was open before it asks for one when a screen is first
// opened: load the new version once instead of showing a broken screen.
window.addEventListener('vite:preloadError', (e) => {
  e.preventDefault();
  try { if (sessionStorage.getItem('crm_reloaded') === '1') return; sessionStorage.setItem('crm_reloaded', '1'); } catch { /* storage blocked: reload anyway */ }
  window.location.reload();
});
window.addEventListener('load', () => { setTimeout(() => { try { sessionStorage.removeItem('crm_reloaded'); } catch { /* ignore */ } }, 10000); });
