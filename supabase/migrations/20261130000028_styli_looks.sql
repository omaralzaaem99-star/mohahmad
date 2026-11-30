-- ستايلي: صورة التنسيقة بشخصية مجسمة (تتولد من صور قطع الطالب نفسه، وليست صورته)
-- • كل تنسيقة جديدة تدخل الطابور (look_status = pending) إذا الميزة شغّالة وضمن الحد اليومي لكل طالب وللكل.
-- • private.styli_look_tick كل دقيقة: يرسل 4 تنسيقات بالدفعة لوظيفة styli (action: look)، وكل وحدة بطلب مستقل.
-- • الوظيفة تولّد الصورة وتحفظها بمجلد الطالب الخاص: {user_id}/look-{outfit_id}.jpg (تنحذف مع حذف الحساب).
-- • 3 محاولات بفاصل 5 دقائق؛ بعدها أو بعد يوم تصير failed والتطبيق يعرض صور القطع بدالها.

alter table public.styli_settings
  add column look_enabled   boolean not null default true,
  add column look_model     text not null default 'gpt-image-1-mini' check (look_model ~ '^[A-Za-z0-9._:-]{2,60}$'),
  add column look_quality   text not null default 'medium' check (look_quality in ('low', 'medium', 'high')),
  add column look_per_user  int not null default 2 check (look_per_user between 0 and 20),
  add column look_daily_cap int not null default 300 check (look_daily_cap between 0 and 100000),
  add column look_price     numeric(8, 4) check (look_price is null or (look_price >= 0 and look_price <= 10));

alter table public.styli_outfits
  add column look_status text not null default 'none' check (look_status in ('none', 'pending', 'ready', 'failed')),
  add column look_path   text,
  add column look_tries  smallint not null default 0 check (look_tries between 0 and 10),
  add column look_at     timestamptz,
  add constraint styli_outfits_look_path check (look_path is null or look_path = user_id::text || '/look-' || id::text || '.jpg'),
  add constraint styli_outfits_look_ready check (look_status <> 'ready' or look_path is not null);
create index styli_outfits_look_pending_idx on public.styli_outfits (created_at) where look_status = 'pending';
create index styli_outfits_look_day_idx on public.styli_outfits (created_at) where look_status <> 'none';

alter table public.styli_ai_log drop constraint styli_ai_log_kind_check;
alter table public.styli_ai_log add constraint styli_ai_log_kind_check check (kind in ('tag', 'outfit', 'daily', 'ping', 'look'));

-- الطابور يتقرر بقاعدة البيانات وقت إنشاء التنسيقة (حتى ما يتجاوز أحد الحدود من أي مسار)
create or replace function private.styli_outfit_look_queue()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  s public.styli_settings;
  v_since timestamptz := (private.styli_today())::timestamp at time zone 'Asia/Baghdad';
begin
  new.look_status := 'none';
  new.look_path := null;
  new.look_tries := 0;
  new.look_at := null;
  select * into s from public.styli_settings where id;
  if not found or not s.look_enabled or s.look_per_user = 0 or s.look_daily_cap = 0 then
    return new;
  end if;
  if (select count(*) from public.styli_outfits o
       where o.user_id = new.user_id and o.look_status <> 'none' and o.created_at >= v_since) >= s.look_per_user then
    return new;
  end if;
  if (select count(*) from public.styli_outfits o
       where o.look_status <> 'none' and o.created_at >= v_since) >= s.look_daily_cap then
    return new;
  end if;
  new.look_status := 'pending';
  return new;
end $$;
revoke all on function private.styli_outfit_look_queue() from public, anon, authenticated;
create trigger styli_outfits_look_queue before insert on public.styli_outfits
  for each row execute function private.styli_outfit_look_queue();

create or replace function private.styli_look_tick()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
  r record;
  n int := 0;
begin
  -- خلصت المحاولات أو طال الانتظار
  update public.styli_outfits set look_status = 'failed'
   where look_status = 'pending'
     and (created_at < now() - interval '1 day' or (look_tries >= 3 and look_at < now() - interval '5 minutes'));
  if not exists (select 1 from public.styli_outfits
                  where look_status = 'pending' and look_tries < 3
                    and (look_at is null or look_at < now() - interval '5 minutes')) then
    return 0;
  end if;
  if not exists (select 1 from public.styli_settings where id and look_enabled) then
    return 0;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if v_url is null or v_secret is null then
    return 0;
  end if;
  for r in
    with picked as (
      select o.id from public.styli_outfits o
       where o.look_status = 'pending' and o.look_tries < 3
         and (o.look_at is null or o.look_at < now() - interval '5 minutes')
       order by o.created_at
       limit 4
       for update skip locked)
    update public.styli_outfits o set look_at = now(), look_tries = o.look_tries + 1
      from picked where o.id = picked.id
    returning o.id
  loop
    perform net.http_post(
      url := v_url || '/functions/v1/styli',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
      body := jsonb_build_object('action', 'look', 'outfit_id', r.id),
      timeout_milliseconds := 200000);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.styli_look_tick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('retaj-styli-looks', '* * * * *', 'select private.styli_look_tick()');
  end if;
end $$;

-- لوحة التحكم: إعدادات الصورة وإحصاءاتها
create or replace function public.admin_save_styli_settings(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('settings');
  if jsonb_typeof(p) <> 'object' then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  update public.styli_settings set
    access          = coalesce(p ->> 'access', access),
    access_ios      = coalesce(p ->> 'access_ios', access_ios),
    ai_model        = coalesce(nullif(btrim(p ->> 'ai_model'), ''), ai_model),
    min_items       = coalesce((p ->> 'min_items')::int, min_items),
    min_tops        = coalesce((p ->> 'min_tops')::int, min_tops),
    min_bottoms     = coalesce((p ->> 'min_bottoms')::int, min_bottoms),
    min_shoes       = coalesce((p ->> 'min_shoes')::int, min_shoes),
    max_items       = coalesce((p ->> 'max_items')::int, max_items),
    daily_uploads   = coalesce((p ->> 'daily_uploads')::int, daily_uploads),
    daily_outfits   = coalesce((p ->> 'daily_outfits')::int, daily_outfits),
    daily_budget    = coalesce((p ->> 'daily_budget')::int, daily_budget),
    notify_enabled  = coalesce((p ->> 'notify_enabled')::boolean, notify_enabled),
    notify_time     = coalesce((p ->> 'notify_time')::time, notify_time),
    active_days     = coalesce((p ->> 'active_days')::int, active_days),
    price_in_per_m  = case when p ? 'price_in_per_m' then (nullif(p ->> 'price_in_per_m', ''))::numeric else price_in_per_m end,
    price_out_per_m = case when p ? 'price_out_per_m' then (nullif(p ->> 'price_out_per_m', ''))::numeric else price_out_per_m end,
    look_enabled    = coalesce((p ->> 'look_enabled')::boolean, look_enabled),
    look_model      = coalesce(nullif(btrim(p ->> 'look_model'), ''), look_model),
    look_quality    = coalesce(p ->> 'look_quality', look_quality),
    look_per_user   = coalesce((p ->> 'look_per_user')::int, look_per_user),
    look_daily_cap  = coalesce((p ->> 'look_daily_cap')::int, look_daily_cap),
    look_price      = case when p ? 'look_price' then (nullif(p ->> 'look_price', ''))::numeric else look_price end,
    updated_by      = (select auth.uid()),
    updated_at      = now()
  where id;
  perform private.log('styli.settings', 'styli_settings', null, p);
end $$;

create or replace function public.admin_styli_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s public.styli_settings;
  v_since timestamptz := now() - interval '30 days';
begin
  perform private.require_perm('settings');
  select * into s from public.styli_settings where id;
  return jsonb_build_object(
    'settings', to_jsonb(s) - 'id',
    'users', (select count(*) from public.styli_profiles),
    'ready_users', (select count(*) from public.styli_profiles p where private.styli_ready(p.user_id)),
    'items', (select count(*) from public.styli_items where status <> 'rejected'),
    'rejected', (select count(*) from public.styli_items where status = 'rejected'),
    'outfits_today', (select count(*) from public.styli_outfits where day = private.styli_today()),
    'calls_today', (select count(*) from public.styli_ai_log
                     where created_at >= ((private.styli_today())::timestamp at time zone 'Asia/Baghdad')),
    'pro_active', (select count(*) from public.pro_subscriptions ps where ps.status = 'active' and ps.expires_at > now()),
    'looks_today', (select count(*) from public.styli_outfits
                     where look_status = 'ready' and created_at >= ((private.styli_today())::timestamp at time zone 'Asia/Baghdad')),
    'looks_failed_today', (select count(*) from public.styli_outfits
                     where look_status = 'failed' and created_at >= ((private.styli_today())::timestamp at time zone 'Asia/Baghdad')),
    'looks_pending', (select count(*) from public.styli_outfits where look_status = 'pending'),
    'usage', coalesce((select jsonb_agg(u order by u.kind) from (
        select kind, count(*) as calls, count(*) filter (where not ok) as failed,
               coalesce(sum(input_tokens), 0) as input_tokens, coalesce(sum(output_tokens), 0) as output_tokens
        from public.styli_ai_log where created_at >= v_since group by kind) u), '[]'::jsonb),
    'testers', coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', t.user_id, 'name', p.full_name, 'phone', p.phone, 'email', u.email, 'added_at', t.created_at) order by t.created_at)
      from public.styli_testers t
      left join public.profiles p on p.id = t.user_id
      left join auth.users u on u.id = t.user_id), '[]'::jsonb));
end $$;

-- الخصوصية والشروط: ذكر صورة التنسيقة المولّدة (تعديل الجمل نفسها فقط، والنسخة ما تتغير)
update public.store_settings set
  privacy_text = replace(replace(replace(privacy_text,
    '• «ستايلي»: ملف أسلوبك (الجنس، المدينة، الألوان المفضلة، ملاحظتك)، وصور قطع ملابسك، والتنسيقات المقترحة لك.',
    '• «ستايلي»: ملف أسلوبك (الجنس، المدينة، الألوان المفضلة، ملاحظتك)، وصور قطع ملابسك، والتنسيقات المقترحة لك وصورها المولّدة.'),
    '• OpenAI: تحليل صور قطع الملابس واقتراح التنسيقات في «ستايلي». نرسل صورة القطعة ومواصفات خزانتك فقط، بدون اسمك أو رقمك أو بريدك.',
    '• OpenAI: تحليل صور قطع الملابس واقتراح التنسيقات في «ستايلي»، وتوليد صورة توضيحية للتنسيقة على شخصية مجسمة (ليست صورتك). نرسل صور القطع ومواصفات خزانتك وملف أسلوبك فقط، بدون اسمك أو رقمك أو بريدك.'),
    '• صور «ستايلي» تبقى حتى تحذفها أنت أو تحذف حسابك. الصورة التي يظهر فيها شخص أو لا تحتوي ملابس تُحذف فورًا.',
    '• صور قطع «ستايلي» تبقى حتى تحذفها أنت أو تحذف حسابك، وصور التنسيقات المولّدة تنحذف مع حسابك. الصورة التي يظهر فيها شخص أو لا تحتوي ملابس تُحذف فورًا.'),
  terms_text = replace(terms_text,
    'الاقتراحات يولّدها الذكاء الاصطناعي وهي للاستئناس وقد تحتوي أخطاء.',
    'الاقتراحات وصور التنسيقات يولّدها الذكاء الاصطناعي، وهي للاستئناس وقد تختلف تفاصيلها عن قطعك أو تحتوي أخطاء.');
