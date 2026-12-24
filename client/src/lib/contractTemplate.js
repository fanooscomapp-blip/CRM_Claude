// The contract document: the built-in wording a company starts from, the placeholders it may use, and how they are
// filled from a contract. Shared by the settings screen, its preview and the printed contract.
import { amountInWords, currencyName } from './numWords.js';

// Placeholders, grouped the way the settings screen offers them.
export const VAR_GROUPS = [
  ['company', ['company_name', 'company_cr', 'company_tax', 'company_signatory', 'company_address', 'company_phone', 'company_email']],
  ['client', ['client_name', 'client_cr', 'client_tax', 'client_signatory', 'client_address', 'client_contact', 'client_contact_phone', 'client_contact_email']],
  ['contract', ['contract_title', 'items', 'sign_date', 'sign_place', 'start_date', 'end_date', 'value', 'value_words', 'quote_number', 'quote_date']],
  ['blocks', ['payments', 'bank', 'contacts']],
];
export const BLANK = '..............';

const AR = {
  lang: 'ar', title: 'عقد تقديم خدمات', subtitle: '', place: '', bank: '',
  intro: `تم إبرام هذا العقد في {{sign_place}} بتاريخ {{sign_date}} بين كل من:
الطرف الأول: {{company_name}}، سجل تجاري رقم {{company_cr}}، رقم ضريبي {{company_tax}}، ويمثلها {{company_signatory}}، وعنوانها {{company_address}}، ويشار إليها في هذا العقد بـ "مزود الخدمة".
الطرف الثاني: {{client_name}}، سجل تجاري رقم {{client_cr}}، رقم ضريبي {{client_tax}}، ويمثلها {{client_signatory}}، وعنوانها {{client_address}}، ويشار إليها في هذا العقد بـ "العميل".
وقد اتفق الطرفان، وهما بكامل أهليتهما للتعاقد، على ما يلي:`,
  clauses: [
    { title: 'موضوع العقد', text: 'يلتزم مزود الخدمة بتقديم ما ورد في عرض السعر رقم {{quote_number}} بتاريخ {{quote_date}} ({{contract_title}})، ويعد عرض السعر ملحقاً بهذا العقد وجزءاً لا يتجزأ منه.' },
    { title: 'مدة العقد', text: 'يبدأ العقد من تاريخ {{start_date}} وينتهي بتاريخ {{end_date}}، ويجدد لمدة مماثلة باتفاق الطرفين كتابةً.' },
    { title: 'القيمة وطريقة الدفع', text: 'قيمة العقد {{value}} ({{value_words}})، وتسدد وفق الخطة التالية:\n{{payments}}\nويتم السداد إلى الحساب التالي:\n{{bank}}' },
    { title: 'التزامات مزود الخدمة', text: '- تقديم الخدمة حسب المواصفات المتفق عليها.\n- الحفاظ على سرية معلومات وبيانات العميل.' },
    { title: 'التزامات العميل', text: '- سداد المستحقات في مواعيدها حسب خطة الدفع.\n- توفير المعلومات اللازمة لتنفيذ الخدمة.' },
    { title: 'إنهاء العقد', text: 'يجوز لأي من الطرفين إنهاء العقد إذا أخل الطرف الآخر بالتزام جوهري ولم يعالجه خلال (15) يوماً من إخطاره كتابةً.' },
    { title: 'القوة القاهرة', text: 'لا يسأل أي من الطرفين عن تأخير أو تقصير ناتج عن ظروف خارجة عن إرادته.' },
    { title: 'القانون وتسوية النزاعات', text: 'يخضع هذا العقد للقوانين المعمول بها في بلد مزود الخدمة، ويسعى الطرفان إلى حل أي خلاف ودياً قبل اللجوء إلى القضاء المختص.' },
    { title: 'إقرار الطرفين', text: 'يقر الطرفان بأنهما قرآ بنود هذا العقد وفهماها، وتحرر العقد من نسختين بيد كل طرف نسخة للعمل بموجبها.' },
  ],
};
const EN = {
  lang: 'en', title: 'Service Agreement', subtitle: '', place: '', bank: '',
  intro: `This agreement is made in {{sign_place}} on {{sign_date}} between:
First party: {{company_name}}, commercial register no. {{company_cr}}, tax no. {{company_tax}}, represented by {{company_signatory}}, with its address at {{company_address}}, referred to in this agreement as the "Provider".
Second party: {{client_name}}, commercial register no. {{client_cr}}, tax no. {{client_tax}}, represented by {{client_signatory}}, with its address at {{client_address}}, referred to in this agreement as the "Client".
Both parties, having full capacity to contract, agree as follows:`,
  clauses: [
    { title: 'Subject', text: 'The Provider shall deliver what is set out in quotation no. {{quote_number}} dated {{quote_date}} ({{contract_title}}). The quotation is an annex to this agreement and an integral part of it.' },
    { title: 'Term', text: 'This agreement starts on {{start_date}} and ends on {{end_date}}. It may be renewed for a similar term by written agreement of both parties.' },
    { title: 'Fees and payment', text: 'The value of this agreement is {{value}} ({{value_words}}), payable as follows:\n{{payments}}\nPayments are made to the following account:\n{{bank}}' },
    { title: 'Provider obligations', text: '- Deliver the service to the agreed specification.\n- Keep the Client\'s information and data confidential.' },
    { title: 'Client obligations', text: '- Pay the amounts due on time as set out in the payment plan.\n- Provide the information needed to deliver the service.' },
    { title: 'Termination', text: 'Either party may terminate this agreement if the other commits a material breach and fails to remedy it within fifteen (15) days of written notice.' },
    { title: 'Force majeure', text: 'Neither party is liable for delay or failure caused by circumstances beyond its control.' },
    { title: 'Governing law and disputes', text: 'This agreement is governed by the laws in force in the Provider\'s country. The parties shall try to settle any dispute amicably before going to the competent courts.' },
    { title: 'Declaration', text: 'Both parties declare that they have read and understood this agreement. It is made in two copies, one for each party.' },
  ],
};
export const defaultContract = (lang) => JSON.parse(JSON.stringify(lang === 'en' ? EN : AR));
// A saved template, or the built-in one; missing parts are filled so the screen and the document never meet undefined.
export const contractTemplateOf = (saved) => {
  const base = { lang: 'ar', title: '', subtitle: '', place: '', intro: '', clauses: [], bank: '', logo: true, footer: true, divider: false };
  return saved ? { ...base, ...saved, clauses: (saved.clauses || []).map((c) => ({ title: c.title || '', text: c.text || '' })) } : { ...base, ...defaultContract('ar') };
};

const fmtDate = (iso, lang) => {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ar-EG', { day: 'numeric', month: 'long', year: 'numeric', numberingSystem: 'latn' }).format(d);
};
const fmtMoney = (n) => Number(n || 0).toLocaleString('en', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

// The value of every placeholder for one contract. `doc` is the answer of GET /contracts/:id/doc.
export function contractValues(doc, template, lang) {
  const { contract: c, customer: cu, company: co, quote, dues = [] } = doc;
  const en = lang === 'en';
  const currency = quote?.currency || co.currency || '';
  const cur = currencyName(currency, lang);
  const lines = dues.map((d, i) => {
    const pct = c.value > 0 ? `${Math.round((d.amount / c.value) * 1000) / 10}% ` : '';
    const what = en ? `${pct}(${fmtMoney(d.amount)} ${cur}) due on ${fmtDate(d.due_date, lang)}` : `${pct}(${fmtMoney(d.amount)} ${cur}) تستحق بتاريخ ${fmtDate(d.due_date, lang)}`;
    return `${i + 1}. ${what}${d.note ? ` - ${d.note}` : ''}`;
  });
  // What the contract is for: the lines of its quote with their quantities ("HR subscription (50)"); with no quote, its own title.
  const items = (quote?.items || []).filter((it) => it.description).map((it) => (Number(it.quantity) !== 1 ? `${it.description} (${en ? 'qty' : 'عدد'} ${fmtMoney(it.quantity)})` : it.description));
  return {
    company_name: (en ? co.name_en || co.name : co.name || co.name_en) || '', company_cr: co.cr_number || '', company_tax: co.tax_number || '',
    company_signatory: (en ? co.signatory_en || co.signatory : co.signatory || co.signatory_en) || '',
    company_address: (en ? co.address_en || co.address : co.address || co.address_en) || '', company_phone: co.phone || '', company_email: co.email || '',
    client_name: cu.name || '', client_cr: cu.cr_number || '', client_tax: cu.tax_number || '', client_signatory: cu.signatory || '', client_address: cu.address || '',
    client_contact: cu.contact?.name || '', client_contact_phone: cu.contact?.phone || '', client_contact_email: cu.contact?.email || '',
    contract_title: c.title || '', items: items.length ? items.join(en ? ', ' : '، ') : c.title || '', sign_date: fmtDate(c.sign_date, lang), sign_place: c.sign_place || template.place || '',
    start_date: fmtDate(c.start_date, lang), end_date: fmtDate(c.end_date, lang),
    value: c.value > 0 ? `${fmtMoney(c.value)} ${cur}` : '', value_words: c.value > 0 ? amountInWords(c.value, currency, lang) : '',
    quote_number: quote ? quote.ref || `#${quote.seq}` : '', quote_date: fmtDate(quote?.issue_date, lang),
    payments: lines.join('\n'), bank: co.bank || template.bank || '',
    // The contact table: one row per side. Kept as rows so the document can draw a real table.
    contacts: [
      { side: 'provider', name: co.contact_name || '', email: co.contact_email || co.email || '', phone: co.contact_phone || co.phone || '' },
      { side: 'client', name: cu.contact?.name || '', email: cu.contact?.email || '', phone: cu.contact?.phone || '' },
    ],
  };
}

// Made-up details, so the settings screen can show the document before any contract exists.
export const sampleDoc = (company, lang) => ({
  contract: { title: lang === 'en' ? 'Annual subscription, 50 users' : 'اشتراك سنوي لعدد 50 مستخدم', value: 13930, sign_date: '2026-12-15', sign_place: '', start_date: '2027-01-01', end_date: '2027-12-31' },
  dues: [{ due_date: '2026-12-15', amount: 6965 }, { due_date: '2027-03-15', amount: 6965 }],
  // Plainly placeholders: a preview must never look like it names a real company or person.
  customer: lang === 'en'
    ? { name: '[Client name]', cr_number: '000000', tax_number: '000-000-000', signatory: '[Authorised signatory]', address: '[Client address]', contact: { name: '[Contact person]', phone: '0000000000', email: 'client@example.com' } }
    : { name: '[اسم العميل]', cr_number: '000000', tax_number: '000-000-000', signatory: '[اسم المفوض بالتوقيع]', address: '[عنوان العميل]', contact: { name: '[مسؤول التواصل]', phone: '0000000000', email: 'client@example.com' } },
  quote: { seq: 13, ref: null, issue_date: '2026-12-14', currency: company.currency, items: [{ description: lang === 'en' ? 'HR system subscription, per employee' : 'اشتراك نظام الموارد البشرية للموظف', quantity: 50 }] },
  company,
});
