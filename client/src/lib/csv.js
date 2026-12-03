// Minimal CSV reader (quotes, embedded newlines, comma / semicolon / tab delimiters, UTF-8 BOM).
export function parseCsv(input) {
  const text = input.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delimiter = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell); cell = ''; rows.push(row); row = [];
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// Guess which file column feeds each CRM field from its header (Arabic or English).
const HINTS = {
  name: ['name', 'الاسم', 'اسم', 'العميل', 'client', 'customer', 'contact'],
  phone: ['phone', 'mobile', 'whatsapp', 'tel', 'الهاتف', 'هاتف', 'موبايل', 'الجوال', 'جوال', 'رقم', 'واتساب'],
  email: ['email', 'e-mail', 'mail', 'البريد', 'ايميل', 'إيميل'],
  company: ['company', 'organization', 'الشركة', 'شركة', 'المؤسسة'],
  value: ['value', 'amount', 'price', 'القيمة', 'قيمة', 'المبلغ'],
  source: ['source', 'المصدر', 'مصدر'],
  title: ['title', 'deal', 'الصفقة', 'عنوان'],
};
export const IMPORT_FIELDS = Object.keys(HINTS);
export function guessMapping(headers) {
  const map = {};
  const taken = new Set();
  for (const field of IMPORT_FIELDS) {
    const idx = headers.findIndex((h, i) => !taken.has(i) && HINTS[field].some((hint) => h.trim().toLowerCase().includes(hint)));
    map[field] = idx >= 0 ? String(idx) : '';
    if (idx >= 0) taken.add(idx);
  }
  return map;
}
