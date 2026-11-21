-- =====================================================================
-- مكتب ريتاج — 17: «حكايتي» — باكيج الأغنية ونماذج PDF/فيديو وملفات الطلب
-- 1) فقرة تسويقية في الصفحة (مثل باكيج الأغنية على فلاش ميموري) تفتح باكيجًا محددًا
-- 2) النماذج ملفات: صورة أو PDF أو فيديو، بعنوان (كتاب القصة، كتاب الألعاب…)
--    ومرتبطة بباكيج أو عامة، في حاوية عامة خاصة بها story-samples
-- 3) ملفات الطلب التي يرسلها المكتب للزبون: عنوان لكل ملف، وتقبل فيديو MP4
-- =====================================================================

-- ---------------------------------------------------------------------
-- حاوية النماذج العامة: samples/ (الملفات) و covers/ (صور غلاف PDF/الفيديو) و promo/
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('story-samples', 'story-samples', true, 52428800,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'video/mp4'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy story_samples_files_select on storage.objects for select to authenticated
  using (bucket_id = 'story-samples' and private.has_perm('content'));
create policy story_samples_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'story-samples' and private.has_perm('content')
              and name ~ '^(samples|covers|promo)/[0-9a-f-]{36}\.(jpg|png|webp|pdf|mp4)$');
create policy story_samples_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'story-samples' and private.has_perm('content'));

-- ---------------------------------------------------------------------
-- 1) الفقرة التسويقية
-- ---------------------------------------------------------------------
alter table public.story_settings
  add column promo_enabled    boolean not null default false,
  add column promo_title      text check (promo_title is null or char_length(btrim(promo_title)) between 1 and 60),
  add column promo_body       text check (promo_body is null or char_length(promo_body) <= 600),
  add column promo_image_path text check (promo_image_path is null or promo_image_path ~ '^promo/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  add column promo_package_id uuid references public.story_packages (id) on delete set null,
  add constraint story_settings_promo_ready check (not promo_enabled or (promo_title is not null and promo_body is not null));

grant update (promo_enabled, promo_title, promo_body, promo_image_path, promo_package_id)
  on public.story_settings to authenticated;

-- نص مقترح (الفقرة مطفأة حتى يختار المكتب الباكيج ويفعّلها)
update public.story_settings
   set promo_title = 'أغنية بطلها طفلك',
       promo_body = 'أضف لكتاب طفلك أغنية تحكي القصة نفسها باسمه ومغامرته، مع فيديو للأغنية بشخصيته المرسومة. نسلّمها لك على فلاش ميموري مع الكتاب المطبوع، ليسمعها في البيت والسيارة ويحتفظ بها.'
 where id and promo_title is null;

-- ---------------------------------------------------------------------
-- 2) النماذج: ملفات بأنواع وعناوين ومرتبطة بباكيج
--    (لا توجد نماذج مرفوعة بعد؛ مسار الحاوية القديمة catalog/hikayati لم يعد مقبولًا)
-- ---------------------------------------------------------------------
delete from public.story_samples where image_path !~ '^samples/';
alter table public.story_samples
  drop constraint story_samples_image_path_check,
  add column kind       text not null default 'image' check (kind in ('image', 'pdf', 'video')),
  add column label      text check (label is null or char_length(btrim(label)) between 1 and 60),
  add column package_id uuid references public.story_packages (id) on delete cascade,
  add column cover_path text check (cover_path is null or cover_path ~ '^covers/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  add column size_bytes bigint check (size_bytes is null or size_bytes > 0),
  add constraint story_samples_path_kind check (
    image_path ~ '^samples/[0-9a-f-]{36}\.(jpg|png|webp|pdf|mp4)$'
    and (kind = 'image') = (image_path ~ '\.(jpg|png|webp)$')
    and (kind = 'pdf') = (image_path ~ '\.pdf$')
    and (kind = 'video') = (image_path ~ '\.mp4$'));
create index story_samples_package_idx on public.story_samples (package_id, sort);


-- ---------------------------------------------------------------------
-- 3) ملفات الطلب: عنوان لكل ملف + فيديو الأغنية
-- ---------------------------------------------------------------------
update storage.buckets
   set allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'video/mp4']
 where id = 'story-previews';

alter table public.story_preview_files
  add column label text check (label is null or char_length(btrim(label)) between 1 and 60),
  drop constraint story_preview_files_mime_type_check,
  add constraint story_preview_files_mime_type_check
    check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'video/mp4'));

drop function public.story_add_preview_file(uuid, text, text, text, bigint);
create function public.story_add_preview_file(p_request uuid, p_path text, p_name text, p_mime text, p_size bigint,
                                              p_label text default null)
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
  if p_path is null or p_path !~ ('^' || r.id::text || '/[0-9a-f-]{36}\.(pdf|jpg|png|webp|mp4)$')
     or p_mime is distinct from (case substring(p_path from '\.([a-z0-9]+)$')
                                   when 'pdf' then 'application/pdf' when 'jpg' then 'image/jpeg'
                                   when 'png' then 'image/png' when 'webp' then 'image/webp'
                                   when 'mp4' then 'video/mp4' end) then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects so where so.bucket_id = 'story-previews' and so.name = p_path) then
    raise exception 'FILE_NOT_AVAILABLE' using errcode = '22023';
  end if;
  if (select count(*) from public.story_preview_files where story_request_id = r.id) >= 60 then
    raise exception 'TOO_MANY_FILES' using errcode = '22023';
  end if;
  insert into public.story_preview_files (story_request_id, path, name, mime_type, size_bytes, sort, created_by, label)
  values (r.id, p_path, coalesce(private.clean_text(p_name, 200), 'preview'), p_mime, greatest(coalesce(p_size, 1), 1),
          coalesce((select max(sort) + 1 from public.story_preview_files where story_request_id = r.id), 0),
          (select auth.uid()), private.clean_text(p_label, 60))
  returning * into f;
  perform private.log('story_preview_file_add', 'story_requests', r.id::text,
    jsonb_build_object('name', f.name, 'label', f.label));
  return f;
end $$;
revoke all on function public.story_add_preview_file(uuid, text, text, text, bigint, text) from public, anon;
grant execute on function public.story_add_preview_file(uuid, text, text, text, bigint, text) to authenticated;

-- تعديل عنوان ملف بعد رفعه
create or replace function public.story_label_preview_file(p_id uuid, p_label text)
returns public.story_preview_files language plpgsql security definer set search_path = '' as $$
declare
  f public.story_preview_files;
begin
  perform private.require_perm('orders');
  update public.story_preview_files set label = private.clean_text(p_label, 60) where id = p_id returning * into f;
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  return f;
end $$;
revoke all on function public.story_label_preview_file(uuid, text) from public, anon;
grant execute on function public.story_label_preview_file(uuid, text) to authenticated;
