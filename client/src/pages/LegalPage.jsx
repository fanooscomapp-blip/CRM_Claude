import { getLang } from '../lib/i18n.js';

// Public pages: /privacy, /terms, /about, /contact and /refund. Plain-language text that mirrors how the product
// actually works: what data it handles, how subscriptions are paid for, cancelled and refunded.
const COMPANY = 'Bridge Communication';
const PRODUCT = 'TalentLink CRM';
const EMAIL = 'info@talentlinkcrm.com';
const PHONE = '+20 128 737 3224'; const PHONE_LINK = '+201287373224';
const ADDRESS = { en: '53 Capital Mall, 2nd floor, Fifth Settlement, New Cairo, Egypt', ar: '53 كابيتال مول، الدور الثاني، التجمع الخامس، القاهرة الجديدة، مصر' };
const UPDATED = '2026-12-31';

const CONTENT = {
  privacy: {
    en: { title: 'Privacy Policy', sections: [
      ['Who we are', `${PRODUCT} is a sales CRM operated by ${COMPANY}, Cairo, Egypt. This policy explains what data we handle and why. Contact: ${EMAIL}.`],
      ['Two kinds of data', `Account data: the name, email and password (stored only as a one-way hash) of people who sign in to ${PRODUCT}. Customer data: the contacts, deals, tasks, notes and messages that a subscribing company (our customer) stores in its own workspace. For customer data, the subscribing company is the controller and we process it only on its behalf.`],
      ['WhatsApp and Meta data', `When a company connects its WhatsApp Business account, we receive through Meta's WhatsApp Business Platform: the phone numbers and profile names of people who message that company, the content of messages exchanged with them, delivery statuses, and message templates. We use this only to show the conversations to that company's authorised users, link them to contacts and deals, and send the replies those users write. We do not sell this data, use it for advertising, or share it between companies.`],
      ['AI assistant', 'A company can turn on an optional AI assistant with its own Anthropic (Claude) API key. When one of its users asks for a suggested reply or an assessment, the recent messages of that conversation and the contact name are sent to Anthropic under that company\'s account to produce the draft. Nothing is sent automatically, and the assistant never messages customers by itself.'],
      ['Advertising measurement', 'Our public pages (the home page and the sign-up page) may load the Meta Pixel, which uses cookies to tell us how many visitors arrive from our adverts and how many of them complete a sign-up. It is not loaded inside the CRM, and no customer data kept in the CRM is sent to it. You can limit this kind of measurement in your browser or in your Facebook ad settings.'],
      ['How data is kept', 'Each company\'s data is isolated from every other company at the database level. Access tokens for connected services are encrypted at rest. Connections use HTTPS. Access inside a company follows the roles and permissions its administrator sets.'],
      ['Sharing', 'We share data only with the infrastructure providers needed to run the service (hosting, email delivery) and with Meta when a company uses the WhatsApp features, or when the law requires it.'],
      ['Retention and deletion', `Data is kept while the company's subscription is active. A company administrator can delete contacts, deals and conversations at any time, and disconnecting WhatsApp deletes the stored conversations. To delete an account or all of a company's data, or if you are a person who messaged one of our customers and want your data removed, email ${EMAIL}; we act on verified requests within 30 days.`],
      ['Your rights', `You can ask to access, correct or delete your personal data by writing to ${EMAIL}. If your data was stored by a company using ${PRODUCT}, we will pass your request to that company.`],
      ['Changes', 'We will post any change to this policy on this page with a new date.'],
    ] },
    ar: { title: 'سياسة الخصوصية', sections: [
      ['من نحن', `${PRODUCT} نظام إدارة مبيعات وعلاقات عملاء تشغّله شركة ${COMPANY}، القاهرة، مصر. توضّح هذه السياسة البيانات التي نتعامل معها وسبب ذلك. للتواصل: ${EMAIL}.`],
      ['نوعان من البيانات', `بيانات الحساب: الاسم والبريد الإلكتروني وكلمة المرور (تُحفظ مشفّرة باتجاه واحد فقط) لمن يسجّل الدخول إلى ${PRODUCT}. بيانات العملاء: جهات الاتصال والصفقات والمهام والملاحظات والرسائل التي تحفظها الشركة المشتركة في مساحتها الخاصة. الشركة المشتركة هي المتحكّمة في هذه البيانات، ونحن نعالجها بالنيابة عنها فقط.`],
      ['بيانات واتساب وميتا', 'عند ربط شركة حسابها في واتساب للأعمال، نستقبل عبر منصة واتساب للأعمال من ميتا: أرقام هواتف وأسماء من يراسلون تلك الشركة، ومحتوى الرسائل المتبادلة معهم، وحالات التسليم، وقوالب الرسائل. نستخدم ذلك فقط لعرض المحادثات على مستخدمي تلك الشركة المصرّح لهم، وربطها بجهات الاتصال والصفقات، وإرسال الردود التي يكتبونها. لا نبيع هذه البيانات، ولا نستخدمها للإعلانات، ولا نشاركها بين الشركات.'],
      ['قياس الإعلانات', 'قد تحمّل صفحاتنا العامة (الصفحة الرئيسية وصفحة التسجيل) أداة Meta Pixel، وهي تستخدم ملفات تعريف الارتباط لنعرف عدد الزوار القادمين من إعلاناتنا وعدد من أكمل التسجيل منهم. لا تُحمَّل داخل النظام نفسه، ولا تُرسل إليها أي بيانات عملاء محفوظة في النظام. يمكنك الحد من هذا القياس من إعدادات المتصفح أو إعدادات الإعلانات في فيسبوك.'],
      ['كيف نحفظ البيانات', 'بيانات كل شركة معزولة عن غيرها على مستوى قاعدة البيانات. رموز الوصول للخدمات المربوطة تُحفظ مشفّرة. الاتصال يتم عبر HTTPS. الوصول داخل الشركة يتبع الأدوار والصلاحيات التي يحددها مديرها.'],
      ['المشاركة', 'نشارك البيانات فقط مع مزوّدي البنية التقنية اللازمين لتشغيل الخدمة (الاستضافة وإرسال البريد)، ومع ميتا عند استخدام الشركة لخصائص واتساب، أو عندما يُلزمنا القانون.'],
      ['الاحتفاظ والحذف', `تُحفظ البيانات طوال مدة اشتراك الشركة. يستطيع مدير الشركة حذف جهات الاتصال والصفقات والمحادثات في أي وقت، وفصل واتساب يحذف المحادثات المحفوظة. لحذف حساب أو كل بيانات شركة، أو إذا كنت شخصاً راسل أحد عملائنا وتريد حذف بياناتك، راسلنا على ${EMAIL}؛ ننفّذ الطلبات الموثّقة خلال 30 يوماً.`],
      ['حقوقك', `يمكنك طلب الاطلاع على بياناتك الشخصية أو تصحيحها أو حذفها بمراسلتنا على ${EMAIL}. إذا كانت بياناتك محفوظة لدى شركة تستخدم ${PRODUCT} فسنحيل طلبك إليها.`],
      ['التعديلات', 'أي تعديل على هذه السياسة يُنشر في هذه الصفحة مع تاريخ جديد.'],
    ] },
  },
  terms: {
    en: { title: 'Terms of Service', sections: [
      ['The service', `${PRODUCT} is provided by ${COMPANY} to businesses for managing leads, contacts, deals, tasks and customer conversations.`],
      ['Accounts', 'A company account is activated after our approval. You are responsible for the users you invite, for keeping sign-in details confidential, and for the activity in your workspace.'],
      ['Acceptable use', 'You must have a lawful basis to store and contact the people in your workspace. You must follow the WhatsApp Business Messaging Policy and Meta\'s terms when you use the WhatsApp features, including obtaining opt-in where required. Spam, unlawful content and attempts to access other companies\' data are prohibited.'],
      ['Your data', 'Your workspace data belongs to you. We process it only to provide the service, as described in the Privacy Policy.'],
      ['Plans and limits', 'Features and limits (such as number of users or leads) depend on your plan. We may suspend an account that breaches these terms or remains unpaid.'],
      ['Availability and liability', 'We work to keep the service available and secure but provide it "as is". To the extent the law allows, our liability is limited to the fees you paid for the three months before the claim.'],
      ['Contact', `Questions about these terms: ${EMAIL}.`],
    ] },
    ar: { title: 'شروط الخدمة', sections: [
      ['الخدمة', `تقدّم ${COMPANY} نظام ${PRODUCT} للشركات لإدارة العملاء المحتملين وجهات الاتصال والصفقات والمهام ومحادثات العملاء.`],
      ['الحسابات', 'يُفعّل حساب الشركة بعد موافقتنا. أنت مسؤول عن المستخدمين الذين تدعوهم، وعن سرية بيانات الدخول، وعن النشاط داخل مساحتك.'],
      ['الاستخدام المقبول', 'يجب أن يكون لديك أساس قانوني لحفظ بيانات الأشخاص في مساحتك والتواصل معهم. عند استخدام خصائص واتساب تلتزم بسياسة مراسلة واتساب للأعمال وشروط ميتا، بما فيها الحصول على موافقة المستلم حيث يلزم. يُمنع الإزعاج والمحتوى غير القانوني ومحاولة الوصول لبيانات شركات أخرى.'],
      ['بياناتك', 'بيانات مساحتك ملك لك. نعالجها فقط لتقديم الخدمة كما في سياسة الخصوصية.'],
      ['الباقات والحدود', 'الخصائص والحدود (مثل عدد المستخدمين أو العملاء) تتبع باقتك. يحق لنا تعليق الحساب الذي يخالف هذه الشروط أو يتأخر عن السداد.'],
      ['التوفر والمسؤولية', 'نعمل على إبقاء الخدمة متاحة وآمنة، لكنها تُقدَّم "كما هي". في حدود ما يسمح به القانون، تقتصر مسؤوليتنا على ما دفعته من رسوم خلال الأشهر الثلاثة السابقة للمطالبة.'],
      ['التواصل', `للاستفسار عن هذه الشروط: ${EMAIL}.`],
    ] },
  },
};

Object.assign(CONTENT, {
  about: {
    en: { title: 'About us', sections: [
      ['Who we are', `${COMPANY} is a software company based in New Cairo, Egypt. We build business software for companies in Egypt and the Gulf, and ${PRODUCT} is our sales CRM.`],
      ['What TalentLink CRM does', `${PRODUCT} brings a company's leads into one screen: messages from WhatsApp Business, leads from Facebook and Instagram adverts, email and manual entry. A sales team follows each deal through its stages, shares the work between its people, prepares quotes and contracts, and tracks the payments due.`],
      ['How it is sold', 'It is an online service paid by subscription, monthly or yearly, with a free trial before any payment. The plans and their prices are on the home page, in Egyptian pounds for customers in Egypt.'],
      ['Where to find us', `${ADDRESS.en}. Email: ${EMAIL}. Phone: ${PHONE}.`],
    ] },
    ar: { title: 'من نحن', sections: [
      ['من نحن', `${COMPANY} شركة برمجيات مقرها القاهرة الجديدة، مصر. نبني أنظمة أعمال للشركات في مصر والخليج، و${PRODUCT} هو نظامنا لإدارة المبيعات وعلاقات العملاء.`],
      ['ماذا يفعل TalentLink CRM', `${PRODUCT} يجمع عملاء الشركة المحتملين في شاشة واحدة: رسائل واتساب للأعمال، وعملاء إعلانات فيسبوك وإنستغرام، والبريد، والإدخال اليدوي. يتابع فريق المبيعات كل صفقة عبر مراحلها، ويوزّع العمل بين أفراده، ويجهّز عروض الأسعار والعقود، ويتابع المستحقات.`],
      ['كيف يُباع', 'خدمة عبر الإنترنت باشتراك شهري أو سنوي، مع تجربة مجانية قبل أي دفع. الباقات وأسعارها في الصفحة الرئيسية، بالجنيه المصري للعملاء في مصر.'],
      ['أين تجدنا', `${ADDRESS.ar}. البريد: ${EMAIL}. الهاتف: ${PHONE}.`],
    ] },
  },
  contact: {
    en: { title: 'Contact us', contact: true, sections: [
      ['Support', 'Write or call us and we will get back to you. Subscribers can also reach support from inside the system, from the account menu.'],
    ] },
    ar: { title: 'اتصل بنا', contact: true, sections: [
      ['الدعم', 'راسلنا أو اتصل بنا وسنرد عليك. والمشتركون يصلون إلى الدعم من داخل النظام أيضاً، من قائمة الحساب.'],
    ] },
  },
  refund: {
    en: { title: 'Refund and Cancellation Policy', sections: [
      ['Try before you pay', `Every new company gets a free trial of ${PRODUCT} with no bank card. Use it to make sure the service fits before you subscribe.`],
      ['Cancellation', 'You can cancel your subscription at any time by writing to us. The service stays available until the end of the period you have paid for, and it is not renewed after that. Nothing more is charged.'],
      ['Refunds', `If you paid for a first subscription and the service did not suit you, write to ${EMAIL} within 7 days of the payment and we refund the amount in full. After 7 days, a paid period is not refunded, in whole or in part, except where a fault on our side kept you from using the service and we could not fix it within a reasonable time: then we refund the unused part of the period.`],
      ['Renewals, upgrades and extras', 'A renewal can be refunded within 7 days of its payment if the system was not used in the new period. Amounts paid for an upgrade, extra users or extra WhatsApp numbers follow the same rule.'],
      ['How a refund is paid', 'Refunds go back to the same payment method that was used, within 14 working days of our confirmation. The time your bank or card issuer takes is added to that.'],
      ['Delivery', `${PRODUCT} is a digital service delivered online. Your account works as soon as it is created and, for a paid plan, as soon as the payment is confirmed. Nothing is shipped, so there are no shipping or delivery fees.`],
      ['Contact', `Refund and cancellation requests: ${EMAIL} or ${PHONE}.`],
    ] },
    ar: { title: 'سياسة الاسترجاع والإلغاء', sections: [
      ['جرّب قبل أن تدفع', `كل شركة جديدة تحصل على تجربة مجانية لنظام ${PRODUCT} بدون بطاقة بنكية. استخدمها لتتأكد أن الخدمة تناسبك قبل الاشتراك.`],
      ['الإلغاء', 'يمكنك إلغاء اشتراكك في أي وقت بمراسلتنا. تبقى الخدمة متاحة حتى نهاية المدة المدفوعة، ولا تُجدَّد بعدها، ولا يُخصم أي مبلغ آخر.'],
      ['الاسترجاع', `إذا دفعت أول اشتراك ولم تناسبك الخدمة، راسلنا على ${EMAIL} خلال 7 أيام من الدفع ونرد المبلغ كاملاً. بعد 7 أيام لا تُرد المدة المدفوعة كلياً أو جزئياً، إلا إذا منعك خلل من جهتنا من استخدام الخدمة ولم نتمكن من إصلاحه في وقت معقول: عندها نرد قيمة الجزء غير المستخدم من المدة.`],
      ['التجديد والترقية والإضافات', 'يمكن استرجاع مبلغ التجديد خلال 7 أيام من دفعه إذا لم يُستخدم النظام في المدة الجديدة. والمبالغ المدفوعة للترقية أو للمستخدمين الإضافيين أو لأرقام واتساب الإضافية تتبع القاعدة نفسها.'],
      ['طريقة رد المبلغ', 'يُرد المبلغ إلى وسيلة الدفع نفسها التي استُخدمت، خلال 14 يوم عمل من تأكيدنا. يُضاف إلى ذلك الوقت الذي يستغرقه البنك أو مُصدر البطاقة.'],
      ['التسليم', `${PRODUCT} خدمة رقمية تُقدَّم عبر الإنترنت. يعمل حسابك فور إنشائه، وللباقة المدفوعة فور تأكيد الدفع. لا يوجد شحن لأي منتج، ولذلك لا توجد رسوم شحن أو توصيل.`],
      ['التواصل', `طلبات الاسترجاع والإلغاء: ${EMAIL} أو ${PHONE}.`],
    ] },
  },
});
const LINKS = ['about', 'contact', 'privacy', 'terms', 'refund'];

export default function LegalPage({ kind, langButton }) {
  const lang = getLang();
  const doc = CONTENT[kind][lang] || CONTENT[kind].en;
  return (
    <div className="legal">
      <header className="legal-head">
        <a href="/" className="legal-brand">{PRODUCT}</a>
        <nav>{langButton}</nav>
      </header>
      <article className="card">
        <h1>{doc.title}</h1>
        <p className="muted">{COMPANY}{doc.contact ? '' : ` · ${UPDATED}`}</p>
        {doc.contact && (
          <address className="legal-contact">
            <div><span>{lang === 'ar' ? 'البريد الإلكتروني' : 'Email'}</span><a href={`mailto:${EMAIL}`} dir="ltr">{EMAIL}</a></div>
            <div><span>{lang === 'ar' ? 'الهاتف' : 'Phone'}</span><a href={`tel:${PHONE_LINK}`} dir="ltr">{PHONE}</a></div>
            <div><span>{lang === 'ar' ? 'واتساب' : 'WhatsApp'}</span><a href={`https://wa.me/${PHONE_LINK.slice(1)}`} target="_blank" rel="noreferrer" dir="ltr">{PHONE}</a></div>
            <div><span>{lang === 'ar' ? 'العنوان' : 'Address'}</span><b>{ADDRESS[lang] || ADDRESS.en}</b></div>
          </address>
        )}
        {doc.sections.map(([h, body]) => <section key={h}><h2>{h}</h2><p>{body}</p></section>)}
      </article>
      <footer className="legal-foot">
        {LINKS.map((k) => <a key={k} href={`/${k}`} aria-current={k === kind ? 'page' : undefined}>{(CONTENT[k][lang] || CONTENT[k].en).title}</a>)}
      </footer>
    </div>
  );
}
