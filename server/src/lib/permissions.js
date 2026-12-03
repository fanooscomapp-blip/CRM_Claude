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
];

export const DEFAULT_ROLES = [
  { name: 'Admin', permissions: PERMISSIONS },
  { name: 'Sales Manager', permissions: ['leads.view_all', 'leads.create', 'leads.edit', 'leads.assign', 'pipeline.manage'] },
  { name: 'Sales Agent', permissions: ['leads.create', 'leads.edit'] },
];

export const DEFAULT_STAGES = [
  { name: 'جديد', kind: 'open' },
  { name: 'تم التواصل', kind: 'open' },
  { name: 'مؤهل', kind: 'open' },
  { name: 'عرض سعر', kind: 'open' },
  { name: 'تم البيع', kind: 'won' },
  { name: 'خسارة', kind: 'lost' },
];
