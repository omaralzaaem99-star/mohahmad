-- جدولة المهام الدورية بـ pg_cron + pg_net (بديل عن واجهة Integrations > Cron في لوحة Supabase).
-- قبل التشغيل: طبّق كل الـ migrations (07 تفعّل pg_net)، ثم شغّل setup_internal_secrets.sql مرة واحدة.
-- لا تحتاج أي سر في متغيرات الوظائف: send-push وcleanup-files تتحقق من الترويسة مقابل Vault.

create extension if not exists pg_cron;

-- تنظيف الملفات وإنهاء العروض المنتهية — كل ساعة
select cron.schedule('retaj-cleanup-files', '7 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/cleanup-files',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb);
$$);

-- إعادة محاولة الإشعارات الفاشلة وفحص إيصالات Expo — كل 10 دقائق
select cron.schedule('retaj-push-drain', '*/10 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/send-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-webhook-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'push_webhook_secret')),
    body := '{"drain": true}'::jsonb);
$$);

-- للتحقق:  select * from cron.job;   للإيقاف:  select cron.unschedule('retaj-push-drain');
