-- =====================================================================
-- مكتب ريتاج — 16: «حكايتي» — قصة مطبوعة بطلها الطفل
-- الزبون يملأ النموذج ويرفق صورة الطفل (والمرافق)، المكتب يكتب القصة ويرسمها
-- ويرفع معاينة، الزبون يوافق أو يطلب تعديلًا، ثم تُطبع وتُسلَّم ضمن نظام الطلبات
-- المعتاد (الدفع والتوصيل والرسائل والإشعارات كما هي).
-- =====================================================================

-- قائمة {عنوان، نص} بحدود طول لكل حقل (خطوات «كيف تعمل» والأسئلة الشائعة)
create or replace function private.valid_text_pairs(p jsonb, a text, b text, max_a int, max_b int, max_n int)
returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) <= max_n and not exists (
    select 1 from jsonb_array_elements(p) e
     where coalesce(jsonb_typeof(e), '') <> 'object'
        or coalesce(jsonb_typeof(e -> a), '') <> 'string'
        or coalesce(jsonb_typeof(e -> b), '') <> 'string'
        or char_length(btrim(e ->> a)) not between 1 and max_a
        or char_length(btrim(e ->> b)) not between 1 and max_b
        or (select count(*) from jsonb_object_keys(e)) <> 2);
$$;

-- مزايا الباكيج: حتى 12 سطرًا، كل سطر 1–140 حرفًا
create or replace function private.valid_features(p text[])
returns boolean language sql immutable set search_path = '' as $$
  select cardinality(p) <= 12 and not exists (select 1 from unnest(p) f where f is null or char_length(btrim(f)) not between 1 and 140);
$$;

-- ---------------------------------------------------------------------
-- محتوى الصفحة (صف واحد) — يحرره من لديه صلاحية «المحتوى»
-- ---------------------------------------------------------------------
create table public.story_settings (
  id              boolean primary key default true check (id),
  is_open         boolean not null default false,  -- يظهر القسم ويستقبل الطلبات
  title           text not null default 'حكايتي' check (char_length(btrim(title)) between 1 and 60),
  tagline         text check (tagline is null or char_length(tagline) <= 140),
  intro           text check (intro is null or char_length(intro) <= 1500),
  cover_path      text check (cover_path is null or char_length(cover_path) <= 300),
  steps           jsonb not null default '[]'::jsonb check (private.valid_text_pairs(steps, 'title', 'body', 60, 300, 8)),
  faq             jsonb not null default '[]'::jsonb check (private.valid_text_pairs(faq, 'q', 'a', 160, 600, 20)),
  production_note text check (production_note is null or char_length(production_note) <= 300),
  updated_by      uuid references auth.users (id) on delete set null,
  updated_at      timestamptz not null default now()
);
create trigger story_settings_touch before update on public.story_settings
  for each row execute function private.touch_updated_at();
create trigger audit_story_settings after update on public.story_settings
  for each row execute function private.audit_row('id');

insert into public.story_settings (id, tagline, intro, steps, faq) values (
  true,
  'قصة مطبوعة بطلها طفلك',
  'اكتب اسم طفلك واختر عالم المغامرة والقيمة التي تحب أن يتعلمها، وأرفق صورته. نكتب القصة ونرسمها بملامحه، ونرسل لك معاينة في التطبيق قبل الطباعة، ثم نطبعها كتابًا ونسلمه لك.',
  '[{"title":"املأ النموذج","body":"اسم الطفل، عالم المغامرة، القيمة المستفادة، وأسلوب الرسم."},
    {"title":"أرفق صورة الطفل","body":"صورة واضحة للوجه حتى تبقى ملامحه نفسها في كل صفحات القصة."},
    {"title":"وافق على المعاينة","body":"نرسل لك صفحات القصة في التطبيق قبل الطباعة، ويمكنك طلب تعديل."},
    {"title":"استلم الكتاب","body":"نطبع القصة كتابًا ونوصله إليك أو تستلمه من المكتب."}]'::jsonb,
  '[{"q":"هل صورة الطفل إلزامية؟","a":"ليست إلزامية لكنها موصى بها بشدة: بها يشبه البطل طفلك في كل الصفحات. بدونها نرسم شخصية تناسب عمره ونوعه."},
    {"q":"من يرى صورة طفلي؟","a":"موظفو المكتب المسؤولون عن الطلبات فقط. الصور محفوظة في مساحة خاصة ولا تظهر لأي زبون آخر."},
    {"q":"هل يمكن تعديل القصة قبل الطباعة؟","a":"نعم. عندما تصلك المعاينة يمكنك الموافقة أو طلب تعديل مع ملاحظتك، ولا نطبع قبل موافقتك."}]'::jsonb)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- الباكيجات (صفحة التسعير)
-- ---------------------------------------------------------------------
create table public.story_packages (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  description text check (description is null or char_length(description) <= 300),
  price_iqd   int not null check (price_iqd > 0 and price_iqd <= 10000000),
  features    text[] not null default '{}' check (private.valid_features(features)),
  is_active   boolean not null default true,
  is_featured boolean not null default false,
  sort        int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger story_packages_touch before update on public.story_packages
  for each row execute function private.touch_updated_at();
create trigger audit_story_packages after insert or update or delete on public.story_packages
  for each row execute function private.audit_row('id');

insert into public.story_packages (name, description, price_iqd, features, is_featured, sort) values (
  'باكيج حكايتي', 'كتاب قصة مطبوع بطله طفلك', 35000,
  array['قصة مكتوبة باسم طفلك ومناسبة لعمره',
        'رسوم بملامحه من صورته وبالأسلوب الذي تختاره',
        'إهداء منك مطبوع على الغلاف',
        'معاينة في التطبيق قبل الطباعة',
        'كتاب مطبوع يصلك بالتوصيل أو تستلمه من المكتب'],
  true, 0);

-- ---------------------------------------------------------------------
-- صور نماذج من قصص سابقة (حاوية catalog العامة، مجلد hikayati/)
-- ---------------------------------------------------------------------
create table public.story_samples (
  id         uuid primary key default gen_random_uuid(),
  image_path text not null check (image_path ~ '^hikayati/[A-Za-z0-9/_.-]{1,200}$'),
  caption    text check (caption is null or char_length(caption) <= 120),
  sort       int not null default 0,
  is_visible boolean not null default true,
  created_at timestamptz not null default now()
);
create trigger audit_story_samples after insert or delete on public.story_samples
  for each row execute function private.audit_row('id');

-- ---------------------------------------------------------------------
-- طلب القصة: بيانات النموذج مرتبطة بسطر في الطلب
-- ---------------------------------------------------------------------
create table public.story_requests (
  id                      uuid primary key default gen_random_uuid(),
  order_id                uuid not null references public.orders (id) on delete cascade,
  order_item_id           uuid not null unique references public.order_items (id) on delete cascade,
  user_id                 uuid references public.profiles (id) on delete set null,
  package_id              uuid references public.story_packages (id) on delete set null,
  package_name            text not null,
  price_iqd               int not null check (price_iqd > 0),
  child_name              text not null check (char_length(btrim(child_name)) between 1 and 40),
  child_age               int not null default 6 check (child_age between 3 and 10),
  child_gender            text not null default 'boy' check (child_gender in ('boy', 'girl')),
  world                   text not null check (world in ('magic_forest', 'space_moon', 'deep_sea', 'dinosaurs',
                                                         'candy_city', 'egypt_pyramids', 'other')),
  world_custom            text check (world_custom is null or char_length(world_custom) between 1 and 120),
  lesson                  text not null default 'courage'
                            check (lesson in ('courage', 'friendship', 'honesty', 'helping', 'patience')),
  art_style               text not null default 'cinematic_3d' check (art_style in ('cinematic_3d', 'watercolor', 'cartoon')),
  outfit                  text not null default 'story' check (outfit in ('story', 'photo')),
  occasion                text not null default 'none'
                            check (occasion in ('none', 'birthday', 'dark_fear', 'doctor', 'first_school_day')),
  dedication              text check (dedication is null or char_length(dedication) <= 250),
  companion_relation      text check (companion_relation is null
                                      or companion_relation in ('father', 'mother', 'brother', 'sister', 'grandfather', 'grandmother')),
  companion_name          text check (companion_name is null or char_length(companion_name) between 1 and 40),
  favorites               text check (favorites is null or char_length(favorites) <= 200),
  child_photo_file_id     uuid references public.order_files (id) on delete set null,
  companion_photo_file_id uuid references public.order_files (id) on delete set null,
  -- المعاينة: none → sent → approved | changes_requested → sent …
  preview_status          text not null default 'none'
                            check (preview_status in ('none', 'sent', 'approved', 'changes_requested')),
  preview_round           int not null default 0,
  preview_note            text check (preview_note is null or char_length(preview_note) <= 500),
  preview_sent_at         timestamptz,
  customer_response_note  text check (customer_response_note is null or char_length(customer_response_note) <= 500),
  customer_response_at    timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  check ((world = 'other') = (world_custom is not null)),
  check ((companion_relation is null) = (companion_name is null)),
  check (companion_relation is not null or companion_photo_file_id is null)
);
create index story_requests_order_idx on public.story_requests (order_id);
create index story_requests_user_idx on public.story_requests (user_id, created_at desc);
create index story_requests_preview_idx on public.story_requests (preview_status, created_at desc);
create trigger story_requests_touch before update on public.story_requests
  for each row execute function private.touch_updated_at();

-- ملفات المعاينة التي يرفعها المكتب (حاوية story-previews الخاصة)
create table public.story_preview_files (
  id               uuid primary key default gen_random_uuid(),
  story_request_id uuid not null references public.story_requests (id) on delete cascade,
  path             text not null unique,
  name             text not null check (char_length(name) between 1 and 200),
  mime_type        text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes       bigint not null check (size_bytes > 0),
  sort             int not null default 0,
  created_by       uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index story_preview_files_req_idx on public.story_preview_files (story_request_id, sort, created_at);

-- ---------------------------------------------------------------------
-- التخزين: معاينات القصص — المسار {story_request_id}/{uuid}.{ext}
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('story-previews', 'story-previews', false, 52428800,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- صاحب الطلب يرى المعاينة بعد إرسالها فقط
create or replace function private.story_preview_visible(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.story_requests r
     where r.id::text = (storage.foldername(p_path))[1]
       and r.user_id = (select auth.uid())
       and r.preview_status <> 'none');
$$;
grant execute on function private.story_preview_visible(text) to authenticated;

create policy story_previews_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'story-previews' and private.has_perm('orders'));
create policy story_previews_select on storage.objects for select to authenticated
  using (bucket_id = 'story-previews' and (private.has_perm('orders') or private.story_preview_visible(name)));
create policy story_previews_delete on storage.objects for delete to authenticated
  using (bucket_id = 'story-previews' and private.has_perm('orders'));

-- ---------------------------------------------------------------------
-- الصلاحيات والقراءة
-- ---------------------------------------------------------------------
alter table public.story_settings enable row level security;
alter table public.story_packages enable row level security;
alter table public.story_samples enable row level security;
alter table public.story_requests enable row level security;
alter table public.story_preview_files enable row level security;

revoke all on public.story_settings, public.story_packages, public.story_samples,
  public.story_requests, public.story_preview_files from anon, authenticated;
grant select on public.story_settings, public.story_packages, public.story_samples to anon, authenticated;
grant update (is_open, title, tagline, intro, cover_path, steps, faq, production_note, updated_by)
  on public.story_settings to authenticated;
grant insert, update, delete on public.story_packages, public.story_samples to authenticated;
grant select on public.story_requests, public.story_preview_files to authenticated;
grant all on public.story_settings, public.story_packages, public.story_samples,
  public.story_requests, public.story_preview_files to service_role;

create policy story_settings_read on public.story_settings for select to anon, authenticated using (true);
create policy story_settings_write on public.story_settings for update to authenticated
  using (private.has_perm('content')) with check (private.has_perm('content'));

create policy story_packages_read on public.story_packages for select to anon, authenticated
  using (is_active or private.has_perm('content'));
create policy story_packages_write on public.story_packages for all to authenticated
  using (private.has_perm('content')) with check (private.has_perm('content'));

create policy story_samples_read on public.story_samples for select to anon, authenticated
  using (is_visible or private.has_perm('content'));
create policy story_samples_write on public.story_samples for all to authenticated
  using (private.has_perm('content')) with check (private.has_perm('content'));

create policy story_requests_read on public.story_requests for select to authenticated
  using (user_id = (select auth.uid()) or private.has_perm('orders'));

create policy story_preview_files_read on public.story_preview_files for select to authenticated
  using (private.has_perm('orders')
         or exists (select 1 from public.story_requests r
                     where r.id = story_request_id and r.user_id = (select auth.uid()) and r.preview_status <> 'none'));

-- ---------------------------------------------------------------------
-- الطلب: سطر من نوع story داخل place_order (نفس الدفع والتوصيل ومنع التكرار)
-- يُخزَّن في order_items كخدمة بلا service_id، وبياناته في story_requests
-- ---------------------------------------------------------------------
do $do$
declare
  d text := pg_get_functiondef('private.place_order_base(jsonb)'::regprocedure);
  o text := $o$    else
      raise exception 'INVALID_ITEM_KIND' using errcode = '22023', detail = coalesce(v_kind, 'null');
    end if;$o$;
  n text := $n$    elsif v_kind = 'story' then
      declare
        s jsonb := case when jsonb_typeof(v_item -> 'story') = 'object' then v_item -> 'story' else '{}'::jsonb end;
        v_pkg public.story_packages;
        v_child text := private.clean_text(s ->> 'child_name', 40);
        v_age int;
        v_gender text := coalesce(nullif(s ->> 'child_gender', ''), 'boy');
        v_world text := coalesce(s ->> 'world', '');
        v_custom text := private.clean_text(s ->> 'world_custom', 120);
        v_lesson text := coalesce(nullif(s ->> 'lesson', ''), 'courage');
        v_style text := coalesce(nullif(s ->> 'art_style', ''), 'cinematic_3d');
        v_outfit text := coalesce(nullif(s ->> 'outfit', ''), 'story');
        v_occasion text := coalesce(nullif(s ->> 'occasion', ''), 'none');
        v_rel text := nullif(s ->> 'companion_relation', '');
        v_comp_name text := private.clean_text(s ->> 'companion_name', 40);
        v_child_photo uuid;
        v_comp_photo uuid;
      begin
        if not coalesce((select ss.is_open from public.story_settings ss where ss.id), false) then
          raise exception 'STORY_UNAVAILABLE' using errcode = '22023';
        end if;
        begin
          v_age := coalesce(nullif(s ->> 'child_age', '')::int, 6);
          v_child_photo := nullif(v_item ->> 'child_photo_id', '')::uuid;
          v_comp_photo := nullif(v_item ->> 'companion_photo_id', '')::uuid;
          select * into v_pkg from public.story_packages
           where id = nullif(v_item ->> 'package_id', '')::uuid and is_active;
        exception when others then
          raise exception 'STORY_INVALID' using errcode = '22023';
        end;
        if v_pkg.id is null then
          raise exception 'STORY_PACKAGE_UNAVAILABLE' using errcode = '22023';
        end if;
        if v_child is null then
          raise exception 'STORY_CHILD_NAME_REQUIRED' using errcode = '22023';
        end if;
        if v_world not in ('magic_forest', 'space_moon', 'deep_sea', 'dinosaurs', 'candy_city', 'egypt_pyramids', 'other')
           or v_age not between 3 and 10
           or v_gender not in ('boy', 'girl')
           or v_lesson not in ('courage', 'friendship', 'honesty', 'helping', 'patience')
           or v_style not in ('cinematic_3d', 'watercolor', 'cartoon')
           or v_outfit not in ('story', 'photo')
           or v_occasion not in ('none', 'birthday', 'dark_fear', 'doctor', 'first_school_day')
           or (v_rel is not null and v_rel not in ('father', 'mother', 'brother', 'sister', 'grandfather', 'grandmother')) then
          raise exception 'STORY_INVALID' using errcode = '22023';
        end if;
        if v_world = 'other' and v_custom is null then
          raise exception 'STORY_WORLD_REQUIRED' using errcode = '22023';
        end if;
        if v_world <> 'other' then
          v_custom := null;
        end if;
        if v_rel is null then
          v_comp_name := null;
          v_comp_photo := null;
        elsif v_comp_name is null then
          raise exception 'STORY_COMPANION_NAME_REQUIRED' using errcode = '22023';
        end if;
        if v_outfit = 'photo' and v_child_photo is null then
          raise exception 'STORY_PHOTO_REQUIRED' using errcode = '22023';
        end if;
        if v_child_photo is not null and v_child_photo = v_comp_photo then
          raise exception 'STORY_INVALID' using errcode = '22023';
        end if;
        if exists (select 1 from unnest(array_remove(array[v_child_photo, v_comp_photo], null)) p
                    where not exists (select 1 from public.order_files f
                                       where f.id = p and f.owner_id = v_uid and f.status = 'uploaded'
                                         and f.mime_type in ('image/jpeg', 'image/png'))) then
          raise exception 'FILE_NOT_AVAILABLE' using errcode = '22023';
        end if;

        v_qty := 1;
        v_unit := v_pkg.price_iqd;
        v_line := v_unit;
        v_needs := false;
        v_file_ids := array_remove(array[v_child_photo, v_comp_photo], null);
        insert into public.order_items (order_id, kind, name_snapshot, options_snapshot, fields,
          quantity, unit_price_iqd, line_total_iqd, needs_quote, pricing_note, notes, sort)
        values (v_order.id, 'service', 'حكايتي — قصة ' || v_child,
          jsonb_build_object('story_package', jsonb_build_object('label', v_pkg.name, 'group', 'الباكيج', 'price_delta_iqd', 0)),
          '{}'::jsonb, 1, v_unit, v_line, false, null, private.clean_text(v_item ->> 'notes', 1000), v_idx)
        returning id into v_item_id;

        insert into public.story_requests (order_id, order_item_id, user_id, package_id, package_name, price_iqd,
          child_name, child_age, child_gender, world, world_custom, lesson, art_style, outfit, occasion,
          dedication, companion_relation, companion_name, favorites, child_photo_file_id, companion_photo_file_id)
        values (v_order.id, v_item_id, v_uid, v_pkg.id, v_pkg.name, v_pkg.price_iqd,
          v_child, v_age, v_gender, v_world, v_custom, v_lesson, v_style, v_outfit, v_occasion,
          private.clean_text(s ->> 'dedication', 250), v_rel, v_comp_name, private.clean_text(s ->> 'favorites', 200),
          v_child_photo, v_comp_photo);
      end;
    else
      raise exception 'INVALID_ITEM_KIND' using errcode = '22023', detail = coalesce(v_kind, 'null');
    end if;$n$;
begin
  if position(o in d) = 0 then
    raise exception 'migration: place_order_base item kinds — original text not found';
  end if;
  execute replace(d, o, n);
end $do$;
revoke all on function private.place_order_base(jsonb) from public, anon, authenticated;

-- القصة خارج خصومات Pro (سعر الباكيج ثابت)
do $do$
declare
  d text := pg_get_functiondef('private.apply_pro_to_order(uuid)'::regprocedure);
  o text := $o$               private.pro_item_category(it.kind::text, it.product_id, it.service_id, v_terms));$o$;
  n text := $n$               private.pro_item_category(it.kind::text, it.product_id, it.service_id, v_terms));
    if exists (select 1 from public.story_requests sr where sr.order_item_id = it.id) then
      v_pct := 0;
    end if;$n$;
begin
  if position(o in d) = 0 then
    raise exception 'migration: apply_pro_to_order story exclusion — original text not found';
  end if;
  execute replace(d, o, n);
end $do$;
revoke all on function private.apply_pro_to_order(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- المعاينة: المكتب يرفع ويرسل، الزبون يوافق أو يطلب تعديلًا
-- ---------------------------------------------------------------------
create or replace function public.story_add_preview_file(p_request uuid, p_path text, p_name text, p_mime text, p_size bigint)
returns public.story_preview_files language plpgsql security definer set search_path = '' as $$
declare
  r public.story_requests;
  o public.orders;
  f public.story_preview_files;
begin
  perform private.require_perm('orders');
  select * into r from public.story_requests where id = p_request for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  select * into o from public.orders where id = r.order_id;
  if o.status in ('cancelled', 'completed') then
    raise exception 'STORY_ORDER_CLOSED' using errcode = '22023';
  end if;
  if p_path is null or p_path !~ ('^' || r.id::text || '/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$') then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects so where so.bucket_id = 'story-previews' and so.name = p_path) then
    raise exception 'FILE_NOT_AVAILABLE' using errcode = '22023';
  end if;
  if (select count(*) from public.story_preview_files where story_request_id = r.id) >= 60 then
    raise exception 'TOO_MANY_FILES' using errcode = '22023';
  end if;
  insert into public.story_preview_files (story_request_id, path, name, mime_type, size_bytes, sort, created_by)
  values (r.id, p_path, coalesce(private.clean_text(p_name, 200), 'preview'), p_mime, greatest(coalesce(p_size, 1), 1),
          coalesce((select max(sort) + 1 from public.story_preview_files where story_request_id = r.id), 0),
          (select auth.uid()))
  returning * into f;
  perform private.log('story_preview_file_add', 'story_requests', r.id::text, jsonb_build_object('name', f.name));
  return f;
end $$;

create or replace function public.story_delete_preview_file(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  f public.story_preview_files;
begin
  perform private.require_perm('orders');
  delete from public.story_preview_files where id = p_id returning * into f;
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  perform private.log('story_preview_file_delete', 'story_requests', f.story_request_id::text, jsonb_build_object('name', f.name));
  return f.path;
end $$;

create or replace function public.story_send_preview(p_request uuid, p_note text default null)
returns public.story_requests language plpgsql security definer set search_path = '' as $$
declare
  r public.story_requests;
  o public.orders;
begin
  perform private.require_perm('orders');
  select * into r from public.story_requests where id = p_request for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  select * into o from public.orders where id = r.order_id;
  if o.status in ('cancelled', 'completed') then
    raise exception 'STORY_ORDER_CLOSED' using errcode = '22023';
  end if;
  if not exists (select 1 from public.story_preview_files where story_request_id = r.id) then
    raise exception 'STORY_PREVIEW_EMPTY' using errcode = '22023';
  end if;
  update public.story_requests
     set preview_status = 'sent', preview_round = preview_round + 1, preview_sent_at = now(),
         preview_note = private.clean_text(p_note, 500),
         customer_response_note = null, customer_response_at = null
   where id = r.id
   returning * into r;
  perform private.notify(r.user_id, 'order_status', 'معاينة قصة ' || r.child_name || ' جاهزة',
    'افتح الطلب ' || o.order_number || ' لمشاهدة الصفحات والموافقة قبل الطباعة.',
    jsonb_build_object('order_id', o.id, 'story_request_id', r.id),
    'story:preview:' || r.id || ':' || r.preview_round);
  perform private.log('story_preview_send', 'story_requests', r.id::text, jsonb_build_object('round', r.preview_round));
  return r;
end $$;

create or replace function public.story_respond_preview(p_request uuid, p_approve boolean, p_note text default null)
returns public.story_requests language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  r public.story_requests;
  v_note text := private.clean_text(p_note, 500);
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  select * into r from public.story_requests where id = p_request and user_id = v_uid for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  if r.preview_status <> 'sent' then
    raise exception 'STORY_PREVIEW_NOT_PENDING' using errcode = '22023';
  end if;
  if not coalesce(p_approve, false) and (v_note is null or char_length(v_note) < 3) then
    raise exception 'STORY_NOTE_REQUIRED' using errcode = '22023';
  end if;
  update public.story_requests
     set preview_status = case when p_approve then 'approved' else 'changes_requested' end,
         customer_response_note = v_note, customer_response_at = now()
   where id = r.id
   returning * into r;
  -- رسالة في محادثة الطلب حتى يصل التنبيه للمكتب مع الصوت
  insert into public.messages (order_id, body)
  values (r.order_id,
          case when p_approve
               then 'وافقت على معاينة قصة ' || r.child_name || '. يمكنكم الطباعة.' || coalesce(' — ' || v_note, '')
               else 'أطلب تعديلًا على قصة ' || r.child_name || ': ' || v_note end);
  perform private.log('story_preview_response', 'story_requests', r.id::text,
    jsonb_build_object('approved', p_approve, 'round', r.preview_round));
  return r;
end $$;

revoke all on function public.story_add_preview_file(uuid, text, text, text, bigint) from public, anon;
grant execute on function public.story_add_preview_file(uuid, text, text, text, bigint) to authenticated;
revoke all on function public.story_delete_preview_file(uuid) from public, anon;
grant execute on function public.story_delete_preview_file(uuid) to authenticated;
revoke all on function public.story_send_preview(uuid, text) from public, anon;
grant execute on function public.story_send_preview(uuid, text) to authenticated;
revoke all on function public.story_respond_preview(uuid, boolean, text) from public, anon;
grant execute on function public.story_respond_preview(uuid, boolean, text) to authenticated;

-- تحديث مباشر لصفحة الطلب عند إرسال المعاينة أو رد الزبون (RLS تُطبق على الأحداث)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.story_requests;
  end if;
end $$;
