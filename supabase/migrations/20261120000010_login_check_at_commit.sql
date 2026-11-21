-- =====================================================================
-- فحص طريقة الدخول عند نهاية المعاملة بدل لحظة إدخال الصف
--
-- Supabase Auth يُدخل صف المستخدم أولًا، ثم يؤكد البريد ويضيف app_metadata
-- بتحديث لاحق داخل نفس المعاملة (إنشاء الموظفين من admin-staff، والتسجيل
-- بكلمة مرور عند إيقاف تأكيد البريد). الفحص لحظة الإدخال كان يمنع إنشاء
-- الموظفين حين يكون الدخول بالبريد متوقفًا. الآن نفحص الحالة النهائية للصف.
-- الاستثناء الوحيد: علامة retaj_staff في app_metadata، ولا يستطيع العميل وضعها.
-- =====================================================================

-- إنشاء الملف الشخصي فقط؛ الفحص انتقل إلى المشغّل المؤجل أدناه
create or replace function private.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := private.normalize_auth_phone(new.phone);
  v_email text := nullif(lower(btrim(coalesce(new.email, ''))), '');
begin
  insert into public.profiles (id, phone, phone_verified, email)
  values (new.id, v_phone, v_phone is not null, v_email)
  on conflict (id) do nothing;
  return new;
end $$;

create or replace function private.enforce_login_method()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_app jsonb;
  v_phone text;
  v_email text;
  v_phone_on boolean;
  v_email_on boolean;
begin
  -- نقرأ الصف بحالته الحالية (بعد تحديثات Supabase Auth داخل المعاملة)
  select u.raw_app_meta_data, private.normalize_auth_phone(u.phone), nullif(btrim(coalesce(u.email, '')), '')
    into v_app, v_phone, v_email
    from auth.users u where u.id = new.id;
  if not found then
    return null; -- حُذف داخل نفس المعاملة
  end if;
  if coalesce(v_app ->> 'retaj_staff', '') = 'true' then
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

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'enforce_login_method_on_signup' and tgrelid = 'auth.users'::regclass) then
    create constraint trigger enforce_login_method_on_signup
      after insert on auth.users
      deferrable initially deferred
      for each row execute function private.enforce_login_method();
  end if;
end $$;
