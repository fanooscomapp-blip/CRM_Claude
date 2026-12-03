// Quote template helpers shared by the settings editor, the preview and the printed quote.

// Placeholders a company can drop into its text; they are filled from the quote when it is shown.
export const VARS = ['client_name', 'client_company', 'client_phone', 'company_name', 'company_phone', 'company_email', 'company_address',
  'quote_number', 'issue_date', 'valid_until', 'subtotal', 'discount', 'tax', 'total', 'currency', 'prepared_by'];

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Values are escaped, so nothing a customer or agent typed can turn into markup, and isolated so dates and amounts
// keep their own direction inside Arabic text. Unknown placeholders stay visible.
export const fillVars = (html, values) => (html || '').replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k) => (k in values ? `<bdi>${esc(values[k])}</bdi>` : m));

export const quoteValues = (q, company, totals, money) => ({
  client_name: q.contact_name || '', client_company: q.company_name || q.contact_name || '', client_phone: q.contact_phone || '',
  company_name: company.name || '', company_phone: company.phone || '', company_email: company.email || '', company_address: company.address || '',
  quote_number: q.seq ? `#${q.seq}` : '', issue_date: q.issue_date || '', valid_until: q.valid_until || '',
  subtotal: `${money(totals.subtotal)} ${q.currency}`, discount: `${money(totals.discount)} ${q.currency}`, tax: `${money(totals.tax)} ${q.currency}`,
  total: `${money(totals.total)} ${q.currency}`, currency: q.currency || '', prepared_by: q.created_by_name || '',
});

const TABLE = 'style="width:100%"';
// A starting structure: cover, features, prices, terms. Every word of it is the company's to change.
export const defaultSections = (lang) => (lang === 'ar' ? [
  { id: 'cover', kind: 'text', title: 'الغلاف', enabled: true, new_page: true, center: true,
    html: '<p>{{issue_date}} · {{quote_number}}</p><h1>عرض سعر</h1><h2>{{company_name}}</h2><p>مقدَّم إلى</p><h2>{{client_company}}</h2>' },
  { id: 'features', kind: 'text', title: 'الخصائص', enabled: true, new_page: true, center: false,
    html: `<h2>ما الذي يشمله العرض</h2><table ${TABLE}><thead><tr><th style="width:8%">#</th><th style="width:30%">الخاصية</th><th>الوصف</th></tr></thead><tbody><tr><td>1</td><td>اسم الخاصية</td><td>وصف مختصر لما تقدمه للعميل.</td></tr><tr><td>2</td><td>اسم الخاصية</td><td>وصف مختصر لما تقدمه للعميل.</td></tr><tr><td>3</td><td>اسم الخاصية</td><td>وصف مختصر لما تقدمه للعميل.</td></tr></tbody></table>` },
  { id: 'financial', kind: 'financial', title: 'العرض المالي', enabled: true, new_page: true, center: false, html: '' },
  { id: 'terms', kind: 'text', title: 'الشروط والأحكام', enabled: true, new_page: true, center: false,
    html: '<h2>الشروط والأحكام</h2><ol><li>هذا العرض سارٍ حتى {{valid_until}}.</li><li>إجمالي العرض {{total}} شاملاً الضريبة.</li><li>طريقة الدفع: اكتب هنا شروط الدفع المتفق عليها.</li><li>يبدأ التنفيذ بعد استلام الدفعة الأولى.</li></ol>' },
] : [
  { id: 'cover', kind: 'text', title: 'Cover', enabled: true, new_page: true, center: true,
    html: '<p>{{issue_date}} · {{quote_number}}</p><h1>Quotation</h1><h2>{{company_name}}</h2><p>Prepared for</p><h2>{{client_company}}</h2>' },
  { id: 'features', kind: 'text', title: 'Features', enabled: true, new_page: true, center: false,
    html: `<h2>What this offer includes</h2><table ${TABLE}><thead><tr><th style="width:8%">#</th><th style="width:30%">Feature</th><th>Description</th></tr></thead><tbody><tr><td>1</td><td>Feature name</td><td>A short description of what the customer gets.</td></tr><tr><td>2</td><td>Feature name</td><td>A short description of what the customer gets.</td></tr><tr><td>3</td><td>Feature name</td><td>A short description of what the customer gets.</td></tr></tbody></table>` },
  { id: 'financial', kind: 'financial', title: 'Pricing', enabled: true, new_page: true, center: false, html: '' },
  { id: 'terms', kind: 'text', title: 'Terms and conditions', enabled: true, new_page: true, center: false,
    html: '<h2>Terms and conditions</h2><ol><li>This offer is valid until {{valid_until}}.</li><li>The total of this offer is {{total}} including tax.</li><li>Payment: write the agreed payment terms here.</li><li>Work starts once the first payment is received.</li></ol>' },
]);
