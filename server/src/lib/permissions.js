export const PERMISSIONS = [
  'leads.create',
  'leads.edit',
  'leads.delete',
  'leads.assign',
  'pipeline.manage',
  'users.manage',
  'roles.manage',
  'integrations.manage',
  'products.manage',   // product catalogue used in quotes
  'settings.manage',   // custom fields and other company-wide settings
];

// scope: how far a role sees - own records, own team (everyone below in the reporting tree), or the whole company.
export const DEFAULT_ROLES = [
  { name: 'Admin', scope: 'all', permissions: PERMISSIONS },
  { name: 'Sales Manager', scope: 'all', permissions: ['leads.create', 'leads.edit', 'leads.assign', 'pipeline.manage', 'products.manage'] },
  { name: 'Team Leader', scope: 'team', permissions: ['leads.create', 'leads.edit', 'leads.assign'] },
  { name: 'Sales Agent', scope: 'own', permissions: ['leads.create', 'leads.edit'] },
];

const STAGE_KINDS = ['open', 'open', 'open', 'open', 'won', 'lost'];
const STAGE_NAMES = {
  ar: ['جديد', 'تم التواصل', 'مؤهل', 'عرض سعر', 'تم البيع', 'خسارة'],
  en: ['New', 'Contacted', 'Qualified', 'Proposal', 'Won', 'Lost'],
};
export const defaultStages = (lang) => STAGE_NAMES[lang === 'en' ? 'en' : 'ar'].map((name, i) => ({ name, kind: STAGE_KINDS[i] }));
export const defaultPipelineName = (lang) => (lang === 'en' ? 'Sales' : 'المبيعات');
