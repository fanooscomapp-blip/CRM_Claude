export const PERMISSIONS = [
  'leads.view_all',   // without it a user sees only leads assigned to them
  'leads.create',
  'leads.edit',
  'leads.delete',
  'leads.assign',
  'pipeline.manage',
  'users.manage',
  'roles.manage',
  'integrations.manage',
  'settings.manage',   // custom fields and other company-wide settings
];

export const DEFAULT_ROLES = [
  { name: 'Admin', permissions: PERMISSIONS },
  { name: 'Sales Manager', permissions: ['leads.view_all', 'leads.create', 'leads.edit', 'leads.assign', 'pipeline.manage'] },
  { name: 'Sales Agent', permissions: ['leads.create', 'leads.edit'] },
];

const STAGE_KINDS = ['open', 'open', 'open', 'open', 'won', 'lost'];
const STAGE_NAMES = {
  ar: ['جديد', 'تم التواصل', 'مؤهل', 'عرض سعر', 'تم البيع', 'خسارة'],
  en: ['New', 'Contacted', 'Qualified', 'Proposal', 'Won', 'Lost'],
};
export const defaultStages = (lang) => STAGE_NAMES[lang === 'en' ? 'en' : 'ar'].map((name, i) => ({ name, kind: STAGE_KINDS[i] }));
export const defaultPipelineName = (lang) => (lang === 'en' ? 'Sales' : 'المبيعات');
