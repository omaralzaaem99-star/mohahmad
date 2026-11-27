-- =====================================================================
-- مكتب ريتاج — 21: «ستايلي» — تنسيق الملابس بالذكاء الاصطناعي (المرحلة الأولى: الخادم)
-- الطالب يرفع صور قطع ملابسه، والذكاء الاصطناعي يصنّفها ويقترح «تنسيقة اليوم» من قطعه نفسها.
-- الصور في حاوية خاصة لا يراها إلا صاحبها؛ مفتاح الذكاء الاصطناعي في أسرار الوظائف فقط.
-- =====================================================================

-- الألوان والمواسم من قائمة ثابتة (نفس قائمة وظيفة الخادم والتطبيق)
create or replace function private.styli_colors_ok(p text[])
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p <@ array['black', 'white', 'gray', 'navy', 'blue', 'light_blue', 'red', 'maroon', 'pink', 'purple', 'green', 'olive', 'yellow', 'orange', 'beige', 'brown', 'khaki', 'cream', 'gold', 'silver', 'multicolor']::text[], true);
$$;
create or replace function private.styli_seasons_ok(p text[])
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p <@ array['summer', 'winter', 'spring', 'autumn']::text[], true);
$$;

-- ---------------------------------------------------------------------
-- الإعدادات (صف واحد) والمختبرون
-- ---------------------------------------------------------------------
create table public.styli_settings (
  id             boolean primary key default true check (id),
  access         text not null default 'testers' check (access in ('off', 'testers', 'all')),
  ai_model       text not null default 'gpt-5.4-mini' check (ai_model ~ '^[A-Za-z0-9._:-]{2,60}$'),
  min_items      int not null default 25 check (min_items between 5 and 200),
  min_tops       int not null default 8 check (min_tops between 0 and 100),
  min_bottoms    int not null default 6 check (min_bottoms between 0 and 100),
  min_shoes      int not null default 3 check (min_shoes between 0 and 100),
  max_items      int not null default 60 check (max_items between 10 and 300),
  daily_uploads  int not null default 40 check (daily_uploads between 1 and 300),
  daily_outfits  int not null default 3 check (daily_outfits between 0 and 20),
  daily_budget   int not null default 3000 check (daily_budget between 10 and 200000),  -- سقف كل نداءات الذكاء الاصطناعي باليوم (حماية التكلفة)
  notify_enabled boolean not null default true,
  notify_time    time not null default '07:00' check (notify_time between '05:00' and '20:00'),
  active_days    int not null default 7 check (active_days between 1 and 60),
  price_in_per_m  numeric(10, 4) check (price_in_per_m is null or price_in_per_m >= 0),
  price_out_per_m numeric(10, 4) check (price_out_per_m is null or price_out_per_m >= 0),
  updated_by     uuid references auth.users (id) on delete set null,
  updated_at     timestamptz not null default now(),
  constraint styli_settings_mins check (min_tops + min_bottoms + min_shoes <= min_items and min_items <= max_items)
);
insert into public.styli_settings default values;
alter table public.styli_settings enable row level security;
create policy styli_settings_staff_read on public.styli_settings for select to authenticated
  using (private.has_perm('settings'));
revoke insert, update, delete on public.styli_settings from anon, authenticated;

create table public.styli_testers (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  added_by   uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.styli_testers enable row level security;
revoke all on public.styli_testers from anon, authenticated;

-- ---------------------------------------------------------------------
-- ملف الأسلوب والخزانة والتنسيقات
-- ---------------------------------------------------------------------
create table public.styli_profiles (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  gender          text check (gender in ('male', 'female')),
  modesty         text not null default 'standard' check (modesty in ('standard', 'hijab', 'abaya')),
  city            text not null default 'baghdad' check (city in (
                    'baghdad', 'basra', 'mosul', 'erbil', 'kirkuk', 'najaf', 'karbala', 'sulaymaniyah', 'duhok',
                    'hillah', 'ramadi', 'nasiriyah', 'amarah', 'kut', 'diwaniyah', 'samawah', 'baqubah', 'tikrit')),
  favorite_colors text[] not null default '{}' check (cardinality(favorite_colors) <= 8 and private.styli_colors_ok(favorite_colors)),
  style_note      text check (style_note is null or char_length(style_note) <= 200),
  notify          boolean not null default true,
  last_opened_at  timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint styli_profiles_modesty check (modesty = 'standard' or gender = 'female')
);
alter table public.styli_profiles enable row level security;
create policy styli_profiles_own on public.styli_profiles for select to authenticated
  using (user_id = (select auth.uid()));
revoke insert, update, delete on public.styli_profiles from anon, authenticated;

create table public.styli_items (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  image_path    text not null unique,
  status        text not null default 'pending' check (status in ('pending', 'ready', 'rejected')),
  category      text check (category in ('top', 'bottom', 'dress', 'outerwear', 'shoes', 'accessory', 'headwear', 'abaya', 'other')),
  label         text check (label is null or char_length(label) <= 60),
  colors        text[] not null default '{}' check (cardinality(colors) <= 4 and private.styli_colors_ok(colors)),
  pattern       text check (pattern in ('solid', 'striped', 'checked', 'printed', 'floral', 'other')),
  seasons       text[] not null default '{}' check (private.styli_seasons_ok(seasons)),
  formality     text check (formality in ('casual', 'smart', 'formal', 'sport', 'uniform')),
  reject_reason text check (reject_reason in ('PERSON', 'NOT_CLOTHING', 'UNREADABLE')),
  user_edited   boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint styli_items_path check (image_path ~ ('^' || user_id::text || '/[A-Za-z0-9-]{36}\.(jpg|png|webp)$'))
);
create index styli_items_user_idx on public.styli_items (user_id, status);
alter table public.styli_items enable row level security;
create policy styli_items_own on public.styli_items for select to authenticated
  using (user_id = (select auth.uid()));
create policy styli_items_delete_own on public.styli_items for delete to authenticated
  using (user_id = (select auth.uid()));
revoke insert, update on public.styli_items from anon, authenticated;

create table public.styli_outfits (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  day         date not null default (now() at time zone 'Asia/Baghdad')::date,
  kind        text not null check (kind in ('daily', 'manual')),
  occasion    text not null check (occasion in ('study', 'outing', 'occasion', 'sport', 'home')),
  item_ids    uuid[] not null check (cardinality(item_ids) between 2 and 6),
  title       text not null check (char_length(title) <= 80),
  explanation text not null check (char_length(explanation) <= 400),
  color_tip   text check (color_tip is null or char_length(color_tip) <= 200),
  season      text not null,
  liked       boolean,
  worn        boolean not null default false,
  created_at  timestamptz not null default now()
);
create unique index styli_outfits_daily_once on public.styli_outfits (user_id, day) where kind = 'daily';
create index styli_outfits_user_idx on public.styli_outfits (user_id, created_at desc);
alter table public.styli_outfits enable row level security;
create policy styli_outfits_own on public.styli_outfits for select to authenticated
  using (user_id = (select auth.uid()));
revoke insert, update, delete on public.styli_outfits from anon, authenticated;

-- كل نداء للذكاء الاصطناعي (للحدود اليومية وتقرير التكلفة)
create table public.styli_ai_log (
  id            bigint generated always as identity primary key,
  user_id       uuid references auth.users (id) on delete set null,
  kind          text not null check (kind in ('tag', 'outfit', 'daily', 'ping')),
  model         text not null,
  ok            boolean not null,
  input_tokens  int not null default 0,
  output_tokens int not null default 0,
  error         text check (error is null or char_length(error) <= 200),
  created_at    timestamptz not null default now()
);
create index styli_ai_log_user_idx on public.styli_ai_log (user_id, kind, created_at);
create index styli_ai_log_time_idx on public.styli_ai_log (created_at);
alter table public.styli_ai_log enable row level security;
revoke all on public.styli_ai_log from anon, authenticated;

-- إشعار «تنسيقة اليوم»
do $$
declare
  v_name text;
begin
  select conname into v_name from pg_constraint
  where conrelid = 'public.notifications'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%order_received%';
  if v_name is not null then
    execute format('alter table public.notifications drop constraint %I', v_name);
  end if;
end $$;
alter table public.notifications add constraint notifications_type_check
  check (type in ('order_received', 'order_status', 'quote', 'message', 'system', 'announcement', 'styli'));

-- ---------------------------------------------------------------------
-- الحاوية الخاصة: كل طالب يصل لمجلده فقط، والموظفون لا يرون صور الملابس
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('styli', 'styli', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy styli_upload_own on storage.objects for insert to authenticated
  with check (bucket_id = 'styli' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy styli_read_own on storage.objects for select to authenticated
  using (bucket_id = 'styli' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy styli_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'styli' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------
-- منطق مشترك
-- ---------------------------------------------------------------------
create or replace function private.styli_today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Baghdad')::date;
$$;

-- هل القسم مفتوح لهذا الحساب؟ (موظفو الإدارة وحسابات الجهات خارج الجمهور)
create or replace function private.styli_access(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p_user is null then 'AUTH_REQUIRED'
    when s.access = 'off' then 'OFF'
    when s.access = 'testers' and not exists (select 1 from public.styli_testers t where t.user_id = p_user) then 'NOT_TESTER'
    else 'OK' end
  from public.styli_settings s where s.id;
$$;
revoke all on function private.styli_access(uuid) from public, anon, authenticated;

create or replace function private.styli_counts(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'total',    count(*) filter (where status <> 'rejected'),
    'ready',    count(*) filter (where status = 'ready'),
    'pending',  count(*) filter (where status = 'pending'),
    'tops',     count(*) filter (where status = 'ready' and category in ('top', 'outerwear')),
    'bottoms',  count(*) filter (where status = 'ready' and category = 'bottom'),
    'one_piece', count(*) filter (where status = 'ready' and category in ('dress', 'abaya')),
    'shoes',    count(*) filter (where status = 'ready' and category = 'shoes'),
    'today',    count(*) filter (where created_at >= ((private.styli_today())::timestamp at time zone 'Asia/Baghdad')))
  from public.styli_items where user_id = p_user;
$$;
revoke all on function private.styli_counts(uuid) from public, anon, authenticated;

-- الخزانة تكفي للتنسيق: العدد الكلي + الحد الأدنى لكل نوع (القطعة الواحدة كالفستان والعباية تحسب فوقاني وجوّاني)
create or replace function private.styli_ready(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (c ->> 'ready')::int >= s.min_items
     and (c ->> 'tops')::int + (c ->> 'one_piece')::int >= s.min_tops
     and (c ->> 'bottoms')::int + (c ->> 'one_piece')::int >= s.min_bottoms
     and (c ->> 'shoes')::int >= s.min_shoes
  from public.styli_settings s, lateral (select private.styli_counts(p_user) as c) x
  where s.id;
$$;
revoke all on function private.styli_ready(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- واجهة التطبيق
-- ---------------------------------------------------------------------
create or replace function public.styli_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  s public.styli_settings;
  v_used int;
begin
  select * into s from public.styli_settings where id;
  if v_uid is null then
    return jsonb_build_object('access', 'AUTH_REQUIRED', 'min_items', s.min_items);
  end if;
  select count(*) into v_used from public.styli_ai_log
   where user_id = v_uid and kind = 'outfit' and ok
     and created_at >= ((private.styli_today())::timestamp at time zone 'Asia/Baghdad');
  return jsonb_build_object(
    'access', private.styli_access(v_uid),
    'min_items', s.min_items, 'min_tops', s.min_tops, 'min_bottoms', s.min_bottoms, 'min_shoes', s.min_shoes,
    'max_items', s.max_items, 'daily_uploads', s.daily_uploads,
    'daily_outfits', s.daily_outfits, 'outfits_left', greatest(s.daily_outfits - v_used, 0),
    'notify_time', to_char(s.notify_time, 'HH24:MI'), 'notify_enabled', s.notify_enabled,
    'counts', private.styli_counts(v_uid),
    'ready', private.styli_ready(v_uid),
    'profile', (select to_jsonb(p) - 'user_id' from public.styli_profiles p where p.user_id = v_uid),
    'today', (select to_jsonb(o) from public.styli_outfits o where o.user_id = v_uid and o.kind = 'daily' and o.day = private.styli_today()));
end $$;
revoke all on function public.styli_status() from public;
grant execute on function public.styli_status() to anon, authenticated;

-- ملف الأسلوب (ويسجّل فتح القسم حتى تشمله تنسيقة الصباح)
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
  insert into public.styli_profiles (user_id, gender, modesty, city, favorite_colors, style_note, notify, last_opened_at)
  values (v_uid, p_gender, coalesce(p_modesty, 'standard'), coalesce(p_city, 'baghdad'),
          coalesce(p_favorite_colors, '{}'), nullif(btrim(coalesce(p_style_note, '')), ''), coalesce(p_notify, true), now())
  on conflict (user_id) do update set
    gender = excluded.gender, modesty = excluded.modesty, city = excluded.city,
    favorite_colors = excluded.favorite_colors, style_note = excluded.style_note,
    notify = excluded.notify, last_opened_at = now(), updated_at = now();
end $$;
revoke all on function public.styli_save_profile(text, text, text, text[], text, boolean) from public, anon;
grant execute on function public.styli_save_profile(text, text, text, text[], text, boolean) to authenticated;

create or replace function public.styli_touch()
returns void language sql security definer set search_path = '' as $$
  update public.styli_profiles set last_opened_at = now() where user_id = (select auth.uid());
$$;
revoke all on function public.styli_touch() from public, anon;
grant execute on function public.styli_touch() to authenticated;

-- تسجيل قطعة بعد رفع صورتها لمجلد الطالب (التصنيف يتم بعدها في وظيفة الخادم)
create or replace function public.styli_add_item(p_image_path text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  s public.styli_settings;
  c jsonb;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if private.styli_access(v_uid) <> 'OK' then
    raise exception 'STYLI_CLOSED' using errcode = '42501';
  end if;
  if p_image_path is null or p_image_path !~ ('^' || v_uid::text || '/[A-Za-z0-9-]{36}\.(jpg|png|webp)$') then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'styli' and o.name = p_image_path) then
    raise exception 'FILE_NOT_UPLOADED' using errcode = '22023';
  end if;
  if not exists (select 1 from public.styli_profiles p where p.user_id = v_uid) then
    raise exception 'STYLI_PROFILE_REQUIRED' using errcode = '22023';
  end if;
  select * into s from public.styli_settings where id;
  c := private.styli_counts(v_uid);
  if (c ->> 'total')::int >= s.max_items then
    raise exception 'STYLI_WARDROBE_FULL' using errcode = '22023';
  end if;
  if (c ->> 'today')::int >= s.daily_uploads then
    raise exception 'STYLI_DAILY_UPLOADS' using errcode = '22023';
  end if;
  insert into public.styli_items (user_id, image_path) values (v_uid, p_image_path) returning id into v_id;
  update public.styli_profiles set last_opened_at = now() where user_id = v_uid;
  return v_id;
end $$;
revoke all on function public.styli_add_item(text) from public, anon;
grant execute on function public.styli_add_item(text) to authenticated;

-- تصحيح تصنيف قطعة من الطالب
create or replace function public.styli_update_item(
  p_id uuid, p_category text, p_label text, p_colors text[], p_pattern text, p_formality text, p_seasons text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  update public.styli_items set
    category = p_category, label = nullif(btrim(coalesce(p_label, '')), ''), colors = coalesce(p_colors, '{}'),
    pattern = p_pattern, formality = p_formality, seasons = coalesce(p_seasons, '{}'),
    status = 'ready', reject_reason = null, user_edited = true, updated_at = now()
  where id = p_id and user_id = (select auth.uid()) and status <> 'rejected';
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
end $$;
revoke all on function public.styli_update_item(uuid, text, text, text[], text, text, text[]) from public, anon;
grant execute on function public.styli_update_item(uuid, text, text, text[], text, text, text[]) to authenticated;

create or replace function public.styli_mark_outfit(p_id uuid, p_liked boolean default null, p_worn boolean default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.styli_outfits set liked = coalesce(p_liked, liked), worn = coalesce(p_worn, worn)
  where id = p_id and user_id = (select auth.uid());
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
end $$;
revoke all on function public.styli_mark_outfit(uuid, boolean, boolean) from public, anon;
grant execute on function public.styli_mark_outfit(uuid, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- لوظيفة الخادم فقط (service_role)
-- ---------------------------------------------------------------------
-- من يستحق تنسيقة الصباح اليوم: القسم مفتوح له، الإشعار مفعّل، فتح القسم مؤخرًا، الخزانة تكفي، ولم تُجهز له اليوم
create or replace function public.styli_daily_candidates(p_limit int default 100)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.user_id
  from public.styli_profiles p, public.styli_settings s
  where s.id and s.notify_enabled and p.notify
    and p.last_opened_at > now() - make_interval(days => s.active_days)
    and private.styli_access(p.user_id) = 'OK'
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

-- كل 5 دقائق: إذا حان وقت الإشعار وفي من يستحق، تُطلب وظيفة الخادم (لا نداءات بلا عمل)
create or replace function private.styli_tick()
returns void language plpgsql security definer set search_path = '' as $$
declare
  s public.styli_settings;
  v_url text;
  v_secret text;
begin
  select * into s from public.styli_settings where id;
  if s.access = 'off' or not s.notify_enabled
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

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('retaj-styli-daily', '*/5 * * * *', 'select private.styli_tick()');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- لوحة التحكم
-- ---------------------------------------------------------------------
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
revoke all on function public.admin_styli_overview() from public, anon;
grant execute on function public.admin_styli_overview() to authenticated;

create or replace function public.admin_save_styli_settings(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('settings');
  if jsonb_typeof(p) <> 'object' then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  update public.styli_settings set
    access          = coalesce(p ->> 'access', access),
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

-- إضافة مختبر برقم الهاتف أو البريد (حساب زبون فقط)
create or replace function public.admin_styli_add_tester(p_identifier text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_in text := btrim(coalesce(p_identifier, ''));
  v_digits text := regexp_replace(v_in, '\D', '', 'g');
  v_uid uuid;
begin
  perform private.require_perm('settings');
  if v_in ~ '@' then
    select id into v_uid from auth.users where lower(email) = lower(v_in) limit 1;
  elsif char_length(v_digits) >= 7 then
    -- 07XXXXXXXXX أو 9647XXXXXXXXX أو +9647…
    select id into v_uid from public.profiles
     where regexp_replace(coalesce(phone, ''), '\D', '', 'g') in (v_digits, '964' || ltrim(v_digits, '0'))
     limit 1;
  end if;
  if v_uid is null then
    raise exception 'STYLI_USER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.user_roles r where r.user_id = v_uid)
     or exists (select 1 from public.partner_accounts a where a.user_id = v_uid) then
    raise exception 'STYLI_NOT_CUSTOMER' using errcode = '22023';
  end if;
  insert into public.styli_testers (user_id, added_by) values (v_uid, (select auth.uid())) on conflict (user_id) do nothing;
  perform private.log('styli.tester_add', 'styli_testers', v_uid::text, '{}'::jsonb);
  return jsonb_build_object('user_id', v_uid);
end $$;
revoke all on function public.admin_styli_add_tester(text) from public, anon;
grant execute on function public.admin_styli_add_tester(text) to authenticated;

create or replace function public.admin_styli_remove_tester(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('settings');
  delete from public.styli_testers where user_id = p_user;
  perform private.log('styli.tester_remove', 'styli_testers', p_user::text, '{}'::jsonb);
end $$;
revoke all on function public.admin_styli_remove_tester(uuid) from public, anon;
grant execute on function public.admin_styli_remove_tester(uuid) to authenticated;
