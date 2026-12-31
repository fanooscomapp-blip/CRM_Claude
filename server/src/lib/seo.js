import fs from 'node:fs';
import { config } from './config.js';

// What search engines and link previews (WhatsApp, Facebook, LinkedIn) read. The app itself is drawn in the browser, so
// the page that leaves the server carries the title, description, preview image and language of the address asked for.
const PAGES = {
  '/': { lang: 'ar',
    title: 'TalentLink CRM | نظام إدارة المبيعات والعملاء عبر واتساب',
    description: 'نظام CRM عربي يجمع عملاءك من واتساب وفيسبوك وإنستغرام والبريد في شاشة واحدة: بايبلاين، توزيع على الفريق، عروض أسعار وعقود، ومتابعة المستحقات. جرّبه مجاناً بدون بطاقة بنكية.',
    h1: 'TalentLink CRM: كل عملائك في شاشة واحدة',
    points: ['واتساب للأعمال داخل النظام مع بقاء تطبيق الموبايل', 'عملاء إعلانات فيسبوك وإنستغرام يدخلون تلقائياً', 'بايبلاين وتوزيع العملاء على فريق المبيعات', 'عروض أسعار وعقود جاهزة للطباعة ومتابعة المستحقات', 'عربي وإنجليزي، من الموبايل والكمبيوتر'],
    cta: 'ابدأ تجربتك المجانية' },
  '/en': { lang: 'en',
    title: 'TalentLink CRM | Sales CRM with WhatsApp, Facebook and Instagram leads',
    description: 'A sales CRM that brings your leads from WhatsApp, Facebook, Instagram and email into one screen: pipeline, team distribution, quotes and contracts, and payments due. Free trial, no bank card.',
    h1: 'TalentLink CRM: every lead in one screen',
    points: ['WhatsApp Business inside the CRM, with the mobile app still working', 'Facebook and Instagram ad leads arrive by themselves', 'Pipeline and lead distribution for the sales team', 'Quotes and contracts ready to print, and payments due', 'Arabic and English, on phone and computer'],
    cta: 'Start your free trial' },
  '/privacy': { lang: 'ar', title: 'سياسة الخصوصية | TalentLink CRM', description: 'سياسة الخصوصية لنظام TalentLink CRM: ما البيانات التي نجمعها وكيف نستخدمها ونحميها.', h1: 'سياسة الخصوصية' },
  '/terms': { lang: 'ar', title: 'شروط الاستخدام | TalentLink CRM', description: 'شروط استخدام نظام TalentLink CRM.', h1: 'شروط الاستخدام' },
  '/about': { lang: 'ar', title: 'من نحن | TalentLink CRM', description: 'TalentLink CRM نظام إدارة مبيعات وعلاقات عملاء من شركة Bridge Communication، القاهرة الجديدة، مصر.', h1: 'من نحن' },
  '/contact': { lang: 'ar', title: 'اتصل بنا | TalentLink CRM', h1: 'اتصل بنا',
    description: 'Bridge Communication. البريد: info@talentlinkcrm.com. الهاتف: +20 128 737 3224. العنوان: 53 كابيتال مول، الدور الثاني، التجمع الخامس، القاهرة الجديدة، مصر.' },
  '/refund': { lang: 'ar', title: 'سياسة الاسترجاع والإلغاء | TalentLink CRM', description: 'سياسة الاسترجاع والإلغاء لاشتراكات TalentLink CRM، وطريقة تسليم الخدمة.', h1: 'سياسة الاسترجاع والإلغاء' },
};
export const SEO_PATHS = Object.keys(PAGES);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const baseOf = (req) => (config.publicUrl || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

let template = null; let templateAt = 0;
// The built page with the head of one address written in. Unknown addresses get the default page and are kept out of
// search results by the caller.
export function pageFor(file, pathname, req) {
  // Read once, and again only if the built page was replaced underneath a running server.
  const at = fs.statSync(file).mtimeMs;
  if (template === null || at !== templateAt) { template = fs.readFileSync(file, 'utf8'); templateAt = at; }
  const key = pathname.replace(/\/$/, '') || '/';
  const p = PAGES[key] || PAGES['/'];
  const base = baseOf(req);
  const url = `${base}${key === '/' ? '/' : key}`;
  const home = key === '/' || key === '/en';
  const ld = home ? {
    '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'TalentLink CRM', applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web', url, inLanguage: ['ar', 'en'], description: p.description, image: `${base}/og-image.png`,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', description: p.lang === 'ar' ? 'تجربة مجانية' : 'Free trial' },
    publisher: { '@type': 'Organization', name: 'Bridgecom', url: base },
  } : null;
  const head = [
    `<title>${esc(p.title)}</title>`,
    `<meta name="description" content="${esc(p.description)}" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
    home ? `<link rel="alternate" hreflang="ar" href="${esc(base)}/" />\n    <link rel="alternate" hreflang="en" href="${esc(base)}/en" />\n    <link rel="alternate" hreflang="x-default" href="${esc(base)}/" />` : '',
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="TalentLink CRM" />`,
    `<meta property="og:title" content="${esc(p.title)}" />`,
    `<meta property="og:description" content="${esc(p.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(base)}/og-image.png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:locale" content="${p.lang === 'ar' ? 'ar_AR' : 'en_US'}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(p.title)}" />`,
    `<meta name="twitter:description" content="${esc(p.description)}" />`,
    `<meta name="twitter:image" content="${esc(base)}/og-image.png" />`,
    ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : '',
  ].filter(Boolean).join('\n    ');
  // For readers that do not run scripts: the same message in plain words, with real links.
  const plain = `<noscript><div style="max-width:720px;margin:48px auto;padding:0 20px;font-family:system-ui,sans-serif;line-height:1.8">`
    + `<h1>${esc(p.h1)}</h1><p>${esc(p.description)}</p>`
    + (p.points ? `<ul>${p.points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p><a href="${esc(base)}/">${esc(p.cta)}</a></p>` : '')
    + `<p><a href="${esc(base)}/">العربية</a> · <a href="${esc(base)}/en">English</a> · <a href="${esc(base)}/about">About</a> · <a href="${esc(base)}/contact">Contact</a> · <a href="${esc(base)}/privacy">Privacy</a> · <a href="${esc(base)}/terms">Terms</a> · <a href="${esc(base)}/refund">Refund and cancellation</a></p></div></noscript>`;
  return template
    .replace(/<html lang="[^"]*" dir="[^"]*">/, `<html lang="${p.lang}" dir="${p.lang === 'ar' ? 'rtl' : 'ltr'}">`)
    .replace(/<title>[\s\S]*?<\/title>/, '')
    .replace(/<meta name="description"[^>]*>/, '')
    .replace('</head>', `    ${head}\n  </head>`)
    .replace('<div id="root"></div>', `<div id="root"></div>\n    ${plain}`);
}

export const robotsTxt = (req) => `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /m/\n\nSitemap: ${baseOf(req)}/sitemap.xml\n`;
export function sitemapXml(req) {
  const base = baseOf(req); const day = new Date().toISOString().slice(0, 10);
  const alt = `<xhtml:link rel="alternate" hreflang="ar" href="${base}/"/><xhtml:link rel="alternate" hreflang="en" href="${base}/en"/>`;
  const urls = [['/', '1.0', alt], ['/en', '0.9', alt], ['/about', '0.4', ''], ['/contact', '0.4', ''], ['/privacy', '0.3', ''], ['/terms', '0.3', ''], ['/refund', '0.3', '']]
    .map(([p, pr, extra]) => `  <url><loc>${base}${p}</loc><lastmod>${day}</lastmod><priority>${pr}</priority>${extra}</url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`;
}
