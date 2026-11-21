-- يُشغَّل مرة واحدة لكل مشروع في SQL Editor. يولّد الأسرار الداخلية داخل Vault ولا يعرضها لأحد.
-- غيّر YOUR-PROJECT-REF فقط (عنوان المشروع ليس سرًا).
select vault.create_secret('https://YOUR-PROJECT-REF.supabase.co', 'project_url', 'Retaj: project base URL for internal function calls')
where not exists (select 1 from vault.secrets where name = 'project_url');
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'push_webhook_secret', 'Retaj: header secret for send-push')
where not exists (select 1 from vault.secrets where name = 'push_webhook_secret');
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cron_secret', 'Retaj: header secret for cleanup-files')
where not exists (select 1 from vault.secrets where name = 'cron_secret');

-- للتحقق (الأسماء فقط): select name from vault.secrets;
