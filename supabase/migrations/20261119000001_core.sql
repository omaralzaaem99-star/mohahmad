-- =====================================================================
-- مكتب ريتاج — 01: الأساس (الأنواع، الأدوار، الملف الشخصي، الإعدادات)
-- Supabase Auth هو مصدر الهوية الوحيد. لا جداول لكلمات مرور أو رموز SMS.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- الأنواع
-- ---------------------------------------------------------------------
create type public.app_role as enum ('customer', 'staff', 'admin');

create type public.order_status as enum (
  'pending_review',             -- بانتظار المراجعة
  'awaiting_customer_approval', -- بانتظار موافقة الزبون
  'confirmed',                  -- تم التأكيد
  'in_progress',                -- قيد التجهيز
  'ready_for_pickup',           -- جاهز للاستلام
  'out_for_delivery',           -- خرج للتوصيل
  'completed',                  -- مكتمل
  'cancelled'                   -- ملغي
);

create type public.payment_status as enum ('unpaid', 'paid', 'refunded');
create type public.quote_status as enum ('sent', 'accepted', 'rejected', 'superseded', 'expired');
create type public.fulfillment_method as enum ('pickup', 'delivery');
create type public.item_kind as enum ('product', 'print', 'service');
create type public.pricing_mode as enum ('fixed', 'quote');
create type public.category_kind as enum ('print', 'booklets', 'reports', 'photos', 'stationery', 'gifts');
create type public.file_status as enum ('uploaded', 'attached', 'deleted');

-- صلاحيات الموظفين (المدير يملكها كلها ضمنيًا)
create type public.staff_permission as enum (
  'orders',     -- الطلبات وتحديث الحالات والملفات
  'quotes',     -- عروض الأسعار
  'catalog',    -- المنتجات والملازم والأقسام والخدمات
  'pricing',    -- تسعير الطباعة
  'inventory',  -- المخزون
  'customers',  -- العملاء
  'messages',   -- الرسائل والملاحظات
  'content',    -- البانرات والعروض
  'delivery',   -- مناطق التوصيل
  'reports',    -- التقارير
  'settings'    -- إعدادات المكتب
);

-- ---------------------------------------------------------------------
-- دالة updated_at
-- ---------------------------------------------------------------------
create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- الملف الشخصي (مربوط بـ auth.users، صف واحد لكل مستخدم)
-- ---------------------------------------------------------------------
create table public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  full_name          text check (full_name is null or char_length(btrim(full_name)) between 2 and 80),
  phone              text,                 -- نسخة للعرض من auth.users.phone بصيغة E.164، يحدثها الخادم فقط
  terms_version      text,
  terms_accepted_at  timestamptz,
  notification_prefs jsonb not null default '{"order_updates": true, "quotes": true, "messages": true}'::jsonb,
  is_complete        boolean generated always as (full_name is not null and terms_version is not null) stored,
  is_demo            boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index profiles_phone_idx on public.profiles (phone);
create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------
-- أدوار الإدارة: غياب الصف = زبون
-- ---------------------------------------------------------------------
create table public.user_roles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       public.app_role not null check (role in ('staff', 'admin')),
  is_active  boolean not null default true,
  email      text,
  display_name text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger user_roles_touch before update on public.user_roles
  for each row execute function private.touch_updated_at();

create table public.staff_permissions (
  user_id    uuid not null references public.user_roles (user_id) on delete cascade,
  permission public.staff_permission not null,
  created_at timestamptz not null default now(),
  primary key (user_id, permission)
);

-- ---------------------------------------------------------------------
-- دوال الصلاحيات (security definer لتجنب تكرار RLS)
-- ---------------------------------------------------------------------
create or replace function private.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = (select auth.uid()) and r.is_active and r.role in ('staff', 'admin')
  );
$$;

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = (select auth.uid()) and r.is_active and r.role = 'admin'
  );
$$;

create or replace function private.has_perm(p public.staff_permission)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = (select auth.uid()) and r.is_active
      and (r.role = 'admin'
           or (r.role = 'staff' and exists (
                 select 1 from public.staff_permissions sp
                 where sp.user_id = r.user_id and sp.permission = p)))
  );
$$;

create or replace function private.require_perm(p public.staff_permission)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if not private.has_perm(p) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
end $$;

grant execute on function private.is_staff(), private.is_admin(),
  private.has_perm(public.staff_permission), private.require_perm(public.staff_permission)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- مزامنة الملف الشخصي مع auth.users
-- ---------------------------------------------------------------------
create or replace function private.normalize_auth_phone(p text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p is null or btrim(p) = '' then null
    when left(p, 1) = '+' then p
    else '+' || p
  end;
$$;

create or replace function private.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, phone)
  values (new.id, private.normalize_auth_phone(new.phone))
  on conflict (id) do nothing;
  return new;
end $$;

create or replace function private.handle_auth_user_phone_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.phone is distinct from old.phone then
    update public.profiles
       set phone = private.normalize_auth_phone(new.phone)
     where id = new.id;
  end if;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

create trigger on_auth_user_phone_changed
  after update of phone on auth.users
  for each row execute function private.handle_auth_user_phone_change();

-- ---------------------------------------------------------------------
-- إعدادات المكتب (صف واحد)
-- ---------------------------------------------------------------------
create table public.store_settings (
  id                    boolean primary key default true check (id),
  name                  text not null default 'مكتب ريتاج',
  slogan                text default 'ننجز لك، لتتفرغ لنجاحك',
  logo_path             text,                     -- مسار في حاوية catalog
  primary_color         text not null default '#0F5C5E' check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  accent_color          text not null default '#C99A2E' check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  phone                 text,
  whatsapp              text,
  address               text,
  map_url               text,
  working_hours         jsonb not null default '[]'::jsonb,  -- [{day:'السبت', open:'09:00', close:'21:00', closed:false}]
  pickup_enabled        boolean not null default true,
  delivery_enabled      boolean not null default true,
  cod_enabled           boolean not null default true,
  upload_max_mb         int not null default 25 check (upload_max_mb between 1 and 200),
  upload_max_files      int not null default 10 check (upload_max_files between 1 and 50),
  abandoned_upload_hours int not null default 48 check (abandoned_upload_hours between 1 and 720),
  file_retention_days   int not null default 30 check (file_retention_days between 1 and 3650),
  customer_cancellable_statuses public.order_status[] not null
                          default array['pending_review', 'awaiting_customer_approval']::public.order_status[],
  terms_version         text not null default '2026-11-01',
  terms_text            text not null default '',
  privacy_text          text not null default '',
  updated_at            timestamptz not null default now()
);
create trigger store_settings_touch before update on public.store_settings
  for each row execute function private.touch_updated_at();
insert into public.store_settings (id) values (true) on conflict do nothing;

-- ---------------------------------------------------------------------
-- سجل النشاط
-- ---------------------------------------------------------------------
create table public.activity_logs (
  id         bigint generated always as identity primary key,
  actor_id   uuid references auth.users (id) on delete set null,
  action     text not null,
  entity     text not null,
  entity_id  text,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_logs_created_idx on public.activity_logs (created_at desc);
create index activity_logs_entity_idx on public.activity_logs (entity, entity_id);

create or replace function private.log(p_action text, p_entity text, p_entity_id text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.activity_logs (actor_id, action, entity, entity_id, details)
  values ((select auth.uid()), p_action, p_entity, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;

-- مشغّل عام لتسجيل تعديلات الإدارة على الجداول المهمة
create or replace function private.audit_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_id text;
  v_diff jsonb := '{}'::jsonb;
  k text;
begin
  if (select auth.uid()) is null then
    return coalesce(new, old);  -- عمليات الخادم/البذور لا تُسجّل
  end if;
  if tg_op = 'DELETE' then
    v_id := (to_jsonb(old) ->> coalesce(tg_argv[0], 'id'));
    v_diff := jsonb_build_object('old', to_jsonb(old));
  elsif tg_op = 'INSERT' then
    v_id := (to_jsonb(new) ->> coalesce(tg_argv[0], 'id'));
    v_diff := jsonb_build_object('new', to_jsonb(new));
  else
    v_id := (to_jsonb(new) ->> coalesce(tg_argv[0], 'id'));
    for k in select jsonb_object_keys(to_jsonb(new)) loop
      if k not in ('updated_at') and (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
        v_diff := v_diff || jsonb_build_object(k, jsonb_build_object('from', to_jsonb(old) -> k, 'to', to_jsonb(new) -> k));
      end if;
    end loop;
    if v_diff = '{}'::jsonb then
      return new;
    end if;
  end if;
  perform private.log(lower(tg_op), tg_table_name, v_id, v_diff);
  return coalesce(new, old);
end $$;

create trigger audit_store_settings after update on public.store_settings
  for each row execute function private.audit_row('id');
create trigger audit_user_roles after insert or update or delete on public.user_roles
  for each row execute function private.audit_row('user_id');
create trigger audit_staff_permissions after insert or delete on public.staff_permissions
  for each row execute function private.audit_row('user_id');

-- ---------------------------------------------------------------------
-- إكمال الملف الشخصي — upsert مضبوط على معرف المستخدم، لا يمسح بيانات سابقة
-- ---------------------------------------------------------------------
create or replace function public.complete_profile(p_full_name text, p_terms_version text)
returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text := nullif(btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g')), '');
  v_current_terms text;
  v_phone text;
  v_row public.profiles;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'INVALID_NAME' using errcode = '22023';
  end if;
  select terms_version into v_current_terms from public.store_settings where id;
  if p_terms_version is distinct from v_current_terms then
    raise exception 'TERMS_VERSION_MISMATCH' using errcode = '22023';
  end if;
  select private.normalize_auth_phone(u.phone) into v_phone from auth.users u where u.id = v_uid;

  insert into public.profiles as p (id, full_name, phone, terms_version, terms_accepted_at)
  values (v_uid, v_name, v_phone, p_terms_version, now())
  on conflict (id) do update
    set full_name = excluded.full_name,
        phone = coalesce(excluded.phone, p.phone),
        terms_version = excluded.terms_version,
        terms_accepted_at = case when p.terms_version is distinct from excluded.terms_version
                                 then now() else p.terms_accepted_at end
  returning * into v_row;
  return v_row;
end $$;

-- ---------------------------------------------------------------------
-- إنشاء أول مدير — تُشغَّل يدويًا من SQL Editor فقط، وتعمل مرة واحدة
-- ---------------------------------------------------------------------
create or replace function private.bootstrap_first_admin(p_email text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
begin
  if exists (select 1 from public.user_roles where role = 'admin') then
    raise exception 'يوجد مدير بالفعل. استخدم لوحة الإدارة لإضافة الموظفين.';
  end if;
  select id into v_user from auth.users where lower(email) = lower(btrim(p_email));
  if v_user is null then
    raise exception 'لم يُعثر على مستخدم بهذا البريد. أنشئه أولًا من Authentication > Users.';
  end if;
  insert into public.user_roles (user_id, role, email, display_name)
  values (v_user, 'admin', lower(btrim(p_email)), 'المدير');
  return 'تم تعيين ' || p_email || ' مديرًا.';
end $$;
revoke all on function private.bootstrap_first_admin(text) from public, anon, authenticated;
