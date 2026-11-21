-- =====================================================================
-- طرق دخول الزبائن: SMS و/أو البريد الإلكتروني، تُشغَّل وتُوقف من لوحة الإدارة
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) مفاتيح التشغيل في إعدادات المكتب (واحدة على الأقل مفعلة دائمًا)
-- ---------------------------------------------------------------------
alter table public.store_settings
  add column if not exists phone_login_enabled boolean not null default true,
  add column if not exists email_login_enabled boolean not null default false;

alter table public.store_settings drop constraint if exists store_settings_login_method_check;
alter table public.store_settings
  add constraint store_settings_login_method_check check (phone_login_enabled or email_login_enabled);

-- ---------------------------------------------------------------------
-- 2) الملف الشخصي: البريد للعرض، ومصدر رقم الهاتف
--    phone يبقى «أفضل رقم للتواصل» حتى تعمل الطلبات والبحث والتصدير كما هي:
--    موثّق برسالة SMS لحسابات الهاتف، أو رقم تواصل يكتبه صاحب حساب البريد.
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists email text,
  add column if not exists phone_verified boolean not null default false;

create index if not exists profiles_email_idx on public.profiles (lower(email));

update public.profiles p
   set email = lower(u.email),
       phone_verified = (u.phone is not null and btrim(u.phone) <> '')
  from auth.users u
 where u.id = p.id;

-- ---------------------------------------------------------------------
-- 3) إنشاء الحساب: يرفض التسجيل الذاتي بطريقة متوقفة.
--    الحسابات التي ينشئها الخادم (الموظفون عبر admin-staff بتأكيد البريد،
--    أو من لوحة Supabase مع Auto Confirm) لا تتأثر.
--    إيقاف طريقة يمنع الحسابات الجديدة بها ويخفيها من التطبيق؛ الحسابات القائمة لا تُحذف.
-- ---------------------------------------------------------------------
create or replace function private.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := private.normalize_auth_phone(new.phone);
  v_email text := nullif(lower(btrim(coalesce(new.email, ''))), '');
  v_server_created boolean :=
    coalesce(new.raw_app_meta_data ->> 'retaj_staff', '') = 'true'
    or (v_phone is null and new.email_confirmed_at is not null)
    or (v_phone is not null and new.phone_confirmed_at is not null);
  v_phone_on boolean;
  v_email_on boolean;
begin
  select coalesce(s.phone_login_enabled, true), coalesce(s.email_login_enabled, false)
    into v_phone_on, v_email_on
    from public.store_settings s where s.id;
  v_phone_on := coalesce(v_phone_on, true);
  v_email_on := coalesce(v_email_on, false);

  if not v_server_created then
    if v_phone is not null and not v_phone_on then
      raise exception 'LOGIN_METHOD_DISABLED' using errcode = '42501', hint = 'phone';
    end if;
    if v_phone is null and v_email is not null and not v_email_on then
      raise exception 'LOGIN_METHOD_DISABLED' using errcode = '42501', hint = 'email';
    end if;
  end if;

  insert into public.profiles (id, phone, phone_verified, email)
  values (new.id, v_phone, v_phone is not null, v_email)
  on conflict (id) do nothing;
  return new;
end $$;

-- تغيّر الهاتف الموثّق أو البريد في auth.users ينعكس على الملف الشخصي
-- (المشغّل الحالي للهاتف يبقى كما هو؛ نضيف مشغّلًا مستقلًا للبريد بدل حذف مشغّل على جدول auth)
create or replace function private.handle_auth_user_phone_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.phone is distinct from old.phone and new.phone is not null and btrim(new.phone) <> '' then
    update public.profiles
       set phone = private.normalize_auth_phone(new.phone),
           phone_verified = true
     where id = new.id;
  end if;
  return new;
end $$;

create or replace function private.handle_auth_user_email_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = nullif(lower(btrim(coalesce(new.email, ''))), '') where id = new.id;
  end if;
  return new;
end $$;

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'on_auth_user_email_changed' and tgrelid = 'auth.users'::regclass) then
    create trigger on_auth_user_email_changed
      after update of email on auth.users
      for each row execute function private.handle_auth_user_email_change();
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 4) إكمال الملف: رقم تواصل مطلوب لحسابات البريد (لا يُطلب لحسابات الهاتف)
-- ---------------------------------------------------------------------
drop function if exists public.complete_profile(text, text);

create or replace function public.complete_profile(p_full_name text, p_terms_version text, p_contact_phone text default null)
returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text := nullif(btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g')), '');
  v_contact text := nullif(btrim(coalesce(p_contact_phone, '')), '');
  v_current_terms text;
  v_auth_phone text;
  v_email text;
  v_existing text;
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
  select private.normalize_auth_phone(u.phone), nullif(lower(btrim(coalesce(u.email, ''))), '')
    into v_auth_phone, v_email
    from auth.users u where u.id = v_uid;
  select p.phone into v_existing from public.profiles p where p.id = v_uid;

  if v_auth_phone is null then
    -- حساب بريد: رقم التواصل مطلوب أول مرة، ويمكن تحديثه لاحقًا
    if v_contact is not null and v_contact !~ '^\+[1-9][0-9]{6,14}$' then
      raise exception 'INVALID_PHONE' using errcode = '22023';
    end if;
    if v_contact is null and v_existing is null then
      raise exception 'CONTACT_PHONE_REQUIRED' using errcode = '22023';
    end if;
  end if;

  insert into public.profiles as p (id, full_name, phone, phone_verified, email, terms_version, terms_accepted_at)
  values (v_uid, v_name, coalesce(v_auth_phone, v_contact), v_auth_phone is not null, v_email, p_terms_version, now())
  on conflict (id) do update
    set full_name = excluded.full_name,
        phone = case when v_auth_phone is not null then v_auth_phone else coalesce(v_contact, p.phone) end,
        phone_verified = v_auth_phone is not null,
        email = coalesce(excluded.email, p.email),
        terms_version = excluded.terms_version,
        terms_accepted_at = case when p.terms_version is distinct from excluded.terms_version
                                 then now() else p.terms_accepted_at end
  returning * into v_row;
  return v_row;
end $$;

revoke all on function public.complete_profile(text, text, text) from public, anon;
grant execute on function public.complete_profile(text, text, text) to authenticated;

-- رقم التواصل لحساب البريد (حسابات الهاتف تغيّر رقمها بتحقق SMS فقط)
create or replace function public.update_contact_phone(p_phone text)
returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_auth_phone text;
  v_row public.profiles;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  select private.normalize_auth_phone(u.phone) into v_auth_phone from auth.users u where u.id = v_uid;
  if v_auth_phone is not null then
    raise exception 'PHONE_IS_VERIFIED' using errcode = '42501';
  end if;
  if v_phone is null or v_phone !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'INVALID_PHONE' using errcode = '22023';
  end if;
  update public.profiles set phone = v_phone, phone_verified = false where id = v_uid returning * into v_row;
  return v_row;
end $$;

revoke all on function public.update_contact_phone(text) from public, anon;
grant execute on function public.update_contact_phone(text) to authenticated;

-- من يملك صلاحية «الإعدادات» يشغّل ويوقف طرق الدخول (نفس سياسة التحديث الحالية)
grant update (phone_login_enabled, email_login_enabled) on public.store_settings to authenticated;

-- ---------------------------------------------------------------------
-- 5) قائمة العملاء في اللوحة: البريد وحالة توثيق الهاتف، والبحث بالبريد
-- ---------------------------------------------------------------------
drop function if exists public.list_customers(text, int, int);
create function public.list_customers(p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (id uuid, full_name text, phone text, phone_verified boolean, email text, created_at timestamptz,
               orders_count bigint, completed_total_iqd bigint, last_order_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := private.clean_text(private.ascii_digits(p_search), 80);
begin
  perform private.require_perm('customers');
  return query
    select p.id, p.full_name, p.phone, p.phone_verified, p.email, p.created_at,
           count(o.id), coalesce(sum(o.total_iqd) filter (where o.status = 'completed'), 0)::bigint,
           max(o.created_at)
      from public.profiles p
      left join public.orders o on o.user_id = p.id
     where not exists (select 1 from public.user_roles r where r.user_id = p.id)
       and (v_q is null or p.full_name ilike '%' || v_q || '%' or p.phone like '%' || v_q || '%'
            or p.email ilike '%' || v_q || '%')
     group by p.id
     order by max(o.created_at) desc nulls last, p.created_at desc
     limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end $$;
revoke all on function public.list_customers(text, int, int) from public, anon;
grant execute on function public.list_customers(text, int, int) to authenticated;
