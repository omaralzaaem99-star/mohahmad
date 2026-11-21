-- =====================================================================
-- مكتب ريتاج — 02: الكتالوج والتسعير والتوصيل والبانرات
-- كل المبالغ بالدينار العراقي أعداد صحيحة (int).
-- =====================================================================

-- الأقسام الستة
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  kind        public.category_kind not null,
  name        text not null,
  description text,
  icon        text,                       -- اسم أيقونة من مجموعة Ionicons في التطبيق
  tint        text check (tint is null or tint ~ '^#[0-9A-Fa-f]{6}$'),
  sort        int not null default 0,
  is_visible  boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger categories_touch before update on public.categories
  for each row execute function private.touch_updated_at();

-- الخدمات (تقارير وبحوث، صور معاملات، ...)
create table public.services (
  id                 uuid primary key default gen_random_uuid(),
  category_id        uuid not null references public.categories (id) on delete restrict,
  slug               text unique,
  name               text not null,
  description        text,
  pricing_mode       public.pricing_mode not null default 'quote',
  base_price_iqd     int check (base_price_iqd is null or base_price_iqd >= 0),
  requires_visit     boolean not null default false,   -- تستدعي حضور الزبون
  visit_note         text,
  requires_file      boolean not null default false,
  allows_files       boolean not null default true,
  needs_due_date     boolean not null default false,
  needs_title        boolean not null default false,
  max_quantity       int not null default 100 check (max_quantity > 0),
  sort               int not null default 0,
  is_visible         boolean not null default true,
  archived_at        timestamptz,
  is_demo            boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (pricing_mode = 'quote' or base_price_iqd is not null)
);
create index services_category_idx on public.services (category_id, sort);
create trigger services_touch before update on public.services
  for each row execute function private.touch_updated_at();

-- خيارات الخدمة مجمعة (المقاس، نوع الغلاف، ...)
create table public.service_options (
  id              uuid primary key default gen_random_uuid(),
  service_id      uuid not null references public.services (id) on delete cascade,
  group_key       text not null,          -- size, cover, finish ...
  group_label     text not null,
  label           text not null,
  price_delta_iqd int not null default 0,
  is_default      boolean not null default false,
  sort            int not null default 0,
  is_visible      boolean not null default true,
  is_demo         boolean not null default false,
  created_at      timestamptz not null default now()
);
create index service_options_service_idx on public.service_options (service_id, group_key, sort);

-- المراحل والصفوف والمواد للملازم
create table public.education_stages (
  id   uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort int not null default 0
);
create table public.grades (
  id       uuid primary key default gen_random_uuid(),
  stage_id uuid not null references public.education_stages (id) on delete cascade,
  name     text not null,
  sort     int not null default 0,
  unique (stage_id, name)
);
create table public.subjects (
  id   uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort int not null default 0
);

-- المنتجات: ملازم وكتب وقرطاسية وهدايا
create table public.products (
  id                  uuid primary key default gen_random_uuid(),
  category_id         uuid not null references public.categories (id) on delete restrict,
  name                text not null,
  description         text,
  pricing_mode        public.pricing_mode not null default 'fixed',
  price_iqd           int check (price_iqd is null or price_iqd >= 0),
  track_stock         boolean not null default true,
  stock_qty           int not null default 0 check (stock_qty >= 0),
  low_stock_threshold int not null default 5 check (low_stock_threshold >= 0),
  has_variants        boolean not null default false,
  -- خيارات إضافية مسعّرة: تجليد للملازم، تغليف للهدايا — [{code, label, price_iqd}]
  extra_options       jsonb not null default '[]'::jsonb check (jsonb_typeof(extra_options) = 'array'),
  -- حقول تطلب من الزبون (للهدايا): occasion, card_text, due_date, reference_image
  request_fields      text[] not null default '{}',
  stage_id            uuid references public.education_stages (id) on delete set null,
  grade_id            uuid references public.grades (id) on delete set null,
  subject_id          uuid references public.subjects (id) on delete set null,
  teacher_name        text,
  author              text,
  cover_path          text,
  is_featured         boolean not null default false,
  is_visible          boolean not null default true,
  sort                int not null default 0,
  archived_at         timestamptz,
  is_demo             boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (pricing_mode = 'quote' or price_iqd is not null)
);
create index products_category_idx on public.products (category_id, sort) where archived_at is null;
create index products_featured_idx on public.products (is_featured) where archived_at is null and is_visible;
create index products_booklets_idx on public.products (stage_id, grade_id, subject_id);
create index products_name_trgm on public.products using gin (name extensions.gin_trgm_ops);
create trigger products_touch before update on public.products
  for each row execute function private.touch_updated_at();

create table public.product_variants (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  name       text not null,               -- مثال: «أزرق / A5»
  color      text,
  color_hex  text check (color_hex is null or color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  size       text,
  sku        text unique,
  price_iqd  int check (price_iqd is null or price_iqd >= 0),  -- null = سعر المنتج
  stock_qty  int not null default 0 check (stock_qty >= 0),
  is_active  boolean not null default true,
  sort       int not null default 0,
  is_demo    boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index product_variants_product_idx on public.product_variants (product_id, sort);
create trigger product_variants_touch before update on public.product_variants
  for each row execute function private.touch_updated_at();

create table public.product_images (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  path       text not null,               -- مسار في حاوية catalog
  sort       int not null default 0,
  created_at timestamptz not null default now()
);
create index product_images_product_idx on public.product_images (product_id, sort);

-- ---------------------------------------------------------------------
-- تسعير الطباعة
--   rule_type = 'print'     : سعر حسب المقاس/اللون/الأوجه/الورق
--       basis = 'per_page'  : لكل صفحة مطبوعة (كل وجه مطبوع يُحتسب صفحة)
--       basis = 'per_sheet' : لكل ورقة (الوجهان على ورقة واحدة = ورقة واحدة)
--   rule_type = 'finishing' : تجليد/تغليف/غلاف
--       basis = 'per_copy'  : يتكرر لكل نسخة
--       basis = 'per_order' : مرة واحدة للملف
-- ---------------------------------------------------------------------
create table public.printing_price_rules (
  id              uuid primary key default gen_random_uuid(),
  rule_type       text not null check (rule_type in ('print', 'finishing')),
  paper_size      text check (paper_size in ('A4', 'A3')),
  color_mode      text check (color_mode in ('bw', 'color')),
  sides           text check (sides in ('single', 'double')),
  paper_type      text,                   -- code: normal, thick, glossy ...
  paper_type_label text,
  code            text,                   -- للتشطيب: spiral, thermal, lamination ...
  label           text,
  basis           text not null check (basis in ('per_page', 'per_sheet', 'per_copy', 'per_order')),
  unit_price_iqd  int not null check (unit_price_iqd >= 0),
  min_charge_iqd  int not null default 0 check (min_charge_iqd >= 0),
  is_active       boolean not null default true,
  sort            int not null default 0,
  is_demo         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (
    (rule_type = 'print' and paper_size is not null and color_mode is not null and sides is not null
       and paper_type is not null and basis in ('per_page', 'per_sheet'))
    or
    (rule_type = 'finishing' and code is not null and label is not null and basis in ('per_copy', 'per_order'))
  )
);
create unique index printing_rules_print_uniq on public.printing_price_rules (paper_size, color_mode, sides, paper_type)
  where rule_type = 'print' and is_active;
create unique index printing_rules_finishing_uniq on public.printing_price_rules (code)
  where rule_type = 'finishing' and is_active;
create trigger printing_price_rules_touch before update on public.printing_price_rules
  for each row execute function private.touch_updated_at();

-- مناطق التوصيل
create table public.delivery_zones (
  id          uuid primary key default gen_random_uuid(),
  governorate text not null,
  area        text not null,
  fee_iqd     int not null check (fee_iqd >= 0),
  eta_note    text,
  is_active   boolean not null default true,
  sort        int not null default 0,
  is_demo     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (governorate, area)
);
create trigger delivery_zones_touch before update on public.delivery_zones
  for each row execute function private.touch_updated_at();

-- البانرات والعروض
create table public.banners (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  subtitle    text,
  image_path  text,
  link_type   text not null default 'none' check (link_type in ('none', 'category', 'product', 'print', 'url')),
  link_value  text,
  starts_at   timestamptz,
  ends_at     timestamptz,
  is_active   boolean not null default true,
  sort        int not null default 0,
  is_demo     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger banners_touch before update on public.banners
  for each row execute function private.touch_updated_at();

-- تسجيل تعديلات الإدارة
create trigger audit_categories after insert or update or delete on public.categories
  for each row execute function private.audit_row();
create trigger audit_services after insert or update or delete on public.services
  for each row execute function private.audit_row();
create trigger audit_products after insert or update or delete on public.products
  for each row execute function private.audit_row();
create trigger audit_product_variants after insert or update or delete on public.product_variants
  for each row execute function private.audit_row();
create trigger audit_printing_price_rules after insert or update or delete on public.printing_price_rules
  for each row execute function private.audit_row();
create trigger audit_delivery_zones after insert or update or delete on public.delivery_zones
  for each row execute function private.audit_row();
create trigger audit_banners after insert or update or delete on public.banners
  for each row execute function private.audit_row();
