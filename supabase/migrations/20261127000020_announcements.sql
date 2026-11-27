-- =====================================================================
-- مكتب ريتاج — 20: إعلانات من لوحة التحكم إلى كل زبائن التطبيق
-- الإعلان يصل كإشعار في مركز الإشعارات (بصورته إن وجدت) وكإشعار فوري للأجهزة المسجّلة.
-- الإرسال الفوري لا يمر بمشغّل كل صف: نداء واحد لـ send-push يرسل لكل الأجهزة على دفعات.
-- =====================================================================

-- نوع إشعار جديد
do $$
declare
  v_name text;
begin
  select conname into v_name
  from pg_constraint
  where conrelid = 'public.notifications'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%order_received%';
  if v_name is not null then
    execute format('alter table public.notifications drop constraint %I', v_name);
  end if;
end $$;
alter table public.notifications add constraint notifications_type_check
  check (type in ('order_received', 'order_status', 'quote', 'message', 'system', 'announcement'));

create index if not exists notifications_announcement_idx
  on public.notifications ((data ->> 'announcement_id')) where type = 'announcement';

-- الإعلانات المرسلة (سجل للوحة)
create table public.announcements (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(btrim(title)) between 2 and 80),
  body        text not null check (char_length(btrim(body)) between 2 and 500),
  image_path  text check (image_path is null or image_path ~ '^announcements/[A-Za-z0-9._-]{1,120}$'),
  link_type   text not null default 'none' check (link_type in ('none', 'category', 'product', 'print', 'url')),
  link_value  text check (link_value is null or char_length(link_value) <= 300),
  recipients  int not null default 0,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table public.announcements enable row level security;
create policy announcements_staff_read on public.announcements for select to authenticated
  using (private.has_perm('content'));
revoke insert, update, delete on public.announcements from anon, authenticated;

-- الإعلانات لا تُرسل صفًا صفًا؛ admin_send_announcement يطلب إرسالًا واحدًا على دفعات
create or replace function private.dispatch_push()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  if new.push_status <> 'pending' or new.type = 'announcement' then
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

-- الجمهور: كل حسابات التطبيق ما عدا الموظفين وحسابات الجهات الشريكة
create or replace function private.announcement_audience()
returns table (user_id uuid, prefs jsonb) language sql stable security definer set search_path = '' as $$
  select p.id, p.notification_prefs
  from public.profiles p
  where not exists (select 1 from public.user_roles r where r.user_id = p.id)
    and not exists (select 1 from public.partner_accounts a where a.user_id = p.id);
$$;
revoke all on function private.announcement_audience() from public, anon, authenticated;

-- عدد من سيصلهم الإعلان (لرسالة التأكيد في اللوحة)
create or replace function public.admin_announcement_audience()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm('content');
  return (
    select jsonb_build_object(
      'customers', count(*),
      'push_enabled', count(*) filter (where coalesce((a.prefs ->> 'announcements')::boolean, true)
                                         and exists (select 1 from public.push_tokens t where t.user_id = a.user_id and t.is_valid)))
    from private.announcement_audience() a);
end $$;
revoke all on function public.admin_announcement_audience() from public, anon;
grant execute on function public.admin_announcement_audience() to authenticated;

-- إرسال إعلان: يُنشئ إشعارًا لكل زبون ثم يطلب الإرسال الفوري مرة واحدة
create or replace function public.admin_send_announcement(
  p_title text, p_body text, p_image_path text default null,
  p_link_type text default 'none', p_link_value text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_image text := nullif(btrim(coalesce(p_image_path, '')), '');
  v_link_type text := coalesce(nullif(btrim(coalesce(p_link_type, '')), ''), 'none');
  v_link_value text := nullif(btrim(coalesce(p_link_value, '')), '');
  v_id uuid;
  v_count int;
  v_data jsonb;
  v_url text;
  v_secret text;
begin
  perform private.require_perm('content');
  if char_length(v_title) not between 2 and 80 or char_length(v_body) not between 2 and 500 then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  if v_image is not null and v_image !~ '^announcements/[A-Za-z0-9._-]{1,120}$' then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  if v_link_type not in ('none', 'category', 'product', 'print', 'url') then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  if v_link_type in ('none', 'print') then
    v_link_value := null;
  elsif v_link_value is null
        or (v_link_type = 'url' and v_link_value !~ '^https://[^\s]+$')
        or (v_link_type = 'product' and v_link_value !~ '^[0-9a-f-]{36}$') then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  -- ضغطة مزدوجة أو إعادة إرسال بالخطأ: نفس النص خلال 10 دقائق يُرفض
  if exists (select 1 from public.announcements
             where title = v_title and body = v_body and created_at > now() - interval '10 minutes') then
    raise exception 'DUPLICATE_ANNOUNCEMENT' using errcode = '23505';
  end if;

  insert into public.announcements (title, body, image_path, link_type, link_value, created_by)
  values (v_title, v_body, v_image, v_link_type, v_link_value, (select auth.uid()))
  returning id into v_id;

  v_data := jsonb_strip_nulls(jsonb_build_object(
    'screen', 'notifications', 'announcement_id', v_id, 'image_path', v_image,
    'link_type', nullif(v_link_type, 'none'), 'link_value', v_link_value));

  insert into public.notifications (user_id, type, title, body, data, dedupe_key, push_status)
  select a.user_id, 'announcement', v_title, v_body, v_data,
         'announcement:' || v_id || ':' || a.user_id,
         case when coalesce((a.prefs ->> 'announcements')::boolean, true) then 'pending' else 'skipped' end
  from private.announcement_audience() a
  on conflict (dedupe_key) do nothing;
  get diagnostics v_count = row_count;

  update public.announcements set recipients = v_count where id = v_id;
  perform private.log('announcement.send', 'announcements', v_id::text,
    jsonb_build_object('title', v_title, 'recipients', v_count, 'image', v_image is not null, 'link_type', v_link_type));

  -- طلب واحد للإرسال الفوري؛ إن تعذّر تلتقطه الجدولة الدورية
  begin
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_webhook_secret';
    if v_url is not null and v_secret is not null and v_count > 0 then
      perform net.http_post(
        url := v_url || '/functions/v1/send-push',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
        body := jsonb_build_object('announcement_id', v_id),
        timeout_milliseconds := 30000);
    end if;
  exception when others then
    null;
  end;

  return jsonb_build_object('id', v_id, 'recipients', v_count);
end $$;
revoke all on function public.admin_send_announcement(text, text, text, text, text) from public, anon;
grant execute on function public.admin_send_announcement(text, text, text, text, text) to authenticated;

-- سجل الإعلانات مع إحصاءات الوصول والقراءة
create or replace function public.admin_announcements(p_limit int default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm('content');
  return coalesce((
    select jsonb_agg(row_to_json(x) order by x.created_at desc)
    from (
      select a.id, a.title, a.body, a.image_path, a.link_type, a.link_value, a.recipients, a.created_at,
             (select coalesce(r.display_name, r.email) from public.user_roles r where r.user_id = a.created_by) as sent_by,
             (select count(*) from public.notifications n
               where n.type = 'announcement' and n.data ->> 'announcement_id' = a.id::text and n.read_at is not null) as read_count,
             (select count(*) from public.notifications n
               where n.type = 'announcement' and n.data ->> 'announcement_id' = a.id::text and n.push_status = 'sent') as push_sent
      from public.announcements a
      order by a.created_at desc
      limit least(greatest(coalesce(p_limit, 30), 1), 100)
    ) x), '[]'::jsonb);
end $$;
revoke all on function public.admin_announcements(int) from public, anon;
grant execute on function public.admin_announcements(int) to authenticated;
