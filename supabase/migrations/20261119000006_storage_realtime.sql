-- =====================================================================
-- مكتب ريتاج — 06: حاويات التخزين وسياساتها + التحديثات المباشرة
-- customer-files: خاصة. المسار يبدأ بمعرّف المستخدم: {uid}/{uuid}/{file}
-- catalog:        عامة للقراءة (صور المنتجات والبانرات والشعار)، الكتابة للإدارة
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('customer-files', 'customer-files', false, 26214400,  -- 25MB، عدّله مع upload_max_mb
   array['application/pdf',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         'image/jpeg', 'image/png']),
  ('catalog', 'catalog', true, 5242880,
   array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.file_is_attached(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.order_files f where f.path = p_path and f.status = 'attached');
$$;
grant execute on function private.file_is_attached(text) to authenticated;

-- ملفات الزبائن
create policy customer_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'customer-files'
              and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy customer_files_select on storage.objects for select to authenticated
  using (bucket_id = 'customer-files'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or private.has_perm('orders')));

create policy customer_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'customer-files'
         and (storage.foldername(name))[1] = (select auth.uid())::text
         and not private.file_is_attached(name));

-- صور الكتالوج (القراءة العامة تتم عبر رابط الحاوية العامة)
create policy catalog_write on storage.objects for insert to authenticated
  with check (bucket_id = 'catalog'
              and (private.has_perm('catalog') or private.has_perm('content') or private.has_perm('settings')));
create policy catalog_update on storage.objects for update to authenticated
  using (bucket_id = 'catalog'
         and (private.has_perm('catalog') or private.has_perm('content') or private.has_perm('settings')));
create policy catalog_delete on storage.objects for delete to authenticated
  using (bucket_id = 'catalog'
         and (private.has_perm('catalog') or private.has_perm('content') or private.has_perm('settings')));

-- التحديثات المباشرة (RLS تُطبق على الأحداث)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.orders, public.order_status_history, public.messages, public.notifications, public.quotes;
  end if;
end $$;
