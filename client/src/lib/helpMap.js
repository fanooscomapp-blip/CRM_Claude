// Which help topics belong to which screen. Kept apart from the guide's text so screens can ask without loading it.
// The topics that explain each screen, most useful first. Settings tabs have their own lists.
export const HELP_FOR = {
  dashboard: ['screens', 'terms', 'start'],
  pipeline: ['add-lead', 'card', 'move', 'stages', 'distribution'],
  leads: ['add-lead', 'filter', 'import', 'card', 'move'],
  quotes: ['quote', 'quote-discount', 'quote-status', 'products', 'approvals'],
  tasks: ['tasks', 'reminders'],
  customers: ['customer', 'contract', 'dues'],
  contacts: ['contacts', 'terms'],
  contracts: ['contract', 'contract-payments', 'contract-stages', 'dues', 'approvals'],
  inbox: ['inbox', 'wa-deals', 'wa-24h', 'ai', 'whatsapp'],
  review: ['review', 'facebook', 'email-intake', 'api'],
  library: ['library'],
  team: ['team', 'roles', 'availability'],
  'settings.integrations': ['whatsapp', 'wa-deals', 'wa-24h', 'facebook', 'email-intake', 'api', 'tiktok', 'ai'],
  'settings.company': ['company', 'branding'],
  'settings.quoteTemplate': ['quote-look', 'quote-table', 'quote-terms', 'quote-pages', 'approvals'],
  'settings.contractTemplate': ['ct-basics', 'ct-vars', 'ct-clauses', 'ct-look', 'approvals'],
  'settings.distribution': ['distribution', 'availability'],
  'settings.fields': ['custom-fields'],
  'settings.subscription': ['subscription'],
};
// The settings screen says which of its tabs is open, so the help button above it can follow.
let settingsTab = 'integrations';
export const setHelpSettingsTab = (k) => { settingsTab = k; };
export const helpKeyFor = (tab) => (tab === 'settings' ? `settings.${settingsTab}` : tab);
