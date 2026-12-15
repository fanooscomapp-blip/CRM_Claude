// An amount written out in words, the way contracts and cheques state it, in Arabic or English.
const AR_ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const AR_TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const AR_HUNDREDS = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
const AR_SCALES = [null, ['ألف', 'ألفان', 'آلاف'], ['مليون', 'مليونان', 'ملايين'], ['مليار', 'ملياران', 'مليارات']];
const arUnder1000 = (n) => {
  const parts = []; const h = Math.floor(n / 100); const r = n % 100;
  if (h) parts.push(AR_HUNDREDS[h]);
  if (r && r < 20) parts.push(AR_ONES[r]);
  else if (r) parts.push(r % 10 ? `${AR_ONES[r % 10]} و${AR_TENS[Math.floor(r / 10)]}` : AR_TENS[Math.floor(r / 10)]);
  return parts.join(' و');
};
const arWords = (n) => {
  if (n === 0) return 'صفر';
  const parts = [];
  for (let scale = 3; scale >= 0; scale -= 1) {
    const g = Math.floor(n / 1000 ** scale) % 1000;
    if (!g) continue;
    if (scale === 0) parts.push(arUnder1000(g));
    else if (g === 1) parts.push(AR_SCALES[scale][0]);
    else if (g === 2) parts.push(AR_SCALES[scale][1]);
    else if (g <= 10) parts.push(`${arUnder1000(g)} ${AR_SCALES[scale][2]}`);
    else parts.push(`${arUnder1000(g)} ${AR_SCALES[scale][0]}`);
  }
  return parts.join(' و');
};
const EN_ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const EN_SCALES = ['', 'thousand', 'million', 'billion'];
const enUnder1000 = (n) => {
  const parts = []; const h = Math.floor(n / 100); const r = n % 100;
  if (h) parts.push(`${EN_ONES[h]} hundred`);
  if (r && r < 20) parts.push(EN_ONES[r]);
  else if (r) parts.push(r % 10 ? `${EN_TENS[Math.floor(r / 10)]}-${EN_ONES[r % 10]}` : EN_TENS[Math.floor(r / 10)]);
  return parts.join(' and ');
};
const enWords = (n) => {
  if (n === 0) return 'zero';
  const parts = [];
  for (let scale = 3; scale >= 0; scale -= 1) {
    const g = Math.floor(n / 1000 ** scale) % 1000;
    if (g) parts.push(scale ? `${enUnder1000(g)} ${EN_SCALES[scale]}` : enUnder1000(g));
  }
  return parts.join(' ');
};
// What each currency is called in running text; an unknown code is used as it is.
const CURRENCY = {
  EGP: ['جنيه مصري', 'Egyptian pounds'], SAR: ['ريال سعودي', 'Saudi riyals'], AED: ['درهم إماراتي', 'UAE dirhams'], KWD: ['دينار كويتي', 'Kuwaiti dinars'],
  JOD: ['دينار أردني', 'Jordanian dinars'], QAR: ['ريال قطري', 'Qatari riyals'], BHD: ['دينار بحريني', 'Bahraini dinars'], OMR: ['ريال عماني', 'Omani rials'],
  USD: ['دولار أمريكي', 'US dollars'], EUR: ['يورو', 'euros'], GBP: ['جنيه إسترليني', 'pounds sterling'],
};
export const currencyName = (code, lang) => CURRENCY[code]?.[lang === 'en' ? 1 : 0] || code || '';

// "ثلاثة عشر ألف وتسعمائة وثلاثون جنيه مصري فقط"; cents, when there are any, follow as a fraction of a hundred.
export function amountInWords(amount, currency, lang) {
  const total = Math.round((Number(amount) || 0) * 100);
  const whole = Math.floor(total / 100); const cents = total % 100;
  if (whole >= 1e12) return '';
  const name = currencyName(currency, lang);
  if (lang === 'en') {
    const w = enWords(whole);
    return `${w.charAt(0).toUpperCase()}${w.slice(1)} ${name}${cents ? ` and ${cents}/100` : ''} only`;
  }
  return `${arWords(whole)} ${name}${cents ? ` و ${cents}/100` : ''} فقط`;
}
