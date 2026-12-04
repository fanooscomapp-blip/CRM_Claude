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

// Text in the wanted language, falling back to the other one so nothing prints empty.
export const pick = (o, field, lang) => (lang === 'en' ? (o?.[`${field}_en`] || o?.[field]) : (o?.[field] || o?.[`${field}_en`])) || '';

const TABLE = 'style="width:100%"';
const sec = (id, kind, title, title_en, html, html_en, center = false) => ({ id, kind, title, title_en, enabled: true, new_page: true, center, html, html_en });
// A starting structure in both languages: cover, general features, product features, prices, terms. Every word is the company's to change.
export const defaultSections = () => [
  sec('cover', 'text', 'الغلاف', 'Cover',
    '<p>{{issue_date}} · {{quote_number}}</p><h1>عرض سعر</h1><h2>{{company_name}}</h2><p>مقدَّم إلى</p><h2>{{client_company}}</h2>',
    '<p>{{issue_date}} · {{quote_number}}</p><h1>Quotation</h1><h2>{{company_name}}</h2><p>Prepared for</p><h2>{{client_company}}</h2>', true),
  sec('features', 'text', 'الخصائص العامة', 'General features',
    `<h2>ما الذي يشمله العرض</h2><table ${TABLE}><thead><tr><th style="width:8%">#</th><th style="width:30%">الخاصية</th><th>الوصف</th></tr></thead><tbody><tr><td>1</td><td>اسم الخاصية</td><td>وصف مختصر لما تقدمه للعميل.</td></tr><tr><td>2</td><td>اسم الخاصية</td><td>وصف مختصر لما تقدمه للعميل.</td></tr></tbody></table>`,
    `<h2>What this offer includes</h2><table ${TABLE}><thead><tr><th style="width:8%">#</th><th style="width:30%">Feature</th><th>Description</th></tr></thead><tbody><tr><td>1</td><td>Feature name</td><td>A short description of what the customer gets.</td></tr><tr><td>2</td><td>Feature name</td><td>A short description of what the customer gets.</td></tr></tbody></table>`),
  { ...sec('product-features', 'product_features', 'خصائص المنتجات', 'Product features', '', ''), new_page: false },
  sec('financial', 'financial', 'العرض المالي', 'Pricing', '', ''),
  sec('terms', 'text', 'الشروط والأحكام', 'Terms and conditions',
    '<h2>الشروط والأحكام</h2><ol><li>هذا العرض سارٍ حتى {{valid_until}}.</li><li>إجمالي العرض {{total}} شاملاً الضريبة.</li><li>طريقة الدفع: اكتب هنا شروط الدفع المتفق عليها.</li><li>يبدأ التنفيذ بعد استلام الدفعة الأولى.</li></ol>',
    '<h2>Terms and conditions</h2><ol><li>This offer is valid until {{valid_until}}.</li><li>The total of this offer is {{total}} including tax.</li><li>Payment: write the agreed payment terms here.</li><li>Work starts once the first payment is received.</li></ol>'),
];

// Same rules as the server (whole cents, discount and tax per group); used for the live preview while editing.
const n = (v) => Number(v) || 0;
export const previewTotals = (items, discountPct, taxRate) => {
  const lines = items.map((it) => Math.round(Math.round(n(it.unit_price) * 100) * n(it.quantity) * (1 - n(it.discount_pct) / 100)));
  const group = (billing) => {
    const subtotal = lines.reduce((a, c, i) => a + ((items[i].billing || 'recurring') === billing ? c : 0), 0);
    const discount = Math.round(subtotal * n(discountPct) / 100);
    const tax = Math.round((subtotal - discount) * n(taxRate) / 100);
    return { subtotal: subtotal / 100, discount: discount / 100, tax: tax / 100, total: (subtotal - discount + tax) / 100 };
  };
  const g = { one_time: group('one_time'), recurring: group('recurring') };
  const sum = (k) => Math.round((g.one_time[k] + g.recurring[k]) * 100) / 100;
  return { lines: lines.map((c) => c / 100), subtotal: sum('subtotal'), discount: sum('discount'), tax: sum('tax'), total: sum('total'), groups: g };
};
