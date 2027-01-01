// The guide inside the app. A topic has a title, search words, and a body of paragraphs (strings) and steps (arrays).
// A label key in double square brackets is replaced with that button's or field's label in the reader's language, so the guide always names
// things exactly as the screens do. Keep it in step with the screens: a guide that names a button that is not there
// is worse than none.
const ar = [
  { group: 'البداية', topics: [
    { id: 'start', title: 'من أين أبدأ؟ (تجهيز النظام خطوة بخطوة)', keys: 'بداية اول مرة تجهيز اعداد', body: [
      'جهّز النظام بهذا الترتيب. كل خطوة مشروحة بالتفصيل في موضوعها:',
      ['[[nav.settings]] ← [[set.tab.company]]: بيانات شركتك وشعارها ولون النظام.',
        '[[nav.team]]: أضف الموظفين وحدد دور كل واحد ومديره.',
        '[[nav.pipeline]] ← [[pipe.manageStages]]: عدّل المراحل لتناسب طريقة بيعك.',
        '[[nav.quotes]] ← [[q.products]]: أضف منتجاتك وأسعارها.',
        '[[nav.settings]] ← [[set.tab.quoteTemplate]] و[[set.tab.contractTemplate]]: شكل العرض ونص العقد.',
        '[[nav.settings]] ← [[set.tab.integrations]]: اربط واتساب وفيسبوك وباقي القنوات.',
        'أضف أول عميل محتمل، أو استورد عملاءك من Excel.'] ] },
    { id: 'terms', title: 'العميل المحتمل، الصفقة، جهة الاتصال، العميل: ما الفرق؟', keys: 'ليد ديل كاستمر جهة اتصال مصطلحات', body: [
      'العميل المحتمل (الصفقة): فرصة بيع مفتوحة تتحرك بين مراحل البايبلاين حتى تُكسب أو تُخسر.',
      'جهة الاتصال: الشخص نفسه (الاسم والهاتف والبريد). قد يكون له أكثر من صفقة، وكلها تظهر تحته.',
      'الشركة: الجهة التي يعمل بها الشخص. تجمع كل أشخاصها وصفقاتهم.',
      'العميل: حساب يُفتح تلقائياً عند كسب أول صفقة، وفيه العقود والمستحقات والمستندات وكل صفقاته السابقة والجديدة.' ] },
    { id: 'screens', title: 'شاشات النظام باختصار', keys: 'قائمة شاشات منيو', body: [
      '[[nav.dashboard]]: أرقام الشهر، المهام المتأخرة، أداء الموظفين ومصادر العملاء.',
      '[[nav.pipeline]]: الصفقات كبطاقات تُسحب بين المراحل. الأيقونتان بجانب العنوان تبدّلان بين الأعمدة و[[view.list]]: نفس الصفقات كجدول مع فلاتر وتصدير.',
      '[[nav.quotes]]: كل العروض، ومعها تبويب [[q.products]]. [[nav.tasks]]: المهام كقائمة أو تقويم.',
      '[[nav.customers]] و[[nav.contacts]] و[[nav.contracts]]: حسابات العملاء، الأشخاص والشركات، والعقود مع مستحقاتها.',
      '[[nav.inbox]]: محادثات واتساب. [[nav.review]]: ما وصل من القنوات وينتظر التحويل لصفقة. [[nav.library]]: ملفات التسويق.',
      '[[nav.team]] و[[nav.settings]]: الموظفون والصلاحيات وإعدادات الشركة. تظهر لمن يملك الصلاحية فقط.' ] },
    { id: 'lang', title: 'تغيير اللغة وكلمة المرور', keys: 'انجليزي عربي باسورد كلمة سر نسيت', body: [
      'دائرة حسابك أعلى الشاشة بجانب الجرس: تغيير اللغة، [[acct.changePassword]]، [[nav.help]]، و[[app.logout]]. على الموبايل تجدها تحت [[nav.more]].',
      'عند تغيير كلمة المرور تخرج كل أجهزتك الأخرى تلقائياً ويبقى الجهاز الحالي.',
      'نسيت كلمة المرور؟ في شاشة الدخول اضغط [[auth.forgot]] ويصلك رابط على بريدك.' ] },
  ] },

  { group: 'العملاء المحتملون والبايبلاين', topics: [
    { id: 'add-lead', title: 'إضافة عميل محتمل', keys: 'ليد جديد اضافة صفقة', body: [
      ['من [[nav.pipeline]] اضغط [[pipe.addLead]].',
        'اكتب [[lead.name]] و[[lead.phone]]، ثم [[lead.company]] و[[lead.value]] و[[lead.source]] إن وُجدت.',
        'اختر [[lead.stage]] و[[lead.owner]] واحفظ.'],
      'إذا كان رقم الهاتف مسجلاً من قبل تُضاف الصفقة لنفس جهة الاتصال بدل تكرارها، ويظهر لك تنبيه بذلك.',
      'يمكنك أيضاً إضافة صفقة مباشرة داخل مرحلة معيّنة من زر "+" أعلى عمود المرحلة.' ] },
    { id: 'card', title: 'بطاقة الصفقة: كل ما فيها', keys: 'كرت تابات متابعة نشاط بطاقة', body: [
      'اضغط على أي صفقة لفتح بطاقتها. جهة فيها بيانات [[lead.contact]] و[[lead.deal]]، والجهة الأخرى تبويبات:',
      ['[[lead.tab.follow]]: [[lead.tasks]]، وتحتها [[lead.activity]] حيث تكتب الملاحظات وتسجل المكالمات.',
        '[[lead.chat]]: محادثة واتساب مع العميل، وترد منها مباشرة.',
        '[[lead.tab.quotes]]: عروض الأسعار لهذه الصفقة وزر [[q.new]].',
        '[[da.contracts]]: عقد العميل وزر [[ctr.add]]، متاح من أول مرحلة.',
        '[[files.title]]: السجل التجاري والبطاقة الضريبية وأي مرفق.',
        '[[lead.tab.materials]]: ما أرسلته من المكتبة وهل فتحه العميل.'],
      'الرقم على التبويب هو العدد، ويتلوّن عند وجود شيء ينتظرك: مهمة متأخرة، رسالة غير مقروءة، أو عرض/عقد بانتظار موافقة.',
      'النوافذ تُغلق من علامة ✕ فقط، حتى لا تضيع بياناتك بضغطة خارجها.' ] },
    { id: 'stages', title: 'تعديل مراحل البايبلاين', keys: 'مرحلة مراحل اضافة ترتيب بايبلاين', body: [
      ['من [[nav.pipeline]] اضغط [[pipe.manageStages]] (تحتاج صلاحية [[perm.pipeline.manage]]).',
        'غيّر اسم أي مرحلة، أو رتّبها بالأسهم، أو أضف مرحلة جديدة.',
        'لكل مرحلة نوع: [[stage.kind.open]]، [[stage.kind.won]]، أو [[stage.kind.lost]]. النوع هو الذي يحدد ماذا يحدث للصفقة عند وصولها.'],
      'لا تُحذف مرحلة فيها صفقات. انقل صفقاتها أولاً.' ] },
    { id: 'move', title: 'تحريك الصفقة وكسبها أو خسارتها', keys: 'سحب كسب خسارة سبب اعادة فتح', body: [
      'اسحب البطاقة إلى المرحلة التالية، أو غيّر [[lead.stage]] من داخل البطاقة.',
      'الكسب: عند السحب يظهر أسفل الشاشة مكان للإفلات "تم التعاقد". تنتقل الصفقة لمرحلة الكسب ويُفتح للعميل حساب في [[nav.customers]].',
      'الخسارة: أفلتها في مكان "خسرنا الصفقة" واختر [[lost.reason]]. الأسباب تظهر في [[nav.dashboard]] لتعرف لماذا تخسر.',
      'الصفقة الخاسرة لا تُحذف: افتحها من فلتر [[leads.st.lost]] واضغط [[lost.reopen]].' ] },
    { id: 'filter', title: 'البحث والفلترة والتصدير', keys: 'بحث فلتر تصدير اكسل', body: [
      'في [[nav.pipeline]] اختر [[view.list]] (الأيقونة بجانب العنوان): ابحث بالاسم أو الهاتف أو الشركة، وفلتر حسب المرحلة والموظف والمصدر والحالة (مفتوحة / مكسوبة / خاسرة).',
      '[[leads.export]] ينزّل القائمة كما هي بعد الفلترة.' ] },
    { id: 'import', title: 'استيراد العملاء من Excel', keys: 'اكسل csv استيراد ملف', body: [
      ['في [[nav.pipeline]] اختر [[view.list]] ثم اضغط [[imp.button]].',
        'اضغط [[imp.template]] واملأ الملف بنفس الأعمدة.',
        'احفظه من Excel بصيغة CSV UTF-8 ثم ارفعه.',
        'طابق كل عمود في ملفك بالحقل المناسب، وراجع المعاينة.',
        'اضغط [[imp.run]]. يظهر لك كم أُضيف وكم تم تخطيه.'],
      'الحد 2000 صف في المرة. الرقم الذي له صفقة مفتوحة يُتخطى ولا يتكرر.' ] },
    { id: 'custom-fields', title: 'الحقول المخصصة', keys: 'حقل مخصص اضافي خانة', body: [
      ['[[nav.settings]] ← [[set.tab.fields]] ← [[set.addField]].',
        'اكتب [[set.label]] واختر [[set.type]] (نص، رقم، تاريخ، قائمة...).',
        'حدد [[set.appliesTo]]: [[set.entity.lead]] أو [[set.entity.contact]].'],
      'الحقل يظهر في البطاقة تحت [[lead.custom]]. عند حذفه لا تظهر القيم المدخلة سابقاً.' ] },
    { id: 'distribution', title: 'توزيع العملاء على الموظفين', keys: 'توزيع تلقائي يدوي اسناد دور', body: [
      '[[nav.settings]] ← [[set.tab.distribution]]. يُطبَّق على العملاء الذين يصلون تلقائياً (واتساب، إعلانات، بريد، API).',
      ['[[dist.method]]: يدوي (يبقى العميل غير مخصص حتى يوزعه المدير) أو تلقائي (يذهب للموظف التالي المتاح بالدور).',
        '[[dist.pool]]: اختر من يشارك. إن لم تختر أحداً يشارك كل الموظفين الفعّالين.',
        '[[dist.bySource]]: خصص موظفين لمصدر معيّن، مثل إعلانات فيسبوك لفريق محدد.'],
      'الموظف غير المتاح أو الذي في إجازة اليوم يُتخطى تلقائياً. انظر "التوفر والإجازات".' ] },
  ] },

  { group: 'المهام والتذكيرات', topics: [
    { id: 'tasks', title: 'إضافة مهمة أو موعد', keys: 'مهمة موعد اجتماع مكالمة', body: [
      ['من بطاقة الصفقة ← [[lead.tab.follow]] ← [[task.add]]، أو من [[nav.tasks]].',
        'اكتب [[task.title]] واختر [[task.type]]: [[task.type.task]]، [[task.type.call]]، أو [[task.type.meeting]].',
        'حدد [[task.due]] و[[task.assignee]]، واختر [[task.remind]]: في الموعد أو قبله بدقائق أو ساعات أو يوم.'],
      'في [[nav.tasks]] بدّل بين [[task.list]] و[[task.calendar]]، وبين [[task.mine]] و[[task.everyone]] (للمدير).',
      'علّم المهمة [[task.done]] عند إنجازها. الصفقة التي ليس لها مهمة قادمة تظهر عليها علامة في البايبلاين.' ] },
    { id: 'reminders', title: 'التذكيرات والتنبيهات', keys: 'تذكير تنبيه اشعار بريد', body: [
      'عند موعد التذكير تظهر نافذة صغيرة أسفل الشاشة: [[rem.open]] لفتح الصفقة، [[rem.done]] لإنهاء المهمة، [[rem.snooze]] للتأجيل، أو [[rem.dismiss]].',
      'الجرس أعلى الشاشة يجمع التنبيهات: رسائل جديدة، عملاء وُزّعوا عليك، وطلبات موافقة.',
      'من الجرس ← [[rem.prefs]]: اختر [[rem.mailEach]] أو [[rem.mailDigest]].',
      'فعّل إشعارات المتصفح لتصلك التذكيرات والنظام في تبويب آخر.' ] },
  ] },

  { group: 'المنتجات', topics: [
    { id: 'products', title: 'إضافة منتج وخصائصه', keys: 'منتج سعر خصائص مميزات', body: [
      ['[[nav.quotes]] ← [[q.products]] ← [[p.new]] (تحتاج صلاحية [[perm.products.manage]]).',
        'اكتب [[p.nameAr]] و[[p.nameEn]]، و[[p.descAr]] و[[p.descEn]]، حتى يصدر العرض بأي من اللغتين.',
        'اكتب [[p.price]] واختر [[p.billing]]: اشتراك سنوي أو لمرة واحدة.',
        'في [[p.features]] اضغط [[p.addFeature]] لكل ميزة: اسمها ووصفها باللغتين.'],
      'خصائص المنتج تظهر تلقائياً في عرض السعر عند إضافة المنتج، في صفحة الخصائص (إن كانت مفعّلة في النموذج).',
      '[[p.clone]] يفتح منتجاً جديداً بنفس البيانات لتعدّل عليه. حذف المنتج لا يغيّر العروض السابقة.' ] },
  ] },

  { group: 'عروض الأسعار', topics: [
    { id: 'quote', title: 'إنشاء عرض سعر', keys: 'كوتيشن عرض سعر انشاء بنود', body: [
      ['من بطاقة الصفقة ← [[lead.tab.quotes]] ← [[q.new]]، أو من [[nav.quotes]].',
        'اختر [[q.lang]] و[[q.currency]]، وراجع [[q.issueDate]] و[[q.validUntil]].',
        'في كل بند: [[q.pickProduct]] أو اكتب الوصف، ثم [[q.qty]] و[[q.unit]] و[[q.price]].',
        'حدد [[q.billing]] لكل بند: [[q.recurring]] أو لمرة واحدة. يظهر كل نوع في جدول مستقل.',
        'اضغط [[q.addItem]] لبند جديد، واكتب [[q.notes]] إن أردت.',
        'احفظ، ثم [[q.preview]] ومنها [[q.print]].'],
      'سعر الوحدة يقبل الكسور. يمكنك كتابة [[q.lineTotal]] مباشرة والنظام يحسب سعر الوحدة منه.' ] },
    { id: 'quote-discount', title: 'الخصم والضريبة في عرض السعر', keys: 'خصم نسبة مبلغ ضريبة', body: [
      'الخصم على البند: في عمود الخصم اكتب النسبة، أو اضغط الرمز بجانبه ([[q.discFlip]]) لتكتب مبلغاً ثابتاً.',
      'الخصم على الإجمالي: خانة [[q.discountAll]] أسفل البنود، وتعمل بنفس الطريقة (نسبة أو مبلغ).',
      'يمكن الجمع بين خصم على البند وخصم على الإجمالي. [[q.tax]] تُحسب بعد الخصم.',
      'النسبة الافتراضية للضريبة تؤخذ من [[set.tab.company]] ← [[co.defaultTax]]، وتستطيع تغييرها في كل عرض.' ] },
    { id: 'quote-status', title: 'حالات العرض وطباعته', keys: 'حالة مرسل مقبول مرفوض طباعة pdf', body: [
      'العرض يبدأ [[q.status.draft]]، ثم تغيّره إلى [[q.status.sent]] و[[q.status.accepted]] أو [[q.status.rejected]].',
      'عند تحويله إلى [[q.status.accepted]] تصبح قيمة الصفقة هي إجمالي العرض.',
      '[[q.print]]: يفتح نافذة الطباعة. اختر "حفظ كـ PDF" والملف يحمل اسم العميل ورقم العرض.',
      'إن كان العرض يحتاج موافقة فالطباعة تُفتح بعد الموافقة. انظر "الموافقات".' ] },
    { id: 'quote-look', title: 'إعدادات عرض السعر 1: الشكل وبيانات الشركة', keys: 'نموذج قالب شكل لون شعار عرض السعر اعدادات', body: [
      '[[nav.settings]] ← [[set.tab.quoteTemplate]]. كل تغيير يظهر فوراً في المعاينة بجانبه، ولا يُحفظ شيء حتى تضغط [[common.save]].',
      ['[[qs.look]]: اختر [[qs.layout]] ([[qs.lay.classic]]، [[qs.lay.modern]]، [[qs.lay.minimal]])، ثم اللون، وارفع [[qt.logo]] (صورة PNG أو JPG أو WebP أقل من 400 كيلوبايت).',
        '[[qs.company]]: [[qs.showOnQuote]]، و[[qs.contactPlace]]: أعلى العرض، أسفل كل صفحة، أو لا تظهر. ومعها [[qs.showTaxNo]].',
        '[[qs.clientOnQuote]]: اختر ما يُكتب عن العميل في العرض.'],
      'المعاينة تعرض بيانات تجريبية بين أقواس مثل [اسم العميل]. في العرض الحقيقي تظهر بيانات العميل.' ] },
    { id: 'quote-table', title: 'إعدادات عرض السعر 2: جدول الأسعار والترقيم', keys: 'اعمدة جدول ترقيم رقم العرض صلاحية بادئة', body: [
      ['[[qs.table]] ← [[qs.columns]]: أظهر أو أخفِ الترقيم والكمية وسعر الوحدة والخصم.',
        '[[qs.rename]]: اكتب اسماً آخر لأي عمود، مثل "السعر / سنوي". اتركه فارغاً للاسم الافتراضي.',
        '[[qs.period]]: تُكتب بجانب سعر بنود الاشتراك فقط (سنوي أو شهري).'],
      ['[[qs.number]] ← [[qs.docTitle]]: الاسم المكتوب أعلى المستند، مثل "عرض سعر" أو "عرض فني ومالي".',
        '[[qs.prefix]] و[[qs.pad]]: شكل رقم العرض، مثل Q-0012.',
        '[[qs.numYear]] و[[qs.numEmp]] و[[qs.numSep]]: لرقم مثل Q-AG-2026-15. كود الموظف يُكتب له من [[nav.team]].',
        '[[qs.validDays]]: يُحسب تاريخ الصلاحية تلقائياً لكل عرض جديد. و[[qs.showValidity]] لإظهاره.'],
      'العدّاد واحد لكل الشركة، ورقم كل عرض يثبت عند إنشائه ولا يتغير بتغيير الإعدادات.' ] },
    { id: 'quote-terms', title: 'إعدادات عرض السعر 3: الشروط والتذييل والتوقيع', keys: 'شروط احكام تذييل توقيع ختم عرض السعر', body: [
      'في قسم [[qs.foot]]:',
      ['[[co.terms]]: اكتب شروطك مرة واحدة (مدة التنفيذ، طريقة الدفع، الضمان...). تُنسخ تلقائياً إلى خانة [[q.notes]] في كل عرض جديد، وتستطيع تعديلها داخل العرض نفسه.',
        'للنسخة الإنجليزية: بدّل لغة التحرير أعلى الصفحة واكتب الشروط بالإنجليزية.',
        '[[qs.showNotes]]: لإظهار الشروط في العرض المطبوع أو إخفائها.',
        '[[qs.footer]]: سطر ثابت أسفل العرض، مثل بيانات الحساب البنكي أو الموقع أو السجل التجاري.',
        '[[qs.sign]]: [[qs.sign.none]]، [[qs.sign.line]]، أو [[qs.sign.image]] مع [[qs.signName]].',
        '[[qs.showPrepared]]: يكتب اسم الموظف الذي أعدّ العرض.'],
      'تعديل الشروط الافتراضية لا يغيّر العروض القديمة: كل عرض يحتفظ بالشروط التي حُفظ بها.' ] },
    { id: 'quote-pages', title: 'إعدادات عرض السعر 4: الغلاف والصفحات الإضافية', keys: 'غلاف صفحات اقسام مقدمة مميزات عرض فني', body: [
      'في قسم [[qs.pages]] تبني عرضاً من عدة صفحات: غلاف، مقدمة، خصائص المنتجات، العرض المالي، الشروط.',
      ['[[qs.cover]]: اختر شكل الغلاف ([[qs.cv.frame]]، [[qs.cv.band]]، [[qs.cv.block]]) واكتب [[qs.coverSub]]. الغلاف يأخذ اسم العميل ورقم العرض والتواريخ تلقائياً.',
        'إن لم توجد أقسام اضغط [[qt.start]] لتحصل على أربعة أقسام جاهزة تعدّلها.',
        'لكل قسم: [[qt.sectionTitle]]، وزر [[qt.edit]] لكتابة المحتوى بمحرر نص (عناوين، خط عريض، قوائم، جداول).',
        '[[qt.newPage]]: ليبدأ القسم في صفحة مستقلة. [[qt.center]]: لصفحة محتواها في الوسط.',
        'رتّب الأقسام بـ [[qt.up]] و[[qt.down]]، وأخفِ قسماً بإلغاء [[qt.show]]، وأضف غيره بـ [[qt.add]].'],
      'قسم العرض المالي: جدول البنود والإجمالي يظهر تلقائياً تحت ما تكتبه. قسم الخصائص: تظهر فيه خصائص كل منتج موجود في العرض.',
      'داخل النص يمكنك إدراج بيانات تُملأ تلقائياً (اسم العميل، رقم العرض، الإجمالي...) من أزرار المتغيرات.',
      '[[qt.reset]] يزيل كل الأقسام ويعيد العرض لصفحة واحدة.' ] },
    { id: 'approvals', title: 'الموافقات على العروض والعقود', keys: 'موافقة مدير اعتماد طلب رفض', body: [
      'للعروض: [[set.tab.quoteTemplate]] ← [[ap.rule]]. اختر: [[ap.mode.off]]، [[ap.mode.always]]، أو [[ap.mode.rules]] مع [[ap.discOver]] و/أو [[ap.totalOver]].',
      'للعقود: [[set.tab.contractTemplate]] ← [[cap.rule]]. اختر: [[cap.mode.off]]، [[cap.mode.always]]، أو [[cap.mode.rules]] مع [[cap.over]].',
      ['الموظف يضغط [[ap.ask]] داخل العرض أو العقد.',
        'يصل الطلب لمديره المباشر (أو أي مدير أعلى)، ويظهر له في [[ap.mine]] ومع الجرس.',
        'المدير يضغط [[ap.approve]] أو [[ap.reject]] مع كتابة السبب.'],
      'الموافقة تتبع هيكل الفريق: الموظف الذي ليس له مدير لا يحتاج موافقة. لتطبيقها عليه حدد له [[team.manager]] من [[nav.team]].',
      'إن تغيّرت قيمة العرض أو العقد بعد الموافقة يُطلب من جديد. العقد الذي يحتاج موافقة لا يُعلَّم "مُرسل" أو "موقّع" قبلها.' ] },
  ] },

  { group: 'العقود', topics: [
    { id: 'contract', title: 'إنشاء عقد', keys: 'عقد انشاء جديد قيمة مدة', body: [
      ['من بطاقة الصفقة ← [[da.contracts]] ← [[ctr.add]]، أو من حساب العميل، أو من [[nav.contracts]] (تختار الصفقة أولاً).',
        'اكتب [[ctr.title]] و[[ctr.value]] و[[ctr.start]] و[[ctr.end]].',
        'راجع [[cst.party]]: [[cust.cr]]، [[cust.tax]]، [[cust.signatory]]، [[cust.legalAddress]]. ما تكتبه هنا يُحفظ في حساب العميل.',
        'قسّم القيمة على دفعات (انظر "خطة الدفع").',
        'حدد [[ctr.warranty]] إن وُجد: يصلك تنبيه قبل نهايته.'],
      'لعقد وُقّع على الورق قبل إدخاله علّم [[cst.signedAlready]] فتبدأ مستحقاته فوراً.',
      'إن اخترت عرض سعر للعقد تُكتب بنوده تلقائياً في العقد المطبوع.' ] },
    { id: 'contract-payments', title: 'خطة الدفع (الدفعات)', keys: 'دفعات اقساط خطة دفع تقسيم', body: [
      ['في نافذة العقد: [[sch.split]] عدد الدفعات وكل كم شهر، ثم اضغط [[sch.make]].',
        'عدّل تاريخ ومبلغ كل دفعة كما تريد، واكتب بيانها (مثل: عند التوقيع).',
        'اضغط [[sch.add]] لدفعة إضافية.'],
      'النظام ينبهك إن كان [[sch.total]] يختلف عن قيمة العقد.',
      'الدفعات تظهر في العقد المطبوع في مكان "خطة الدفع"، وتصير مستحقات بعد التوقيع.' ] },
    { id: 'contract-stages', title: 'حالات العقد وطباعته', keys: 'مسودة مرسل موقع توقيع طباعة عقد', body: [
      'العقد يمر بثلاث حالات: [[cst.draft]] ← [[cst.sent]] ← [[cst.signed]].',
      ['[[cst.draft]]: لا مستحقات ولا تذكيرات. عدّل كما تشاء.',
        '[[cd.print]]: يطبع العقد من قالب شركتك، والملف يحمل اسم العميل.',
        'بعد إرساله اضغط [[cst.markSent]]، وبعد توقيعه [[cst.markSigned]].',
        'عند التوقيع يسألك النظام إن كنت تريد تحويل الصفقة إلى مكسوبة.'],
      '[[cst.unsign]] يعيد العقد إلى "مُرسل" ويوقف مستحقاته وتذكيراته.' ] },
    { id: 'ct-basics', title: 'قالب العقد 1: الأساسيات والمقدمة', keys: 'قالب العقد اعدادات عنوان مقدمة لغة الطرفان', body: [
      '[[nav.settings]] ← [[set.tab.contractTemplate]]. تكتب نص العقد مرة واحدة، والنظام يملأ بيانات كل عميل وعقد. المعاينة بجانبه تتغير مع كل حرف.',
      ['[[cs.lang]]: عربي أو إنجليزي. تغيير اللغة يضع النص الجاهز باللغة الأخرى مكان نصك، فاختر اللغة قبل الكتابة.',
        '[[cs.docTitle]] و[[cs.subtitle]]: ما يُكتب أعلى العقد.',
        '[[cs.place]]: مثل "القاهرة - مصر".',
        '[[cs.intro]]: الفقرة التي تعرّف الطرف الأول والطرف الثاني.'],
      'اضغط [[common.save]] عند الانتهاء. التعديل يسري على العقود عند طباعتها من جديد.' ] },
    { id: 'ct-vars', title: 'قالب العقد 2: البيانات التي تُملأ تلقائياً', keys: 'متغير متغيرات نقط رقم ضريبي سجل تجاري مفوض', body: [
      'فوق مربعات النص قسم [[cs.vars]]. ضع المؤشر في النص حيث تريد البيان، ثم اضغط اسمه فيُدرج.',
      ['[[cs.g.company]]: اسم شركتك، السجل التجاري، الرقم الضريبي، المفوض بالتوقيع، العنوان، الهاتف، البريد. تؤخذ من [[set.tab.company]].',
        '[[cs.g.client]]: نفس البيانات للعميل، وتؤخذ من حساب العميل أو مما كتبته في نافذة العقد.',
        '[[cs.g.contract]]: عنوان العقد، [[cs.v.value]] بالأرقام وبالحروف، تاريخ ومكان التوقيع، البداية والنهاية.',
        '[[cs.g.blocks]]: [[cs.v.items]] (بنود العرض بكمياتها)، [[cs.v.payments]] (الدفعات بتواريخها)، [[cs.v.bank]]، و[[cs.v.contacts]] (مسؤول التواصل من كل طرف).'],
      'إذا ظهرت نقط (............) في العقد المطبوع فالخانة المقابلة فارغة. بيانات شركتك تُملأ من [[set.tab.company]]، وبيانات العميل من حسابه.',
      'انتبه عند التعديل اليدوي: بيان الشركة غير بيان العميل. مثلاً الرقم الضريبي لشركتك يُدرج من مجموعة [[cs.g.company]] وليس [[cs.g.client]].' ] },
    { id: 'ct-clauses', title: 'قالب العقد 3: إضافة البنود وتعديلها وترتيبها', keys: 'بند بنود شروط اضافة تعديل حذف ترتيب عقد', body: [
      'قسم [[cs.clauses]] فيه بنود العقد بالترتيب. الترقيم تلقائي: لا تكتب رقم البند.',
      ['إضافة بند: اضغط [[cs.addClause]]، واكتب [[cs.clauseTitle]] (مثل "مدة العقد") ثم [[cs.clauseText]].',
        'تعديل بند: اضغط [[cs.editText]] على البند لفتح نصه، عدّل، ثم [[cs.fold]] لطيّه.',
        'ترتيب البنود: الأسهم ↑ ↓ بجانب كل بند. الترقيم يتعدل تلقائياً.',
        'حذف بند: [[cs.remove]].'],
      'تنسيق النص: كل سطر فقرة مستقلة. ابدأ السطر بـ "- " (شرطة ثم مسافة) ليصير نقطة في قائمة. السطر الذي يبدأ برقم ونقطة مثل "1. " يصير بنداً فرعياً.',
      'داخل أي بند تستطيع إدراج البيانات التلقائية: مثلاً في بند المقابل المالي أدرج [[cs.v.value]] و[[cs.v.payments]] و[[cs.v.bank]].' ] },
    { id: 'ct-look', title: 'قالب العقد 4: الشكل والنسخ الاحتياطي', keys: 'شعار تذييل خط فاصل تصدير استيراد قالب', body: [
      ['قسم [[cs.look]]: [[cs.showLogo]]، [[cs.showFooter]] (نفس بيانات التواصل أسفل عرض السعر)، و[[cs.divider]].',
        '[[cs.export]]: ينزّل قالبك كملف تحتفظ به.',
        '[[cs.import]]: يحمّل قالباً من ملف. راجعه ثم اضغط [[common.save]].',
        '[[cs.reset]]: يستبدل نصك بالنص الجاهز في النظام.'],
      'بيانات الحساب البنكي تُكتب مرة واحدة في [[set.tab.company]] ← [[co.bank]]، كل معلومة في سطر، وتظهر في العقد حيث تدرج [[cs.v.bank]].' ] },
    { id: 'dues', title: 'المستحقات وتسجيل الدفع', keys: 'دفعة مستحق تحصيل ايصال تحويل متأخر', body: [
      '[[nav.contracts]] ← [[cp.view.dues]]: فلاتر [[due.f.open]]، [[due.f.overdue]]، [[due.f.upcoming]]، [[due.f.paid]]، مع إجمالي المتأخر والمستحق خلال 30 يوماً.',
      ['اضغط [[due.pay]] عند الدفعة.',
        'اكتب [[pay.date]] واختر [[pay.method]] (تحويل بنكي، نقداً، شيك، بطاقة، إنستاباي...)، و[[pay.note]] إن أردت.',
        'أرفق [[pay.slip]]: صورة أو PDF حتى 10 ميجا. يُحفظ ضمن مستندات العميل ويبقى مرتبطاً بالدفعة.'],
      '[[due.unpay]] يلغي تسجيل الدفع. [[due.void]] يلغي المبلغ نفسه. [[due.add]] يضيف مبلغاً خارج الخطة.',
      'المستحقات والتذكيرات تعمل للعقود الموقّعة فقط.' ] },
  ] },

  { group: 'العملاء وجهات الاتصال', topics: [
    { id: 'customer', title: 'حساب العميل', keys: 'عميل حساب مستندات ملفات بيانات قانونية', body: [
      '[[nav.customers]] فيها كل من كسبت معه صفقة. افتح الحساب لتجد تبويبات: [[cust.tab.contracts]]، [[cust.tab.deals]]، [[cust.tab.files]]، [[cust.tab.history]].',
      ['عدّل [[cust.companyName]] و[[cust.website]] والعنوان من أعلى الحساب.',
        '[[cust.legal]]: [[cust.cr]]، [[cust.tax]]، [[cust.signatory]]. تُستخدم مباشرة في العقود.',
        '[[cust.people]]: اضغط [[cust.addPerson]] لإضافة شخص بمنصبه وهاتفه وبريده.',
        '[[cust.liaison]]: الشخص المعتمد للتواصل، ويظهر في جدول التواصل بالعقد.',
        '[[cust.tab.files]] ← [[files.attach]]: سجل تجاري، بطاقة ضريبية... حتى 10 ميجا للملف.'],
      'لصفقة جديدة مع عميل حالي: تبويب [[cust.tab.deals]] ← صفقة جديدة، وتختار الشخص.' ] },
    { id: 'contacts', title: 'جهات الاتصال والشركات', keys: 'جهة اتصال شركة اشخاص', body: [
      '[[nav.contacts]] فيها تبويبان: [[con.contacts]] و[[con.companies]].',
      'اضغط [[con.add]] أو [[con.addCompany]]. داخل جهة الاتصال ترى كل صفقاته وزر [[con.newDeal]].',
      'حذف الشركة لا يحذف أشخاصها.' ] },
  ] },

  { group: 'المحادثات (واتساب)', topics: [
    { id: 'inbox', title: 'الرد على العملاء من المحادثات', keys: 'محادثة رد رسالة واتساب صندوق', body: [
      '[[nav.inbox]]: القائمة فيها كل المحادثات، وغير المقروء في الأعلى مع عدد الرسائل.',
      ['اختر المحادثة، اكتب في [[wa.write]] واضغط [[wa.send]].',
        'الصور والملفات والرسائل الصوتية تظهر داخل المحادثة وتُنزَّل منها.',
        'غيّر [[wa.assignee]] لتحويل المحادثة لموظف آخر (للمدير).',
        '[[wa.new]]: تبدأ محادثة مع جهة اتصال لها رقم.'],
      'الرسائل المرسلة من تطبيق الموبايل تظهر هنا وعليها [[wa.fromApp]]. وأول رسالة من رقم جديد تُنشئ جهة اتصال. أما الصفقة فتُفتح يدوياً أو تلقائياً حسب إعدادك (انظر «متى تصير المحادثة صفقة»).',
      'تحت كل رسالة حالتها: [[wa.status.sent]]، [[wa.status.delivered]]، [[wa.status.read]].' ] },
    { id: 'wa-numbers', title: 'أكثر من رقم واتساب', keys: 'واتساب رقم ثاني أرقام فروع رقم إضافي من يرى الرقم', body: [
      'باقتك تحدد عدد أرقام الواتساب. لربط رقم آخر: [[set.tab.integrations]] ← [[int.whatsapp]] ← [[was.addNumber]]. إن وصلت الحد، اشترِ رقماً إضافياً من [[set.tab.subscription]] ← [[pay.addNumber]]، أو رقِّ الباقة.',
      ['لكل رقم [[was.numberName]] (مثل «فرع القاهرة») يظهر بجانب محادثاته في [[nav.inbox]]، مع فلتر بالرقم.',
        '[[was.who]]: [[was.whoAll]] أو [[was.whoSome]]. في الحالة الثانية لا يرى محادثات الرقم إلا من اخترتهم ومن يدير الربط. ومن له صفقة مع العميل يبقى يرى محادثته.',
        'الرد يخرج دائماً من نفس الرقم الذي كتب عليه العميل. وعند بدء محادثة جديدة مع عميل لم يراسلكم من قبل، يسألك النظام: [[wa.pickNumber]]'],
      'إن صار عدد الأرقام المربوطة أكبر مما تسمح به الباقة، يبقى الرقم الأحدث يستقبل الرسائل لكن الإرسال منه يتوقف حتى تضيف رقماً لاشتراكك أو تفصل رقماً آخر.' ] },
    { id: 'wa-returning', title: 'عميل سابق عاد يراسلكم', keys: 'واتساب عميل عائد راجع سابق صفقة خاسرة مكسوبة إعادة فتح رجع يراسل قديم', body: [
      'من له صفقة مغلقة (خاسرة أو مكسوبة) وليس له صفقة مفتوحة ثم كتب من جديد يُعامل كعميل عائد لا كرقم جديد: تظهر عليه علامة [[wa.returningTag]] في قائمة المحادثات، وأعلى المحادثة سطر يذكر صفقته الأخيرة وتاريخها وسبب الخسارة والمسؤول عنها.',
      'المحادثة تذهب إلى من كان مسؤولاً عن صفقته الأخيرة ويصله تنبيه. إن لم يعد يعمل لديكم تبقى بلا مسؤول ويُنبَّه كل من يستطيع فتح صفقة.',
      'إن كانت الصفقة الأخيرة خاسرة اضغط [[wa.reopenDeal]]: تعود البطاقة نفسها إلى أول مرحلة بكل سجلها. أو اضغط [[wa.newDeal]] لبدء صفقة مستقلة.',
      'في وضع فتح الصفقات التلقائي: الصفقة الخاسرة تُعاد فتحها تلقائياً بدل إنشاء بطاقة ثانية، وبعد صفقة مكسوبة تُفتح صفقة جديدة مع المسؤول نفسه.' ] },
    { id: 'wa-delete', title: 'حذف محادثة (سبام أو محتوى غير لائق)', keys: 'واتساب حذف مسح محادثة سبام صور خادشة غير لائق إزعاج', body: [
      'افتح المحادثة من [[nav.inbox]] واضغط [[wa.delete]] أعلاها ثم أكّد. الزر يظهر لمن لديه صلاحية [[perm.leads.delete]].',
      'تُحذف المحادثة بكل رسائلها وصورها وملفاتها من النظام نهائياً، ويُسجَّل من حذفها. لا يُحذف شيء من هاتف الطرف الآخر ولا من تطبيق واتساب على هاتفكم، وتبقى جهة الاتصال والصفقات.',
      'إن كتب الرقم مرة أخرى تبدأ محادثة جديدة. لإسكاته اضغط [[wa.ignore]] أولاً ثم احذف: رسائله القادمة تذهب إلى تبويب المتجاهَلين بلا إشعار.' ] },
    { id: 'wa-away', title: 'رد آلي خارج أوقات الدوام', keys: 'واتساب رد آلي خارج الدوام إجازة عطلة جمعة سبت بعد الدوام رسالة غياب ساعات العمل', body: [
      'لكل رقم واتساب جدوله الخاص: [[set.tab.integrations]] ← [[int.whatsapp]] ← تحت الرقم افتح [[away.title]].',
      ['حدد [[away.days]] والساعات و[[away.tz]] الخاص بهذا الرقم.',
        'أضف [[away.holidays]] بالتاريخ.',
        'اختر [[away.delay]]: [[away.delayNow]] أو بعد دقائق بلا رد.',
        'اكتب [[away.message]] ثم فعّل الخيار واحفظ.'],
      'العميل يصله الرد مرة واحدة في فترة الإغلاق مهما كتب من رسائل. إن ردّ عليه أحد من الفريق قبل انتهاء المهلة لا يُرسل شيء. الرد يظهر في المحادثة وعليه [[wa.autoReply]]، والمحادثة تبقى غير مقروءة حتى يتابعها الفريق. الأرقام المصنّفة «ليس عميلاً» لا يصلها شيء.',
      'الرد رسالة عادية داخل نافذة 24 ساعة، فلا يحتاج قالباً من ميتا.' ] },
    { id: 'wa-deals', title: 'متى تصير المحادثة صفقة', keys: 'واتساب صفقة تلقائي يدوي تجاهل ليس عميلا تنظيف بايبلاين كروت', body: [
      'ليس كل من يراسل رقم الشركة عميلاً. أنت تختار من يقرر: [[set.tab.integrations]] ← [[int.whatsapp]] ← [[wal.title]].',
      ['[[wal.manual]]. المحادثات الجديدة تظهر لكل من يعمل على [[nav.inbox]] وعليها [[wa.noDeal]].',
        'افتح المحادثة واضغط [[wa.openDeal]]: اكتب [[wa.dealName]] واختر [[rv.stage]] (أول مرحلة، أو مرحلة عرض السعر مثلاً). الصفقة والمحادثة تصيران باسمك.',
        'المدير يستطيع اختيار [[lead.owner]] آخر من نفس النافذة.',
        '[[wal.auto]].'],
      '[[wa.ignore]]: للموردين والموظفين والأرقام الخاطئة. الرقم لا يفتح صفقة بعدها ولا يظهر في القائمة، ورسائله تُحفظ. تجده تحت [[wa.view.ignored]] وترجعه بزر [[wa.unignore]].',
      'في أعلى القائمة: [[wa.view.all]]، [[wa.view.nodeal]] (محادثات تنتظر قراراً)، [[wa.view.ignored]].',
      '[[wal.cleanTitle]] (للمدير، في نفس صفحة الربط): اختر [[wal.olderThan]]، يظهر عدد الصفقات المطابقة، ثم [[wal.clean]]. يُحذف فقط ما لم يعمل عليه أحد: بلا ملاحظة أو مهمة أو عرض أو عقد، لم يُنقل ولم يُعدَّل، ولم يُرَدّ على صاحبه. أحدث يومين لا يُمسّان أبداً، والمحادثات تبقى.' ] },
    { id: 'wa-24h', title: 'قاعدة الـ 24 ساعة وقوالب الرسائل', keys: 'قالب template 24 ساعة ميتا رسوم', body: [
      'واتساب يسمح بالرد الحر خلال 24 ساعة من آخر رسالة أرسلها العميل.',
      'بعدها، أو لبدء محادثة مع عميل لم يراسلك، تختار [[wa.template]] معتمداً وتملأ متغيراته ثم [[wa.sendTemplate]].',
      ['إنشاء قالب: [[set.tab.integrations]] ← [[int.whatsapp]] ← [[was.templates]].',
        'اكتب [[was.tplName]]، واختر [[was.tplLang]] و[[was.tplCategory]].',
        'اكتب [[was.tplBody]]، مثل: مرحباً {{1}}، أرسلنا لكم عرض السعر.',
        'اضغط [[was.tplCreate]]. يذهب لمراجعة ميتا ويصير متاحاً بعد اعتماده.'],
      'رسائل القوالب عليها رسوم من ميتا تُدفع من حساب واتساب الخاص بشركتك. القيد على الإرسال من النظام فقط، وتطبيق الموبايل يعمل كالمعتاد.' ] },
    { id: 'ai', title: 'مساعد الذكاء الاصطناعي في المحادثة', keys: 'ذكاء اصطناعي claude رد مقترح تقييم', body: [
      ['[[set.tab.integrations]] ← [[int.ai]]: فعّل [[ai.enabled]]، وأدخل [[ai.key]] الخاص بشركتك.',
        'في [[ai.instructions]] اكتب ما تبيعه وأسعارك وأسلوب الرد.',
        'في المحادثة اضغط [[ai.suggest]]: يكتب مسودة في خانة الرسالة.'],
      'المساعد يقيّم العميل ([[ai.hot]]، [[ai.warm]]، [[ai.cold]]) ويقترح الخطوة التالية. لا يُرسل شيء تلقائياً: الموظف يراجع ثم يرسل.' ] },
  ] },

  { group: 'التكاملات والقنوات', topics: [
    { id: 'whatsapp', title: 'ربط واتساب', keys: 'واتساب ربط رقم QR تطبيق موبايل', body: [
      ['[[nav.settings]] ← [[set.tab.integrations]] ← [[int.whatsapp]] ← [[es.button]].',
        'سجّل الدخول بحساب فيسبوك الذي يدير نشاطك التجاري واختر الرقم.',
        'إن كان الرقم يعمل على تطبيق واتساب بيزنس يطلب منك مسح رمز QR من التطبيق.',
        'عند العودة يظهر "مربوط بالرقم" ومعه [[es.modeCoex]].'],
      'تطبيق الموبايل يبقى يعمل مع النظام، وتُجلب جهات الاتصال والمحادثات السابقة (المحادثات القديمة لا تصير صفقات جديدة).',
      'إن لم تفتح نافذة ميتا عطّل مانع الإعلانات أو اسمح بالنوافذ المنبثقة لهذا الموقع.' ] },
    { id: 'facebook', title: 'ربط فيسبوك وإنستغرام', keys: 'فيسبوك انستغرام اعلانات تعليقات نماذج', body: [
      ['[[set.tab.integrations]] ← [[int.meta]] ← [[mp.connect]] واختر الصفحات.',
        'لكل صفحة فعّل [[mp.leads]] واختر [[mp.leadsTo]]: [[mp.toReview]] أو [[mp.toPipeline]].',
        'فعّل [[mp.comments]]: [[mp.allPosts]] أو [[mp.somePosts]] ثم [[mp.choosePosts]].',
        'احفظ. لإضافة صفحة لاحقاً: [[mp.reconnect]].'],
      'إذا لم يصل العملاء من النماذج تأكد أن حسابك له صلاحية الوصول للعملاء المحتملين (Leads Access) في إعدادات النشاط التجاري عند ميتا.' ] },
    { id: 'review', title: 'شاشة "للمراجعة"', keys: 'مراجعة وارد تحويل تجاهل تعليق', body: [
      'ما يصل من التعليقات والبريد والنماذج (حسب إعدادك لكل مصدر) يظهر هنا مع مصدره ورابطه.',
      'أكمل بيانات العميل ثم [[rv.convert]]، أو [[rv.ignore]]. ما تجاهلته تستطيع إرجاعه بـ [[rv.restore]].' ] },
    { id: 'email-intake', title: 'استقبال العملاء من البريد', keys: 'ايميل بريد تحويل forward', body: [
      ['[[set.tab.integrations]] ← [[int.email]]: فعّل [[em.enabled]] وانسخ [[em.address]].',
        'في بريدك (Outlook أو Gmail) أنشئ قاعدة تحوّل الرسائل التي تريدها إلى هذا العنوان.',
        '[[em.filter]]: لاستقبال رسائل بموضوع معيّن فقط. اتركه فارغاً لاستقبال الكل.',
        'أرسل رسالة تجريبية وتأكد أنها ظهرت في [[nav.review]].'] ] },
    { id: 'api', title: 'ربط موقعك أو نظام آخر (API)', keys: 'api مفتاح موقع نموذج زابير webhook', body: [
      ['[[set.tab.integrations]] ← [[int.api]]: اكتب اسماً للمفتاح واختر أين يدخل العملاء، ثم [[apk.create]].',
        'انسخ المفتاح فوراً: يظهر مرة واحدة فقط.',
        'من [[apk.howTitle]] انسخ نموذج الموقع الجاهز، أو أمر الإرسال لأنظمة مثل Zapier و Make.',
        'تابع [[apk.logTitle]] لترى ما وصل ونتيجته.'],
      'المفتاح يضيف عملاء فقط ولا يقرأ أي بيانات. [[apk.revoke]] يوقفه فوراً.' ] },
    { id: 'tiktok', title: 'ربط نماذج إعلانات تيك توك', keys: 'تيك توك tiktok زابير', body: [
      '[[set.tab.integrations]] ← [[int.tiktok]]: فيها الخطوات كاملة. الربط يتم عبر Zapier أو Make باستخدام مفتاح API من النظام، فيصل كل عميل من نموذج تيك توك تلقائياً.' ] },
    { id: 'library', title: 'المكتبة وإرسال المواد للعميل', keys: 'بروشور ملفات مكتبة ارسال مواد', body: [
      ['[[nav.library]] ← [[lib.addBtn]]: ارفع الملف، واكتب [[lib.name]]، واختر [[lib.kind]] و[[lib.product]].',
        'لإرسال مواد: من بطاقة الصفقة ← [[lead.tab.materials]] ← [[lib.send]] واختر الملفات.',
        'اختر القناة: [[lib.sendEmail]] (روابط أو [[lib.attach]])، [[lib.makeWa]]، أو [[lib.makeLink]].'],
      'عند الإرسال كروابط يظهر لك أمام كل ملف [[lib.opened]] أو [[lib.notOpened]].',
      'الملفات يضيفها من يملك صلاحية الإدارة، وباقي الموظفين يشاهدون ويرسلون. شريط المساحة أعلى المكتبة يبيّن المستخدم من حصة شركتك.' ] },
  ] },

  { group: 'الفريق والصلاحيات', topics: [
    { id: 'team', title: 'إضافة موظف', keys: 'مستخدم موظف دعوة اضافة', body: [
      ['[[nav.team]]: اكتب [[team.name]] و[[team.email]].',
        'اختر [[team.role]] و[[team.manager]].',
        'اضغط [[team.invite]]: يصله بريد فيه رابط ليختار كلمة المرور بنفسه.'],
      'إن لم يكن البريد مُعدّاً على النظام يظهر لك [[team.inviteLinkTitle]] لتنسخه وترسله للموظف بنفسك.',
      'من لم يفعّل حسابه يظهر عليه [[team.invited]] ومعه [[team.resend]].',
      '[[team.deactivate]] يوقف دخول الموظف فوراً وتبقى بياناته. و[[team.resetPassword]] يضع له كلمة جديدة.' ] },
    { id: 'roles', title: 'الأدوار والصلاحيات ومدى الرؤية', keys: 'دور صلاحيات رؤية مدير فريق', body: [
      'قسم [[team.roles]]: لكل دور قائمة صلاحيات و[[team.scope]].',
      ['[[team.scope]]: [[scope.own]]، [[scope.team]]، أو [[scope.all]].',
        'الصلاحيات: [[perm.leads.create]]، [[perm.leads.edit]]، [[perm.leads.delete]]، [[perm.leads.assign]]، [[perm.pipeline.manage]]، [[perm.products.manage]]، [[perm.users.manage]]، [[perm.roles.manage]]، [[perm.integrations.manage]]، [[perm.settings.manage]].',
        'لدور جديد: اكتب اسمه في [[team.newRole]] واضغط [[team.addRole]] ثم علّم صلاحياته.'],
      '[[team.tree]]: يبيّن من يتبع من. صاحب مدى "فريقه" يرى بيانات كل من تحته، والموافقات تذهب للمدير المباشر.',
      'دور مدير النظام يملك كل الصلاحيات دائماً ولا يُعدَّل.' ] },
    { id: 'availability', title: 'التوفر والإجازات وكود الموظف', keys: 'اجازة متاح غير متاح كود', body: [
      'في [[nav.team]] عمود [[avail.col]]: [[avail.setOff]] يوقف وصول العملاء الجدد للموظف في التوزيع التلقائي.',
      '[[avail.leaves]] ← [[avail.addLeave]]: من تاريخ إلى تاريخ. يُتخطى الموظف تلقائياً في هذه الأيام.',
      '[[team.code]]: حروف إنجليزية أو أرقام (حتى 6). يدخل في رقم عرض السعر إن فعّلت ذلك في إعدادات العرض.' ] },
  ] },

  { group: 'إعدادات الشركة والاشتراك', topics: [
    { id: 'company', title: 'بيانات الشركة', keys: 'بيانات الشركة سجل تجاري ضريبي عنوان بنك مفوض', body: [
      '[[nav.settings]] ← [[set.tab.company]]. هذه البيانات تظهر في عروض الأسعار والعقود:',
      ['[[co.name]] و[[co.address]]، ونسختهما الإنجليزية ([[co.nameEn]]، [[co.addressEn]]) للعروض بالإنجليزية.',
        '[[q.taxNumber]] و[[co.cr]] و[[co.signatory]].',
        '[[co.contact]]: يظهر في جدول التواصل بالعقد.',
        '[[co.bank]]: كل معلومة في سطر (البنك، اسم المستفيد، رقم الحساب، IBAN).',
        '[[q.currency]] و[[co.defaultTax]].'],
      'اضغط [[common.save]]. الخانة الفارغة تظهر نقطاً في العقد.' ] },
    { id: 'branding', title: 'شعار الشركة ولون النظام', keys: 'لوجو شعار لون ثيم هوية', body: [
      '[[set.tab.company]] ← [[br.title]]: اختر [[br.color]] من الألوان الجاهزة، واضغط [[br.pickLogo]] (صورة PNG أو JPG).',
      'الشعار واللون يظهران لكل مستخدمي شركتك. شعار عرض السعر يُرفع من إعدادات العرض.' ] },
    { id: 'subscription', title: 'الاشتراك والدفع', keys: 'باقة ترقية تجديد دفع انستاباي مستخدمين', body: [
      '[[nav.settings]] ← [[set.tab.subscription]]: باقتك وتاريخ انتهائها وحدود المستخدمين والعملاء.',
      ['اختر الباقة أو [[pay.addUsers]]، واضغط [[pay.seeAmount]].',
        'يظهر [[pay.total]] وطرق الدفع. اكتب رقم الطلب في ملاحظات التحويل.',
        'حوّل المبلغ، ثم أرفق صورة الإيصال أو اكتب [[pay.transferNo]] واضغط [[pay.sent]].',
        'يُفعَّل طلبك بعد مراجعة التحويل، ويصلك بريد بذلك.'],
      'عند الترقية تدفع فرق السعر عن المدة المتبقية فقط. وعند التجديد تُضاف المدة بعد نهاية مدتك الحالية.' ] },
    { id: 'security', title: 'أمان الحساب', keys: 'امان حماية اختراق كلمة سر', body: [
      ['استخدم كلمة مرور طويلة لا تستخدمها في مكان آخر.',
        'لكل موظف حسابه الخاص. لا تشاركوا حساباً واحداً.',
        'عند ترك موظف للعمل أوقف حسابه من [[nav.team]] فوراً.',
        'بعد عدة محاولات دخول خاطئة يُقفل الحساب 15 دقيقة تلقائياً.',
        'مفاتيح API والتوكنات تُدخل في النظام فقط ولا تُرسل في محادثة أو بريد.'] ] },
  ] },
];

const en = [
  { group: 'Getting started', topics: [
    { id: 'start', title: 'Where do I start? (setting up step by step)', keys: 'first setup begin', body: [
      'Set the system up in this order. Each step has its own topic below:',
      ['[[nav.settings]] > [[set.tab.company]]: your company details, logo and colour.',
        '[[nav.team]]: add your people, each with a role and a manager.',
        '[[nav.pipeline]] > [[pipe.manageStages]]: make the stages match how you sell.',
        '[[nav.quotes]] > [[q.products]]: add your products and prices.',
        '[[nav.settings]] > [[set.tab.quoteTemplate]] and [[set.tab.contractTemplate]]: how a quote looks and what a contract says.',
        '[[nav.settings]] > [[set.tab.integrations]]: connect WhatsApp, Facebook and the other channels.',
        'Add your first lead, or import your leads from Excel.'] ] },
    { id: 'terms', title: 'Lead, deal, contact, customer: what is what?', keys: 'lead deal customer contact terms', body: [
      'A lead (deal) is an open sale moving through the pipeline until it is won or lost.',
      'A contact is the person (name, phone, email). One contact can have several deals, all listed under them.',
      'A company is where the person works. It gathers its people and their deals.',
      'A customer is the account opened when the first deal is won. It holds contracts, payments due, documents and every deal, past and new.' ] },
    { id: 'screens', title: 'The screens in brief', keys: 'menu screens navigation', body: [
      '[[nav.dashboard]]: this month\'s numbers, late tasks, team performance and lead sources.',
      '[[nav.pipeline]]: deals as cards dragged between stages. The two icons beside the title switch between the board and the [[view.list]]: the same deals as a table with filters and export.',
      '[[nav.quotes]]: every quote, plus the [[q.products]] tab. [[nav.tasks]]: tasks as a list or a calendar.',
      '[[nav.customers]], [[nav.contacts]] and [[nav.contracts]]: customer accounts, people and companies, and contracts with their payments due.',
      '[[nav.inbox]]: WhatsApp chats. [[nav.review]]: what arrived from the channels and waits to become a deal. [[nav.library]]: marketing files.',
      '[[nav.team]] and [[nav.settings]]: people, permissions and company settings, shown to those allowed.' ] },
    { id: 'lang', title: 'Language and password', keys: 'arabic english password forgot', body: [
      'Your account circle at the top of the screen, beside the bell: language, [[acct.changePassword]], [[nav.help]] and [[app.logout]]. On a phone they are under [[nav.more]].',
      'Changing your password signs your other devices out; the one you are on stays signed in.',
      'Forgot it? On the sign-in screen choose [[auth.forgot]] and a link is emailed to you.' ] },
  ] },

  { group: 'Leads and the pipeline', topics: [
    { id: 'add-lead', title: 'Add a lead', keys: 'new lead add deal', body: [
      ['From [[nav.pipeline]] choose [[pipe.addLead]].',
        'Enter [[lead.name]] and [[lead.phone]], then [[lead.company]], [[lead.value]] and [[lead.source]] if you have them.',
        'Choose [[lead.stage]] and [[lead.owner]], and save.'],
      'A phone number that already exists adds the deal to the same contact instead of duplicating it, and you are told so.',
      'You can also add a deal straight into a stage with the "+" at the top of its column.' ] },
    { id: 'card', title: 'The deal card: everything in it', keys: 'card tabs follow-up activity', body: [
      'Click a deal to open its card. One side holds the [[lead.contact]] and [[lead.deal]] details; the other has tabs:',
      ['[[lead.tab.follow]]: [[lead.tasks]], and under them [[lead.activity]], where you write notes and log calls.',
        '[[lead.chat]]: the WhatsApp chat with the client; reply from there.',
        '[[lead.tab.quotes]]: the quotes of this deal and [[q.new]].',
        '[[da.contracts]]: the client\'s contract and [[ctr.add]], available from the first stage.',
        '[[files.title]]: commercial register, tax card and any attachment.',
        '[[lead.tab.materials]]: what you sent from the library and whether the client opened it.'],
      'The number on a tab is a count; it is highlighted when something waits for you: a late task, an unread message, or a quote or contract awaiting approval.',
      'Windows close only with the ✕, so a click outside never loses what you typed.' ] },
    { id: 'stages', title: 'Changing the pipeline stages', keys: 'stage stages add order pipeline', body: [
      ['In [[nav.pipeline]] choose [[pipe.manageStages]] (needs the permission [[perm.pipeline.manage]]).',
        'Rename a stage, reorder with the arrows, or add a new one.',
        'Each stage has a kind: [[stage.kind.open]], [[stage.kind.won]] or [[stage.kind.lost]]. The kind decides what happens to a deal that arrives there.'],
      'A stage that still holds deals cannot be deleted. Move its deals first.' ] },
    { id: 'move', title: 'Moving, winning and losing a deal', keys: 'drag won lost reason reopen', body: [
      'Drag the card to the next stage, or change [[lead.stage]] inside the card.',
      'Winning: while dragging, a drop area for "won" appears at the bottom. The deal moves to the won stage and an account opens under [[nav.customers]].',
      'Losing: drop it on the "lost" area and choose the [[lost.reason]]. Reasons are charted on the [[nav.dashboard]].',
      'A lost deal is not deleted: find it with the [[leads.st.lost]] filter and choose [[lost.reopen]].' ] },
    { id: 'filter', title: 'Search, filters and export', keys: 'search filter export excel', body: [
      'In [[nav.pipeline]] choose the [[view.list]] (the icon beside the title): search by name, phone or company, and filter by stage, owner, source and state (open / won / lost).',
      '[[leads.export]] downloads the list as it is filtered.' ] },
    { id: 'import', title: 'Import leads from Excel', keys: 'excel csv import file', body: [
      ['In [[nav.pipeline]] choose the [[view.list]], then [[imp.button]].',
        'Choose [[imp.template]] and fill the file with the same columns.',
        'Save it from Excel as CSV UTF-8, then upload it.',
        'Match each column of your file to the right field and check the preview.',
        'Choose [[imp.run]]. You are shown how many were added and how many skipped.'],
      'Up to 2,000 rows at a time. A number that already has an open deal is skipped, not duplicated.' ] },
    { id: 'custom-fields', title: 'Custom fields', keys: 'custom field extra', body: [
      ['[[nav.settings]] > [[set.tab.fields]] > [[set.addField]].',
        'Enter the [[set.label]] and choose the [[set.type]] (text, number, date, list...).',
        'Choose [[set.appliesTo]]: [[set.entity.lead]] or [[set.entity.contact]].'],
      'The field shows on the card under [[lead.custom]]. Deleting it hides the values entered so far.' ] },
    { id: 'distribution', title: 'Sharing leads among the team', keys: 'distribution automatic manual assign', body: [
      '[[nav.settings]] > [[set.tab.distribution]]. It applies to leads that arrive by themselves (WhatsApp, ads, email, API).',
      ['[[dist.method]]: manual (the lead stays unassigned until a manager assigns it) or automatic (it goes to the next available person in turn).',
        '[[dist.pool]]: choose who takes part. With nobody chosen, every active person does.',
        '[[dist.bySource]]: give one source its own people, such as Facebook ads for one team.'],
      'Someone not available, or on leave today, is skipped. See "Availability and leave".' ] },
  ] },

  { group: 'Tasks and reminders', topics: [
    { id: 'tasks', title: 'Add a task or a meeting', keys: 'task meeting call', body: [
      ['Deal card > [[lead.tab.follow]] > [[task.add]], or from [[nav.tasks]].',
        'Enter the [[task.title]] and choose the [[task.type]]: [[task.type.task]], [[task.type.call]] or [[task.type.meeting]].',
        'Set [[task.due]] and [[task.assignee]], and choose [[task.remind]]: at the time, or minutes, hours or a day before.'],
      'In [[nav.tasks]] switch between [[task.list]] and [[task.calendar]], and between [[task.mine]] and [[task.everyone]] (managers).',
      'Mark a task [[task.done]] when finished. A deal with no next task is flagged in the pipeline.' ] },
    { id: 'reminders', title: 'Reminders and alerts', keys: 'reminder alert notification email', body: [
      'At the reminder time a small window appears at the bottom: [[rem.open]] opens the deal, [[rem.done]] finishes the task, [[rem.snooze]] delays it, or [[rem.dismiss]].',
      'The bell at the top gathers alerts: new messages, leads assigned to you, and approval requests.',
      'Bell > [[rem.prefs]]: choose [[rem.mailEach]] or [[rem.mailDigest]].',
      'Allow browser notifications to be reminded while the system is in another tab.' ] },
  ] },

  { group: 'Products', topics: [
    { id: 'products', title: 'Add a product and its features', keys: 'product price features', body: [
      ['[[nav.quotes]] > [[q.products]] > [[p.new]] (needs the permission [[perm.products.manage]]).',
        'Enter [[p.nameAr]] and [[p.nameEn]], [[p.descAr]] and [[p.descEn]], so a quote can be issued in either language.',
        'Enter the [[p.price]] and choose [[p.billing]]: yearly subscription or one-time.',
        'Under [[p.features]] choose [[p.addFeature]] for each feature: its name and description in both languages.'],
      'A product\'s features appear automatically in a quote that includes it, on the features page (when the template has one).',
      '[[p.clone]] opens a new product with the same details to adjust. Deleting a product does not change past quotes.' ] },
  ] },

  { group: 'Quotes', topics: [
    { id: 'quote', title: 'Create a quote', keys: 'quotation create lines', body: [
      ['Deal card > [[lead.tab.quotes]] > [[q.new]], or from [[nav.quotes]].',
        'Choose [[q.lang]] and [[q.currency]], and check [[q.issueDate]] and [[q.validUntil]].',
        'On each line: [[q.pickProduct]] or type a description, then [[q.qty]], [[q.unit]] and [[q.price]].',
        'Set [[q.billing]] per line: [[q.recurring]] or one-time. Each kind is printed in its own table.',
        'Choose [[q.addItem]] for another line, and write [[q.notes]] if you like.',
        'Save, then [[q.preview]] and from there [[q.print]].'],
      'Unit prices take decimals. You may type the [[q.lineTotal]] and let the system work out the unit price.' ] },
    { id: 'quote-discount', title: 'Discount and tax on a quote', keys: 'discount percent amount tax', body: [
      'Discount on a line: type the percentage in the discount column, or click the symbol beside it ([[q.discFlip]]) to type a fixed amount.',
      'Discount on the total: the [[q.discountAll]] box under the lines works the same way (percentage or amount).',
      'Line discounts and a total discount can be combined. [[q.tax]] is worked out after the discount.',
      'The default tax rate comes from [[set.tab.company]] > [[co.defaultTax]]; you can change it on each quote.' ] },
    { id: 'quote-status', title: 'Quote states and printing', keys: 'status sent accepted rejected print pdf', body: [
      'A quote starts as [[q.status.draft]]; you move it to [[q.status.sent]], then [[q.status.accepted]] or [[q.status.rejected]].',
      'Marking it [[q.status.accepted]] makes the quote total the value of the deal.',
      '[[q.print]] opens the print window. Choose "Save as PDF"; the file is named after the client and the quote number.',
      'A quote that needs approval can be printed once approved. See "Approvals".' ] },
    { id: 'quote-look', title: 'Quote settings 1: look and company details', keys: 'template look colour logo quote settings', body: [
      '[[nav.settings]] > [[set.tab.quoteTemplate]]. Every change shows at once in the preview beside it; nothing is saved until you choose [[common.save]].',
      ['[[qs.look]]: choose the [[qs.layout]] ([[qs.lay.classic]], [[qs.lay.modern]], [[qs.lay.minimal]]), the colour, and upload the [[qt.logo]] (PNG, JPG or WebP under 400 KB).',
        '[[qs.company]]: [[qs.showOnQuote]], and [[qs.contactPlace]]: at the top, at the foot of every page, or hidden. Also [[qs.showTaxNo]].',
        '[[qs.clientOnQuote]]: choose what is printed about the client.'],
      'The preview shows sample details in brackets such as [Client name]. A real quote prints the client\'s own details.' ] },
    { id: 'quote-table', title: 'Quote settings 2: price table and numbering', keys: 'columns table numbering quote number validity prefix', body: [
      ['[[qs.table]] > [[qs.columns]]: show or hide the numbering, quantity, unit price and discount.',
        '[[qs.rename]]: give any column another name, such as "Price / year". Leave it empty for the default.',
        '[[qs.period]]: written beside the price of subscription lines only (yearly or monthly).'],
      ['[[qs.number]] > [[qs.docTitle]]: the name printed at the top, such as "Quotation" or "Technical and financial offer".',
        '[[qs.prefix]] and [[qs.pad]]: the shape of the number, such as Q-0012.',
        '[[qs.numYear]], [[qs.numEmp]] and [[qs.numSep]]: for a number like Q-AG-2026-15. An employee\'s code is set on [[nav.team]].',
        '[[qs.validDays]]: the valid-until date of each new quote is worked out from it. [[qs.showValidity]] prints it.'],
      'There is one counter for the company. A quote\'s number is fixed when it is created and does not change with the settings.' ] },
    { id: 'quote-terms', title: 'Quote settings 3: terms, footer and signature', keys: 'terms conditions footer signature stamp', body: [
      'In the [[qs.foot]] section:',
      ['[[co.terms]]: write your terms once (delivery time, payment, warranty...). They are copied into [[q.notes]] of every new quote, where you can still change them for that quote.',
        'For the English wording, switch the editing language at the top of the page and write the terms in English.',
        '[[qs.showNotes]]: print the terms on the quote, or leave them out.',
        '[[qs.footer]]: a fixed line at the foot, such as bank details, website or register number.',
        '[[qs.sign]]: [[qs.sign.none]], [[qs.sign.line]] or [[qs.sign.image]], with [[qs.signName]].',
        '[[qs.showPrepared]]: prints the name of the employee who prepared the quote.'],
      'Changing the default terms does not change old quotes: each keeps the terms it was saved with.' ] },
    { id: 'quote-pages', title: 'Quote settings 4: cover and extra pages', keys: 'cover pages sections introduction features technical', body: [
      'The [[qs.pages]] section builds a quote of several pages: cover, introduction, product features, financial offer, terms.',
      ['[[qs.cover]]: choose its style ([[qs.cv.frame]], [[qs.cv.band]], [[qs.cv.block]]) and write the [[qs.coverSub]]. The cover takes the client name, quote number and dates from each quote.',
        'With no sections yet, choose [[qt.start]] to get four ready sections to adjust.',
        'Each section has a [[qt.sectionTitle]] and an [[qt.edit]] button that opens a text editor (headings, bold, lists, tables).',
        '[[qt.newPage]] starts the section on its own page. [[qt.center]] centres its content.',
        'Reorder with [[qt.up]] and [[qt.down]], hide one by clearing [[qt.show]], and add another with [[qt.add]].'],
      'Financial section: the lines table and totals appear under what you write. Features section: the features of each product on the quote appear there.',
      'Inside the text you can insert details that fill in by themselves (client name, quote number, total...) with the placeholder buttons.',
      '[[qt.reset]] removes every section and goes back to the one-page quote.' ] },
    { id: 'approvals', title: 'Approvals for quotes and contracts', keys: 'approval manager request reject', body: [
      'Quotes: [[set.tab.quoteTemplate]] > [[ap.rule]]. Choose [[ap.mode.off]], [[ap.mode.always]], or [[ap.mode.rules]] with [[ap.discOver]] and/or [[ap.totalOver]].',
      'Contracts: [[set.tab.contractTemplate]] > [[cap.rule]]. Choose [[cap.mode.off]], [[cap.mode.always]], or [[cap.mode.rules]] with [[cap.over]].',
      ['The employee chooses [[ap.ask]] inside the quote or contract.',
        'The request reaches their direct manager (or any manager above), who sees it under [[ap.mine]] and on the bell.',
        'The manager chooses [[ap.approve]] or [[ap.reject]], with a reason.'],
      'Approval follows the team structure: someone with no manager needs no approval. To make it apply, set their [[team.manager]] on [[nav.team]].',
      'If the value changes after approval, it is asked for again. A contract that needs approval cannot be marked sent or signed before it.' ] },
  ] },

  { group: 'Contracts', topics: [
    { id: 'contract', title: 'Create a contract', keys: 'contract create new value period', body: [
      ['Deal card > [[da.contracts]] > [[ctr.add]], or from the customer account, or from [[nav.contracts]] (pick the deal first).',
        'Enter [[ctr.title]], [[ctr.value]], [[ctr.start]] and [[ctr.end]].',
        'Check [[cst.party]]: [[cust.cr]], [[cust.tax]], [[cust.signatory]], [[cust.legalAddress]]. What you enter is saved on the customer account.',
        'Split the value into payments (see "Payment plan").',
        'Set the [[ctr.warranty]] if there is one: you are alerted before it ends.'],
      'For a contract signed on paper before it was entered, tick [[cst.signedAlready]] so its payments due start at once.',
      'If you pick a quote for the contract, its lines are written into the printed contract.' ] },
    { id: 'contract-payments', title: 'Payment plan (instalments)', keys: 'payments instalments plan split', body: [
      ['In the contract window: [[sch.split]] the number of payments and the months between them, then [[sch.make]].',
        'Change the date and amount of each payment as you like, and describe it (for example: on signing).',
        'Choose [[sch.add]] for another payment.'],
      'You are warned when [[sch.total]] differs from the contract value.',
      'The payments are printed in the contract where "Payment plan" is placed, and become payments due once it is signed.' ] },
    { id: 'contract-stages', title: 'Contract states and printing', keys: 'draft sent signed print contract', body: [
      'A contract goes through three states: [[cst.draft]], [[cst.sent]], [[cst.signed]].',
      ['[[cst.draft]]: no payments due and no reminders. Change it freely.',
        '[[cd.print]] prints the contract from your company template; the file is named after the client.',
        'After sending it choose [[cst.markSent]]; after it is signed, [[cst.markSigned]].',
        'On signing you are asked whether to move the deal to won.'],
      '[[cst.unsign]] takes the contract back to "sent" and stops its payments due and reminders.' ] },
    { id: 'ct-basics', title: 'Contract template 1: basics and opening', keys: 'contract template settings title opening language parties', body: [
      '[[nav.settings]] > [[set.tab.contractTemplate]]. You write the contract once; the system fills in each client and contract. The preview beside it changes as you type.',
      ['[[cs.lang]]: Arabic or English. Changing it replaces your wording with the built-in text in the other language, so choose before you write.',
        '[[cs.docTitle]] and [[cs.subtitle]]: what is printed at the top.',
        '[[cs.place]]: such as "Cairo, Egypt".',
        '[[cs.intro]]: the paragraph that names the first and second party.'],
      'Choose [[common.save]] when done. Changes apply to contracts when they are printed again.' ] },
    { id: 'ct-vars', title: 'Contract template 2: details filled in automatically', keys: 'placeholder placeholders dots tax register signatory', body: [
      'Above the text boxes is [[cs.vars]]. Put the cursor where the detail belongs, then press its name to insert it.',
      ['[[cs.g.company]]: your company name, commercial register, tax number, signatory, address, phone, email. Taken from [[set.tab.company]].',
        '[[cs.g.client]]: the same for the client, taken from the customer account or what you typed in the contract window.',
        '[[cs.g.contract]]: contract title, [[cs.v.value]] in figures and in words, date and place of signing, start and end.',
        '[[cs.g.blocks]]: [[cs.v.items]] (quote lines with quantities), [[cs.v.payments]] (payments with dates), [[cs.v.bank]], and [[cs.v.contacts]] (the contact person of each side).'],
      'Dots (............) in a printed contract mean the matching field is empty. Your company\'s details come from [[set.tab.company]]; the client\'s from their account.',
      'Take care when editing by hand: a company detail is not a client detail. Your own tax number, for example, is inserted from the [[cs.g.company]] group, not [[cs.g.client]].' ] },
    { id: 'ct-clauses', title: 'Contract template 3: adding, editing and ordering clauses', keys: 'clause clauses terms add edit delete order', body: [
      'The [[cs.clauses]] section lists the clauses in order. Numbering is automatic: do not type clause numbers.',
      ['Add a clause: choose [[cs.addClause]], write the [[cs.clauseTitle]] (such as "Term of the contract"), then the [[cs.clauseText]].',
        'Edit a clause: choose [[cs.editText]] on it to open its text, change it, then [[cs.fold]].',
        'Order: the ↑ ↓ arrows beside each clause. The numbering follows.',
        'Delete: [[cs.remove]].'],
      'Formatting: each line is a paragraph. Start a line with "- " (a dash and a space) to make it a bullet. A line starting with a number and a dot, such as "1. ", becomes a sub-item.',
      'Any clause can hold automatic details: in the fees clause, for example, insert [[cs.v.value]], [[cs.v.payments]] and [[cs.v.bank]].' ] },
    { id: 'ct-look', title: 'Contract template 4: look and backup', keys: 'logo footer divider export import template', body: [
      ['The [[cs.look]] section: [[cs.showLogo]], [[cs.showFooter]] (the same contact details as on a quote), and [[cs.divider]].',
        '[[cs.export]] downloads your template as a file to keep.',
        '[[cs.import]] loads a template from a file. Review it, then choose [[common.save]].',
        '[[cs.reset]] replaces your wording with the built-in text.'],
      'Bank details are written once under [[set.tab.company]] > [[co.bank]], one item per line, and appear in the contract wherever you insert [[cs.v.bank]].' ] },
    { id: 'dues', title: 'Payments due and marking one paid', keys: 'payment due receipt transfer late', body: [
      '[[nav.contracts]] > [[cp.view.dues]]: filters [[due.f.open]], [[due.f.overdue]], [[due.f.upcoming]], [[due.f.paid]], with totals for what is late and what falls within 30 days.',
      ['Choose [[due.pay]] on the payment.',
        'Enter the [[pay.date]], choose the [[pay.method]] (bank transfer, cash, cheque, card, wallet...), and a [[pay.note]] if you like.',
        'Attach the [[pay.slip]]: an image or PDF up to 10 MB. It is kept among the customer\'s documents and stays linked to the payment.'],
      '[[due.unpay]] undoes the payment. [[due.void]] cancels the amount itself. [[due.add]] adds an amount outside the plan.',
      'Payments due and reminders work for signed contracts only.' ] },
  ] },

  { group: 'Customers and contacts', topics: [
    { id: 'customer', title: 'The customer account', keys: 'customer account documents files legal', body: [
      '[[nav.customers]] lists everyone you won a deal with. Inside an account: [[cust.tab.contracts]], [[cust.tab.deals]], [[cust.tab.files]], [[cust.tab.history]].',
      ['Edit the [[cust.companyName]], [[cust.website]] and address at the top.',
        '[[cust.legal]]: [[cust.cr]], [[cust.tax]], [[cust.signatory]]. Used directly in contracts.',
        '[[cust.people]]: choose [[cust.addPerson]] to add a person with their position, phone and email.',
        '[[cust.liaison]]: the person to deal with, shown in the contract\'s contact table.',
        '[[cust.tab.files]] > [[files.attach]]: commercial register, tax card... up to 10 MB a file.'],
      'A new deal with an existing customer: [[cust.tab.deals]] > new deal, then pick the person.' ] },
    { id: 'contacts', title: 'Contacts and companies', keys: 'contact company people', body: [
      '[[nav.contacts]] has two tabs: [[con.contacts]] and [[con.companies]].',
      'Choose [[con.add]] or [[con.addCompany]]. Inside a contact you see all their deals and [[con.newDeal]].',
      'Deleting a company does not delete its people.' ] },
  ] },

  { group: 'Conversations (WhatsApp)', topics: [
    { id: 'inbox', title: 'Replying to customers from the inbox', keys: 'chat reply message whatsapp inbox', body: [
      '[[nav.inbox]] lists every chat, unread first with a message count.',
      ['Pick the chat, type in [[wa.write]] and choose [[wa.send]].',
        'Images, files and voice notes show inside the chat and can be downloaded.',
        'Change the [[wa.assignee]] to hand the chat to someone else (managers).',
        '[[wa.new]] starts a chat with a contact that has a number.'],
      'Messages sent from the mobile app show here marked [[wa.fromApp]]. The first message from a new number creates a contact. The deal is opened by hand or automatically, depending on your setting (see "When a chat becomes a deal").',
      'Under each message is its state: [[wa.status.sent]], [[wa.status.delivered]], [[wa.status.read]].' ] },
    { id: 'wa-numbers', title: 'More than one WhatsApp number', keys: 'whatsapp second number numbers branches extra number who sees', body: [
      'Your plan sets how many WhatsApp numbers you can run. To connect another: [[set.tab.integrations]] > [[int.whatsapp]] > [[was.addNumber]]. At the limit, buy an extra number from [[set.tab.subscription]] > [[pay.addNumber]], or move to a higher plan.',
      ['Each number has a [[was.numberName]] (such as "Cairo branch") shown beside its chats in [[nav.inbox]], with a filter by number.',
        '[[was.who]]: [[was.whoAll]] or [[was.whoSome]]. With the second, only the people you chose and whoever manages the integrations see that number\'s chats. Someone who has a deal with the customer keeps seeing that chat.',
        'A reply always leaves from the number the customer wrote to. When you start a chat with someone who has not written before, the system asks: [[wa.pickNumber]]'],
      'If more numbers are connected than the plan allows, the newest one goes on receiving, but sending from it stops until you add a number to your subscription or disconnect another.' ] },
    { id: 'wa-returning', title: 'A previous customer writes again', keys: 'whatsapp returning customer back previous lost won deal reopen again old', body: [
      'Someone with a closed deal (lost or won) and no open one who writes again is treated as a returning customer, not a new number: the chat list marks them [[wa.returningTag]], and a line at the top of the chat gives their last deal, its date, why it was lost and who owned it.',
      'The chat goes to whoever owned their last deal, and that person is told. If they no longer work with you, the chat stays with nobody and everyone who can open a deal is told.',
      'When the last deal was lost, press [[wa.reopenDeal]]: the same card goes back to the first stage with all its history. Or press [[wa.newDeal]] to start a separate one.',
      'With deals opened automatically: a lost deal is reopened by itself instead of a second card, and after a won deal a new one starts with the same owner.' ] },
    { id: 'wa-delete', title: 'Delete a chat (spam or offensive content)', keys: 'whatsapp delete remove chat spam offensive pictures abuse', body: [
      'Open the chat from [[nav.inbox]], press [[wa.delete]] at its top and confirm. The button shows for people who have the [[perm.leads.delete]] permission.',
      'The chat goes with all its messages, pictures and files, for good, and who deleted it is recorded. Nothing is deleted on the other person\'s phone or in the WhatsApp app on your own phone, and the contact and deals stay.',
      'If the number writes again, a new chat starts. To silence it, press [[wa.ignore]] first and then delete: its next messages go to the ignored tab with no alert.' ] },
    { id: 'wa-away', title: 'Automatic reply outside working hours', keys: 'whatsapp automatic reply after hours holiday weekend away message working hours closed', body: [
      'Each WhatsApp number has its own schedule: [[set.tab.integrations]] > [[int.whatsapp]] > under the number, open [[away.title]].',
      ['Set the [[away.days]], the hours and the [[away.tz]] of that number.',
        'Add [[away.holidays]] by date.',
        'Choose when to send: [[away.delayNow]], or after some minutes without an answer.',
        'Write the [[away.message]], switch the option on and save.'],
      'The customer gets the reply once per closed period, however many messages they send. If someone on the team answers before the waiting time ends, nothing is sent. The reply shows in the chat marked [[wa.autoReply]], and the chat stays unread until the team follows up. Numbers marked "not a customer" get nothing.',
      'The reply is an ordinary message inside the 24-hour window, so it needs no Meta template.' ] },
    { id: 'wa-deals', title: 'When a chat becomes a deal', keys: 'whatsapp deal automatic manual ignore not a customer cleanup pipeline cards', body: [
      'Not everyone who writes to the company number is a customer. You choose who decides: [[set.tab.integrations]] > [[int.whatsapp]] > [[wal.title]].',
      ['[[wal.manual]]. New chats show to everyone working [[nav.inbox]], tagged [[wa.noDeal]].',
        'Open the chat and choose [[wa.openDeal]]: enter the [[wa.dealName]] and pick the [[rv.stage]] (the first one, or the quote stage for example). The deal and the chat become yours.',
        'A manager can pick another [[lead.owner]] in the same window.',
        '[[wal.auto]].'],
      '[[wa.ignore]]: for suppliers, staff and wrong numbers. The number opens no deal from then on and leaves the list; its messages are kept. Find it under [[wa.view.ignored]] and return it with [[wa.unignore]].',
      'At the top of the list: [[wa.view.all]], [[wa.view.nodeal]] (chats waiting for a decision), [[wa.view.ignored]].',
      '[[wal.cleanTitle]] (managers, on the same connection page): choose [[wal.olderThan]], see how many deals match, then [[wal.clean]]. Only deals nobody worked on go: no note, task, quote or contract, never moved or edited, and the customer never answered. The last two days are never touched, and the chats stay.' ] },
    { id: 'wa-24h', title: 'The 24-hour rule and message templates', keys: 'template 24 hours meta fees', body: [
      'WhatsApp allows free replies for 24 hours after the customer\'s last message.',
      'After that, or to start a chat with someone who has not written, pick an approved [[wa.template]], fill its values and choose [[wa.sendTemplate]].',
      ['Create one: [[set.tab.integrations]] > [[int.whatsapp]] > [[was.templates]].',
        'Enter the [[was.tplName]], choose [[was.tplLang]] and [[was.tplCategory]].',
        'Write the [[was.tplBody]], such as: Hello {{1}}, we have sent you the quote.',
        'Choose [[was.tplCreate]]. It goes to Meta for review and can be used once approved.'],
      'Meta charges for template messages on your company\'s own WhatsApp account. The rule applies to sending from the CRM; the mobile app works as usual.' ] },
    { id: 'ai', title: 'The AI assistant in a chat', keys: 'ai claude suggested reply rating', body: [
      ['[[set.tab.integrations]] > [[int.ai]]: switch on [[ai.enabled]] and enter your company\'s own [[ai.key]].',
        'In [[ai.instructions]] write what you sell, your prices and how to reply.',
        'In a chat choose [[ai.suggest]]: a draft is written into the message box.'],
      'The assistant rates the lead ([[ai.hot]], [[ai.warm]], [[ai.cold]]) and suggests the next step. Nothing is sent by itself: the employee reviews, then sends.' ] },
  ] },

  { group: 'Integrations and channels', topics: [
    { id: 'whatsapp', title: 'Connect WhatsApp', keys: 'whatsapp connect number QR mobile app', body: [
      ['[[nav.settings]] > [[set.tab.integrations]] > [[int.whatsapp]] > [[es.button]].',
        'Sign in with the Facebook account that manages your business and choose the number.',
        'A number that runs on the WhatsApp Business app asks you to scan a QR code from the app.',
        'Back in the CRM the number shows as connected, with [[es.modeCoex]].'],
      'The mobile app keeps working alongside the CRM, and contacts and past chats are brought in (old chats do not become new deals).',
      'If Meta\'s window does not open, switch off the ad blocker or allow pop-ups for this site.' ] },
    { id: 'facebook', title: 'Connect Facebook and Instagram', keys: 'facebook instagram ads comments forms', body: [
      ['[[set.tab.integrations]] > [[int.meta]] > [[mp.connect]] and choose the Pages.',
        'For each Page switch on [[mp.leads]] and choose [[mp.leadsTo]]: [[mp.toReview]] or [[mp.toPipeline]].',
        'Switch on [[mp.comments]]: [[mp.allPosts]] or [[mp.somePosts]], then [[mp.choosePosts]].',
        'Save. To add a Page later: [[mp.reconnect]].'],
      'If form leads do not arrive, make sure your account has Leads Access in the business settings at Meta.' ] },
    { id: 'review', title: 'The "To review" screen', keys: 'review intake convert ignore comment', body: [
      'Comments, emails and form entries (as set for each source) arrive here with their source and link.',
      'Complete the details, then [[rv.convert]], or [[rv.ignore]]. Ignored items can be brought back with [[rv.restore]].' ] },
    { id: 'email-intake', title: 'Leads from email', keys: 'email forward', body: [
      ['[[set.tab.integrations]] > [[int.email]]: switch on [[em.enabled]] and copy [[em.address]].',
        'In your mailbox (Outlook or Gmail) create a rule that forwards the messages you want to that address.',
        '[[em.filter]]: accept only messages with a given subject. Leave it empty to accept all.',
        'Send a test message and check that it shows under [[nav.review]].'] ] },
    { id: 'api', title: 'Your website or another system (API)', keys: 'api key website form zapier webhook', body: [
      ['[[set.tab.integrations]] > [[int.api]]: name the key and choose where its leads go, then [[apk.create]].',
        'Copy the key at once: it is shown only once.',
        'Under [[apk.howTitle]] copy the ready website form, or the send command for tools such as Zapier and Make.',
        'Watch [[apk.logTitle]] to see what arrived and what became of it.'],
      'A key only adds leads and reads nothing. [[apk.revoke]] stops it at once.' ] },
    { id: 'tiktok', title: 'TikTok lead forms', keys: 'tiktok zapier', body: [
      '[[set.tab.integrations]] > [[int.tiktok]] has the full steps. The connection runs through Zapier or Make with an API key from the CRM, so each TikTok form lead arrives by itself.' ] },
    { id: 'library', title: 'The library and sending materials', keys: 'brochure files library send materials', body: [
      ['[[nav.library]] > [[lib.addBtn]]: upload the file, enter the [[lib.name]], choose [[lib.kind]] and [[lib.product]].',
        'To send: deal card > [[lead.tab.materials]] > [[lib.send]] and pick the files.',
        'Choose the channel: [[lib.sendEmail]] (links, or [[lib.attach]]), [[lib.makeWa]], or [[lib.makeLink]].'],
      'Sent as links, each file shows [[lib.opened]] or [[lib.notOpened]].',
      'Files are added by those allowed to manage; everyone else views and sends. The bar at the top shows how much of your company\'s space is used.' ] },
  ] },

  { group: 'Team and permissions', topics: [
    { id: 'team', title: 'Add an employee', keys: 'user employee invite add', body: [
      ['[[nav.team]]: enter [[team.name]] and [[team.email]].',
        'Choose the [[team.role]] and [[team.manager]].',
        'Choose [[team.invite]]: they get an email with a link to choose their own password.'],
      'If email is not set up on the system, you are shown the [[team.inviteLinkTitle]] to copy and send yourself.',
      'Someone who has not joined yet shows [[team.invited]], with [[team.resend]].',
      '[[team.deactivate]] stops their access at once and keeps their records. [[team.resetPassword]] sets a new password.' ] },
    { id: 'roles', title: 'Roles, permissions and what each person sees', keys: 'role permissions visibility manager team', body: [
      'The [[team.roles]] section: each role has a list of permissions and a [[team.scope]].',
      ['[[team.scope]]: [[scope.own]], [[scope.team]] or [[scope.all]].',
        'Permissions: [[perm.leads.create]], [[perm.leads.edit]], [[perm.leads.delete]], [[perm.leads.assign]], [[perm.pipeline.manage]], [[perm.products.manage]], [[perm.users.manage]], [[perm.roles.manage]], [[perm.integrations.manage]], [[perm.settings.manage]].',
        'A new role: type its name in [[team.newRole]], choose [[team.addRole]], then tick its permissions.'],
      '[[team.tree]] shows who reports to whom. A "team" scope sees the records of everyone below, and approvals go to the direct manager.',
      'The administrator role always holds every permission and cannot be changed.' ] },
    { id: 'availability', title: 'Availability, leave and employee code', keys: 'leave available unavailable code', body: [
      'On [[nav.team]], the [[avail.col]] column: [[avail.setOff]] stops new leads reaching that person in automatic distribution.',
      '[[avail.leaves]] > [[avail.addLeave]]: from a date to a date. The person is skipped on those days.',
      '[[team.code]]: letters or digits (up to 6). It goes into the quote number if you switched that on in the quote settings.' ] },
  ] },

  { group: 'Company settings and subscription', topics: [
    { id: 'company', title: 'Company details', keys: 'company details register tax address bank signatory', body: [
      '[[nav.settings]] > [[set.tab.company]]. Quotes and contracts print these:',
      ['[[co.name]] and [[co.address]], and their English versions ([[co.nameEn]], [[co.addressEn]]) for quotes in English.',
        '[[q.taxNumber]], [[co.cr]] and [[co.signatory]].',
        '[[co.contact]]: shown in the contract\'s contact table.',
        '[[co.bank]]: one item per line (bank, beneficiary, account number, IBAN).',
        '[[q.currency]] and [[co.defaultTax]].'],
      'Choose [[common.save]]. An empty field prints as dots in a contract.' ] },
    { id: 'branding', title: 'Company logo and system colour', keys: 'logo colour theme identity', body: [
      '[[set.tab.company]] > [[br.title]]: pick the [[br.color]] from the ready colours and choose [[br.pickLogo]] (PNG or JPG).',
      'Logo and colour show to everyone in your company. The logo on quotes is uploaded in the quote settings.' ] },
    { id: 'subscription', title: 'Subscription and payment', keys: 'plan upgrade renew pay users', body: [
      '[[nav.settings]] > [[set.tab.subscription]]: your plan, when it ends, and the limits on users and leads.',
      ['Choose the plan or [[pay.addUsers]], then [[pay.seeAmount]].',
        'The [[pay.total]] and the payment methods are shown. Write the order number in the transfer notes.',
        'Transfer the amount, then attach the receipt or enter the [[pay.transferNo]] and choose [[pay.sent]].',
        'Your order is switched on after the transfer is reviewed, and you are emailed.'],
      'An upgrade charges the price difference for the remaining period only. A renewal adds its period after your current one ends.' ] },
    { id: 'security', title: 'Keeping the account safe', keys: 'security password protect', body: [
      ['Use a long password that you use nowhere else.',
        'Give each employee their own account; do not share one.',
        'When someone leaves, switch their account off on [[nav.team]] at once.',
        'After several wrong passwords in a row the account rests for 15 minutes.',
        'API keys and tokens are entered in the system only, never sent in a chat or an email.'] ] },
  ] },
];

export const helpContent = (lang) => (lang === 'en' ? en : ar);
