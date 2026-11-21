-- =====================================================================
-- مكتب ريتاج — 12: اشتراك Pro والجهات التعليمية المتعاونة
--
-- المبادئ:
--   * كل المبالغ بالدينار أعداد صحيحة. قاعدة التقريب الموحدة:
--       خصم الوحدة = floor(سعر الوحدة × النسبة ÷ 100)، وخصم البند = خصم الوحدة × الكمية.
--       حصة الجهة = floor(سعر الاشتراك × نسبة الجهة ÷ 100).
--   * الأسعار والنسب في الإعدادات فقط، وكل عملية تحفظ نسختها (السعر، المدة، الجهة، النسبة، الحصة).
--   * شروط Pro تُحفظ في «إصدارات» ثابتة؛ كل اشتراك يشير للإصدار الذي وافق عليه الزبون.
--   * التسعير والتفعيل والعمولات على الخادم فقط، والتكرار ممنوع بالأقفال والقيود.
--   * حساب الجهة لا يرى إلا مجاميع جهته عبر partner_stats.
-- =====================================================================

create type public.partner_kind as enum ('school', 'college', 'university', 'institute', 'other');
create type public.pro_request_status as enum ('pending_payment', 'approved', 'rejected', 'cancelled');
create type public.pro_sub_status as enum ('active', 'cancelled');

-- ---------------------------------------------------------------------
-- 1) إعدادات Pro (صف واحد) — العرض الحالي للاشتراكات الجديدة والتجديدات
-- ---------------------------------------------------------------------
create table public.pro_settings (
  id                      boolean primary key default true check (id),
  title                   text not null default 'ريتاج Pro' check (char_length(btrim(title)) between 2 and 60),
  description             text not null default 'اشتراك للطلبة يمنحك سعرًا مخفضًا على الخدمات والمنتجات المشمولة.'
                            check (char_length(description) <= 1000),
  benefits                text[] not null default array[
                            'خصم على الطباعة والخدمات والمنتجات المشمولة',
                            'توصيل مجاني حسب الشروط']::text[],
  terms_note              text check (terms_note is null or char_length(terms_note) <= 1500),
  price_iqd               int not null default 25000 check (price_iqd between 0 and 100000000),
  duration_days           int not null default 365 check (duration_days between 1 and 3650),
  default_discount_pct    int not null default 50 check (default_discount_pct between 0 and 100),
  -- all: كل شيء مشمول ما عدا المستثنى | selected: المشمول صراحة فقط
  discount_scope          text not null default 'all' check (discount_scope in ('all', 'selected')),
  -- هل يُطبق الخصم على السعر الذي يحدده الموظف بعد المراجعة (عروض الأسعار)؟
  quote_discount          boolean not null default true,
  free_delivery_enabled   boolean not null default false,
  free_delivery_all_zones boolean not null default true,
  free_delivery_min_iqd   int check (free_delivery_min_iqd is null or free_delivery_min_iqd between 0 and 100000000),
  accepting_requests      boolean not null default false,
  updated_at              timestamptz not null default now()
);
create trigger pro_settings_touch before update on public.pro_settings
  for each row execute function private.touch_updated_at();
insert into public.pro_settings (id) values (true) on conflict do nothing;

-- قواعد الخصم: استثناء أو شمول بنسبة خاصة لقسم أو منتج أو خدمة أو لطباعة الملفات
create table public.pro_discount_rules (
  id           uuid primary key default gen_random_uuid(),
  target_type  text not null check (target_type in ('category', 'product', 'service', 'print')),
  category_id  uuid references public.categories (id) on delete cascade,
  product_id   uuid references public.products (id) on delete cascade,
  service_id   uuid references public.services (id) on delete cascade,
  mode         text not null check (mode in ('include', 'exclude')),
  discount_pct int check (discount_pct is null or discount_pct between 1 and 100),  -- null = النسبة الافتراضية
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (mode = 'include' or discount_pct is null),
  check (case target_type
           when 'category' then category_id is not null and product_id is null and service_id is null
           when 'product'  then product_id is not null and category_id is null and service_id is null
           when 'service'  then service_id is not null and category_id is null and product_id is null
           else category_id is null and product_id is null and service_id is null end)
);
create unique index pro_rules_category_uniq on public.pro_discount_rules (category_id) where target_type = 'category';
create unique index pro_rules_product_uniq on public.pro_discount_rules (product_id) where target_type = 'product';
create unique index pro_rules_service_uniq on public.pro_discount_rules (service_id) where target_type = 'service';
create unique index pro_rules_print_uniq on public.pro_discount_rules (target_type) where target_type = 'print';
create trigger pro_discount_rules_touch before update on public.pro_discount_rules
  for each row execute function private.touch_updated_at();

-- مناطق التوصيل المجاني (تُستخدم إذا لم يكن «كل المناطق المدعومة»)
create table public.pro_free_delivery_zones (
  zone_id    uuid primary key references public.delivery_zones (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- إصدارات شروط Pro: لقطة ثابتة لا تُعدّل (السعر + المدة + الخصومات + التوصيل + الوصف)
create table public.pro_plan_versions (
  id            uuid primary key default gen_random_uuid(),
  version       int not null unique check (version > 0),
  price_iqd     int not null check (price_iqd >= 0),
  duration_days int not null check (duration_days > 0),
  terms         jsonb not null,
  terms_hash    text not null unique,
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2) الجهات التعليمية وحسابات المشاهدة
-- ---------------------------------------------------------------------
create table public.partners (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(btrim(name)) between 2 and 120),
  kind           public.partner_kind not null default 'school',
  logo_path      text,
  contact_name   text check (contact_name is null or char_length(contact_name) <= 80),
  contact_phone  text check (contact_phone is null or contact_phone ~ '^\+[1-9][0-9]{6,14}$'),
  contact_email  text check (contact_email is null or contact_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  notes          text check (notes is null or char_length(notes) <= 1000),
  commission_pct numeric(5, 2) not null default 10 check (commission_pct between 0 and 100),
  is_active      boolean not null default true,
  sort           int not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index partners_name_uniq on public.partners (lower(btrim(name)));
create index partners_name_trgm on public.partners using gin (name extensions.gin_trgm_ops);
create trigger partners_touch before update on public.partners
  for each row execute function private.touch_updated_at();

-- حساب مشاهدة مرتبط بجهة. يُنشأ من الخادم فقط (وظيفة admin-partners)، ولا تُحفظ كلمة مرور هنا.
create table public.partner_accounts (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  partner_id   uuid not null references public.partners (id) on delete restrict,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 80),
  email        text not null,
  is_active    boolean not null default true,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index partner_accounts_partner_idx on public.partner_accounts (partner_id);
create trigger partner_accounts_touch before update on public.partner_accounts
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------
-- 3) طلبات الاشتراك (كل شراء أو تجديد = عملية مستقلة بنسختها)
-- ---------------------------------------------------------------------
create sequence public.pro_request_seq;

create table public.pro_requests (
  id                uuid primary key default gen_random_uuid(),
  ref_number        text not null unique,
  user_id           uuid references public.profiles (id) on delete set null,
  subscriber_ref    uuid not null,   -- معرف الشخص (يبقى حتى لو حُذف الحساب) لعدّ المشتركين الفريدين
  kind              text not null check (kind in ('new', 'renewal')),
  partner_id        uuid not null references public.partners (id) on delete restrict,
  plan_version_id   uuid not null references public.pro_plan_versions (id) on delete restrict,
  price_iqd         int not null check (price_iqd >= 0),
  duration_days     int not null check (duration_days > 0),
  commission_pct    numeric(5, 2) not null check (commission_pct between 0 and 100),
  commission_iqd    int not null check (commission_iqd >= 0),
  status            public.pro_request_status not null default 'pending_payment',
  paid_amount_iqd   int check (paid_amount_iqd is null or paid_amount_iqd >= 0),
  payment_note      text,
  decided_by        uuid references auth.users (id) on delete set null,
  decided_at        timestamptz,
  reject_reason     text,
  period_start      timestamptz,
  period_end        timestamptz,
  refunded_at       timestamptz,
  refunded_by       uuid references auth.users (id) on delete set null,
  refund_amount_iqd int check (refund_amount_iqd is null or refund_amount_iqd >= 0),
  refund_reason     text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (status <> 'approved' or (paid_amount_iqd is not null and decided_at is not null
                                  and period_start is not null and period_end > period_start)),
  check (status <> 'rejected' or reject_reason is not null),
  check (refunded_at is null or status = 'approved')
);
-- طلب معلّق واحد فقط لكل زبون (يمنع الطلبات المعلقة المكررة حتى مع تزامن الضغط)
create unique index pro_requests_one_pending on public.pro_requests (user_id) where status = 'pending_payment';
create index pro_requests_status_idx on public.pro_requests (status, created_at desc);
create index pro_requests_partner_idx on public.pro_requests (partner_id, decided_at) where status = 'approved';
create index pro_requests_user_idx on public.pro_requests (user_id, created_at desc);
create trigger pro_requests_touch before update on public.pro_requests
  for each row execute function private.touch_updated_at();

-- الاشتراك الحالي لكل زبون (صف واحد يتمدد بالتجديد)
create table public.pro_subscriptions (
  user_id              uuid primary key references public.profiles (id) on delete cascade,
  partner_id           uuid not null references public.partners (id) on delete restrict,
  plan_version_id      uuid not null references public.pro_plan_versions (id) on delete restrict,
  status               public.pro_sub_status not null default 'active',
  first_activated_at   timestamptz not null,
  current_period_start timestamptz not null,
  expires_at           timestamptz not null,
  cancelled_at         timestamptz,
  cancel_reason        text,
  updated_at           timestamptz not null default now()
);
create index pro_subscriptions_partner_idx on public.pro_subscriptions (partner_id, expires_at) where status = 'active';
create trigger pro_subscriptions_touch before update on public.pro_subscriptions
  for each row execute function private.touch_updated_at();

-- الدفعات والاستردادات (الدفع داخل المحل؛ لا دفع إلكتروني)
create table public.pro_payments (
  id          bigint generated always as identity primary key,
  request_id  uuid not null references public.pro_requests (id) on delete restrict,
  kind        text not null check (kind in ('payment', 'refund')),
  amount_iqd  int not null check (amount_iqd >= 0),
  method      text not null default 'cash_in_store' check (method in ('cash_in_store')),
  recorded_by uuid references auth.users (id) on delete set null,
  note        text,
  created_at  timestamptz not null default now(),
  unique (request_id, kind)
);

-- دفتر حصص الجهات: استحقاق عند التفعيل وتسوية عكسية عند الاسترداد. لا حذف.
create table public.partner_commissions (
  id              bigint generated always as identity primary key,
  request_id      uuid not null references public.pro_requests (id) on delete restrict,
  partner_id      uuid not null references public.partners (id) on delete restrict,
  kind            text not null check (kind in ('earned', 'reversal')),
  base_amount_iqd int not null check (base_amount_iqd >= 0),
  pct             numeric(5, 2) not null,
  amount_iqd      int not null,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (request_id, kind),
  check ((kind = 'earned' and amount_iqd >= 0) or (kind = 'reversal' and amount_iqd <= 0))
);
create index partner_commissions_partner_idx on public.partner_commissions (partner_id, created_at);

-- ---------------------------------------------------------------------
-- 4) لقطة Pro داخل كل طلب شراء وعرض سعر
-- ---------------------------------------------------------------------
alter table public.orders
  add column pro_applied           boolean not null default false,
  add column pro_plan_version_id   uuid references public.pro_plan_versions (id) on delete restrict,
  add column pro_discount_iqd      int not null default 0 check (pro_discount_iqd >= 0),
  add column delivery_discount_iqd int not null default 0 check (delivery_discount_iqd >= 0);

alter table public.order_items
  add column pro_discount_pct int not null default 0 check (pro_discount_pct between 0 and 100),
  add column pro_discount_iqd int check (pro_discount_iqd is null or pro_discount_iqd >= 0);

alter table public.quotes
  add column pro_discount_iqd      int not null default 0 check (pro_discount_iqd >= 0),
  add column delivery_discount_iqd int not null default 0 check (delivery_discount_iqd >= 0);

alter table public.quote_items
  add column pro_discount_pct int not null default 0 check (pro_discount_pct between 0 and 100),
  add column pro_discount_iqd int not null default 0 check (pro_discount_iqd >= 0);

-- ---------------------------------------------------------------------
-- 5) منطق التسعير (يطابقه packages/shared/src/pro.ts للعرض فقط)
-- ---------------------------------------------------------------------

-- لقطة الشروط الحالية من الإعدادات والقواعد
create or replace function private.pro_build_terms()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'title', s.title,
    'description', s.description,
    'benefits', to_jsonb(s.benefits),
    'terms_note', s.terms_note,
    'default_pct', s.default_discount_pct,
    'scope', s.discount_scope,
    'quote_discount', s.quote_discount,
    'print_category_id', (select c.id from public.categories c where c.kind = 'print' order by c.sort, c.created_at limit 1),
    'rules', coalesce((
      select jsonb_object_agg(
               case r.target_type
                 when 'category' then 'c:' || r.category_id
                 when 'product' then 'p:' || r.product_id
                 when 'service' then 's:' || r.service_id
                 else 'print' end,
               jsonb_build_object('m', r.mode, 'pct', r.discount_pct))
        from public.pro_discount_rules r), '{}'::jsonb),
    'free_delivery', jsonb_build_object(
      'enabled', s.free_delivery_enabled,
      'all_zones', s.free_delivery_all_zones,
      'zones', coalesce((select jsonb_agg(z.zone_id::text order by z.zone_id) from public.pro_free_delivery_zones z), '[]'::jsonb),
      'min_iqd', s.free_delivery_min_iqd))
  from public.pro_settings s where s.id;
$$;

-- الإصدار المطابق للإعدادات الحالية (يُنشأ تلقائيًا عند أي تغيير، ويُعاد استخدامه إن تطابق)
create or replace function private.pro_current_version()
returns public.pro_plan_versions language plpgsql security definer set search_path = '' as $$
declare
  v_terms jsonb;
  v_price int;
  v_days int;
  v_hash text;
  v_row public.pro_plan_versions;
begin
  select private.pro_build_terms(), s.price_iqd, s.duration_days into v_terms, v_price, v_days
    from public.pro_settings s where s.id;
  v_hash := md5(jsonb_build_object('t', v_terms, 'p', v_price, 'd', v_days)::text);
  select * into v_row from public.pro_plan_versions where terms_hash = v_hash;
  if found then
    return v_row;
  end if;
  perform pg_advisory_xact_lock(hashtext('retaj:pro_plan_versions'));
  select * into v_row from public.pro_plan_versions where terms_hash = v_hash;
  if found then
    return v_row;
  end if;
  insert into public.pro_plan_versions (version, price_iqd, duration_days, terms, terms_hash, created_by)
  values ((select coalesce(max(version), 0) + 1 from public.pro_plan_versions), v_price, v_days, v_terms, v_hash,
          (select auth.uid()))
  returning * into v_row;
  return v_row;
end $$;

-- نسبة الخصم لبند: قاعدة المنتج/الخدمة/الطباعة ← قاعدة القسم ← نطاق الشمول الافتراضي
create or replace function private.pro_pct(p_terms jsonb, p_kind text, p_product uuid, p_service uuid, p_category uuid)
returns int language plpgsql immutable set search_path = '' as $$
declare
  r jsonb;
begin
  if p_terms is null then
    return 0;
  end if;
  r := case p_kind
         when 'product' then p_terms -> 'rules' -> ('p:' || p_product::text)
         when 'service' then p_terms -> 'rules' -> ('s:' || p_service::text)
         when 'print' then p_terms -> 'rules' -> 'print'
       end;
  if r is null and p_category is not null then
    r := p_terms -> 'rules' -> ('c:' || p_category::text);
  end if;
  if r is not null then
    if r ->> 'm' = 'exclude' then
      return 0;
    end if;
    return coalesce((r ->> 'pct')::int, (p_terms ->> 'default_pct')::int, 0);
  end if;
  if p_terms ->> 'scope' = 'all' then
    return coalesce((p_terms ->> 'default_pct')::int, 0);
  end if;
  return 0;
end $$;

create or replace function private.pro_item_category(p_kind text, p_product uuid, p_service uuid, p_terms jsonb)
returns uuid language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'product' then (select p.category_id from public.products p where p.id = p_product)
    when 'service' then (select s.category_id from public.services s where s.id = p_service)
    when 'print' then nullif(p_terms ->> 'print_category_id', '')::uuid
  end;
$$;

-- خصم البند بالقاعدة الموحدة
create or replace function private.pro_line_discount(p_unit int, p_qty int, p_pct int)
returns int language sql immutable set search_path = '' as $$
  select case when p_unit is null or p_pct is null or p_pct <= 0 then 0
              else p_qty * ((p_unit::bigint * p_pct) / 100)::int end;
$$;

-- هل يستوفي الطلب شروط التوصيل المجاني؟ (منطقة مدعومة + الحد الأدنى بعد خصم البنود)
create or replace function private.pro_free_delivery(p_terms jsonb, p_zone uuid, p_subtotal_after int)
returns boolean language sql immutable set search_path = '' as $$
  select p_terms is not null and p_zone is not null
     and coalesce((p_terms #>> '{free_delivery,enabled}')::boolean, false)
     and (coalesce((p_terms #>> '{free_delivery,all_zones}')::boolean, false)
          or coalesce((p_terms -> 'free_delivery' -> 'zones') ? p_zone::text, false))
     and ((p_terms #>> '{free_delivery,min_iqd}') is null
          or p_subtotal_after >= (p_terms #>> '{free_delivery,min_iqd}')::int);
$$;

create or replace function private.pro_zone_names(p_terms jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(z.governorate || ' — ' || z.area order by z.sort, z.governorate, z.area), '[]'::jsonb)
    from public.delivery_zones z
   where z.is_active
     and (coalesce((p_terms #>> '{free_delivery,all_zones}')::boolean, false)
          or z.id::text in (select jsonb_array_elements_text(coalesce(p_terms -> 'free_delivery' -> 'zones', '[]'::jsonb))));
$$;

-- الاشتراك الفعال الآن (انتهاء المدة يوقف المزايا على الطلبات الجديدة تلقائيًا)
create or replace function private.active_pro(p_user uuid)
returns public.pro_subscriptions language sql stable security definer set search_path = '' as $$
  select * from public.pro_subscriptions s
   where s.user_id = p_user and s.status = 'active' and s.expires_at > now();
$$;

-- تطبيق Pro على طلب أُنشئ للتو: يحفظ النسبة والخصم في كل بند، وخصم التوصيل والمجموع في الطلب
create or replace function private.apply_pro_to_order(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_sub public.pro_subscriptions;
  v_terms jsonb;
  v_version uuid;
  it record;
  v_pct int;
  v_disc int;
  v_total_disc int := 0;
  v_after int;
  v_ddisc int := 0;
begin
  select * into v_order from public.orders where id = p_order for update;
  v_sub := private.active_pro(v_order.user_id);
  if v_sub.user_id is null then
    return;
  end if;
  select v.id, v.terms into v_version, v_terms from public.pro_plan_versions v where v.id = v_sub.plan_version_id;

  for it in select oi.* from public.order_items oi where oi.order_id = p_order order by oi.sort loop
    v_pct := private.pro_pct(v_terms, it.kind::text, it.product_id, it.service_id,
               private.pro_item_category(it.kind::text, it.product_id, it.service_id, v_terms));
    if it.needs_quote then
      -- السعر بعد المراجعة: النسبة تُحفظ وتُطبق عند إرسال العرض إن كانت السياسة تسمح
      if not coalesce((v_terms ->> 'quote_discount')::boolean, false) then
        v_pct := 0;
      end if;
      v_disc := null;
    else
      v_disc := private.pro_line_discount(it.unit_price_iqd, it.quantity, v_pct);
      v_total_disc := v_total_disc + v_disc;
    end if;
    update public.order_items set pro_discount_pct = v_pct, pro_discount_iqd = v_disc where id = it.id;
  end loop;

  v_after := v_order.subtotal_iqd - v_total_disc;
  if v_order.fulfillment = 'delivery' and private.pro_free_delivery(v_terms, v_order.delivery_zone_id, v_after) then
    v_ddisc := v_order.delivery_fee_iqd;
  end if;

  update public.orders
     set pro_applied = true,
         pro_plan_version_id = v_version,
         pro_discount_iqd = v_total_disc,
         delivery_discount_iqd = v_ddisc,
         total_iqd = v_after + delivery_fee_iqd - v_ddisc
   where id = p_order;
end $$;

-- ---------------------------------------------------------------------
-- 6) تغليف دوال الطلب والعروض: المنطق الأصلي كما هو، ثم طبقة Pro فوقه
-- ---------------------------------------------------------------------
alter function public.place_order(jsonb) set schema private;
alter function private.place_order(jsonb) rename to place_order_base;
alter function public.send_quote(uuid, jsonb, int, text, timestamptz) set schema private;
alter function private.send_quote(uuid, jsonb, int, text, timestamptz) rename to send_quote_base;
alter function public.respond_to_quote(uuid, boolean, text) set schema private;
alter function private.respond_to_quote(uuid, boolean, text) rename to respond_to_quote_base;
revoke all on function private.place_order_base(jsonb) from public, anon, authenticated;
revoke all on function private.send_quote_base(uuid, jsonb, int, text, timestamptz) from public, anon, authenticated;
revoke all on function private.respond_to_quote_base(uuid, boolean, text) from public, anon, authenticated;

create function public.place_order(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_res jsonb;
  v_order public.orders;
begin
  v_res := private.place_order_base(p_payload);
  if not coalesce((v_res ->> 'duplicate')::boolean, false) then
    perform private.apply_pro_to_order((v_res ->> 'order_id')::uuid);
  end if;
  select * into v_order from public.orders where id = (v_res ->> 'order_id')::uuid;
  return v_res || jsonb_build_object(
    'subtotal_iqd', v_order.subtotal_iqd,
    'pro_applied', v_order.pro_applied,
    'pro_discount_iqd', v_order.pro_discount_iqd,
    'delivery_fee_iqd', v_order.delivery_fee_iqd,
    'delivery_discount_iqd', v_order.delivery_discount_iqd,
    'total_iqd', v_order.total_iqd);
end $$;

create function public.send_quote(
  p_order_id uuid, p_items jsonb, p_delivery_fee_iqd int default null,
  p_notes text default null, p_valid_until timestamptz default null)
returns public.quotes language plpgsql security definer set search_path = '' as $$
declare
  v_quote public.quotes;
  v_order public.orders;
  v_terms jsonb;
  qi record;
  v_pct int;
  v_d int;
  v_disc int := 0;
  v_dd int := 0;
begin
  v_quote := private.send_quote_base(p_order_id, p_items, p_delivery_fee_iqd, p_notes, p_valid_until);
  select * into v_order from public.orders where id = v_quote.order_id;
  if not v_order.pro_applied then
    return v_quote;
  end if;
  select v.terms into v_terms from public.pro_plan_versions v where v.id = v_order.pro_plan_version_id;
  -- النسبة من بند الطلب المرتبط (محفوظة وقت الطلب)؛ البنود الإضافية بلا ارتباط لا خصم عليها
  for qi in select q.* from public.quote_items q where q.quote_id = v_quote.id loop
    v_pct := coalesce((select oi.pro_discount_pct from public.order_items oi where oi.id = qi.order_item_id), 0);
    v_d := private.pro_line_discount(qi.unit_price_iqd, qi.quantity, v_pct);
    update public.quote_items set pro_discount_pct = v_pct, pro_discount_iqd = v_d where id = qi.id;
    v_disc := v_disc + v_d;
  end loop;
  if v_order.fulfillment = 'delivery'
     and private.pro_free_delivery(v_terms, v_order.delivery_zone_id, v_quote.subtotal_iqd - v_disc) then
    v_dd := v_quote.delivery_fee_iqd;
  end if;
  update public.quotes
     set pro_discount_iqd = v_disc, delivery_discount_iqd = v_dd,
         total_iqd = subtotal_iqd - v_disc + delivery_fee_iqd - v_dd
   where id = v_quote.id
   returning * into v_quote;
  return v_quote;
end $$;

create function public.respond_to_quote(p_quote_id uuid, p_accept boolean, p_note text default null)
returns public.quotes language plpgsql security definer set search_path = '' as $$
declare
  v_quote public.quotes;
begin
  v_quote := private.respond_to_quote_base(p_quote_id, p_accept, p_note);
  if v_quote.status = 'accepted' then
    update public.orders
       set pro_discount_iqd = v_quote.pro_discount_iqd,
           delivery_discount_iqd = v_quote.delivery_discount_iqd
     where id = v_quote.order_id;
  end if;
  return v_quote;
end $$;

-- ---------------------------------------------------------------------
-- 7) دوال الزبون
-- ---------------------------------------------------------------------

-- العرض الحالي (للزائر والزبون): يظهر فقط حين يستقبل المكتب اشتراكات
create or replace function public.pro_offer()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s public.pro_settings;
  v_terms jsonb;
begin
  select * into s from public.pro_settings where id;
  if not found or not s.accepting_requests then
    return jsonb_build_object('accepting', false);
  end if;
  v_terms := private.pro_build_terms();
  return jsonb_build_object(
    'accepting', true,
    'price_iqd', s.price_iqd,
    'duration_days', s.duration_days,
    'terms', v_terms,
    'free_delivery_zone_names', private.pro_zone_names(v_terms));
end $$;

-- الجهات المتاحة للاختيار (أسماء فقط — بلا بيانات تواصل أو نسب)
create or replace function public.pro_partners(p_search text default null)
returns table (id uuid, name text, kind public.partner_kind, logo_path text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.kind, p.logo_path
    from public.partners p
   where p.is_active
     and (nullif(btrim(coalesce(p_search, '')), '') is null
          or p.name ilike '%' || replace(replace(btrim(p_search), '%', ''), '_', '') || '%')
   order by p.sort, p.name
   limit 100;
$$;

-- حالة اشتراكي: الاشتراك، الطلب المعلّق، وآخر العمليات
create or replace function public.my_pro()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_sub record;
  v_state text := 'none';
  v_sub_json jsonb;
  v_pending jsonb;
  v_history jsonb;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  select s.*, p.name as partner_name, v.terms, v.price_iqd, v.duration_days, v.version as plan_version
    into v_sub
    from public.pro_subscriptions s
    join public.partners p on p.id = s.partner_id
    join public.pro_plan_versions v on v.id = s.plan_version_id
   where s.user_id = v_uid;
  if found then
    v_state := case when v_sub.status = 'cancelled' then 'cancelled'
                    when v_sub.expires_at > now() then 'active'
                    else 'expired' end;
    v_sub_json := jsonb_build_object(
      'state', v_state,
      'partner_id', v_sub.partner_id,
      'partner_name', v_sub.partner_name,
      'first_activated_at', v_sub.first_activated_at,
      'current_period_start', v_sub.current_period_start,
      'expires_at', v_sub.expires_at,
      'cancelled_at', v_sub.cancelled_at,
      'cancel_reason', v_sub.cancel_reason,
      'plan_version', v_sub.plan_version,
      'price_iqd', v_sub.price_iqd,
      'duration_days', v_sub.duration_days,
      'terms', v_sub.terms,
      'free_delivery_zone_names', private.pro_zone_names(v_sub.terms));
  end if;

  select jsonb_build_object('id', r.id, 'ref_number', r.ref_number, 'kind', r.kind, 'price_iqd', r.price_iqd,
           'duration_days', r.duration_days, 'partner_id', r.partner_id, 'partner_name', p.name, 'created_at', r.created_at)
    into v_pending
    from public.pro_requests r join public.partners p on p.id = r.partner_id
   where r.user_id = v_uid and r.status = 'pending_payment';

  select coalesce(jsonb_agg(h order by (h ->> 'created_at') desc), '[]'::jsonb) into v_history from (
    select jsonb_build_object('id', r.id, 'ref_number', r.ref_number, 'kind', r.kind, 'status', r.status,
             'price_iqd', r.price_iqd, 'partner_name', p.name, 'created_at', r.created_at,
             'decided_at', r.decided_at, 'reject_reason', r.reject_reason,
             'period_start', r.period_start, 'period_end', r.period_end, 'refunded_at', r.refunded_at) as h
      from public.pro_requests r join public.partners p on p.id = r.partner_id
     where r.user_id = v_uid
     order by r.created_at desc limit 10) x;

  return jsonb_build_object('state', v_state, 'subscription', v_sub_json, 'pending', v_pending, 'history', v_history);
end $$;

-- طلب اشتراك أو تجديد: يُنشأ رقم مرجعي ويبقى بانتظار الدفع في المحل
create or replace function public.request_pro(p_partner_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.profiles;
  v_settings public.pro_settings;
  v_partner public.partners;
  v_version public.pro_plan_versions;
  v_kind text;
  v_req public.pro_requests;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  select * into v_profile from public.profiles where id = v_uid;
  if not found or not v_profile.is_complete then
    raise exception 'PROFILE_INCOMPLETE' using errcode = '22023';
  end if;
  select * into v_settings from public.pro_settings where id;
  if not found or not v_settings.accepting_requests then
    raise exception 'PRO_NOT_ACCEPTING' using errcode = '22023';
  end if;
  select * into v_partner from public.partners where id = p_partner_id and is_active;
  if not found then
    raise exception 'PARTNER_UNAVAILABLE' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('retaj:pro_request:' || v_uid::text));
  if exists (select 1 from public.pro_requests where user_id = v_uid and status = 'pending_payment') then
    raise exception 'PRO_REQUEST_PENDING' using errcode = '22023';
  end if;
  v_kind := case when exists (select 1 from public.pro_requests where user_id = v_uid and status = 'approved')
                 then 'renewal' else 'new' end;
  v_version := private.pro_current_version();

  begin
    insert into public.pro_requests (ref_number, user_id, subscriber_ref, kind, partner_id, plan_version_id,
      price_iqd, duration_days, commission_pct, commission_iqd)
    values ('PRO-' || to_char(now() at time zone 'Asia/Baghdad', 'YYMM') || '-' ||
              lpad(nextval('public.pro_request_seq')::text, 5, '0'),
            v_uid, v_uid, v_kind, v_partner.id, v_version.id, v_version.price_iqd, v_version.duration_days,
            v_partner.commission_pct, floor(v_version.price_iqd * v_partner.commission_pct / 100)::int)
    returning * into v_req;
  exception when unique_violation then
    raise exception 'PRO_REQUEST_PENDING' using errcode = '22023';
  end;

  perform private.log('pro_request', 'pro_requests', v_req.id::text,
    jsonb_build_object('ref_number', v_req.ref_number, 'kind', v_kind, 'partner_id', v_partner.id, 'price_iqd', v_req.price_iqd));
  return jsonb_build_object('id', v_req.id, 'ref_number', v_req.ref_number, 'kind', v_req.kind,
    'price_iqd', v_req.price_iqd, 'duration_days', v_req.duration_days, 'partner_name', v_partner.name,
    'status', v_req.status, 'created_at', v_req.created_at);
end $$;

-- الزبون يلغي طلبه المعلّق (مثلًا لاختيار جهة أخرى)
create or replace function public.cancel_my_pro_request(p_request_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  update public.pro_requests set status = 'cancelled', decided_at = now(), decided_by = v_uid
   where id = p_request_id and user_id = v_uid and status = 'pending_payment';
  if not found then
    raise exception 'PRO_REQUEST_NOT_PENDING' using errcode = '22023';
  end if;
  perform private.log('pro_request_cancel', 'pro_requests', p_request_id::text, '{}'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- 8) دوال الإدارة: تأكيد الدفع والتفعيل، الرفض، الاسترداد، الإلغاء
-- ---------------------------------------------------------------------

-- الفترة التي سيأخذها الطلب لو فُعّل الآن (تُعرض في شاشة المراجعة)
create or replace function private.pro_next_period(p_user uuid, p_days int)
returns table (period_start timestamptz, period_end timestamptz, extends_active boolean)
language sql stable security definer set search_path = '' as $$
  select coalesce(a.expires_at, now()), coalesce(a.expires_at, now()) + make_interval(days => p_days), a.user_id is not null
    from (select 1) one
    left join lateral (select * from private.active_pro(p_user) x where x.user_id is not null) a on true;
$$;

create or replace function public.approve_pro_request(p_request_id uuid, p_note text default null)
returns public.pro_requests language plpgsql security definer set search_path = '' as $$
declare
  v_req public.pro_requests;
  v_sub public.pro_subscriptions;
  v_start timestamptz;
  v_end timestamptz;
  v_active boolean;
begin
  perform private.require_perm('subscriptions');
  select * into v_req from public.pro_requests where id = p_request_id for update;
  if not found then
    raise exception 'PRO_REQUEST_NOT_FOUND' using errcode = '22023';
  end if;
  if v_req.status <> 'pending_payment' then
    raise exception 'PRO_REQUEST_NOT_PENDING' using errcode = '22023';
  end if;
  if v_req.user_id is null then
    raise exception 'CUSTOMER_NOT_FOUND' using errcode = '22023';
  end if;

  select * into v_sub from public.pro_subscriptions where user_id = v_req.user_id for update;
  v_active := found and v_sub.status = 'active' and v_sub.expires_at > now();
  if v_active then
    -- تجديد اشتراك فعال: المدة تُضاف إلى تاريخ الانتهاء
    v_start := v_sub.expires_at;
  else
    -- اشتراك جديد أو منتهٍ أو ملغي: يبدأ من وقت التفعيل
    v_start := now();
  end if;
  v_end := v_start + make_interval(days => v_req.duration_days);

  insert into public.pro_subscriptions as s (user_id, partner_id, plan_version_id, status,
    first_activated_at, current_period_start, expires_at)
  values (v_req.user_id, v_req.partner_id, v_req.plan_version_id, 'active', now(), now(), v_end)
  on conflict (user_id) do update
    set partner_id = excluded.partner_id,
        plan_version_id = excluded.plan_version_id,
        status = 'active',
        current_period_start = case when v_active then s.current_period_start else now() end,
        expires_at = excluded.expires_at,
        cancelled_at = null,
        cancel_reason = null;

  update public.pro_requests
     set status = 'approved', paid_amount_iqd = price_iqd, payment_note = private.clean_text(p_note, 500),
         decided_by = (select auth.uid()), decided_at = now(), period_start = v_start, period_end = v_end
   where id = v_req.id
   returning * into v_req;

  insert into public.pro_payments (request_id, kind, amount_iqd, recorded_by, note)
  values (v_req.id, 'payment', v_req.paid_amount_iqd, (select auth.uid()), v_req.payment_note);
  insert into public.partner_commissions (request_id, partner_id, kind, base_amount_iqd, pct, amount_iqd, created_by)
  values (v_req.id, v_req.partner_id, 'earned', v_req.paid_amount_iqd, v_req.commission_pct, v_req.commission_iqd,
          (select auth.uid()));

  perform private.notify(v_req.user_id, 'system',
    case when v_req.kind = 'renewal' then 'تجدد اشتراكك في Pro' else 'تفعّل اشتراكك في Pro' end,
    'اشتراكك فعال حتى ' || to_char(v_end at time zone 'Asia/Baghdad', 'YYYY-MM-DD') || '. سعر Pro يُطبق على طلباتك الجديدة.',
    jsonb_build_object('screen', 'pro', 'request_id', v_req.id), 'pro:approved:' || v_req.id);
  perform private.log('pro_approve', 'pro_requests', v_req.id::text,
    jsonb_build_object('ref_number', v_req.ref_number, 'paid_amount_iqd', v_req.paid_amount_iqd,
      'commission_iqd', v_req.commission_iqd, 'period_start', v_start, 'period_end', v_end));
  return v_req;
end $$;

create or replace function public.reject_pro_request(p_request_id uuid, p_reason text)
returns public.pro_requests language plpgsql security definer set search_path = '' as $$
declare
  v_req public.pro_requests;
  v_reason text := private.clean_text(p_reason, 300);
begin
  perform private.require_perm('subscriptions');
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  update public.pro_requests
     set status = 'rejected', reject_reason = v_reason, decided_by = (select auth.uid()), decided_at = now()
   where id = p_request_id and status = 'pending_payment'
   returning * into v_req;
  if not found then
    raise exception 'PRO_REQUEST_NOT_PENDING' using errcode = '22023';
  end if;
  perform private.notify(v_req.user_id, 'system', 'لم يُقبل طلب اشتراكك',
    'طلب ' || v_req.ref_number || ': ' || v_reason, jsonb_build_object('screen', 'pro', 'request_id', v_req.id),
    'pro:rejected:' || v_req.id);
  perform private.log('pro_reject', 'pro_requests', v_req.id::text,
    jsonb_build_object('ref_number', v_req.ref_number, 'reason', v_reason));
  return v_req;
end $$;

-- استرداد مبلغ عملية: تسوية عكسية للحصة دون حذف العملية، وخصم ما لم يُستخدم من مدتها
create or replace function public.refund_pro_request(p_request_id uuid, p_reason text)
returns public.pro_requests language plpgsql security definer set search_path = '' as $$
declare
  v_req public.pro_requests;
  v_sub public.pro_subscriptions;
  v_reason text := private.clean_text(p_reason, 300);
  v_earned public.partner_commissions;
  v_remaining interval;
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  select * into v_req from public.pro_requests where id = p_request_id for update;
  if not found or v_req.status <> 'approved' or v_req.refunded_at is not null then
    raise exception 'PRO_REFUND_NOT_ALLOWED' using errcode = '22023';
  end if;

  update public.pro_requests
     set refunded_at = now(), refunded_by = (select auth.uid()), refund_amount_iqd = paid_amount_iqd,
         refund_reason = v_reason
   where id = v_req.id
   returning * into v_req;
  insert into public.pro_payments (request_id, kind, amount_iqd, recorded_by, note)
  values (v_req.id, 'refund', v_req.refund_amount_iqd, (select auth.uid()), v_reason);
  select * into v_earned from public.partner_commissions where request_id = v_req.id and kind = 'earned';
  if found then
    insert into public.partner_commissions (request_id, partner_id, kind, base_amount_iqd, pct, amount_iqd, created_by)
    values (v_req.id, v_earned.partner_id, 'reversal', v_earned.base_amount_iqd, v_earned.pct, -v_earned.amount_iqd,
            (select auth.uid()));
  end if;

  -- الجزء غير المستخدم من فترة هذه العملية يُحذف من الاشتراك (الفترات اللاحقة تتقدم معه)
  if v_req.user_id is not null then
    select * into v_sub from public.pro_subscriptions where user_id = v_req.user_id for update;
    if found then
      v_remaining := greatest(interval '0', v_req.period_end - greatest(v_req.period_start, now()));
      update public.pro_subscriptions
         set expires_at = expires_at - v_remaining,
             status = case when expires_at - v_remaining <= now() then 'cancelled'::public.pro_sub_status else status end,
             cancelled_at = case when expires_at - v_remaining <= now() then now() else cancelled_at end,
             cancel_reason = case when expires_at - v_remaining <= now() then 'استرداد: ' || v_reason else cancel_reason end
       where user_id = v_req.user_id;
    end if;
    perform private.notify(v_req.user_id, 'system', 'استرداد مبلغ اشتراك Pro',
      'تم تسجيل استرداد طلب ' || v_req.ref_number || '.', jsonb_build_object('screen', 'pro', 'request_id', v_req.id),
      'pro:refund:' || v_req.id);
  end if;
  perform private.log('pro_refund', 'pro_requests', v_req.id::text,
    jsonb_build_object('ref_number', v_req.ref_number, 'refund_amount_iqd', v_req.refund_amount_iqd,
      'commission_reversal_iqd', -coalesce(v_earned.amount_iqd, 0), 'reason', v_reason));
  return v_req;
end $$;

-- إلغاء اشتراك بلا استرداد (الحصة المكتسبة تبقى)
create or replace function public.cancel_pro_subscription(p_user_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := private.clean_text(p_reason, 300);
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  update public.pro_subscriptions
     set status = 'cancelled', cancelled_at = now(), cancel_reason = v_reason
   where user_id = p_user_id and status = 'active';
  if not found then
    raise exception 'PRO_NOT_ACTIVE' using errcode = '22023';
  end if;
  perform private.notify(p_user_id, 'system', 'أُلغي اشتراكك في Pro', v_reason,
    jsonb_build_object('screen', 'pro'), 'pro:cancel:' || p_user_id || ':' || extract(epoch from now())::bigint);
  perform private.log('pro_cancel', 'pro_subscriptions', p_user_id::text, jsonb_build_object('reason', v_reason));
end $$;

-- قائمة طلبات الاشتراك للوحة (مع اسم الزبون وهاتفه للموظف المخول فقط)
create or replace function public.admin_pro_requests(
  p_status text default 'pending_payment', p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (id uuid, ref_number text, kind text, status public.pro_request_status, created_at timestamptz,
               price_iqd int, duration_days int, partner_id uuid, partner_name text, commission_pct numeric,
               commission_iqd int, customer_id uuid, customer_name text, customer_phone text, customer_email text,
               paid_amount_iqd int, decided_at timestamptz, decided_by_name text, reject_reason text,
               period_start timestamptz, period_end timestamptz, refunded_at timestamptz, refund_amount_iqd int,
               refund_reason text, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform private.require_perm('subscriptions');
  return query
    select r.id, r.ref_number, r.kind, r.status, r.created_at, r.price_iqd, r.duration_days, r.partner_id, pt.name,
           r.commission_pct, r.commission_iqd, r.user_id, pr.full_name, pr.phone, pr.email, r.paid_amount_iqd,
           r.decided_at, ur.display_name, r.reject_reason, r.period_start, r.period_end, r.refunded_at,
           r.refund_amount_iqd, r.refund_reason, count(*) over ()
      from public.pro_requests r
      join public.partners pt on pt.id = r.partner_id
      left join public.profiles pr on pr.id = r.user_id
      left join public.user_roles ur on ur.user_id = r.decided_by
     where (p_status is null or p_status = 'all' or r.status::text = p_status
            or (p_status = 'refunded' and r.refunded_at is not null))
       and (v_q is null or r.ref_number ilike '%' || v_q || '%' or pr.full_name ilike '%' || v_q || '%'
            or pr.phone like '%' || private.ascii_digits(v_q) || '%' or pr.email ilike '%' || v_q || '%')
     order by case when r.status = 'pending_payment' then r.created_at end asc nulls last, r.created_at desc
     limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- تفاصيل طلب لشاشة المراجعة: الطلب + الزبون + حالة اشتراكه + الفترة المقترحة
create or replace function public.admin_pro_request(p_request_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_req public.pro_requests;
  v_next record;
begin
  perform private.require_perm('subscriptions');
  select * into v_req from public.pro_requests where id = p_request_id;
  if not found then
    raise exception 'PRO_REQUEST_NOT_FOUND' using errcode = '22023';
  end if;
  select * into v_next from private.pro_next_period(v_req.user_id, v_req.duration_days);
  return jsonb_build_object(
    'request', to_jsonb(v_req) || jsonb_build_object(
      'partner_name', (select name from public.partners where id = v_req.partner_id),
      'partner_active', (select is_active from public.partners where id = v_req.partner_id),
      'plan_version', (select version from public.pro_plan_versions where id = v_req.plan_version_id),
      'decided_by_name', (select display_name from public.user_roles where user_id = v_req.decided_by),
      'refunded_by_name', (select display_name from public.user_roles where user_id = v_req.refunded_by)),
    'customer', (select jsonb_build_object('id', p.id, 'full_name', p.full_name, 'phone', p.phone, 'email', p.email)
                   from public.profiles p where p.id = v_req.user_id),
    'subscription', (select to_jsonb(s) || jsonb_build_object('partner_name', pt.name,
                       'is_active_now', s.status = 'active' and s.expires_at > now())
                       from public.pro_subscriptions s join public.partners pt on pt.id = s.partner_id
                      where s.user_id = v_req.user_id),
    'proposed', case when v_req.status = 'pending_payment' then jsonb_build_object(
                  'period_start', v_next.period_start, 'period_end', v_next.period_end,
                  'extends_active', v_next.extends_active) end,
    'terms', (select v.terms from public.pro_plan_versions v where v.id = v_req.plan_version_id),
    'previous_sales', (select count(*) from public.pro_requests r
                        where r.subscriber_ref = v_req.subscriber_ref and r.status = 'approved' and r.id <> v_req.id));
end $$;

-- الاشتراكات (فعالة/منتهية/ملغاة) مع عدد عمليات كل مشترك
create or replace function public.admin_pro_subscriptions(
  p_state text default 'active', p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (user_id uuid, customer_name text, customer_phone text, partner_id uuid, partner_name text,
               state text, first_activated_at timestamptz, current_period_start timestamptz, expires_at timestamptz,
               cancelled_at timestamptz, cancel_reason text, sales_count bigint, plan_version int, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform private.require_perm('subscriptions');
  return query
    with s as (
      select x.*, case when x.status = 'cancelled' then 'cancelled'
                       when x.expires_at > now() then 'active' else 'expired' end as st
        from public.pro_subscriptions x)
    select s.user_id, pr.full_name, pr.phone, s.partner_id, pt.name, s.st, s.first_activated_at,
           s.current_period_start, s.expires_at, s.cancelled_at, s.cancel_reason,
           (select count(*) from public.pro_requests r where r.user_id = s.user_id and r.status = 'approved'),
           v.version, count(*) over ()
      from s
      join public.partners pt on pt.id = s.partner_id
      join public.pro_plan_versions v on v.id = s.plan_version_id
      left join public.profiles pr on pr.id = s.user_id
     where (p_state is null or p_state = 'all' or s.st = p_state)
       and (v_q is null or pr.full_name ilike '%' || v_q || '%' or pr.phone like '%' || private.ascii_digits(v_q) || '%')
     order by s.expires_at desc
     limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- ---------------------------------------------------------------------
-- 9) التقارير: للإدارة (كل الجهات) وللجهة (مجاميعها فقط)
-- ---------------------------------------------------------------------
create or replace function private.partner_totals(p_partner uuid, p_from timestamptz, p_to timestamptz)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'unique_subscribers', (select count(distinct r.subscriber_ref) from public.pro_requests r
                            where r.partner_id = p_partner and r.status = 'approved'
                              and r.decided_at >= p_from and r.decided_at < p_to),
    'active_now', (select count(*) from public.pro_subscriptions s
                    where s.partner_id = p_partner and s.status = 'active' and s.expires_at > now()),
    'sales_count', (select count(*) from public.pro_requests r
                     where r.partner_id = p_partner and r.status = 'approved'
                       and r.decided_at >= p_from and r.decided_at < p_to),
    'new_count', (select count(*) from public.pro_requests r
                   where r.partner_id = p_partner and r.status = 'approved' and r.kind = 'new'
                     and r.decided_at >= p_from and r.decided_at < p_to),
    'renewal_count', (select count(*) from public.pro_requests r
                       where r.partner_id = p_partner and r.status = 'approved' and r.kind = 'renewal'
                         and r.decided_at >= p_from and r.decided_at < p_to),
    'refunds_count', (select count(*) from public.pro_requests r
                       where r.partner_id = p_partner and r.refunded_at >= p_from and r.refunded_at < p_to),
    'sales_amount_iqd', coalesce((select sum(r.paid_amount_iqd) from public.pro_requests r
                                   where r.partner_id = p_partner and r.status = 'approved'
                                     and r.decided_at >= p_from and r.decided_at < p_to), 0)
                        - coalesce((select sum(r.refund_amount_iqd) from public.pro_requests r
                                     where r.partner_id = p_partner and r.refunded_at >= p_from and r.refunded_at < p_to), 0),
    'commission_iqd', coalesce((select sum(c.amount_iqd) from public.partner_commissions c
                                 where c.partner_id = p_partner and c.created_at >= p_from and c.created_at < p_to), 0));
$$;

-- لوحة الجهة: تتحقق من هوية الحساب وجهته، وتعيد المجاميع والأعداد فقط
create or replace function public.partner_stats(p_from timestamptz default null, p_to timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_acc public.partner_accounts;
  v_partner public.partners;
  v_from timestamptz := coalesce(p_from, '2000-01-01'::timestamptz);
  v_to timestamptz := coalesce(p_to, now() + interval '1 day');
begin
  if (select auth.uid()) is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  select * into v_acc from public.partner_accounts where user_id = (select auth.uid()) and is_active;
  if not found then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_to <= v_from then
    raise exception 'INVALID_RANGE' using errcode = '22023';
  end if;
  select * into v_partner from public.partners where id = v_acc.partner_id;
  return jsonb_build_object(
    'partner', jsonb_build_object('name', v_partner.name, 'kind', v_partner.kind, 'logo_path', v_partner.logo_path,
                                  'commission_pct', v_partner.commission_pct, 'is_active', v_partner.is_active),
    'account', jsonb_build_object('display_name', v_acc.display_name),
    'from', p_from, 'to', p_to,
    'period', private.partner_totals(v_partner.id, v_from, v_to),
    'all_time', private.partner_totals(v_partner.id, '2000-01-01'::timestamptz, now() + interval '1 day'));
end $$;

-- تقرير الإدارة: مبيعات الاشتراكات وحصص كل الجهات في فترة
create or replace function public.pro_report(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_by jsonb;
begin
  if not (private.has_perm('reports') or private.has_perm('subscriptions')) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(x order by (x ->> 'name')), '[]'::jsonb) into v_by from (
    select jsonb_build_object('partner_id', p.id, 'name', p.name, 'kind', p.kind, 'is_active', p.is_active,
             'commission_pct', p.commission_pct) || private.partner_totals(p.id, p_from, p_to) as x
      from public.partners p) s;
  return jsonb_build_object(
    'totals', jsonb_build_object(
      'sales_count', (select count(*) from public.pro_requests r where r.status = 'approved'
                        and r.decided_at >= p_from and r.decided_at < p_to),
      'new_count', (select count(*) from public.pro_requests r where r.status = 'approved' and r.kind = 'new'
                      and r.decided_at >= p_from and r.decided_at < p_to),
      'renewal_count', (select count(*) from public.pro_requests r where r.status = 'approved' and r.kind = 'renewal'
                          and r.decided_at >= p_from and r.decided_at < p_to),
      'unique_subscribers', (select count(distinct r.subscriber_ref) from public.pro_requests r where r.status = 'approved'
                               and r.decided_at >= p_from and r.decided_at < p_to),
      'gross_iqd', coalesce((select sum(r.paid_amount_iqd) from public.pro_requests r where r.status = 'approved'
                               and r.decided_at >= p_from and r.decided_at < p_to), 0),
      'refunds_iqd', coalesce((select sum(r.refund_amount_iqd) from public.pro_requests r
                                 where r.refunded_at >= p_from and r.refunded_at < p_to), 0),
      'commission_iqd', coalesce((select sum(c.amount_iqd) from public.partner_commissions c
                                    where c.created_at >= p_from and c.created_at < p_to), 0),
      'active_now', (select count(*) from public.pro_subscriptions s where s.status = 'active' and s.expires_at > now()),
      'expiring_30d', (select count(*) from public.pro_subscriptions s where s.status = 'active'
                         and s.expires_at > now() and s.expires_at <= now() + interval '30 days'),
      'pending_requests', (select count(*) from public.pro_requests r where r.status = 'pending_payment'),
      'orders_with_pro', (select count(*) from public.orders o where o.pro_applied
                            and o.created_at >= p_from and o.created_at < p_to and o.status <> 'cancelled'),
      'order_discounts_iqd', coalesce((select sum(o.pro_discount_iqd + o.delivery_discount_iqd) from public.orders o
                                         where o.pro_applied and o.created_at >= p_from and o.created_at < p_to
                                           and o.status <> 'cancelled'), 0)),
    'by_partner', v_by);
end $$;

-- نظرة على الجهات لصفحة الإدارة
create or replace function public.admin_partners_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', p.id,
             'accounts', (select count(*) from public.partner_accounts a where a.partner_id = p.id),
             'active_now', (select count(*) from public.pro_subscriptions s
                             where s.partner_id = p.id and s.status = 'active' and s.expires_at > now()),
             'sales_count', (select count(*) from public.pro_requests r where r.partner_id = p.id and r.status = 'approved'),
             'commission_iqd', coalesce((select sum(c.amount_iqd) from public.partner_commissions c where c.partner_id = p.id), 0)))
      from public.partners p), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- 10) الهوية: my_access يعرّف حساب الجهة، والإنشاء من الخادم مستثنى من إيقاف طرق الدخول
-- ---------------------------------------------------------------------
create or replace function public.my_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user_id', (select auth.uid()),
    'role', coalesce((select r.role::text from public.user_roles r
                       where r.user_id = (select auth.uid()) and r.is_active), 'customer'),
    'display_name', coalesce((select r.display_name from public.user_roles r where r.user_id = (select auth.uid())),
                             (select a.display_name from public.partner_accounts a where a.user_id = (select auth.uid()))),
    'permissions', case
      when private.is_admin() then (select to_jsonb(array_agg(e)) from unnest(enum_range(null::public.staff_permission)) e)
      else coalesce((select to_jsonb(array_agg(sp.permission)) from public.staff_permissions sp
                      join public.user_roles r on r.user_id = sp.user_id and r.is_active
                     where sp.user_id = (select auth.uid())), '[]'::jsonb)
    end,
    'partner', (select jsonb_build_object('id', p.id, 'name', p.name)
                  from public.partner_accounts a join public.partners p on p.id = a.partner_id
                 where a.user_id = (select auth.uid()) and a.is_active));
$$;

create or replace function private.enforce_login_method()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_app jsonb;
  v_phone text;
  v_email text;
  v_phone_on boolean;
  v_email_on boolean;
begin
  select u.raw_app_meta_data, private.normalize_auth_phone(u.phone), nullif(btrim(coalesce(u.email, '')), '')
    into v_app, v_phone, v_email
    from auth.users u where u.id = new.id;
  if not found then
    return null;
  end if;
  -- علامات يضعها الخادم فقط (admin-staff / admin-partners)
  if coalesce(v_app ->> 'retaj_staff', '') = 'true' or coalesce(v_app ->> 'retaj_partner', '') = 'true' then
    return null;
  end if;
  select coalesce(s.phone_login_enabled, true), coalesce(s.email_login_enabled, false)
    into v_phone_on, v_email_on
    from public.store_settings s where s.id;
  v_phone_on := coalesce(v_phone_on, true);
  v_email_on := coalesce(v_email_on, false);
  if v_phone is not null then
    if not v_phone_on then
      raise exception 'LOGIN_METHOD_DISABLED' using errcode = '42501', hint = 'phone';
    end if;
  elsif v_email is not null and not v_email_on then
    raise exception 'LOGIN_METHOD_DISABLED' using errcode = '42501', hint = 'email';
  end if;
  return null;
end $$;
revoke all on function private.enforce_login_method() from public;

-- ---------------------------------------------------------------------
-- 11) سجل التغييرات
-- ---------------------------------------------------------------------
create trigger audit_pro_settings after update on public.pro_settings
  for each row execute function private.audit_row('id');
create trigger audit_pro_discount_rules after insert or update or delete on public.pro_discount_rules
  for each row execute function private.audit_row();
create trigger audit_pro_free_delivery_zones after insert or delete on public.pro_free_delivery_zones
  for each row execute function private.audit_row('zone_id');
create trigger audit_partners after insert or update or delete on public.partners
  for each row execute function private.audit_row();
create trigger audit_partner_accounts after insert or update or delete on public.partner_accounts
  for each row execute function private.audit_row('user_id');

-- ---------------------------------------------------------------------
-- 12) RLS وصلاحيات الجداول — حساب الجهة لا يقرأ أي جدول للزبائن
-- ---------------------------------------------------------------------
alter table public.pro_settings enable row level security;
alter table public.pro_discount_rules enable row level security;
alter table public.pro_free_delivery_zones enable row level security;
alter table public.pro_plan_versions enable row level security;
alter table public.partners enable row level security;
alter table public.partner_accounts enable row level security;
alter table public.pro_requests enable row level security;
alter table public.pro_subscriptions enable row level security;
alter table public.pro_payments enable row level security;
alter table public.partner_commissions enable row level security;

revoke all on public.pro_settings, public.pro_discount_rules, public.pro_free_delivery_zones,
  public.pro_plan_versions, public.partners, public.partner_accounts, public.pro_requests,
  public.pro_subscriptions, public.pro_payments, public.partner_commissions from anon, authenticated;
revoke all on sequence public.pro_request_seq from anon, authenticated;
grant all on public.pro_settings, public.pro_discount_rules, public.pro_free_delivery_zones,
  public.pro_plan_versions, public.partners, public.partner_accounts, public.pro_requests,
  public.pro_subscriptions, public.pro_payments, public.partner_commissions to service_role;
grant usage on sequence public.pro_request_seq to service_role;

-- الإعدادات والقواعد: المدير يكتب، والمخول بالاشتراكات يقرأ
grant select on public.pro_settings, public.pro_discount_rules, public.pro_free_delivery_zones,
  public.pro_plan_versions to authenticated;
grant update (title, description, benefits, terms_note, price_iqd, duration_days, default_discount_pct,
  discount_scope, quote_discount, free_delivery_enabled, free_delivery_all_zones, free_delivery_min_iqd,
  accepting_requests) on public.pro_settings to authenticated;
grant insert, update, delete on public.pro_discount_rules to authenticated;
grant insert, delete on public.pro_free_delivery_zones to authenticated;

create policy pro_settings_read on public.pro_settings for select to authenticated
  using (private.is_admin() or private.has_perm('subscriptions'));
create policy pro_settings_update on public.pro_settings for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy pro_rules_read on public.pro_discount_rules for select to authenticated
  using (private.is_admin() or private.has_perm('subscriptions'));
create policy pro_rules_write on public.pro_discount_rules for all to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy pro_zones_read on public.pro_free_delivery_zones for select to authenticated
  using (private.is_admin() or private.has_perm('subscriptions'));
create policy pro_zones_write on public.pro_free_delivery_zones for all to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy pro_versions_read on public.pro_plan_versions for select to authenticated
  using (private.is_admin() or private.has_perm('subscriptions'));

-- الجهات: المدير يدير، والجهة ترى صفها فقط، والزبون يختار عبر pro_partners
grant select on public.partners, public.partner_accounts to authenticated;
grant insert (name, kind, logo_path, contact_name, contact_phone, contact_email, notes, commission_pct, is_active, sort),
  update (name, kind, logo_path, contact_name, contact_phone, contact_email, notes, commission_pct, is_active, sort)
  on public.partners to authenticated;
create policy partners_read on public.partners for select to authenticated
  using (private.is_admin() or private.has_perm('subscriptions')
         or exists (select 1 from public.partner_accounts a
                     where a.partner_id = partners.id and a.user_id = (select auth.uid()) and a.is_active));
create policy partners_insert on public.partners for insert to authenticated with check (private.is_admin());
create policy partners_update on public.partners for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
-- حسابات الجهات تُكتب من وظيفة admin-partners فقط (مفتاح الخدمة)
create policy partner_accounts_read on public.partner_accounts for select to authenticated
  using (private.is_admin() or user_id = (select auth.uid()));

-- العمليات المالية: قراءة فقط، والكتابة عبر الدوال
grant select on public.pro_requests, public.pro_subscriptions, public.pro_payments, public.partner_commissions to authenticated;
create policy pro_requests_read on public.pro_requests for select to authenticated
  using (user_id = (select auth.uid()) or private.has_perm('subscriptions'));
create policy pro_subscriptions_read on public.pro_subscriptions for select to authenticated
  using (user_id = (select auth.uid()) or private.has_perm('subscriptions'));
create policy pro_payments_read on public.pro_payments for select to authenticated
  using (private.has_perm('subscriptions'));
create policy partner_commissions_read on public.partner_commissions for select to authenticated
  using (private.is_admin() or private.has_perm('reports'));

-- ---------------------------------------------------------------------
-- 13) صلاحيات تنفيذ الدوال (الدوال الجديدة لا تُفتح للزائر إلا ما يلزم)
-- ---------------------------------------------------------------------
revoke all on function
  private.pro_build_terms(), private.pro_current_version(),
  private.pro_pct(jsonb, text, uuid, uuid, uuid), private.pro_item_category(text, uuid, uuid, jsonb),
  private.pro_line_discount(int, int, int), private.pro_free_delivery(jsonb, uuid, int),
  private.pro_zone_names(jsonb), private.active_pro(uuid), private.apply_pro_to_order(uuid),
  private.pro_next_period(uuid, int), private.partner_totals(uuid, timestamptz, timestamptz)
from public, anon, authenticated;

revoke all on function
  public.place_order(jsonb), public.send_quote(uuid, jsonb, int, text, timestamptz),
  public.respond_to_quote(uuid, boolean, text), public.pro_offer(), public.pro_partners(text), public.my_pro(),
  public.request_pro(uuid), public.cancel_my_pro_request(uuid), public.approve_pro_request(uuid, text),
  public.reject_pro_request(uuid, text), public.refund_pro_request(uuid, text),
  public.cancel_pro_subscription(uuid, text), public.admin_pro_requests(text, text, int, int),
  public.admin_pro_request(uuid), public.admin_pro_subscriptions(text, text, int, int),
  public.partner_stats(timestamptz, timestamptz), public.pro_report(timestamptz, timestamptz),
  public.admin_partners_overview(), public.my_access()
from public, anon;

grant execute on function public.pro_offer(), public.pro_partners(text) to anon, authenticated;
grant execute on function
  public.place_order(jsonb), public.send_quote(uuid, jsonb, int, text, timestamptz),
  public.respond_to_quote(uuid, boolean, text), public.my_pro(), public.request_pro(uuid),
  public.cancel_my_pro_request(uuid), public.approve_pro_request(uuid, text),
  public.reject_pro_request(uuid, text), public.refund_pro_request(uuid, text),
  public.cancel_pro_subscription(uuid, text), public.admin_pro_requests(text, text, int, int),
  public.admin_pro_request(uuid), public.admin_pro_subscriptions(text, text, int, int),
  public.partner_stats(timestamptz, timestamptz), public.pro_report(timestamptz, timestamptz),
  public.admin_partners_overview(), public.my_access()
to authenticated;
grant execute on all functions in schema public to service_role;

-- تنبيه اللوحة بطلب اشتراك جديد (RLS تحصر الأحداث في المخول بالاشتراكات)
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.pro_requests;
  end if;
end $$;
