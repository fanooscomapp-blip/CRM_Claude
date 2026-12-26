import { getLang } from '../lib/i18n.js';

// Public pages: /privacy and /terms. Plain-language text that mirrors how the product actually handles data.
const COMPANY = 'Bridge Comm';
const PRODUCT = 'TalentLink CRM';
const EMAIL = 'info@bridgecom.ws';
const UPDATED = '2026-12-03';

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

export default function LegalPage({ kind, langButton }) {
  const lang = getLang();
  const doc = CONTENT[kind][lang] || CONTENT[kind].en;
  return (
    <div className="legal">
      <header className="legal-head">
        <a href="/" className="legal-brand">{PRODUCT}</a>
        <nav>
          <a href="/privacy">{CONTENT.privacy[lang].title}</a>
          <a href="/terms">{CONTENT.terms[lang].title}</a>
          {langButton}
        </nav>
      </header>
      <article className="card">
        <h1>{doc.title}</h1>
        <p className="muted">{COMPANY} · {UPDATED}</p>
        {doc.sections.map(([h, body]) => <section key={h}><h2>{h}</h2><p>{body}</p></section>)}
      </article>
    </div>
  );
}
