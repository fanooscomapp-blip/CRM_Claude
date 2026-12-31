// Countries offered on the public pricing page, with the currency a price is usually quoted in there.
export const COUNTRIES = [
  ['EG', 'مصر', 'Egypt', 'EGP'], ['SA', 'السعودية', 'Saudi Arabia', 'SAR'], ['AE', 'الإمارات', 'United Arab Emirates', 'AED'], ['KW', 'الكويت', 'Kuwait', 'KWD'],
  ['QA', 'قطر', 'Qatar', 'QAR'], ['BH', 'البحرين', 'Bahrain', 'BHD'], ['OM', 'عُمان', 'Oman', 'OMR'], ['JO', 'الأردن', 'Jordan', 'JOD'],
  ['LB', 'لبنان', 'Lebanon', 'USD'], ['IQ', 'العراق', 'Iraq', 'IQD'], ['PS', 'فلسطين', 'Palestine', 'USD'], ['SY', 'سوريا', 'Syria', 'USD'],
  ['YE', 'اليمن', 'Yemen', 'USD'], ['LY', 'ليبيا', 'Libya', 'LYD'], ['TN', 'تونس', 'Tunisia', 'TND'], ['DZ', 'الجزائر', 'Algeria', 'DZD'],
  ['MA', 'المغرب', 'Morocco', 'MAD'], ['SD', 'السودان', 'Sudan', 'USD'], ['TR', 'تركيا', 'Türkiye', 'TRY'], ['GB', 'بريطانيا', 'United Kingdom', 'GBP'],
  ['US', 'الولايات المتحدة', 'United States', 'USD'], ['OTHER', 'دولة أخرى', 'Another country', 'USD'],
].map(([code, ar, en, currency]) => ({ code, ar, en, currency }));

const ZONES = { 'Africa/Cairo': 'EG', 'Asia/Riyadh': 'SA', 'Asia/Dubai': 'AE', 'Asia/Kuwait': 'KW', 'Asia/Qatar': 'QA', 'Asia/Bahrain': 'BH', 'Asia/Muscat': 'OM', 'Asia/Amman': 'JO',
  'Asia/Beirut': 'LB', 'Asia/Baghdad': 'IQ', 'Asia/Gaza': 'PS', 'Asia/Hebron': 'PS', 'Asia/Damascus': 'SY', 'Asia/Aden': 'YE', 'Africa/Tripoli': 'LY', 'Africa/Tunis': 'TN',
  'Africa/Algiers': 'DZ', 'Africa/Casablanca': 'MA', 'Africa/Khartoum': 'SD', 'Europe/Istanbul': 'TR', 'Europe/London': 'GB' };

// A first guess at the visitor's country from their device's time zone. It needs no lookup service and is not
// fooled by a VPN; the visitor can always change it.
export function guessCountry() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    // Unknown place: Egypt, the home market, so prices show in Egyptian pounds unless the visitor picks another country.
    return ZONES[zone] || (zone.startsWith('America/') ? 'US' : 'EG');
  } catch { return 'EG'; }
}

// The price of a plan for a country: that country's own price, else the plan's price for everywhere else.
export const priceFor = (plan, country) => plan.prices?.[country] || plan.prices?.default || null;

// What one user beyond the plan's own costs per period, or null when the plan sells none.
export const extraFor = (plan, country, yearly) => {
  const p = priceFor(plan, country);
  if (!p || plan.max_users == null) return null;
  const own = yearly ? p.extra_user_yearly : p.extra_user_monthly;
  return own ?? (plan.price_model === 'per_user' ? (yearly ? p.yearly : p.monthly) : null) ?? null;
};
