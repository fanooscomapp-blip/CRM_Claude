// Tiny i18n: Arabic (RTL) and English (LTR). Components call t('key'); App re-renders on language change.
const DICT = {
  ar: {
    'app.loading': 'جارٍ التحميل…', 'app.logout': 'خروج', 'app.lang': 'English',
    'nav.pipeline': 'البايبلاين', 'nav.team': 'الفريق والصلاحيات',
    'auth.login': 'تسجيل الدخول', 'auth.register': 'تسجيل شركة جديدة', 'auth.company': 'اسم الشركة', 'auth.yourName': 'اسمك',
    'auth.email': 'البريد الإلكتروني', 'auth.password': 'كلمة المرور', 'auth.signIn': 'دخول', 'auth.create': 'إنشاء الحساب',
    'auth.toRegister': 'شركة جديدة؟ أنشئ حساباً', 'auth.toLogin': 'لديك حساب؟ سجّل الدخول',
    'auth.pendingTitle': 'تم استلام طلبك', 'auth.pendingBody': 'حساب شركتك بانتظار موافقة الإدارة. ستتمكن من الدخول بعد التفعيل.',
    'pipe.search': 'بحث بالاسم أو الهاتف أو الشركة', 'pipe.addStage': '+ مرحلة', 'pipe.addLead': '+ عميل محتمل',
    'pipe.stagePrompt': 'اسم المرحلة الجديدة', 'pipe.unassigned': 'غير مخصص',
    'lead.new': 'عميل محتمل جديد', 'lead.name': 'الاسم', 'lead.phone': 'الهاتف / واتساب', 'lead.email': 'البريد',
    'lead.company': 'الشركة', 'lead.value': 'قيمة الصفقة', 'lead.stage': 'المرحلة', 'lead.owner': 'المسؤول',
    'lead.deleteConfirm': 'حذف هذا العميل المحتمل نهائياً؟', 'lead.notes': 'الملاحظات', 'lead.notePlaceholder': 'اكتب ملاحظة…',
    'common.save': 'حفظ', 'common.close': 'إغلاق', 'common.delete': 'حذف', 'common.add': 'إضافة', 'common.unlimited': 'غير محدود',
    'team.users': 'الموظفون', 'team.name': 'الاسم', 'team.email': 'البريد', 'team.role': 'الدور', 'team.status': 'الحالة',
    'team.active': 'فعّال', 'team.inactive': 'موقوف', 'team.deactivate': 'إيقاف', 'team.activate': 'تفعيل',
    'team.passwordHint': 'كلمة مرور (8+)', 'team.addUser': 'إضافة موظف', 'team.roles': 'الأدوار والصلاحيات',
    'team.newRole': 'اسم دور جديد', 'team.addRole': 'إضافة دور', 'team.plan': 'الباقة', 'team.usersUsed': 'الموظفون',
    'role.Admin': 'مدير النظام', 'role.Sales Manager': 'مدير مبيعات', 'role.Sales Agent': 'مندوب مبيعات',
    'perm.leads.view_all': 'رؤية كل العملاء المحتملين (بدونها يرى المخصص له فقط)', 'perm.leads.create': 'إضافة عميل محتمل',
    'perm.leads.edit': 'تعديل وتحريك العملاء المحتملين', 'perm.leads.delete': 'حذف عميل محتمل',
    'perm.leads.assign': 'توزيع العملاء على الموظفين', 'perm.pipeline.manage': 'إدارة مراحل البايبلاين',
    'perm.users.manage': 'إدارة الموظفين', 'perm.roles.manage': 'إدارة الأدوار والصلاحيات',
    'perm.integrations.manage': 'إدارة الربط (واتساب / ميتا)',
    'plat.title': 'إدارة المنصة', 'plat.companies': 'الشركات', 'plat.company': 'الشركة', 'plat.owner': 'المالك',
    'plat.usage': 'موظفون / ليدز', 'plat.created': 'تاريخ التسجيل', 'plat.noPlan': 'بدون باقة (غير محدود)',
    'plat.approve': 'موافقة', 'plat.suspend': 'تعليق', 'plat.reactivate': 'إعادة تفعيل',
    'status.pending': 'بانتظار الموافقة', 'status.active': 'فعّالة', 'status.suspended': 'معلّقة',
    'plat.plans': 'الباقات', 'plat.planName': 'اسم الباقة', 'plat.maxUsers': 'أقصى عدد موظفين', 'plat.maxLeads': 'أقصى عدد ليدز',
    'plat.whatsapp': 'ربط واتساب', 'plat.meta': 'ربط ميتا (Lead Ads)', 'plat.default': 'الباقة الافتراضية للشركات الجديدة',
    'plat.emptyUnlimited': 'فارغ = غير محدود', 'plat.addPlan': 'إضافة باقة', 'plat.companiesOnPlan': 'شركات',
    'err.generic': 'حدث خطأ، حاول مرة أخرى',
    'err.Invalid email or password': 'البريد أو كلمة المرور غير صحيحة',
    'err.Email already registered': 'هذا البريد مسجّل من قبل',
    'err.Invalid input': 'تأكد من البيانات المدخلة (كلمة المرور 8 أحرف على الأقل)',
    'err.Forbidden': 'ليس لديك صلاحية لهذا الإجراء',
    'err.Move the leads out of this stage first': 'انقل العملاء من هذه المرحلة أولاً',
    'err.Company pending approval': 'حساب شركتك بانتظار موافقة الإدارة',
    'err.Company suspended': 'حساب شركتك معلّق. تواصل مع الإدارة',
    'err.User limit reached for your plan': 'وصلت للحد الأقصى من الموظفين في باقتك',
    'err.Lead limit reached for your plan': 'وصلت للحد الأقصى من العملاء المحتملين في باقتك',
    'err.Plan name already used': 'اسم الباقة مستخدم من قبل',
    'err.Role name already used': 'اسم الدور مستخدم من قبل',
    'err.You cannot change your own role or deactivate yourself': 'لا يمكنك تغيير دورك أو إيقاف حسابك',
    'err.Role not found or is the built-in Admin role': 'لا يمكن تعديل دور مدير النظام',
  },
  en: {
    'app.loading': 'Loading…', 'app.logout': 'Log out', 'app.lang': 'العربية',
    'nav.pipeline': 'Pipeline', 'nav.team': 'Team & permissions',
    'auth.login': 'Sign in', 'auth.register': 'Register a new company', 'auth.company': 'Company name', 'auth.yourName': 'Your name',
    'auth.email': 'Email', 'auth.password': 'Password', 'auth.signIn': 'Sign in', 'auth.create': 'Create account',
    'auth.toRegister': 'New company? Create an account', 'auth.toLogin': 'Have an account? Sign in',
    'auth.pendingTitle': 'Request received', 'auth.pendingBody': 'Your company account is awaiting approval. You can sign in once it is activated.',
    'pipe.search': 'Search by name, phone or company', 'pipe.addStage': '+ Stage', 'pipe.addLead': '+ Lead',
    'pipe.stagePrompt': 'New stage name', 'pipe.unassigned': 'Unassigned',
    'lead.new': 'New lead', 'lead.name': 'Name', 'lead.phone': 'Phone / WhatsApp', 'lead.email': 'Email',
    'lead.company': 'Company', 'lead.value': 'Deal value', 'lead.stage': 'Stage', 'lead.owner': 'Owner',
    'lead.deleteConfirm': 'Delete this lead permanently?', 'lead.notes': 'Notes', 'lead.notePlaceholder': 'Write a note…',
    'common.save': 'Save', 'common.close': 'Close', 'common.delete': 'Delete', 'common.add': 'Add', 'common.unlimited': 'Unlimited',
    'team.users': 'Users', 'team.name': 'Name', 'team.email': 'Email', 'team.role': 'Role', 'team.status': 'Status',
    'team.active': 'Active', 'team.inactive': 'Inactive', 'team.deactivate': 'Deactivate', 'team.activate': 'Activate',
    'team.passwordHint': 'Password (8+)', 'team.addUser': 'Add user', 'team.roles': 'Roles & permissions',
    'team.newRole': 'New role name', 'team.addRole': 'Add role', 'team.plan': 'Plan', 'team.usersUsed': 'Users',
    'role.Admin': 'Admin', 'role.Sales Manager': 'Sales Manager', 'role.Sales Agent': 'Sales Agent',
    'perm.leads.view_all': 'See all leads (otherwise only those assigned to them)', 'perm.leads.create': 'Create leads',
    'perm.leads.edit': 'Edit and move leads', 'perm.leads.delete': 'Delete leads',
    'perm.leads.assign': 'Assign leads to users', 'perm.pipeline.manage': 'Manage pipeline stages',
    'perm.users.manage': 'Manage users', 'perm.roles.manage': 'Manage roles & permissions',
    'perm.integrations.manage': 'Manage integrations (WhatsApp / Meta)',
    'plat.title': 'Platform admin', 'plat.companies': 'Companies', 'plat.company': 'Company', 'plat.owner': 'Owner',
    'plat.usage': 'Users / leads', 'plat.created': 'Registered', 'plat.noPlan': 'No plan (unlimited)',
    'plat.approve': 'Approve', 'plat.suspend': 'Suspend', 'plat.reactivate': 'Reactivate',
    'status.pending': 'Pending approval', 'status.active': 'Active', 'status.suspended': 'Suspended',
    'plat.plans': 'Plans', 'plat.planName': 'Plan name', 'plat.maxUsers': 'Max users', 'plat.maxLeads': 'Max leads',
    'plat.whatsapp': 'WhatsApp integration', 'plat.meta': 'Meta integration (Lead Ads)', 'plat.default': 'Default plan for new companies',
    'plat.emptyUnlimited': 'empty = unlimited', 'plat.addPlan': 'Add plan', 'plat.companiesOnPlan': 'companies',
    'err.generic': 'Something went wrong, please try again',
    'err.Invalid input': 'Please check your input (password must be at least 8 characters)',
    'err.Forbidden': 'You do not have permission for this action',
    'err.Company pending approval': 'Your company account is awaiting approval',
    'err.Company suspended': 'Your company account is suspended. Please contact support',
  },
};

const KEY = 'crm_lang';
let lang = 'ar';
try { const saved = localStorage.getItem(KEY); if (saved === 'en' || saved === 'ar') lang = saved; } catch { /* private mode */ }

const apply = () => { document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'; };
apply();

export const getLang = () => lang;
export const setLang = (l) => { lang = l; try { localStorage.setItem(KEY, l); } catch { /* ignore */ } apply(); };
export const t = (key) => DICT[lang][key] ?? DICT.en[key] ?? key;
// Server errors arrive as English sentences; show a translation when we have one.
export const errorText = (msg) => DICT[lang][`err.${msg}`] ?? (lang === 'en' && msg ? msg : DICT[lang]['err.generic']);
export const roleLabel = (name) => DICT[lang][`role.${name}`] ?? name;
export const money = (v) => Number(v || 0).toLocaleString('en-US');
export const dateTime = (v) => new Date(v).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-GB');
export const dateOnly = (v) => new Date(v).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB');
