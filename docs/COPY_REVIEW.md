# Copy review

Arabic copy is written for each surface, not machine translated (brief section 17). Every Arabic string stays in this file with the status "needs native review" until a native speaker signs it off. When a string is approved, change its status to "approved" and add the reviewer's initials and the date.

## How to read the keys

A key such as `design.cards.buyer.owners` is the surface (`design`) followed by the path of the string in that surface's message file.

## Notes for the reviewer

- Status names: "Cleared" is written as مقبول, "On hold" as معلَّق, "Declined" as مرفوض and "In progress" as قيد الإجراء. Please confirm these are the words a UAE compliance officer would expect.
- "Index tab" is written as لسان الفهرسة and "File spine" as سجل الملف. Both are product terms, so a better word is welcome.
- "Compliance officer" is written in the feminine (مسؤولة الامتثال) where it describes the demo user Sara, and in the masculine where it is general.
- Sector colour names (الفيروزي، الزعفراني، البنفسجي، الوردي، الكوبالتي) are descriptive, not brand names.
- Legal names of demo parties, token names, hashes, references and amounts stay in Latin script on purpose and are not mirrored.
- Numerals are Western Arabic digits by default (brief 6.10).

## /design style guide

Source: `apps/compliance/src/design-demo/ar.ts` (English in `en.ts`). 445 strings.

| Key | English | Arabic | Status |
|---|---|---|---|
| `design.meta.title` | Design system | نظام التصميم | needs native review |
| `design.meta.subtitle` | Every token, type style, card and component state, in English and Arabic. | كل لون وخط وبطاقة ومكوّن بجميع حالاته، بالعربية والإنجليزية. | needs native review |
| `design.meta.language` | Language | اللغة | needs native review |
| `design.meta.english` | English | English | needs native review |
| `design.meta.arabic` | العربية | العربية | needs native review |
| `design.meta.contents` | On this page | في هذه الصفحة | needs native review |
| `design.meta.concept` | Compliance work is files. Each deal, party and report is a card with an index tab. The tab colour says which sector the file belongs to, and its label says what the file is. | عمل الامتثال ملفات. كل صفقة وكل طرف وكل تقرير بطاقة لها لسان فهرسة. لون اللسان يدل على القطاع الذي ينتمي إليه الملف، وعنوانه يدل على نوع الملف. | needs native review |
| `design.meta.notifications` | Notifications | الإشعارات | needs native review |
| `design.meta.dismiss` | Dismiss | إخفاء | needs native review |
| `design.meta.listSep` | ,  | ،  | needs native review |
| `design.nav.colour` | Colour | الألوان | needs native review |
| `design.nav.type` | Type | الخطوط | needs native review |
| `design.nav.space` | Space | المسافات | needs native review |
| `design.nav.cards` | Cards | البطاقات | needs native review |
| `design.nav.controls` | Buttons and forms | الأزرار والنماذج | needs native review |
| `design.nav.status` | Status | الحالات | needs native review |
| `design.nav.record` | The record | السجل | needs native review |
| `design.nav.buyer` | Buyer flow | رحلة المشتري | needs native review |
| `design.nav.layers` | Floating layers | الطبقات العائمة | needs native review |
| `design.nav.shell` | App shell | هيكل التطبيق | needs native review |
| `design.state.default` | Default | الوضع العادي | needs native review |
| `design.state.hover` | Hover | عند المرور | needs native review |
| `design.state.selected` | Selected | محدَّدة | needs native review |
| `design.state.disabled` | Disabled | معطَّل | needs native review |
| `design.state.loading` | Loading | قيد التحميل | needs native review |
| `design.state.error` | Error | خطأ | needs native review |
| `design.state.readOnly` | Read only | للقراءة فقط | needs native review |
| `design.state.withIcon` | With icon | مع أيقونة | needs native review |
| `design.state.small` | Small | صغير | needs native review |
| `design.state.medium` | Medium | متوسط | needs native review |
| `design.state.large` | Large | كبير | needs native review |
| `design.state.checked` | Checked | محدَّد | needs native review |
| `design.state.mixed` | Partly checked | محدَّد جزئيًا | needs native review |
| `design.state.on` | On | مفعَّل | needs native review |
| `design.state.off` | Off | متوقف | needs native review |
| `design.state.empty` | Empty | فارغ | needs native review |
| `design.state.filled` | Filled | معبَّأ | needs native review |
| `design.sector.lagoon` | Real estate | العقارات | needs native review |
| `design.sector.saffron` | Precious metals and stones | المعادن الثمينة والأحجار الكريمة | needs native review |
| `design.sector.iris` | Corporate services | خدمات الشركات | needs native review |
| `design.sector.rose` | Auditors and accountants | مدققو الحسابات والمحاسبون | needs native review |
| `design.sector.cobalt` | No sector | بلا قطاع | needs native review |
| `design.statusName.cleared` | Cleared | مقبول | needs native review |
| `design.statusName.hold` | On hold | معلَّق | needs native review |
| `design.statusName.declined` | Declined | مرفوض | needs native review |
| `design.statusName.progress` | In progress | قيد الإجراء | needs native review |
| `design.action.recordDecision` | Record decision | تسجيل القرار | needs native review |
| `design.action.decisionRecorded` | Decision recorded | تم تسجيل القرار | needs native review |
| `design.action.recordingDecision` | Recording decision | جارٍ تسجيل القرار | needs native review |
| `design.action.askForDocuments` | Ask for documents | طلب مستندات | needs native review |
| `design.action.newDeal` | New deal | صفقة جديدة | needs native review |
| `design.action.sendLink` | Send link | إرسال الرابط | needs native review |
| `design.action.review` | Review | مراجعة | needs native review |
| `design.action.open` | Open | فتح | needs native review |
| `design.action.cancel` | Cancel | إلغاء | needs native review |
| `design.action.close` | Close | إغلاق | needs native review |
| `design.action.reset` | Reset the demo | إعادة العرض من البداية | needs native review |
| `design.action.removeAccess` | Remove access | إزالة صلاحية الوصول | needs native review |
| `design.action.moreActions` | More actions | إجراءات أخرى | needs native review |
| `design.action.copyLink` | Copy link | نسخ الرابط | needs native review |
| `design.action.shareWithDeveloper` | Share with developer | مشاركة مع المطوّر | needs native review |
| `design.action.exportPack` | Export inspection pack | تصدير ملف التفتيش | needs native review |
| `design.action.undo` | Undo | تراجع | needs native review |
| `design.colour.title` | Colour | الألوان | needs native review |
| `design.colour.intro` | Colour always means something. Each sector has a colour, each status has a colour, and actions are cobalt. Text on a tint uses that family’s 700 shade. | لكل لون معنى دائمًا. لكل قطاع لون، ولكل حالة لون، والإجراءات باللون الكوبالتي. النص فوق أي خلفية ملوّنة يكون بالدرجة 700 من اللون نفسه. | needs native review |
| `design.colour.rule` | Text needs 4.5:1. Icons, dots and focus rings need 3:1. ink-3 is only for hints, placeholders and disabled text, so it is exempt. | يحتاج النص إلى تباين 4.5:1. تحتاج الأيقونات والنقاط وحلقات التركيز إلى 3:1. اللون ink-3 للتلميحات والنصوص المعطَّلة فقط، ولذلك هو مستثنى. | needs native review |
| `design.colour.on` | on {name} | فوق {name} | needs native review |
| `design.colour.under` | under {name} text | تحت نص بلون {name} | needs native review |
| `design.colour.kind.text` | text | نص | needs native review |
| `design.colour.kind.graphic` | icon | أيقونة | needs native review |
| `design.colour.kind.hint` | hint only | تلميح فقط | needs native review |
| `design.colour.passes` | Passes | ناجح | needs native review |
| `design.colour.fails` | Fails | غير ناجح | needs native review |
| `design.colour.adjusted` | The brief gave {hex}. Darkened to reach 3:1. | القيمة في الموجز {hex}. جُعلت أغمق لتبلغ 3:1. | needs native review |
| `design.colour.family.neutral.name` | Neutrals | الألوان المحايدة | needs native review |
| `design.colour.family.neutral.use` | Surfaces, lines and text | الأسطح والخطوط والنصوص | needs native review |
| `design.colour.family.cobalt.name` | Cobalt | الكوبالتي | needs native review |
| `design.colour.family.cobalt.use` | Actions, links, focus and in progress | الإجراءات والروابط والتركيز وحالة قيد الإجراء | needs native review |
| `design.colour.family.lagoon.name` | Lagoon | الفيروزي | needs native review |
| `design.colour.family.lagoon.use` | Real estate | العقارات | needs native review |
| `design.colour.family.saffron.name` | Saffron | الزعفراني | needs native review |
| `design.colour.family.saffron.use` | Precious metals and stones | المعادن الثمينة والأحجار الكريمة | needs native review |
| `design.colour.family.iris.name` | Iris | البنفسجي | needs native review |
| `design.colour.family.iris.use` | Corporate services | خدمات الشركات | needs native review |
| `design.colour.family.rose.name` | Rose | الوردي | needs native review |
| `design.colour.family.rose.use` | Auditors and accountants | مدققو الحسابات والمحاسبون | needs native review |
| `design.colour.family.cleared.name` | Cleared | مقبول | needs native review |
| `design.colour.family.cleared.use` | Status: cleared, low risk | الحالة: مقبول، مخاطر منخفضة | needs native review |
| `design.colour.family.hold.name` | Hold | معلَّق | needs native review |
| `design.colour.family.hold.use` | Status: on hold, medium risk | الحالة: معلَّق، مخاطر متوسطة | needs native review |
| `design.colour.family.declined.name` | Declined | مرفوض | needs native review |
| `design.colour.family.declined.use` | Status: declined, high risk, errors | الحالة: مرفوض، مخاطر مرتفعة، الأخطاء | needs native review |
| `design.colour.use.canvas` | Card faces | وجه البطاقات | needs native review |
| `design.colour.use.mist` | App background | خلفية التطبيق | needs native review |
| `design.colour.use.line` | Hairlines, card borders | الخطوط الرفيعة وحدود البطاقات | needs native review |
| `design.colour.use.ink` | Primary text | النص الأساسي | needs native review |
| `design.colour.use.ink-2` | Secondary text | النص الثانوي | needs native review |
| `design.colour.use.ink-3` | Hints, placeholders | التلميحات والنصوص المؤقتة | needs native review |
| `design.colour.use.cobalt-50` | Decision cards | بطاقات القرار | needs native review |
| `design.colour.use.cobalt-100` | Tab with no sector | لسان ملف بلا قطاع | needs native review |
| `design.colour.use.cobalt-500` | Focus rings | حلقات التركيز | needs native review |
| `design.colour.use.cobalt-600` | Primary buttons | الأزرار الأساسية | needs native review |
| `design.colour.use.cobalt-700` | Links | الروابط | needs native review |
| `design.colour.use.shade50` | Tint | خلفية ملوّنة | needs native review |
| `design.colour.use.shade100` | Index tab | لسان الفهرسة | needs native review |
| `design.colour.use.shade500` | Dots and icons | النقاط والأيقونات | needs native review |
| `design.colour.use.shade700` | Text on tints | النص فوق الخلفيات الملوّنة | needs native review |
| `design.type.title` | Type | الخطوط | needs native review |
| `design.type.intro` | One family for both scripts, Readex Pro. IBM Plex Mono is for identifiers only: references, hashes and amounts in tables. | خط واحد للعربية واللاتينية هو Readex Pro. خط IBM Plex Mono للمعرّفات فقط: الأرقام المرجعية والبصمات والمبالغ في الجداول. | needs native review |
| `design.type.role.display.name` | Display, marketing hero only | عنوان العرض، لواجهة الموقع التسويقي فقط | needs native review |
| `design.type.role.display.sample` | Every buyer checked. | كل مشترٍ تم التحقق منه. | needs native review |
| `design.type.role.page.name` | Page title | عنوان الصفحة | needs native review |
| `design.type.role.page.sample` | Marina Gate 2, unit 1804 | مارينا جيت 2، الوحدة 1804 | needs native review |
| `design.type.role.section.name` | Section title | عنوان القسم | needs native review |
| `design.type.role.section.sample` | What needs you today | ما يحتاج إليك اليوم | needs native review |
| `design.type.role.card.name` | Card title | عنوان البطاقة | needs native review |
| `design.type.role.card.sample` | Demo Holdings Ltd | Demo Holdings Ltd | needs native review |
| `design.type.role.body.name` | Body | النص الأساسي | needs native review |
| `design.type.role.body.sample` | Takes about 3 minutes. You will need your passport and a camera. We ask because your broker must confirm who you are before a sale. | يستغرق الأمر نحو 3 دقائق. ستحتاج إلى جواز سفرك وكاميرا. نطلب ذلك لأن على وسيطك أن يتأكد من هويتك قبل البيع. | needs native review |
| `design.type.role.label.name` | UI label | تسمية الواجهة | needs native review |
| `design.type.role.label.sample` | Source of funds: received | مصدر الأموال: تم الاستلام | needs native review |
| `design.type.role.caption.name` | Caption | التعليق | needs native review |
| `design.type.role.caption.sample` | 3 business days | 3 أيام عمل | needs native review |
| `design.type.figure.name` | Figure on summary cards | الرقم في بطاقات الملخص | needs native review |
| `design.type.figure.note` | Tabular figures | أرقام متساوية العرض | needs native review |
| `design.type.mono.name` | Mono, identifiers only | الخط الثابت العرض، للمعرّفات فقط | needs native review |
| `design.type.mono.note` | Never mirrored in Arabic | لا ينعكس اتجاهه في العربية | needs native review |
| `design.type.measure` | Paragraphs stop at 68 characters. Arabic adds 0.1 to the line height. | لا يتجاوز سطر الفقرة 68 حرفًا. في العربية يزيد ارتفاع السطر بمقدار 0.1. | needs native review |
| `design.type.rules` | No all-caps labels, no small text above headings, and no single highlighted word in a headline. | لا عناوين صغيرة فوق العناوين الرئيسية، ولا كلمة واحدة مميَّزة داخل العنوان. | needs native review |
| `design.space.title` | Space | المسافات | needs native review |
| `design.space.intro` | White space carries the hierarchy. Sections are separated by space before lines or boxes. | المساحة البيضاء هي التي تصنع التسلسل. نفصل بين الأقسام بالمسافة قبل أن نلجأ إلى الخطوط أو الصناديق. | needs native review |
| `design.space.scale` | Spacing scale, in px | سلّم المسافات بالبكسل | needs native review |
| `design.space.radius` | Radius follows the card’s role | استدارة الزوايا تتبع دور البطاقة | needs native review |
| `design.space.radii.evidence` | Evidence card | بطاقة الدليل | needs native review |
| `design.space.radii.row` | Row card | بطاقة الصف | needs native review |
| `design.space.radii.floating` | Floating layer | الطبقة العائمة | needs native review |
| `design.space.radii.index` | Index and decision cards | بطاقة الفهرسة وبطاقة القرار | needs native review |
| `design.space.radii.summary` | Summary card | بطاقة الملخص | needs native review |
| `design.space.radii.tab` | Index tab, top corners | لسان الفهرسة، الزاويتان العلويتان | needs native review |
| `design.space.radii.control` | Buttons and fields | الأزرار والحقول | needs native review |
| `design.space.layout` | Layout rules | قواعد التخطيط | needs native review |
| `design.space.facts[0].term` | Page padding | هامش الصفحة | needs native review |
| `design.space.facts[0].value` | 48 on desktop, 32 on tablet, 20 on mobile | 48 على الحاسوب، 32 على اللوحي، 20 على الجوال | needs native review |
| `design.space.facts[1].term` | Between page sections | بين أقسام الصفحة | needs native review |
| `design.space.facts[1].value` | 64 | 64 | needs native review |
| `design.space.facts[2].term` | Between cards | بين البطاقات | needs native review |
| `design.space.facts[2].value` | 24 | 24 | needs native review |
| `design.space.facts[3].term` | Inside index and summary cards | داخل بطاقات الفهرسة والملخص | needs native review |
| `design.space.facts[3].value` | 28 to 32 | من 28 إلى 32 | needs native review |
| `design.space.facts[4].term` | Grid | الشبكة | needs native review |
| `design.space.facts[4].value` | 12 columns with 24 gutters, content up to 1280 | 12 عمودًا بفواصل 24، والمحتوى حتى 1280 | needs native review |
| `design.space.facts[5].term` | Forms and reading columns | النماذج وأعمدة القراءة | needs native review |
| `design.space.facts[5].value` | Up to 680 | حتى 680 | needs native review |
| `design.cards.title` | Cards | البطاقات | needs native review |
| `design.cards.intro` | Cards differ on purpose. Radius and treatment follow the card’s role, so a screen reads as a hierarchy. Each card answers one question. | تختلف البطاقات عن قصد. الاستدارة والمعالجة تتبعان دور البطاقة، فتُقرأ الشاشة كتسلسل واضح. كل بطاقة تجيب عن سؤال واحد. | needs native review |
| `design.cards.index.heading` | Index card | بطاقة الفهرسة | needs native review |
| `design.cards.index.note` | For deals, parties, buyer files and reports. Canvas with a 1px line, radius 20, padding 28. The tab sits 24 in from the leading edge and rises 6 above the card. | للصفقات والأطراف وملفات المشترين والتقارير. وجه أبيض بحدّ 1 بكسل، استدارة 20، وهامش داخلي 28. يبعد اللسان 24 عن حافة البداية ويرتفع 6 فوق البطاقة. | needs native review |
| `design.cards.tab.buyer` | Buyer | المشتري | needs native review |
| `design.cards.tab.seller` | Seller | البائع | needs native review |
| `design.cards.tab.buyerFile` | Buyer file | ملف المشتري | needs native review |
| `design.cards.tab.reportDraft` | Report draft | مسودة تقرير | needs native review |
| `design.cards.tab.payments` | Payments | الدفعات | needs native review |
| `design.cards.buyer.name` | Demo Holdings Ltd | Demo Holdings Ltd | needs native review |
| `design.cards.buyer.owners` | Owners traced, 2 of 2 | تم تتبّع الملّاك، 2 من 2 | needs native review |
| `design.cards.buyer.funds` | Source of funds: received | مصدر الأموال: تم الاستلام | needs native review |
| `design.cards.buyer.ringSummary` | 3 of 4 checks complete | اكتمل 3 من 4 فحوص | needs native review |
| `design.cards.seller.name` | Demo Seller | Demo Seller | needs native review |
| `design.cards.seller.note` | Individual, identity checked | فرد، تم التحقق من الهوية | needs native review |
| `design.cards.selectedNote` | Selected adds a 2px cobalt outline. Hover deepens the border, with no lift and no shadow. | عند التحديد يظهر إطار كوبالتي بسماكة 2 بكسل. عند المرور يصبح الحدّ أغمق، بلا ارتفاع وبلا ظل. | needs native review |
| `design.cards.project.creek.name` | Creek Vista | كريك فيستا | needs native review |
| `design.cards.project.creek.note` | 12 files this month | 12 ملفًا هذا الشهر | needs native review |
| `design.cards.project.marina.name` | Marina Gate 2 | مارينا جيت 2 | needs native review |
| `design.cards.project.marina.note` | 7 files this month | 7 ملفات هذا الشهر | needs native review |
| `design.cards.comingNext` | Coming next | قريبًا | needs native review |
| `design.cards.sectorNote` | One tab colour per sector. A file with no sector uses cobalt. | لون لسان واحد لكل قطاع. الملف الذي لا قطاع له يأخذ اللون الكوبالتي. | needs native review |
| `design.cards.client.saffron` | Demo Gold Trading LLC | Demo Gold Trading LLC | needs native review |
| `design.cards.client.iris` | Demo Corporate Services | Demo Corporate Services | needs native review |
| `design.cards.client.rose` | Demo Audit Partners | Demo Audit Partners | needs native review |
| `design.cards.report.name` | Cash payment, Creek Vista unit 702 | دفعة نقدية، كريك فيستا الوحدة 702 | needs native review |
| `design.cards.report.note` | REAR draft ready for the officer to review | مسودة تقرير REAR جاهزة ليراجعها المسؤول | needs native review |
| `design.cards.summary.heading` | Summary card | بطاقة الملخص | needs native review |
| `design.cards.summary.note` | Counts and key facts at the top of a page. Sector or status tint, no border, radius 24, padding 32. Rows use varied widths. | للأعداد والحقائق الأساسية أعلى الصفحة. خلفية بلون القطاع أو الحالة، بلا حدّ، استدارة 24، وهامش داخلي 32. الصفوف بعروض متفاوتة. | needs native review |
| `design.cards.summary.due.label` | Due today | مستحق اليوم | needs native review |
| `design.cards.summary.due.lines[0]` | 2 partial matches | تطابقان جزئيان | needs native review |
| `design.cards.summary.due.lines[1]` | 1 high-risk buyer awaiting a decision | مشترٍ واحد مرتفع المخاطر بانتظار قرار | needs native review |
| `design.cards.summary.cleared.label` | Cleared this week | المقبولون هذا الأسبوع | needs native review |
| `design.cards.summary.reports.label` | Reports ready | تقارير جاهزة | needs native review |
| `design.cards.summary.brokers.label` | Brokers compliant | وسطاء ملتزمون | needs native review |
| `design.cards.summary.brokers.note` | 3 need attention | 3 يحتاجون إلى متابعة | needs native review |
| `design.cards.summary.files.label` | Real estate files this month | ملفات العقارات هذا الشهر | needs native review |
| `design.cards.summary.files.note` | Creek Vista 12, Marina Gate 2 has 7 | كريك فيستا 12، ومارينا جيت 2 لديه 7 | needs native review |
| `design.cards.summary.declined.label` | Declined this month | المرفوضون هذا الشهر | needs native review |
| `design.cards.summary.declined.note` | Each one has a recorded decision and a reason. | لكل حالة قرار مسجَّل وسبب. | needs native review |
| `design.cards.decision.heading` | Decision card | بطاقة القرار | needs native review |
| `design.cards.decision.note` | Where the officer must act. Cobalt tint, one primary button, one secondary. | حيث يجب أن يتصرف المسؤول. خلفية كوبالتية فاتحة، زر أساسي واحد وزر ثانوي واحد. | needs native review |
| `design.cards.decision.title` | Is Demo Holdings Ltd cleared to buy? | هل تُقبل Demo Holdings Ltd للشراء؟ | needs native review |
| `design.cards.decision.description` | There is a partial match on the UN list. The recommendation is to hold. You decide, and your decision is recorded with your name. | يوجد تطابق جزئي مع قائمة الأمم المتحدة. التوصية هي التعليق. القرار لك، ويُسجَّل باسمك. | needs native review |
| `design.cards.row.heading` | Row card | بطاقة الصف | needs native review |
| `design.cards.row.note` | Queue items and list rows. Radius 14, with a 4px status dot at the leading edge. The dot is always read out with its status. | لعناصر قائمة المهام وصفوف القوائم. استدارة 14، مع نقطة حالة بقياس 4 بكسل عند حافة البداية. تُقرأ النقطة دائمًا مع اسم حالتها. | needs native review |
| `design.cards.evidence.heading` | Evidence card | بطاقة الدليل | needs native review |
| `design.cards.evidence.note` | Lives inside the file spine. Radius 12, padding 16, joined to the spine line. | مكانها داخل سجل الملف. استدارة 12، هامش داخلي 16، وتتصل بخط السجل. | needs native review |
| `design.cards.floating.heading` | Floating layer | الطبقة العائمة | needs native review |
| `design.cards.floating.note` | Menus, dialogs and toasts. Radius 16, padding 24, and the only shadow in the product. | للقوائم ومربعات الحوار والتنبيهات. استدارة 16، هامش داخلي 24، وهي صاحبة الظل الوحيد في المنتج. | needs native review |
| `design.cards.floating.sampleTitle` | Share this buyer file? | هل تريد مشاركة ملف المشتري هذا؟ | needs native review |
| `design.cards.floating.sampleBody` | The developer will see the checks and the outcome. They will not see any report. | سيرى المطوّر الفحوص والنتيجة. لن يرى أي تقرير. | needs native review |
| `design.queue.marina.title` | Marina Gate 2, unit 1804 | مارينا جيت 2، الوحدة 1804 | needs native review |
| `design.queue.marina.note` | Demo Holdings Ltd, partial match on the UN list | Demo Holdings Ltd، تطابق جزئي مع قائمة الأمم المتحدة | needs native review |
| `design.queue.marina.due` | 3 business days | 3 أيام عمل | needs native review |
| `design.queue.creek.title` | Creek Vista, unit 702 | كريك فيستا، الوحدة 702 | needs native review |
| `design.queue.creek.note` | Cash payment of AED 60,000 recorded, REAR draft ready | سُجّلت دفعة نقدية بقيمة AED 60,000، ومسودة تقرير REAR جاهزة | needs native review |
| `design.queue.creek.due` | 5 business days | 5 أيام عمل | needs native review |
| `design.queue.palm.title` | Palm Court, unit 310 | بالم كورت، الوحدة 310 | needs native review |
| `design.queue.palm.note` | Demo Buyer One, source of funds received | Demo Buyer One، تم استلام مصدر الأموال | needs native review |
| `design.queue.palm.due` | 2 business days | يوما عمل | needs native review |
| `design.queue.harbour.title` | Harbour Row, unit 12 | هاربر رو، الوحدة 12 | needs native review |
| `design.queue.harbour.note` | Demo Buyer Two, identity check did not pass | Demo Buyer Two، لم ينجح التحقق من الهوية | needs native review |
| `design.queue.harbour.due` | Due today | مستحق اليوم | needs native review |
| `design.queue.done.title` | Unit 1804, Demo Holdings Ltd | الوحدة 1804، Demo Holdings Ltd | needs native review |
| `design.queue.done.note` | Via Demo Realty | عن طريق Demo Realty | needs native review |
| `design.queue.done.due` | 8 business days | 8 أيام عمل | needs native review |
| `design.controls.title` | Buttons and forms | الأزرار والنماذج | needs native review |
| `design.controls.intro` | Buttons say what happens. Every field has a visible label, and an error says how to fix it. | الزر يقول ما سيحدث. لكل حقل تسمية ظاهرة، ورسالة الخطأ تشرح طريقة التصحيح. | needs native review |
| `design.controls.buttons` | Buttons | الأزرار | needs native review |
| `design.controls.variant.primary` | Primary | أساسي | needs native review |
| `design.controls.variant.secondary` | Secondary | ثانوي | needs native review |
| `design.controls.variant.quiet` | Quiet | هادئ | needs native review |
| `design.controls.variant.destructive` | Quiet, for removing | هادئ، للإزالة | needs native review |
| `design.controls.variant.brand` | Brokerage accent | لون شركة الوساطة | needs native review |
| `design.controls.links` | Links | الروابط | needs native review |
| `design.controls.link.inline` | Read why we ask for this | اقرأ لماذا نطلب هذا | needs native review |
| `design.controls.link.quiet` | Deals | الصفقات | needs native review |
| `design.controls.link.sentence` | Links are cobalt-700 and underlined, so they never rely on colour alone. | الروابط بلون cobalt-700 وتحتها خط، فلا تعتمد على اللون وحده. | needs native review |
| `design.controls.iconButtons` | Icon buttons | أزرار الأيقونات | needs native review |
| `design.controls.fields` | Fields | الحقول | needs native review |
| `design.controls.fieldsTab` | New deal | صفقة جديدة | needs native review |
| `design.controls.name.label` | Buyer’s full name | الاسم الكامل للمشتري | needs native review |
| `design.controls.name.hint` | As printed on the passport. | كما هو مكتوب في جواز السفر. | needs native review |
| `design.controls.name.value` | Demo Buyer One | Demo Buyer One | needs native review |
| `design.controls.idNumber.label` | Emirates ID number | رقم الهوية الإماراتية | needs native review |
| `design.controls.idNumber.hint` | Demo numbers start with DEMO. | الأرقام التجريبية تبدأ بكلمة DEMO. | needs native review |
| `design.controls.idNumber.value` | DEMO-784-1990-1234567-1 | DEMO-784-1990-1234567-1 | needs native review |
| `design.controls.passport.label` | Passport number | رقم جواز السفر | needs native review |
| `design.controls.passport.value` | DEMO 12 34 | DEMO 12 34 | needs native review |
| `design.controls.passport.error` | Enter the passport number as printed, without spaces. | أدخل رقم جواز السفر كما هو مكتوب، من دون مسافات. | needs native review |
| `design.controls.price.label` | Sale price | سعر البيع | needs native review |
| `design.controls.price.value` | AED 3,450,000 | AED 3,450,000 | needs native review |
| `design.controls.agent.label` | Agent | الوكيل | needs native review |
| `design.controls.agent.value` | Demo Agent | Demo Agent | needs native review |
| `design.controls.payment.label` | How is the buyer paying? | كيف سيدفع المشتري؟ | needs native review |
| `design.controls.payment.placeholder` | Choose a payment method | اختر طريقة الدفع | needs native review |
| `design.controls.payment.options.transfer` | Bank transfer | تحويل مصرفي | needs native review |
| `design.controls.payment.options.cash` | Cash | نقدًا | needs native review |
| `design.controls.payment.options.cheque` | Manager’s cheque | شيك مصرفي | needs native review |
| `design.controls.payment.options.crypto` | Virtual assets | أصول افتراضية | needs native review |
| `design.controls.payment.error` | Choose how the buyer is paying, so we know which checks apply. | اختر طريقة دفع المشتري لنعرف الفحوص المطلوبة. | needs native review |
| `design.controls.notes.label` | Notes for the compliance officer | ملاحظات لمسؤول الامتثال | needs native review |
| `design.controls.notes.optional` | optional | اختياري | needs native review |
| `design.controls.notes.placeholder` | Anything the officer should know before the review | أي شيء ينبغي أن يعرفه المسؤول قبل المراجعة | needs native review |
| `design.controls.choices` | Choices | الاختيارات | needs native review |
| `design.controls.consent.label` | I confirm these details are correct | أؤكد أن هذه البيانات صحيحة | needs native review |
| `design.controls.consent.hint` | You can correct them later, and the change is recorded. | يمكنك تصحيحها لاحقًا، ويُسجَّل التغيير. | needs native review |
| `design.controls.consent.share` | Share the outcome with the developer | مشاركة النتيجة مع المطوّر | needs native review |
| `design.controls.consent.all` | Select all owners | تحديد جميع الملّاك | needs native review |
| `design.controls.consent.locked` | Identity checked by Sumsub | تم التحقق من الهوية عبر Sumsub | needs native review |
| `design.controls.consent.legend` | Before you send | قبل الإرسال | needs native review |
| `design.controls.consent.error` | Tick the box to confirm, then send again. | ضع علامة في المربع للتأكيد، ثم أرسل من جديد. | needs native review |
| `design.controls.partyType.label` | Who is buying? | من المشتري؟ | needs native review |
| `design.controls.partyType.person` | A person | فرد | needs native review |
| `design.controls.partyType.personHint` | One identity check. | تحقق واحد من الهوية. | needs native review |
| `design.controls.partyType.company` | A company | شركة | needs native review |
| `design.controls.partyType.companyHint` | Each owner gets their own link. | يحصل كل مالك على رابط خاص به. | needs native review |
| `design.controls.partyType.trust` | A trust | صندوق استئماني | needs native review |
| `design.controls.partyType.trustHint` | Not available yet. | غير متاح بعد. | needs native review |
| `design.controls.switches.remind` | Remind the buyer after 2 days | تذكير المشتري بعد يومين | needs native review |
| `design.controls.switches.remindHint` | By email, in the buyer’s language. | بالبريد الإلكتروني، بلغة المشتري. | needs native review |
| `design.controls.switches.dense` | Dense table | جدول مكثَّف | needs native review |
| `design.controls.switches.eastern` | Eastern Arabic numerals | الأرقام العربية المشرقية | needs native review |
| `design.status.title` | Status | الحالات | needs native review |
| `design.status.intro` | Status is never shown by colour alone. Every pill, chip and meter carries an icon or a label as well. | لا تُعرض الحالة باللون وحده أبدًا. كل شارة ومؤشر ومقياس يحمل أيقونة أو تسمية أيضًا. | needs native review |
| `design.status.pills` | Status pill | شارة الحالة | needs native review |
| `design.status.chips` | Deadline chip | شارة الموعد النهائي | needs native review |
| `design.status.chipsNote` | Counts business days. Turns to the hold tint at 2 days and to declined at 0. | تحسب أيام العمل. تتحول إلى لون التعليق عند يومين وإلى لون الرفض عند صفر. | needs native review |
| `design.status.deadline.five` | 5 business days | 5 أيام عمل | needs native review |
| `design.status.deadline.two` | 2 business days | يوما عمل | needs native review |
| `design.status.deadline.one` | 1 business day | يوم عمل واحد | needs native review |
| `design.status.deadline.today` | Due today | مستحق اليوم | needs native review |
| `design.status.deadline.overdue` | 2 days overdue | متأخر يومين | needs native review |
| `design.status.meter` | Risk meter | مقياس المخاطر | needs native review |
| `design.status.meterNote` | A recommendation only. The top three reasons each link to their evidence. | توصية فقط. كل سبب من الأسباب الثلاثة الأولى يرتبط بدليله. | needs native review |
| `design.status.risk.low` | Low | منخفضة | needs native review |
| `design.status.risk.medium` | Medium | متوسطة | needs native review |
| `design.status.risk.high` | High | مرتفعة | needs native review |
| `design.status.riskSummary.low` | Risk: low | المخاطر: منخفضة | needs native review |
| `design.status.riskSummary.medium` | Risk: medium | المخاطر: متوسطة | needs native review |
| `design.status.riskSummary.high` | Risk: high | المخاطر: مرتفعة | needs native review |
| `design.status.why` | Why | الأسباب | needs native review |
| `design.status.reasons.low[0]` | Identity checked against the passport | تمت مطابقة الهوية مع جواز السفر | needs native review |
| `design.status.reasons.low[1]` | No match on any list | لا تطابق مع أي قائمة | needs native review |
| `design.status.reasons.low[2]` | Paying by bank transfer from the UAE | الدفع بتحويل مصرفي من داخل الإمارات | needs native review |
| `design.status.reasons.medium[0]` | Partial match on the UN list | تطابق جزئي مع قائمة الأمم المتحدة | needs native review |
| `design.status.reasons.medium[1]` | Owned through a company in another country | الملكية عبر شركة في بلد آخر | needs native review |
| `design.status.reasons.medium[2]` | Source of funds received, not yet reviewed | تم استلام مصدر الأموال ولم يُراجَع بعد | needs native review |
| `design.status.reasons.high[0]` | Confirmed match on the UN list | تطابق مؤكَّد مع قائمة الأمم المتحدة | needs native review |
| `design.status.reasons.high[1]` | Cash payment of AED 60,000 | دفعة نقدية بقيمة AED 60,000 | needs native review |
| `design.status.reasons.high[2]` | One owner has not finished their identity check | أحد الملّاك لم يكمل التحقق من هويته | needs native review |
| `design.status.ring` | Progress ring | حلقة التقدّم | needs native review |
| `design.status.ringNote` | Party checklist progress on index cards. The ring is a chart, so it does not mirror in Arabic. | تقدّم قائمة فحوص الطرف على بطاقات الفهرسة. الحلقة رسم بياني، فلا ينعكس اتجاهها في العربية. | needs native review |
| `design.status.part.identity` | Identity | الهوية | needs native review |
| `design.status.part.owners` | Owners | الملّاك | needs native review |
| `design.status.part.sourceOfFunds` | Source of funds | مصدر الأموال | needs native review |
| `design.status.part.screening` | Screening | الفحص | needs native review |
| `design.status.ringSummary` | {done} of 4 checks complete | اكتمل {done} من 4 فحوص | needs native review |
| `design.record.title` | The record | السجل | needs native review |
| `design.record.intro` | The file spine is the page an inspector reads. Record the decision to see the one motion moment in the console: the pill changes colour and the new entry slides in at the top. | سجل الملف هو الصفحة التي يقرؤها المفتش. سجِّل القرار لترى لحظة الحركة الوحيدة في لوحة الامتثال: يتغير لون الشارة وينزلق القيد الجديد إلى أعلى السجل. | needs native review |
| `design.record.spine` | File spine | سجل الملف | needs native review |
| `design.record.expandHash` | Show full hash | عرض البصمة كاملة | needs native review |
| `design.record.collapseHash` | Show short hash | عرض البصمة المختصرة | needs native review |
| `design.record.dealTitle` | Marina Gate 2, unit 1804 | مارينا جيت 2، الوحدة 1804 | needs native review |
| `design.record.sale` | Sale | بيع | needs native review |
| `design.record.agent` | agent Demo Agent | الوكيل Demo Agent | needs native review |
| `design.record.toastDescription` | Demo Holdings Ltd is cleared. The entry is at the top of the file spine. | تم قبول Demo Holdings Ltd. القيد في أعلى سجل الملف. | needs native review |
| `design.record.actor.system` | identlayer | identlayer | needs native review |
| `design.record.actor.officer` | Sara Demo, compliance officer | Sara Demo، مسؤولة الامتثال | needs native review |
| `design.record.actor.agent` | Demo Agent | Demo Agent | needs native review |
| `design.record.entry.decision` | Decision: cleared. The partial match is a different person | القرار: مقبول. التطابق الجزئي يخص شخصًا آخر | needs native review |
| `design.record.entry.match` | Partial match on the UN list | تطابق جزئي مع قائمة الأمم المتحدة | needs native review |
| `design.record.entry.screening` | Screening run | تم إجراء الفحص | needs native review |
| `design.record.entry.upload` | Source of funds uploaded, bank statement | تم رفع مصدر الأموال، كشف حساب مصرفي | needs native review |
| `design.record.entry.identity` | Identity checked | تم التحقق من الهوية | needs native review |
| `design.record.entry.link` | Buyer link sent | تم إرسال رابط المشتري | needs native review |
| `design.record.empty` | Nothing on file yet. The first check will appear here. | لا شيء في الملف بعد. سيظهر أول فحص هنا. | needs native review |
| `design.record.emptyHeading` | Empty spine | سجل فارغ | needs native review |
| `design.record.payments.transfer` | Bank transfer | تحويل مصرفي | needs native review |
| `design.record.payments.cash` | Cash | نقدًا | needs native review |
| `design.buyer.title` | Buyer flow | رحلة المشتري | needs native review |
| `design.buyer.intro` | Calm for buyers: one task per screen. The stepper appears only here and in the new deal wizard, because both really are sequences. | هدوء للمشتري: مهمة واحدة في كل شاشة. يظهر شريط الخطوات هنا وفي معالج الصفقة الجديدة فقط، لأنهما تسلسلان فعلًا. | needs native review |
| `design.buyer.stepper` | Stepper | شريط الخطوات | needs native review |
| `design.buyer.progress` | Progress | التقدّم | needs native review |
| `design.buyer.done` | done | اكتملت | needs native review |
| `design.buyer.position` | Step {n} of 4 | الخطوة {n} من 4 | needs native review |
| `design.buyer.steps.welcome` | Welcome | الترحيب | needs native review |
| `design.buyer.steps.identity` | Identity | الهوية | needs native review |
| `design.buyer.steps.company` | Company and owners | الشركة والملّاك | needs native review |
| `design.buyer.steps.funds` | Source of funds | مصدر الأموال | needs native review |
| `design.buyer.brand` | Brokerage accent | لون شركة الوساطة | needs native review |
| `design.buyer.brandNote` | The welcome card and the primary button take the brokerage’s colour when white text on it reaches 4.5:1. If it does not, the flow keeps cobalt and settings tell the owner why. | تأخذ بطاقة الترحيب والزر الأساسي لون شركة الوساطة إذا بلغ تباين النص الأبيض فوقه 4.5:1. إن لم يبلغ، تبقى الرحلة باللون الكوبالتي وتشرح الإعدادات السبب للمالك. | needs native review |
| `design.buyer.brokerage` | Demo Realty | Demo Realty | needs native review |
| `design.buyer.heading` | Prove who you are | أثبت هويتك | needs native review |
| `design.buyer.body` | Takes about 3 minutes. You will need your passport and a camera. | يستغرق الأمر نحو 3 دقائق. ستحتاج إلى جواز سفرك وكاميرا. | needs native review |
| `design.buyer.why` | Why we ask: your broker must confirm who you are before a sale. | لماذا نطلب ذلك: على وسيطك أن يتأكد من هويتك قبل البيع. | needs native review |
| `design.buyer.start` | Start identity check | بدء التحقق من الهوية | needs native review |
| `design.buyer.verified` | Verified with identlayer | تم التحقق عبر identlayer | needs native review |
| `design.buyer.applied` | Accent {hex} gives {ratio}:1 with white text, so it is used. | اللون {hex} يعطي تباينًا قدره {ratio}:1 مع النص الأبيض، ولذلك يُستخدم. | needs native review |
| `design.buyer.fallback` | Accent {hex} gives only {ratio}:1 with white text. We kept cobalt so buyers can read the button. Pick a darker shade to use your colour. | اللون {hex} يعطي تباينًا قدره {ratio}:1 فقط مع النص الأبيض. أبقينا اللون الكوبالتي ليتمكن المشترون من قراءة الزر. اختر درجة أغمق لاستخدام لونك. | needs native review |
| `design.buyer.completion` | Completion | الإكمال | needs native review |
| `design.buyer.completionNote` | The one motion moment in the buyer flow: the check mark draws in 600ms. | لحظة الحركة الوحيدة في رحلة المشتري: تُرسم علامة الصح خلال 600 ملّي ثانية. | needs native review |
| `design.buyer.submitted` | Submitted | تم الإرسال | needs native review |
| `design.buyer.submittedTitle` | All done. Your broker has what they need. | انتهيت. لدى وسيطك كل ما يحتاج إليه. | needs native review |
| `design.buyer.submittedBody` | You can close this page. We will email you if anything else is needed. | يمكنك إغلاق هذه الصفحة. سنراسلك بالبريد الإلكتروني إذا احتجنا إلى شيء آخر. | needs native review |
| `design.buyer.replay` | Play again | تشغيل مرة أخرى | needs native review |
| `design.buyer.upload` | Upload tile | مربع الرفع | needs native review |
| `design.buyer.uploadTitle` | Drop a file here or choose one | أفلت ملفًا هنا أو اختر ملفًا | needs native review |
| `design.buyer.uploadHint` | PDF, JPG or PNG, up to 10 MB | PDF أو JPG أو PNG، حتى 10 MB | needs native review |
| `design.buyer.uploadRemove` | Remove {name} | إزالة {name} | needs native review |
| `design.buyer.uploadError` | This file is a spreadsheet. Upload a PDF, JPG or PNG instead. | هذا الملف جدول بيانات. ارفع ملف PDF أو JPG أو PNG بدلًا منه. | needs native review |
| `design.buyer.uploadFundsLabel` | Bank statement, last 3 months | كشف حساب مصرفي لآخر 3 أشهر | needs native review |
| `design.buyer.uploadWaiting` | Available after the identity check | يتاح بعد التحقق من الهوية | needs native review |
| `design.layers.title` | Floating layers | الطبقات العائمة | needs native review |
| `design.layers.intro` | Menus, dialogs, toasts and the command palette share one surface. Open each one to check it. | القوائم ومربعات الحوار والتنبيهات ولوحة الأوامر تشترك في سطح واحد. افتح كل واحدة لتتحقق منها. | needs native review |
| `design.layers.dialog.open` | Open dialog | فتح مربع الحوار | needs native review |
| `design.layers.dialog.title` | Record your decision | سجِّل قرارك | needs native review |
| `design.layers.dialog.description` | Your decision and reason are added to the file spine and cannot be edited afterwards. | يُضاف قرارك وسببه إلى سجل الملف، ولا يمكن تعديلهما بعد ذلك. | needs native review |
| `design.layers.dialog.reason` | Reason | السبب | needs native review |
| `design.layers.dialog.reasonHint` | One or two sentences an inspector could read on their own. | جملة أو جملتان يستطيع المفتش قراءتهما من دون شرح إضافي. | needs native review |
| `design.layers.dialog.reasonValue` | The partial match is a different person: the date of birth and nationality do not match. | التطابق الجزئي يخص شخصًا آخر: تاريخ الميلاد والجنسية غير متطابقين. | needs native review |
| `design.layers.dialog.outcome` | Outcome | النتيجة | needs native review |
| `design.layers.menu.open` | Open menu | فتح القائمة | needs native review |
| `design.layers.menu.group` | This file | هذا الملف | needs native review |
| `design.layers.tooltip.trigger` | Hash | البصمة | needs native review |
| `design.layers.tooltip.content` | A fingerprint of the record. If the record changes, the hash changes. | بصمة رقمية للقيد. إذا تغيّر القيد تغيّرت البصمة. | needs native review |
| `design.layers.toast.changed` | Show a toast | عرض تنبيه | needs native review |
| `design.layers.toast.problem` | Show a problem toast | عرض تنبيه بمشكلة | needs native review |
| `design.layers.toast.linkSent` | Link sent | تم إرسال الرابط | needs native review |
| `design.layers.toast.linkSentBody` | Demo Holdings Ltd will get it by email. | سيصل إلى Demo Holdings Ltd بالبريد الإلكتروني. | needs native review |
| `design.layers.toast.notSent` | Link not sent | لم يُرسل الرابط | needs native review |
| `design.layers.toast.notSentBody` | The email address is missing. Add one to the buyer and send again. | عنوان البريد الإلكتروني ناقص. أضف عنوانًا للمشتري ثم أرسل من جديد. | needs native review |
| `design.layers.toast.undoAlt` | Undo sending the link | التراجع عن إرسال الرابط | needs native review |
| `design.layers.toast.undone` | Link withdrawn | تم سحب الرابط | needs native review |
| `design.layers.palette.open` | Open command palette | فتح لوحة الأوامر | needs native review |
| `design.layers.palette.title` | Command palette | لوحة الأوامر | needs native review |
| `design.layers.palette.placeholder` | Search deals, parties and actions | ابحث في الصفقات والأطراف والإجراءات | needs native review |
| `design.layers.palette.empty` | Nothing matches. Try a deal name or a reference. | لا توجد نتائج. جرّب اسم صفقة أو رقمًا مرجعيًا. | needs native review |
| `design.layers.palette.groupActions` | Actions | الإجراءات | needs native review |
| `design.layers.palette.groupDeals` | Deals | الصفقات | needs native review |
| `design.layers.palette.chosen` | Opened from the palette | فُتح من لوحة الأوامر | needs native review |
| `design.layers.palette.shortcut` | or press Ctrl K or Cmd K | أو اضغط Ctrl K أو Cmd K | needs native review |
| `design.layers.tabs` | Tabs | علامات التبويب | needs native review |
| `design.layers.tabsLabel` | Queue filter | تصفية قائمة المهام | needs native review |
| `design.layers.tabToday` | Today | اليوم | needs native review |
| `design.layers.tabWeek` | This week | هذا الأسبوع | needs native review |
| `design.layers.tabWaiting` | Waiting on client | بانتظار العميل | needs native review |
| `design.layers.tabArchived` | Archived | المؤرشفة | needs native review |
| `design.shell.title` | App shell | هيكل التطبيق | needs native review |
| `design.shell.intro` | The rail sits on mist at 248 wide and collapses to 72. Each rail section shows its sector as a 3px dot. Below 768 the rail moves into a menu. Switch on the dense table from the page header. | الشريط الجانبي بعرض 248 على الخلفية الرمادية الفاتحة ويُطوى إلى 72. يُظهر كل قسم فيه قطاعه بنقطة قياسها 3 بكسل. تحت عرض 768 ينتقل الشريط إلى قائمة. فعِّل الجدول المكثَّف من رأس الصفحة. | needs native review |
| `design.shell.brand` | identlayer | identlayer | needs native review |
| `design.shell.greeting` | Good morning, Sara | صباح الخير يا سارة | needs native review |
| `design.shell.subtitle` | Four things need you today | أربعة أمور تحتاج إليك اليوم | needs native review |
| `design.shell.queue` | Queue | قائمة المهام | needs native review |
| `design.shell.dense` | Dense table | جدول مكثَّف | needs native review |
| `design.shell.labels.navigation` | Main | القائمة الرئيسية | needs native review |
| `design.shell.labels.collapse` | Collapse sidebar | طيّ الشريط الجانبي | needs native review |
| `design.shell.labels.expand` | Expand sidebar | توسيع الشريط الجانبي | needs native review |
| `design.shell.labels.openMenu` | Open menu | فتح القائمة | needs native review |
| `design.shell.labels.closeMenu` | Close menu | إغلاق القائمة | needs native review |
| `design.shell.labels.skipToContent` | Skip to the console preview | الانتقال إلى معاينة لوحة الامتثال | needs native review |
| `design.shell.rail.home` | Home | الرئيسية | needs native review |
| `design.shell.rail.decisions` | Decisions | القرارات | needs native review |
| `design.shell.rail.reports` | Reports | التقارير | needs native review |
| `design.shell.rail.audit` | Audit log | سجل التدقيق | needs native review |
| `design.shell.rail.deals` | Deals | الصفقات | needs native review |
| `design.shell.rail.parties` | Parties | الأطراف | needs native review |
| `design.shell.rail.clients` | Clients | العملاء | needs native review |
| `design.shell.user` | Sara Demo | Sara Demo | needs native review |
| `design.shell.role` | Compliance officer | مسؤولة الامتثال | needs native review |
| `design.shell.table.caption` | Queue as a table | قائمة المهام في جدول | needs native review |
| `design.shell.table.ref` | Reference | المرجع | needs native review |
| `design.shell.table.deal` | Deal | الصفقة | needs native review |
| `design.shell.table.party` | Party | الطرف | needs native review |
| `design.shell.table.status` | Status | الحالة | needs native review |
| `design.shell.table.amount` | Amount | المبلغ | needs native review |
| `design.shell.table.due` | Due | الاستحقاق | needs native review |
| `design.shell.table.sort` | Sort | ترتيب | needs native review |
| `design.shell.table.sortedAscending` | Sorted ascending. Sort descending. | مرتَّب تصاعديًا. رتِّب تنازليًا. | needs native review |
| `design.shell.table.sortedDescending` | Sorted descending. Clear sorting. | مرتَّب تنازليًا. أزِل الترتيب. | needs native review |
| `design.shell.emptyHeading` | Empty states | الحالات الفارغة | needs native review |
| `design.shell.emptyNote` | One abstract illustration, one sentence on what belongs here, one button to create it. | رسم تجريدي واحد، وجملة واحدة عمّا ينتمي إلى هذا المكان، وزر واحد لإنشائه. | needs native review |
| `design.shell.empty.deals` | No deals yet. Start one and send your first buyer link. | لا صفقات بعد. ابدأ صفقة وأرسل أول رابط للمشتري. | needs native review |
| `design.shell.empty.waiting` | Nothing is waiting on a client. Files move here when you ask a buyer for more. | لا شيء بانتظار عميل. تنتقل الملفات إلى هنا عندما تطلب المزيد من مشترٍ. | needs native review |
| `design.shell.illustrations` | Illustrations | الرسوم | needs native review |
| `design.shell.illustrationsNote` | Abstract geometry in sector 100 and 500 shades. No photos, no people, no gradients. | أشكال هندسية تجريدية بدرجتي 100 و500 من ألوان القطاعات. بلا صور وبلا أشخاص وبلا تدرجات لونية. | needs native review |
| `design.shell.illustration.files` | Files | ملفات | needs native review |
| `design.shell.illustration.overlap` | Overlap | تداخل | needs native review |
| `design.shell.illustration.arcs` | Arcs | أقواس | needs native review |
| `design.shell.illustration.tabs` | Tabs | ألسنة | needs native review |
| `design.shell.illustration.orbit` | Orbit | مدار | needs native review |
