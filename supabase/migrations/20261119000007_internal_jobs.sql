-- =====================================================================
-- مكتب ريتاج — 07: ربط الإشعارات والصيانة بوظائف الخادم دون أسرار يدوية
-- السر الداخلي يُولَّد داخل Vault ولا يمر بأي شخص؛ الوظائف تتحقق منه عبر دالة لمفتاح الخدمة فقط.
-- =====================================================================

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
end $$;

-- تتحقق وظائف الخادم من الترويسة السرية (send-push / cleanup-files)
create or replace function public.verify_internal_secret(p_name text, p_value text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_value is not null and exists (
    select 1 from vault.decrypted_secrets s where s.name = p_name and s.decrypted_secret = p_value);
$$;
revoke all on function public.verify_internal_secret(text, text) from public, anon, authenticated;
grant execute on function public.verify_internal_secret(text, text) to service_role;

-- كل إشعار جديد يُرسل للجهاز فورًا عبر send-push (بديل Database Webhook اليدوي)
create or replace function private.dispatch_push()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  if new.push_status <> 'pending' then
    return new;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_webhook_secret';
  if v_url is null or v_secret is null then
    return new; -- لم تُضبط بعد: الجدولة الدورية تلتقطه لاحقًا
  end if;
  perform net.http_post(
    url := v_url || '/functions/v1/send-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
    body := jsonb_build_object('type', 'INSERT', 'table', 'notifications', 'record', jsonb_build_object('id', new.id)));
  return new;
exception when others then
  return new; -- فشل الإرسال لا يُفشل الطلب أو تغيير الحالة؛ إعادة المحاولة دورية
end $$;

create trigger notifications_dispatch_push after insert on public.notifications
  for each row execute function private.dispatch_push();
