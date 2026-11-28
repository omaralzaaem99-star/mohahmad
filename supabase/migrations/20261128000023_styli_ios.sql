-- «ستايلي»: إعداد منفصل لآيفون
-- Apple تفرض الشراء داخل التطبيق لأي ميزة رقمية تنفتح مقابل دفع، فآيفون ما يقبل «مشتركو Pro» (يُدفع بـ SwiftPay).
-- access      = أندرويد والموقع: off / testers / pro / all
-- access_ios  = آيفون:          off / testers / all
-- التطبيق على آيفون يرسل الترويسة x-retaj-platform: ios مع كل طلب؛ غيابها = أندرويد أو الموقع.

alter table public.styli_settings add column access_ios text not null default 'all'
  constraint styli_settings_access_ios_check check (access_ios in ('off', 'testers', 'all'));
update public.styli_settings set access_ios = case when access = 'pro' then 'all' else access end where id;

-- آخر جهاز فتح منه الطالب ستايلي (لتنسيقة الصباح، لأن الجدولة ما عندها ترويسة طلب)
alter table public.styli_profiles add column platform text not null default 'other'
  constraint styli_profiles_platform_check check (platform in ('ios', 'other'));

create or replace function private.styli_client_platform()
returns text language sql stable set search_path = '' as $$
  select case when lower(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-retaj-platform', '')) = 'ios'
              then 'ios' else 'other' end;
$$;
revoke all on function private.styli_client_platform() from public, anon, authenticated;

create or replace function private.styli_access_on(p_user uuid, p_platform text)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p_user is null then 'AUTH_REQUIRED'
    when m.mode = 'off' then 'OFF'
    when m.mode = 'all' then 'OK'
    when exists (select 1 from public.styli_testers t where t.user_id = p_user) then 'OK'
    when m.mode = 'pro' and (private.active_pro(p_user)).user_id is not null then 'OK'
    when m.mode = 'pro' then 'NOT_PRO'
    else 'NOT_TESTER' end
  from (select case when p_platform = 'ios' then s.access_ios else s.access end as mode
          from public.styli_settings s where s.id) m;
$$;
revoke all on function private.styli_access_on(uuid, text) from public, anon, authenticated;

-- كل دوال التطبيق تستدعي هذه، فتتبع جهاز الطلب الحالي تلقائيًا
create or replace function private.styli_access(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select private.styli_access_on(p_user, private.styli_client_platform());
$$;
revoke all on function private.styli_access(uuid) from public, anon, authenticated;

create or replace function public.styli_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  s public.styli_settings;
  v_used int;
begin
  select * into s from public.styli_settings where id;
  if v_uid is null then
    return jsonb_build_object('access', 'AUTH_REQUIRED', 'min_items', s.min_items, 'platform', private.styli_client_platform());
  end if;
  select count(*) into v_used from public.styli_ai_log
   where user_id = v_uid and kind = 'outfit' and ok
     and created_at >= ((private.styli_today())::timestamp at time zone 'Asia/Baghdad');
  return jsonb_build_object(
    'access', private.styli_access(v_uid),
    'platform', private.styli_client_platform(),
    'min_items', s.min_items, 'min_tops', s.min_tops, 'min_bottoms', s.min_bottoms, 'min_shoes', s.min_shoes,
    'max_items', s.max_items, 'daily_uploads', s.daily_uploads,
    'daily_outfits', s.daily_outfits, 'outfits_left', greatest(s.daily_outfits - v_used, 0),
    'notify_time', to_char(s.notify_time, 'HH24:MI'), 'notify_enabled', s.notify_enabled,
    'counts', private.styli_counts(v_uid),
    'ready', private.styli_ready(v_uid),
    'profile', (select to_jsonb(p) - 'user_id' - 'platform' from public.styli_profiles p where p.user_id = v_uid),
    'today', (select to_jsonb(o) from public.styli_outfits o where o.user_id = v_uid and o.kind = 'daily' and o.day = private.styli_today()));
end $$;
revoke all on function public.styli_status() from public;
grant execute on function public.styli_status() to anon, authenticated;

create or replace function public.styli_save_profile(
  p_gender text, p_modesty text default 'standard', p_city text default 'baghdad',
  p_favorite_colors text[] default '{}', p_style_note text default null, p_notify boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if private.styli_access(v_uid) <> 'OK' then
    raise exception 'STYLI_CLOSED' using errcode = '42501';
  end if;
  insert into public.styli_profiles (user_id, gender, modesty, city, favorite_colors, style_note, notify, last_opened_at, platform)
  values (v_uid, p_gender, coalesce(p_modesty, 'standard'), coalesce(p_city, 'baghdad'),
          coalesce(p_favorite_colors, '{}'), nullif(btrim(coalesce(p_style_note, '')), ''), coalesce(p_notify, true), now(),
          private.styli_client_platform())
  on conflict (user_id) do update set
    gender = excluded.gender, modesty = excluded.modesty, city = excluded.city,
    favorite_colors = excluded.favorite_colors, style_note = excluded.style_note,
    notify = excluded.notify, last_opened_at = now(), platform = excluded.platform, updated_at = now();
end $$;
revoke all on function public.styli_save_profile(text, text, text, text[], text, boolean) from public, anon;
grant execute on function public.styli_save_profile(text, text, text, text[], text, boolean) to authenticated;

create or replace function public.styli_touch()
returns void language sql security definer set search_path = '' as $$
  update public.styli_profiles set last_opened_at = now(), platform = private.styli_client_platform()
   where user_id = (select auth.uid());
$$;
revoke all on function public.styli_touch() from public, anon;
grant execute on function public.styli_touch() to authenticated;

-- تنسيقة الصباح تتبع آخر جهاز فتح منه الطالب القسم
create or replace function public.styli_daily_candidates(p_limit int default 100)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.user_id
  from public.styli_profiles p, public.styli_settings s
  where s.id and s.notify_enabled and p.notify
    and p.last_opened_at > now() - make_interval(days => s.active_days)
    and private.styli_access_on(p.user_id, p.platform) = 'OK'
    and not exists (select 1 from public.styli_outfits o where o.user_id = p.user_id and o.kind = 'daily' and o.day = private.styli_today())
    and (select count(*) from public.styli_ai_log l
          where l.user_id = p.user_id and l.kind = 'daily' and not l.ok
            and l.created_at >= ((private.styli_today())::timestamp at time zone 'Asia/Baghdad')) < 2
    and private.styli_ready(p.user_id)
  order by p.last_opened_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
$$;
revoke all on function public.styli_daily_candidates(int) from public, anon, authenticated;
grant execute on function public.styli_daily_candidates(int) to service_role;

create or replace function private.styli_tick()
returns void language plpgsql security definer set search_path = '' as $$
declare
  s public.styli_settings;
  v_url text;
  v_secret text;
begin
  select * into s from public.styli_settings where id;
  if (s.access = 'off' and s.access_ios = 'off') or not s.notify_enabled
     or (now() at time zone 'Asia/Baghdad')::time < s.notify_time
     or (now() at time zone 'Asia/Baghdad')::time > s.notify_time + interval '4 hours' then
    return;
  end if;
  if not exists (select 1 from public.styli_daily_candidates(1)) then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := v_url || '/functions/v1/styli',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{"action":"daily"}'::jsonb,
    timeout_milliseconds := 300000);
exception when others then
  return;
end $$;
revoke all on function private.styli_tick() from public, anon, authenticated;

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
    updated_by      = (select auth.uid()),
    updated_at      = now()
  where id;
  perform private.log('styli.settings', 'styli_settings', null, p);
end $$;
revoke all on function public.admin_save_styli_settings(jsonb) from public, anon;
grant execute on function public.admin_save_styli_settings(jsonb) to authenticated;
