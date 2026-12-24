// The help pages inside the app. Each topic: a title, a few steps or lines, and words people might search for.
// Keep the wording in step with the screens: a help page that names a button that is not there is worse than none.
const ar = [
  { group: 'البداية', topics: [
    { id: 'start', title: 'من أين أبدأ؟', keys: 'بداية اول مرة تجهيز', body: [
      'جهّز النظام بهذا الترتيب، وكل خطوة تأخذ دقائق:',
      ['الإعدادات ← بيانات الشركة: اكتب اسم الشركة والعنوان والسجل التجاري والرقم الضريبي. هذه البيانات تظهر في عروض الأسعار والعقود.',
        'الفريق والصلاحيات: أضف موظفيك وحدد دور كل واحد ومديره.',
        'البايبلاين: راجع المراحل وعدّلها لتناسب طريقة بيعك.',
        'الإعدادات ← التكاملات: اربط واتساب وفيسبوك وباقي القنوات.',
        'أضف أول عميل محتمل أو استورد عملاءك من Excel.'] ] },
    { id: 'terms', title: 'ما الفرق بين العميل المحتمل والصفقة والعميل؟', keys: 'ليد ديل كاستمر جهة اتصال', body: [
      'العميل المحتمل (الصفقة): فرصة بيع مفتوحة تتحرك بين مراحل البايبلاين حتى تُكسب أو تُخسر.',
      'جهة الاتصال: الشخص نفسه (الاسم والهاتف والبريد). قد يكون له أكثر من صفقة.',
      'العميل: حساب يُفتح تلقائياً عند كسب أول صفقة، وفيه العقود والمستحقات والمستندات وكل صفقاته.' ] },
    { id: 'lang', title: 'تغيير اللغة وكلمة السر', keys: 'انجليزي عربي باسورد', body: [
      'أسفل القائمة الجانبية: زر English / العربية لتغيير اللغة، و"تغيير كلمة المرور".',
      'عند تغيير كلمة المرور تخرج كل أجهزتك الأخرى تلقائياً، ويبقى الجهاز الحالي فقط.',
      'نسيت كلمة المرور؟ من شاشة الدخول اضغط "نسيت كلمة المرور" ويصلك رابط على بريدك.' ] },
  ] },
  { group: 'العملاء المحتملون والبايبلاين', topics: [
    { id: 'add-lead', title: 'إضافة عميل محتمل', keys: 'ليد جديد اضافة', body: [
      ['من "العملاء المحتملون" أو "البايبلاين" اضغط "+ عميل محتمل".', 'اكتب الاسم والهاتف (والشركة إن وجدت) واحفظ.', 'إن كان الهاتف موجوداً من قبل تُربط الصفقة بنفس جهة الاتصال بدل التكرار.'] ] },
    { id: 'import', title: 'استيراد العملاء من Excel', keys: 'اكسل csv استيراد تصدير', body: [
      ['من "العملاء المحتملون" اضغط "استيراد".', 'نزّل الملف النموذجي واملأه بنفس الأعمدة: الاسم، الهاتف، البريد، الشركة، القيمة، المصدر.', 'ارفع الملف وراجع النتيجة قبل التأكيد.'],
      'زر "تصدير Excel" ينزّل القائمة الحالية بعد الفلترة.' ] },
    { id: 'card', title: 'بطاقة الصفقة وما فيها', keys: 'كرت تابات متابعة نشاط', body: [
      'اضغط على أي صفقة لفتح بطاقتها. الجهة الأولى بيانات العميل والصفقة، والجهة الثانية تابات:',
      ['المتابعة: المهام والمواعيد، وتحتها سجل النشاط والملاحظات.', 'واتساب: محادثة العميل (تظهر عند وجود رقم).', 'العروض: عروض الأسعار لهذه الصفقة.', 'العقود والمستندات: عقد العميل ومرفقاته من أول مرحلة.', 'المواد: الملفات التي أرسلتها له من المكتبة.'],
      'الرقم على التاب يبيّن العدد، ويتلوّن عند وجود شيء ينتظرك (مهمة متأخرة، رسالة غير مقروءة، موافقة).' ] },
    { id: 'stages', title: 'تحريك الصفقة وكسبها أو خسارتها', keys: 'مرحلة سحب كسب خسارة سبب', body: [
      'في البايبلاين اسحب البطاقة إلى المرحلة التالية، أو غيّر "المرحلة" من داخل البطاقة.',
      'عند نقلها إلى مرحلة الكسب يُفتح للعميل حساب في "العملاء". عند الخسارة يُطلب سبب الخسارة، ويمكن إعادة فتح الصفقة لاحقاً.',
      'لتعديل المراحل نفسها: زر "إدارة المراحل" أعلى البايبلاين (يحتاج صلاحية).' ] },
    { id: 'tasks', title: 'المهام والتذكيرات', keys: 'مهمة موعد تذكير اجتماع تقويم', body: [
      ['من بطاقة الصفقة ← المتابعة ← "+ مهمة / موعد".', 'حدد النوع والوقت ومتى تريد التذكير.', 'عند الموعد يظهر تنبيه داخل النظام، ومهام اليوم تظهر في الرئيسية.'],
      'شاشة "المهام والمواعيد" تعرض كل مهامك كقائمة أو تقويم.' ] },
    { id: 'distribution', title: 'توزيع العملاء على الموظفين', keys: 'توزيع تلقائي يدوي اسناد', body: [
      'الإعدادات ← توزيع العملاء: اختر يدوي (المدير يوزّع) أو تلقائي بالتساوي.',
      'الموظف "غير متاح" أو في إجازة لا يصله عملاء جدد في التوزيع التلقائي. الحالة والإجازات من شاشة الفريق.' ] },
  ] },
  { group: 'عروض الأسعار', topics: [
    { id: 'quote', title: 'إنشاء عرض سعر', keys: 'كوتيشن عرض خصم ضريبة', body: [
      ['من بطاقة الصفقة ← العروض ← "+ عرض سعر"، أو من شاشة "عروض الأسعار".', 'أضف البنود: اختر منتجاً أو اكتب الوصف، ثم الكمية وسعر الوحدة. يمكنك كتابة الإجمالي والنظام يحسب سعر الوحدة.', 'الخصم على البند أو على الإجمالي، كنسبة % أو مبلغ ثابت (اضغط على الرمز للتبديل).', 'اختر لغة العرض ثم "معاينة" ومنها "طباعة / PDF" أو الحفظ PDF.'],
      'البند "اشتراك سنوي" يظهر في جدول والرسوم "لمرة واحدة" في جدول آخر تلقائياً.' ] },
    { id: 'quote-template', title: 'شكل عرض السعر (القالب)', keys: 'نموذج قالب شعار غلاف شروط', body: [
      'الإعدادات ← نموذج عرض السعر: الغلاف، المقدمة، صفحة المميزات، الشروط، الألوان، وشكل رقم العرض.',
      'المعاينة بجانب الإعدادات تعرض بيانات تجريبية بين أقواس مثل [اسم العميل]، وتُستبدل ببيانات العميل الحقيقية في العرض الفعلي.' ] },
    { id: 'approvals', title: 'الموافقات على العروض والعقود', keys: 'موافقة مدير اعتماد', body: [
      'الإعدادات تحدد متى يحتاج العرض أو العقد موافقة (دائماً، أو عند خصم أو مبلغ أعلى من حد معيّن).',
      'الموافقة تتبع هيكل الفريق: الطلب يذهب لمدير الموظف. الموظف الذي ليس له مدير لا يحتاج موافقة.',
      'لتفعيلها على موظف: شاشة الفريق ← حدد "المدير" له.' ] },
  ] },
  { group: 'العقود والمستحقات', topics: [
    { id: 'contract', title: 'إنشاء عقد وطباعته', keys: 'عقد توقيع مسودة طباعة', body: [
      ['من بطاقة الصفقة ← العقود ← "+ عقد جديد"، أو من حساب العميل.', 'اكتب عنوان العقد وقيمته ومدته، وراجع بيانات الطرف الآخر (السجل، الرقم الضريبي، المفوض بالتوقيع، العنوان).', 'قسّم القيمة على دفعات بتواريخها.', 'اضغط "طباعة / حفظ PDF" للحصول على العقد جاهزاً من قالب شركتك.'],
      'العقد يمر بثلاث حالات: مسودة ← مُرسل ← موقّع. المستحقات والتذكيرات تبدأ بعد "موقّع".' ] },
    { id: 'contract-template', title: 'قالب العقد والمتغيرات', keys: 'قالب بنود متغير رقم ضريبي نقط', body: [
      'الإعدادات ← قالب العقد: المقدمة والبنود وشكل العقد.',
      'المتغيرات مثل {{company_tax}} تُستبدل تلقائياً ببيانات شركتك أو العميل. أدرجها من الأزرار أعلى مربع النص بدل كتابتها.',
      'إن ظهرت نقط (............) في العقد فالخانة المقابلة فارغة: متغيرات company_ تُملأ من بيانات الشركة، ومتغيرات client_ من حساب العميل.' ] },
    { id: 'dues', title: 'المستحقات وتسجيل الدفع', keys: 'دفعة مستحق تحصيل ايصال تحويل', body: [
      'شاشة "العقود والمستحقات" ← "المستحقات" تعرض المتأخر والمستحق اليوم والقادم.',
      ['اضغط "تم الدفع" عند الدفعة.', 'اكتب تاريخ الدفع وطريقته وملاحظة إن أردت.', 'أرفق صورة التحويل (اختياري) وتُحفظ ضمن مستندات العميل.'] ] },
  ] },
  { group: 'العملاء', topics: [
    { id: 'customer', title: 'حساب العميل', keys: 'عميل مستندات ملفات ضمان', body: [
      'شاشة "العملاء" فيها من كسبت معهم صفقة. داخل الحساب: الصفقات، العقود، المستحقات، المستندات (سجل تجاري، بطاقة ضريبية...)، والنشاط.',
      'عدّل اسم الشركة والأشخاص والعنوان والبيانات القانونية من نفس الشاشة، وتُستخدم مباشرة في العقود.' ] },
  ] },
  { group: 'المحادثات والقنوات', topics: [
    { id: 'whatsapp', title: 'ربط واتساب', keys: 'واتساب ربط رقم QR تطبيق', body: [
      ['الإعدادات ← التكاملات ← واتساب بيزنس ← "ربط حساب واتساب للأعمال".', 'سجّل الدخول بحساب فيسبوك الذي يدير نشاطك التجاري واختر الرقم.', 'إن كان الرقم يعمل على تطبيق واتساب بيزنس سيطلب منك مسح رمز QR من التطبيق، ويبقى التطبيق يعمل على الموبايل مع النظام.'],
      'بعد الربط تصل رسائل العملاء إلى "المحادثات" ويرد الفريق منها.' ] },
    { id: 'wa-24h', title: 'قاعدة الـ 24 ساعة والقوالب', keys: 'قالب template 24 ساعة رسالة', body: [
      'واتساب يسمح بالرد الحر خلال 24 ساعة من آخر رسالة أرسلها العميل.',
      'بعد 24 ساعة، أو لبدء محادثة مع عميل لم يراسلك، يجب استخدام قالب رسالة معتمد من ميتا. أنشئ القوالب من شاشة ربط واتساب.',
      'رسائل القوالب عليها رسوم من ميتا تُدفع من حساب واتساب الخاص بشركتك. القيد على الإرسال من النظام فقط، وتطبيق الموبايل يعمل كالمعتاد.' ] },
    { id: 'facebook', title: 'ربط فيسبوك وإنستغرام', keys: 'فيسبوك انستغرام اعلانات تعليقات', body: [
      ['الإعدادات ← التكاملات ← فيسبوك وإنستغرام ← "إضافة أو تحديث الصفحات".', 'اختر الصفحات، ثم فعّل لكل صفحة ما تريد استقباله: نماذج الإعلانات، التعليقات.', 'اختر هل يدخل كل مصدر إلى "للمراجعة" أولاً أم إلى البايبلاين مباشرة.'] ] },
    { id: 'review', title: 'شاشة "للمراجعة"', keys: 'مراجعة وارد تحويل تجاهل', body: [
      'ما يصل من التعليقات والبريد والنماذج (حسب إعدادك) يظهر هنا مع مصدره.',
      'اضغط "تحويل للبايبلاين" لإدخاله البايبلاين بعد إكمال بياناته، أو "تجاهل" لإخفائه.' ] },
    { id: 'email-intake', title: 'استقبال العملاء من البريد', keys: 'ايميل تحويل بريد', body: [
      'الإعدادات ← التكاملات ← البريد الإلكتروني: فعّل الاستقبال وانسخ العنوان الخاص بشركتك.',
      'حوّل (Forward) إليه الرسائل من بريدك، أو اجعله مستقبلاً لنماذج موقعك، فتدخل كعملاء محتملين.' ] },
    { id: 'api', title: 'ربط موقعك أو تيك توك أو نظام آخر', keys: 'api مفتاح زابير تيك توك موقع', body: [
      'الإعدادات ← التكاملات ← موقعك وأنظمة أخرى (API): أنشئ مفتاحاً واستخدم الرابط المعروض لإرسال العملاء من نموذج موقعك أو عبر Zapier (ومنه تيك توك).',
      'المفتاح يظهر مرة واحدة عند إنشائه، فاحفظه في مكان آمن. يمكنك إلغاؤه في أي وقت.' ] },
    { id: 'library', title: 'المكتبة وإرسال المواد', keys: 'بروشور ملفات مكتبة ارسال', body: [
      'المكتبة تحفظ البروشورات والعروض التقديمية. المدير يضيف الملفات والموظفون يشاهدون ويرسلون.',
      'من بطاقة الصفقة ← المواد ← "إرسال مواد": اختر الملفات وأرسلها بالبريد أو كرابط على واتساب. يظهر لك هل فتحها العميل.' ] },
    { id: 'ai', title: 'مساعد الذكاء الاصطناعي', keys: 'ذكاء اصطناعي claude رد مقترح', body: [
      'الإعدادات ← التكاملات ← مساعد الذكاء الاصطناعي: أدخل مفتاح Claude الخاص بشركتك واكتب تعليماتك.',
      'في المحادثة يقيّم المساعد العميل ويقترح رداً. الرد لا يُرسل تلقائياً: الموظف يراجعه ثم يرسله.' ] },
  ] },
  { group: 'الفريق والحساب', topics: [
    { id: 'team', title: 'إضافة موظف وتحديد صلاحياته', keys: 'مستخدم دعوة دور صلاحيات مدير', body: [
      ['الفريق والصلاحيات ← "إضافة موظف".', 'اكتب الاسم والبريد واختر الدور والمدير المباشر.', 'تصله دعوة بالبريد ليختار كلمة السر بنفسه.'],
      'الدور يحدد ما يراه: "الخاصة به فقط"، "فريقه"، أو "الكل". يمكنك إنشاء أدوار جديدة بصلاحيات مخصصة.' ] },
    { id: 'subscription', title: 'الاشتراك والدفع', keys: 'باقة ترقية تجديد دفع انستاباي', body: [
      'الإعدادات ← الاشتراك: الباقة الحالية وتاريخ انتهائها، والترقية أو التجديد أو إضافة مستخدمين.',
      ['اختر ما تريد فيظهر المبلغ المطلوب وطرق الدفع.', 'حوّل المبلغ وأرفق صورة التحويل.', 'يُفعَّل بعد مراجعة الإدارة للتحويل.'] ] },
    { id: 'branding', title: 'شعار الشركة وألوان النظام', keys: 'لوجو شعار لون ثيم', body: [
      'الإعدادات ← بيانات الشركة: ارفع الشعار واختر لوناً من الألوان الجاهزة. يظهر الشعار في النظام وفي العروض والعقود.' ] },
    { id: 'security', title: 'أمان الحساب', keys: 'امان حماية اختراق كلمة سر', body: [
      ['استخدم كلمة سر طويلة لا تستخدمها في مكان آخر.', 'لكل موظف حسابه الخاص، ولا تشاركوا حساباً واحداً.', 'عند ترك موظف للعمل أوقف حسابه من شاشة الفريق فوراً.', 'بعد عدة محاولات دخول خاطئة يُقفل الحساب 15 دقيقة تلقائياً.'] ] },
  ] },
];

const en = [
  { group: 'Getting started', topics: [
    { id: 'start', title: 'Where do I start?', keys: 'first setup begin', body: [
      'Set the system up in this order; each step takes minutes:',
      ['Settings > Company details: company name, address, commercial register and tax number. Quotes and contracts print them.',
        'Team & permissions: add your people, each with a role and a manager.',
        'Pipeline: review the stages and change them to match how you sell.',
        'Settings > Integrations: connect WhatsApp, Facebook and the other channels.',
        'Add your first lead, or import your leads from Excel.'] ] },
    { id: 'terms', title: 'Lead, deal, contact, customer: what is what?', keys: 'lead deal customer contact', body: [
      'A lead (deal) is an open sale moving through the pipeline until it is won or lost.',
      'A contact is the person (name, phone, email). One contact can have several deals.',
      'A customer is the account opened when the first deal is won. It holds contracts, payments due, documents and all the deals.' ] },
    { id: 'lang', title: 'Language and password', keys: 'arabic english password', body: [
      'At the bottom of the side menu: the language link, and "Change password".',
      'Changing your password signs your other devices out; the one you are on stays signed in.',
      'Forgot it? On the sign-in screen choose "Forgot password" and a link is emailed to you.' ] },
  ] },
  { group: 'Leads and the pipeline', topics: [
    { id: 'add-lead', title: 'Add a lead', keys: 'new lead add', body: [
      ['From "Leads" or "Pipeline" choose "+ Lead".', 'Enter the name and phone (and company, if any) and save.', 'A phone number that already exists is linked to the same contact instead of being duplicated.'] ] },
    { id: 'import', title: 'Import leads from Excel', keys: 'excel csv import export', body: [
      ['In "Leads" choose "Import".', 'Download the sample file and fill the same columns: name, phone, email, company, value, source.', 'Upload it and review the result before confirming.'],
      '"Export to Excel" downloads the list as it is filtered.' ] },
    { id: 'card', title: 'The deal card', keys: 'card tabs follow-up activity', body: [
      'Click a deal to open its card. One side holds the client and deal details; the other has tabs:',
      ['Follow-up: tasks and meetings, with the activity log and notes under them.', 'WhatsApp: the chat with the client (shown when there is a number).', 'Quotes: the quotes of this deal.', 'Contracts and Documents: available from the first stage.', 'Materials: library files you sent.'],
      'The number on a tab is a count; it is highlighted when something waits for you (a late task, an unread message, an approval).' ] },
    { id: 'stages', title: 'Moving, winning and losing a deal', keys: 'stage drag won lost reason', body: [
      'Drag the card to the next stage in the pipeline, or change "Stage" inside the card.',
      'Moving it to the won stage opens an account under "Customers". Losing it asks for the reason; a lost deal can be reopened.',
      'To change the stages themselves, use "Manage stages" above the pipeline (needs permission).' ] },
    { id: 'tasks', title: 'Tasks and reminders', keys: 'task meeting reminder calendar', body: [
      ['Deal card > Follow-up > "+ Task / meeting".', 'Choose the type, the time, and when to be reminded.', 'A reminder appears in the app at that time; today\'s tasks show on the dashboard.'],
      '"Tasks & calendar" shows all of yours as a list or a calendar.' ] },
    { id: 'distribution', title: 'Sharing leads among the team', keys: 'distribution automatic manual assign', body: [
      'Settings > Lead distribution: manual (a manager assigns) or automatic in equal turns.',
      'Someone marked "not available" or on leave is skipped by automatic distribution. Both are set on the Team screen.' ] },
  ] },
  { group: 'Quotes', topics: [
    { id: 'quote', title: 'Create a quote', keys: 'quotation discount tax', body: [
      ['Deal card > Quotes > "+ Quote", or from the "Quotes" screen.', 'Add lines: pick a product or type a description, then quantity and unit price. You may type the line total and let the system work out the unit price.', 'Discount on a line or on the total, as a % or a fixed amount (click the symbol to switch).', 'Choose the language, then "Preview" to print or save as PDF.'],
      'Yearly subscription lines and one-time fees are printed in separate tables.' ] },
    { id: 'quote-template', title: 'How the quote looks (template)', keys: 'template logo cover terms', body: [
      'Settings > Quote template: cover, introduction, features page, terms, colours and the quote number format.',
      'The preview shows sample details in brackets such as [Client name]; a real quote prints the client\'s own details.' ] },
    { id: 'approvals', title: 'Approvals for quotes and contracts', keys: 'approval manager', body: [
      'Settings decide when a quote or contract needs approval (always, or above a discount or an amount).',
      'Approval follows the team structure: the request goes to the employee\'s manager. Someone with no manager needs no approval.',
      'To make it apply to an employee, set their "Manager" on the Team screen.' ] },
  ] },
  { group: 'Contracts and payments due', topics: [
    { id: 'contract', title: 'Create and print a contract', keys: 'contract sign draft print', body: [
      ['Deal card > Contracts > "+ New contract", or from the customer account.', 'Enter the title, value and period, and check the other party\'s details (register, tax number, signatory, address).', 'Split the value into payments with their dates.', 'Choose "Print / save PDF" to get the contract from your company template.'],
      'A contract is a draft, then sent, then signed. Payments due and reminders start once it is signed.' ] },
    { id: 'contract-template', title: 'Contract template and placeholders', keys: 'template clauses placeholder tax dots', body: [
      'Settings > Contract template: introduction, clauses and look.',
      'Placeholders such as {{company_tax}} are replaced with your company\'s or the client\'s details. Insert them with the buttons above the text box.',
      'Dots (............) in a contract mean the matching field is empty: company_ placeholders come from Company details, client_ ones from the customer account.' ] },
    { id: 'dues', title: 'Payments due and marking one paid', keys: 'payment due receipt transfer', body: [
      '"Contracts and dues" > "Payments due" lists what is late, due today and upcoming.',
      ['Choose "Mark paid" on the payment.', 'Enter the date, how it was paid, and a note if you like.', 'Attach the transfer slip (optional); it is kept among the customer\'s documents.'] ] },
  ] },
  { group: 'Customers', topics: [
    { id: 'customer', title: 'The customer account', keys: 'customer documents files warranty', body: [
      '"Customers" lists everyone you won a deal with. Inside: deals, contracts, payments due, documents (commercial register, tax card...) and activity.',
      'Company name, people, address and legal details are edited there and used directly in contracts.' ] },
  ] },
  { group: 'Conversations and channels', topics: [
    { id: 'whatsapp', title: 'Connect WhatsApp', keys: 'whatsapp connect number QR app', body: [
      ['Settings > Integrations > WhatsApp Business > "Connect a WhatsApp Business account".', 'Sign in with the Facebook account that manages your business and choose the number.', 'A number that runs on the WhatsApp Business app asks you to scan a QR code from the app; the app keeps working on the phone alongside the CRM.'],
      'Customer messages then arrive in "Inbox" and the team replies from there.' ] },
    { id: 'wa-24h', title: 'The 24-hour rule and templates', keys: 'template 24 hours message', body: [
      'WhatsApp allows free replies for 24 hours after the customer\'s last message.',
      'After that, or to start a chat with someone who has not written to you, an approved message template is required. Create templates on the WhatsApp connection screen.',
      'Meta charges for template messages on your company\'s own WhatsApp account. The rule applies to sending from the CRM; the mobile app works as usual.' ] },
    { id: 'facebook', title: 'Connect Facebook and Instagram', keys: 'facebook instagram ads comments', body: [
      ['Settings > Integrations > Facebook and Instagram > "Add or refresh Pages".', 'Choose the Pages, then switch on what each should bring in: lead ad forms, comments.', 'Choose whether each source goes to "To review" first or straight to the pipeline.'] ] },
    { id: 'review', title: 'The "To review" screen', keys: 'review intake convert ignore', body: [
      'Comments, emails and form entries (as you set them) arrive here with their source.',
      'Choose "Move to pipeline" to move one into the pipeline once its details are complete, or "Ignore" to hide it.' ] },
    { id: 'email-intake', title: 'Leads from email', keys: 'email forward', body: [
      'Settings > Integrations > Email: switch it on and copy your company\'s own address.',
      'Forward messages to it from your mailbox, or make it the recipient of your website forms, and they come in as leads.' ] },
    { id: 'api', title: 'Your website, TikTok or another system', keys: 'api key zapier tiktok website', body: [
      'Settings > Integrations > Other systems (API and webhooks): create a key and use the address shown to send leads from a website form or through Zapier (which covers TikTok).',
      'The key is shown once, when it is created: keep it somewhere safe. You can revoke it at any time.' ] },
    { id: 'library', title: 'The library and sending materials', keys: 'brochure files library send', body: [
      'The library keeps brochures and presentations. A manager adds files; employees view and send them.',
      'Deal card > Materials > "Send materials": pick files and send them by email or as a WhatsApp link. You can see whether the client opened them.' ] },
    { id: 'ai', title: 'The AI assistant', keys: 'ai claude suggested reply', body: [
      'Settings > Integrations > AI assistant: enter your company\'s own Claude key and write your instructions.',
      'In a chat the assistant rates the lead and drafts a reply. Nothing is sent by itself: the employee reviews it and sends it.' ] },
  ] },
  { group: 'Team and account', topics: [
    { id: 'team', title: 'Add an employee and set permissions', keys: 'user invite role permissions manager', body: [
      ['Team & permissions > "Add user".', 'Enter the name and email, choose the role and the direct manager.', 'They receive an invitation by email and choose their own password.'],
      'The role decides what they see: their own records, their team\'s, or everything. You can create roles with custom permissions.' ] },
    { id: 'subscription', title: 'Subscription and payment', keys: 'plan upgrade renew pay', body: [
      'Settings > Subscription: your plan and when it ends, and upgrading, renewing or adding users.',
      ['Choose what you want; the amount and the payment methods are shown.', 'Transfer the amount and attach the transfer receipt.', 'It is switched on after the transfer is reviewed.'] ] },
    { id: 'branding', title: 'Company logo and colours', keys: 'logo colour theme', body: [
      'Settings > Company details: upload the logo and pick one of the ready colours. The logo shows in the app and on quotes and contracts.' ] },
    { id: 'security', title: 'Keeping the account safe', keys: 'security password protect', body: [
      ['Use a long password that you use nowhere else.', 'Give each employee their own account; do not share one.', 'When someone leaves, switch their account off on the Team screen at once.', 'After several wrong passwords in a row the account rests for 15 minutes.'] ] },
  ] },
];

export const helpContent = (lang) => (lang === 'en' ? en : ar);
