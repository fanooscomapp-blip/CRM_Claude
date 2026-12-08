// The colour themes a company can choose for its own workspace. The colours themselves live in index.css
// under [data-theme=...]; `swatch` is only what the picker shows.
export const THEMES = [
  { id: 'teal', swatch: '#1A7D77', dark: '#17313A' },
  { id: 'blue', swatch: '#1F5FBF', dark: '#14263F' },
  { id: 'indigo', swatch: '#3F47C8', dark: '#1B1F4B' },
  { id: 'purple', swatch: '#7340C2', dark: '#2A1B45' },
  { id: 'berry', swatch: '#A62E63', dark: '#371427' },
  { id: 'orange', swatch: '#B4530C', dark: '#3A2412' },
  { id: 'green', swatch: '#23803F', dark: '#14301F' },
  { id: 'slate', swatch: '#3E5568', dark: '#1F2933' },
];
const KEY = 'crm_theme';

// Puts a theme on the page (null = the product's own colours, used on the public pages and the platform console).
export function applyTheme(id) {
  const root = document.documentElement;
  if (id && id !== 'teal' && THEMES.some((x) => x.id === id)) root.dataset.theme = id; else delete root.dataset.theme;
}
// The last theme this browser saw, so a reload paints in the right colours before the server answers.
export const cachedTheme = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const rememberTheme = (id) => { try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY); } catch { /* private mode */ } };

// Scales a chosen logo down to what the sidebar needs and returns it as a small PNG data URL.
export async function logoOf(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 480 / img.width, 200 / img.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale)); canvas.height = Math.max(1, Math.round(img.height * scale));
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}
