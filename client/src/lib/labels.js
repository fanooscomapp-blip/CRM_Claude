export const PERMISSION_LABELS = {
  'leads.view_all': 'رؤية كل العملاء المحتملين (بدونها يرى المخصص له فقط)',
  'leads.create': 'إضافة عميل محتمل',
  'leads.edit': 'تعديل وتحريك العملاء المحتملين',
  'leads.delete': 'حذف عميل محتمل',
  'leads.assign': 'توزيع العملاء على الموظفين',
  'pipeline.manage': 'إدارة مراحل البايبلاين',
  'users.manage': 'إدارة الموظفين',
  'roles.manage': 'إدارة الأدوار والصلاحيات',
  'integrations.manage': 'إدارة الربط (واتساب / ميتا)',
};
export const ROLE_LABELS = { Admin: 'مدير النظام', 'Sales Manager': 'مدير مبيعات', 'Sales Agent': 'مندوب مبيعات' };
export const roleLabel = (n) => ROLE_LABELS[n] || n;
export const money = (v) => Number(v || 0).toLocaleString('en-US');
