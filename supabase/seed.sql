-- =====================================================================
-- مكتب ريتاج — بيانات أولية
--   • الأقسام والمراحل والمواد والإعدادات: بيانات أساسية تبقى.
--   • كل ما يحمل is_demo = true بيانات تجريبية للعرض فقط (أسعار ومنتجات ومناطق).
--     احذفها بـ supabase/scripts/remove_demo_data.sql قبل الإطلاق.
-- =====================================================================

update public.store_settings set
  name = 'مكتب ريتاج',
  slogan = 'ننجز لك، لتتفرغ لنجاحك',
  primary_color = '#14B09E',
  accent_color = '#E6BA16',
  working_hours = '[
    {"day":"السبت","open":"09:00","close":"21:00","closed":false},
    {"day":"الأحد","open":"09:00","close":"21:00","closed":false},
    {"day":"الاثنين","open":"09:00","close":"21:00","closed":false},
    {"day":"الثلاثاء","open":"09:00","close":"21:00","closed":false},
    {"day":"الأربعاء","open":"09:00","close":"21:00","closed":false},
    {"day":"الخميس","open":"09:00","close":"18:00","closed":false},
    {"day":"الجمعة","open":null,"close":null,"closed":true}
  ]'::jsonb,
  terms_version = '2026-11-01',
  terms_text = $t$
باستخدامك تطبيق مكتب ريتاج فإنك توافق على ما يلي:

١. الحساب: يتم الدخول برقم هاتفك ورمز تحقق يصلك برسالة. أنت مسؤول عن صحة الرقم وعدم مشاركة الرمز مع أي شخص.

٢. الطلبات والأسعار: الأسعار المعروضة بالدينار العراقي. بعض الطلبات (ملفات Word، التقارير، الهدايا المخصصة) يحدد سعرها بعد مراجعة المكتب، ولا يُنفذ الطلب قبل موافقتك على عرض السعر.

٣. الملفات: ترفع ملفاتك لغرض تنفيذ طلبك فقط. أنت مسؤول عن امتلاكك حق طباعة ما ترفعه، ويحق للمكتب رفض طباعة أي محتوى مخالف للقانون أو للآداب العامة أو لحقوق الآخرين.

٤. الإلغاء: يمكنك إلغاء الطلب من التطبيق ما دام بانتظار المراجعة أو بانتظار موافقتك. بعد بدء التجهيز يكون الإلغاء بالتواصل مع المكتب.

٥. الدفع: الدفع حاليًا نقدًا عند الاستلام أو التوصيل.

٦. التوصيل: أجرة التوصيل حسب المنطقة وتظهر قبل تأكيد الطلب. المواعيد تقريبية.
$t$,
  privacy_text = $p$
نحترم خصوصيتك. هذا ما نجمعه ولماذا:

• رقم الهاتف: لتسجيل الدخول والتواصل بخصوص طلباتك. لا نستخدمه لرسائل تسويقية.
• الاسم والعناوين: لتجهيز الطلب وتوصيله.
• الملفات المرفوعة: تُحفظ في تخزين خاص لا يصل إليه إلا أنت وموظفو المكتب المخوّلون، وتُعرض عبر روابط مؤقتة.

مدة الاحتفاظ بالملفات:
• الملفات التي لم تُرفق بطلب تُحذف تلقائيًا بعد ٤٨ ساعة.
• ملفات الطلبات المكتملة أو الملغاة تُحذف بعد ٣٠ يومًا من انتهاء الطلب.

حذف الحساب: يمكنك طلب حذف حسابك من «حسابي». نحذف اسمك وعناوينك وملفاتك ورموز إشعاراتك، ونحتفظ بسجل الطلبات المكتملة بدون بياناتك الشخصية لأغراض محاسبية.
$p$
where id;

-- الأقسام الستة
insert into public.categories (slug, kind, name, description, icon, tint, sort) values
  ('print',      'print',      'اطبع ملفاتك',        'PDF وWord والصور، أبيض وأسود أو ملون', 'print-outline',         '#DDEFEC', 1),
  ('booklets',   'booklets',   'ملازم وكتب',          'ملازم المدرسين حسب المرحلة والمادة',   'book-outline',          '#F3E7CC', 2),
  ('reports',    'reports',    'تقارير وبحوث',        'تنسيق وتصميم غلاف وطباعة وتجليد',     'document-text-outline', '#E3E9F3', 3),
  ('photos',     'photos',     'صور معاملات وهويات', 'صور شخصية وطباعة صور وكبس هويات',    'id-card-outline',       '#F1E2E8', 4),
  ('stationery', 'stationery', 'قرطاسية الطالب',     'دفاتر وأقلام وأدوات هندسية',          'pencil-outline',        '#E4EFDC', 5),
  ('gifts',      'gifts',      'هدايا وتغليف',        'هدايا للمناسبات مع تغليف وبطاقة',     'gift-outline',          '#F5E4D6', 6)
on conflict (slug) do nothing;

-- المراحل والصفوف والمواد
insert into public.education_stages (name, sort) values ('الابتدائية', 1), ('المتوسطة', 2), ('الإعدادية', 3)
on conflict do nothing;
insert into public.grades (stage_id, name, sort)
select s.id, g.name, g.sort from public.education_stages s
join (values
  ('الابتدائية', 'الأول الابتدائي', 1), ('الابتدائية', 'الثاني الابتدائي', 2), ('الابتدائية', 'الثالث الابتدائي', 3),
  ('الابتدائية', 'الرابع الابتدائي', 4), ('الابتدائية', 'الخامس الابتدائي', 5), ('الابتدائية', 'السادس الابتدائي', 6),
  ('المتوسطة', 'الأول المتوسط', 1), ('المتوسطة', 'الثاني المتوسط', 2), ('المتوسطة', 'الثالث المتوسط', 3),
  ('الإعدادية', 'الرابع العلمي', 1), ('الإعدادية', 'الرابع الأدبي', 2),
  ('الإعدادية', 'الخامس العلمي', 3), ('الإعدادية', 'الخامس الأدبي', 4),
  ('الإعدادية', 'السادس العلمي', 5), ('الإعدادية', 'السادس الأدبي', 6)
) as g(stage, name, sort) on g.stage = s.name
on conflict do nothing;
insert into public.subjects (name, sort) values
  ('الرياضيات', 1), ('الفيزياء', 2), ('الكيمياء', 3), ('الأحياء', 4), ('اللغة العربية', 5),
  ('اللغة الإنكليزية', 6), ('التربية الإسلامية', 7), ('الاجتماعيات', 8), ('الحاسوب', 9)
on conflict do nothing;

-- =====================================================================
-- بيانات تجريبية (is_demo = true)
-- =====================================================================

-- تسعير الطباعة التجريبي — عدّله من لوحة الإدارة > التسعير
insert into public.printing_price_rules
  (rule_type, paper_size, color_mode, sides, paper_type, paper_type_label, basis, unit_price_iqd, min_charge_iqd, sort, is_demo) values
  ('print', 'A4', 'bw',    'single', 'normal', 'ورق عادي 80 غرام', 'per_page',  100,  250, 1, true),
  ('print', 'A4', 'bw',    'double', 'normal', 'ورق عادي 80 غرام', 'per_sheet', 150,  250, 2, true),
  ('print', 'A4', 'color', 'single', 'normal', 'ورق عادي 80 غرام', 'per_page',  500,  500, 3, true),
  ('print', 'A4', 'color', 'double', 'normal', 'ورق عادي 80 غرام', 'per_sheet', 900,  500, 4, true),
  ('print', 'A4', 'bw',    'single', 'thick',  'ورق سميك 120 غرام', 'per_page', 250,  250, 5, true),
  ('print', 'A4', 'color', 'single', 'glossy', 'ورق لامع للصور',    'per_page', 1000, 1000, 6, true),
  ('print', 'A3', 'bw',    'single', 'normal', 'ورق عادي 80 غرام', 'per_page',  250,  250, 7, true),
  ('print', 'A3', 'color', 'single', 'normal', 'ورق عادي 80 غرام', 'per_page',  1250, 1250, 8, true);
insert into public.printing_price_rules (rule_type, code, label, basis, unit_price_iqd, sort, is_demo) values
  ('finishing', 'staple',     'تدبيس',                  'per_copy',  250, 1, true),
  ('finishing', 'spiral',     'تجليد حلزوني',           'per_copy', 1500, 2, true),
  ('finishing', 'thermal',    'تجليد حراري',            'per_copy', 2000, 3, true),
  ('finishing', 'cover',      'غلاف شفاف وكرتون خلفي',  'per_copy',  500, 4, true),
  ('finishing', 'lamination', 'تغليف حراري (لامينيت)',  'per_order', 1000, 5, true);

-- مناطق توصيل تجريبية
insert into public.delivery_zones (governorate, area, fee_iqd, eta_note, sort, is_demo) values
  ('بغداد', 'الكرادة',  3000, 'خلال يوم عمل', 1, true),
  ('بغداد', 'المنصور',  4000, 'خلال يوم عمل', 2, true),
  ('بغداد', 'زيونة',    4000, 'خلال يوم عمل', 3, true),
  ('بغداد', 'الأعظمية', 5000, 'خلال يومي عمل', 4, true)
on conflict do nothing;

-- بانرات تجريبية
insert into public.banners (title, subtitle, link_type, link_value, sort, is_demo) values
  ('ملازم الفصل الثاني وصلت', 'كل المراحل — احجز نسختك قبل نفادها', 'category', 'booklets', 1, true),
  ('اطبع من البيت واستلم جاهز', 'ارفع ملفك الآن ونبلّغك أول ما يجهز', 'print', null, 2, true);

-- ملازم وكتب تجريبية
insert into public.products (category_id, name, description, price_iqd, stock_qty, low_stock_threshold,
  extra_options, stage_id, grade_id, subject_id, teacher_name, author, is_featured, sort, is_demo)
select c.id, d.name, d.descr, d.price, d.stock, 5,
       d.extras::jsonb,
       (select id from public.education_stages where name = d.stage),
       (select g.id from public.grades g join public.education_stages s on s.id = g.stage_id
         where s.name = d.stage and g.name = d.grade),
       (select id from public.subjects where name = d.subject),
       d.teacher, d.author, d.featured, d.sort, true
from public.categories c
cross join (values
  ('ملزمة الرياضيات — السادس العلمي (تجريبي)', 'شرح مبسط مع أسئلة وزارية محلولة للفصلين.', 6000, 40,
   '[{"code":"spiral","label":"تجليد حلزوني","price_iqd":1000}]', 'الإعدادية', 'السادس العلمي', 'الرياضيات', 'أ. مدرس تجريبي', null, true, 1),
  ('ملزمة الفيزياء — السادس العلمي (تجريبي)', 'قوانين ومسائل وتمارين شاملة.', 7500, 25,
   '[{"code":"spiral","label":"تجليد حلزوني","price_iqd":1000}]', 'الإعدادية', 'السادس العلمي', 'الفيزياء', 'أ. مدرس تجريبي', null, true, 2),
  ('ملزمة الكيمياء — الخامس العلمي (تجريبي)', 'ملخصات وتفاعلات ومخططات.', 5500, 18,
   '[]', 'الإعدادية', 'الخامس العلمي', 'الكيمياء', 'أ. مدرس تجريبي', null, false, 3),
  ('ملزمة اللغة الإنكليزية — الثالث المتوسط (تجريبي)', 'قواعد ومفردات وقطع إنشائية.', 5000, 3,
   '[]', 'المتوسطة', 'الثالث المتوسط', 'اللغة الإنكليزية', 'أ. مدرس تجريبي', null, true, 4),
  ('كتاب تمارين القواعد العربية (تجريبي)', 'تمارين متدرجة مع الحلول.', 4000, 12,
   '[]', 'المتوسطة', 'الثاني المتوسط', 'اللغة العربية', null, 'مؤلف تجريبي', false, 5)
) as d(name, descr, price, stock, extras, stage, grade, subject, teacher, author, featured, sort)
where c.slug = 'booklets';

-- قرطاسية تجريبية (بعضها بمتغيرات ومخزون مستقل)
insert into public.products (category_id, name, description, price_iqd, stock_qty, has_variants, is_featured, sort, is_demo)
select c.id, d.name, d.descr, d.price, d.stock, d.variants, d.featured, d.sort, true
from public.categories c
cross join (values
  ('دفتر سلك 100 ورقة (تجريبي)', 'غلاف مقوى، أسطر واضحة.', 1500, 0, true, true, 1),
  ('أقلام جاف — علبة 10 (تجريبي)', 'حبر أزرق سلس.', 2500, 30, false, false, 2),
  ('حافظة ملفات بلاستيك (تجريبي)', 'بأزرار، تحفظ أوراقك من التلف.', 1000, 0, true, false, 3),
  ('طقم أدوات هندسية (تجريبي)', 'مسطرة، منقلة، فرجال، مثلثان.', 3500, 12, false, true, 4)
) as d(name, descr, price, stock, variants, featured, sort)
where c.slug = 'stationery';

insert into public.product_variants (product_id, name, color, color_hex, size, price_iqd, stock_qty, sort, is_demo)
select p.id, v.name, v.color, v.hex, v.size, v.price, v.stock, v.sort, true
from public.products p
join (values
  ('دفتر سلك 100 ورقة (تجريبي)', 'أزرق', 'أزرق', '#2F5D9B', null, null, 20, 1),
  ('دفتر سلك 100 ورقة (تجريبي)', 'أحمر', 'أحمر', '#B23A3A', null, null, 15, 2),
  ('دفتر سلك 100 ورقة (تجريبي)', 'أخضر', 'أخضر', '#3D7A4B', null, null, 2, 3),
  ('حافظة ملفات بلاستيك (تجريبي)', 'A4 شفاف', 'شفاف', null, 'A4', null, 40, 1),
  ('حافظة ملفات بلاستيك (تجريبي)', 'A5 شفاف', 'شفاف', null, 'A5', 750, 25, 2)
) as v(product, name, color, hex, size, price, stock, sort) on v.product = p.name;

-- هدايا تجريبية
insert into public.products (category_id, name, description, pricing_mode, price_iqd, track_stock,
  extra_options, request_fields, is_featured, sort, is_demo)
select c.id, d.name, d.descr, d.mode::public.pricing_mode, d.price, false, d.extras::jsonb, d.fields, d.featured, d.sort, true
from public.categories c
cross join (values
  ('صندوق هدية التخرج (تجريبي)', 'صندوق أنيق مع ملحقات تخرج.', 'fixed', 35000,
   '[{"code":"wrap_premium","label":"تغليف فاخر","price_iqd":3000},{"code":"card","label":"بطاقة مطبوعة","price_iqd":1000}]',
   array['occasion', 'card_text', 'due_date'], true, 1),
  ('كوب مطبوع بصورتك (تجريبي)', 'أرسل صورة واضحة ونطبعها على الكوب.', 'fixed', 8000,
   '[{"code":"gift_box","label":"علبة هدية","price_iqd":1500}]',
   array['card_text', 'reference_image', 'due_date'], false, 2),
  ('هدية مخصصة حسب طلبك (تجريبي)', 'اوصف فكرتك ونرسل لك عرض سعر.', 'quote', null,
   '[]', array['occasion', 'card_text', 'reference_image', 'due_date'], false, 3)
) as d(name, descr, mode, price, extras, fields, featured, sort)
where c.slug = 'gifts';

-- خدمات تجريبية
insert into public.services (category_id, slug, name, description, pricing_mode, base_price_iqd,
  requires_visit, visit_note, requires_file, needs_due_date, needs_title, sort, is_demo)
select c.id, d.slug, d.name, d.descr, d.mode::public.pricing_mode, d.price, d.visit, d.visit_note,
       d.req_file, d.due, d.title, d.sort, true
from public.categories c
join (values
  ('reports', 'report-formatting', 'تنسيق تقرير أو بحث', 'ترتيب العناوين والفهرس والهوامش حسب متطلبات الكلية.', 'quote', null, false, null, true, true, true, 1),
  ('reports', 'report-cover', 'تصميم غلاف تقرير', 'غلاف باسمك واسم المادة والجامعة.', 'fixed', 2000, false, null, false, true, true, 2),
  ('reports', 'report-print-bind', 'طباعة وتجليد بحث', 'طباعة كاملة مع تجليد حراري أو حلزوني.', 'quote', null, false, null, true, true, true, 3),
  ('photos', 'id-photos', 'صور شخصية للمعاملات', 'صور رسمية بخلفية بيضاء أو زرقاء.', 'fixed', 3000, true, 'تحتاج الحضور للمكتب للتصوير.', false, false, false, 1),
  ('photos', 'photo-print', 'طباعة صور', 'طباعة صورك على ورق صور لامع.', 'fixed', 500, false, null, true, false, false, 2),
  ('photos', 'id-lamination', 'كبس هويات وباجات', 'كبس حراري للهويات والباجات المدرسية.', 'fixed', 1500, false, null, true, false, false, 3),
  ('photos', 'photocopy', 'استنساخ المستندات', 'تصوير مستنداتك الورقية داخل المكتب.', 'fixed', 250, true, 'أحضر المستند الأصلي للمكتب.', false, false, false, 4),
  ('photos', 'scan', 'مسح ضوئي (سكانر)', 'نحوّل أوراقك إلى PDF ونرسلها لك.', 'fixed', 500, true, 'أحضر الأوراق للمكتب.', false, false, false, 5)
) as d(cat, slug, name, descr, mode, price, visit, visit_note, req_file, due, title, sort) on d.cat = c.slug
on conflict (slug) do nothing;

insert into public.service_options (service_id, group_key, group_label, label, price_delta_iqd, is_default, sort, is_demo)
select s.id, o.gkey, o.glabel, o.label, o.delta, o.def, o.sort, true
from public.services s
join (values
  ('id-photos', 'size', 'المقاس', '4×6 (6 صور)', 0, true, 1),
  ('id-photos', 'size', 'المقاس', '3×4 (8 صور)', 0, false, 2),
  ('id-photos', 'size', 'المقاس', 'جواز سفر (4 صور)', 1000, false, 3),
  ('id-photos', 'background', 'الخلفية', 'بيضاء', 0, true, 1),
  ('id-photos', 'background', 'الخلفية', 'زرقاء', 0, false, 2),
  ('photo-print', 'size', 'المقاس', '10×15 سم', 0, true, 1),
  ('photo-print', 'size', 'المقاس', '13×18 سم', 500, false, 2),
  ('photo-print', 'size', 'المقاس', '20×30 سم', 2500, false, 3),
  ('report-cover', 'style', 'نمط الغلاف', 'رسمي بسيط', 0, true, 1),
  ('report-cover', 'style', 'نمط الغلاف', 'ملون بتصميم', 1000, false, 2),
  ('report-print-bind', 'binding', 'التجليد', 'حراري', 0, true, 1),
  ('report-print-bind', 'binding', 'التجليد', 'حلزوني', 0, false, 2)
) as o(slug, gkey, glabel, label, delta, def, sort) on o.slug = s.slug;
