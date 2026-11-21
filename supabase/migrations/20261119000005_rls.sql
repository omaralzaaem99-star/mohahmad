-- =====================================================================
-- مكتب ريتاج — 05: صلاحيات الجداول وسياسات RLS
-- نبدأ بسحب كل الصلاحيات الافتراضية ثم نمنح بدقة. لا نعتمد على إخفاء الواجهة.
-- =====================================================================

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- تفعيل RLS على كل الجداول
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- profiles: الزبون يرى ويعدّل اسمه وتفضيلاته فقط. الهاتف والدور لا يُعدّلان من هنا.
-- ---------------------------------------------------------------------
grant select on public.profiles to authenticated;
grant update (full_name, notification_prefs) on public.profiles to authenticated;

create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.has_perm('customers') or private.has_perm('orders'));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- الأدوار والصلاحيات: قراءة فقط (الكتابة عبر set_staff_access ووظيفة admin-staff)
-- ---------------------------------------------------------------------
grant select on public.user_roles, public.staff_permissions to authenticated;
create policy user_roles_select on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or private.is_admin());
create policy staff_permissions_select on public.staff_permissions for select to authenticated
  using (user_id = (select auth.uid()) or private.is_admin());

-- ---------------------------------------------------------------------
-- الإعدادات
-- ---------------------------------------------------------------------
grant select on public.store_settings to anon, authenticated;
grant update (name, slogan, logo_path, primary_color, accent_color, phone, whatsapp, address, map_url,
  working_hours, pickup_enabled, delivery_enabled, cod_enabled, upload_max_mb, upload_max_files,
  abandoned_upload_hours, file_retention_days, customer_cancellable_statuses, terms_version,
  terms_text, privacy_text) on public.store_settings to authenticated;
create policy store_settings_read on public.store_settings for select to anon, authenticated using (true);
create policy store_settings_update on public.store_settings for update to authenticated
  using (private.has_perm('settings')) with check (private.has_perm('settings'));

grant select on public.activity_logs to authenticated;
create policy activity_logs_admin on public.activity_logs for select to authenticated
  using (private.is_admin());

-- ---------------------------------------------------------------------
-- الكتالوج: قراءة عامة للظاهر، وإدارة حسب الصلاحية
-- ---------------------------------------------------------------------
grant select on public.categories, public.services, public.service_options, public.education_stages,
  public.grades, public.subjects, public.products, public.product_variants, public.product_images,
  public.printing_price_rules, public.delivery_zones, public.banners to anon, authenticated;

grant insert, update, delete on public.categories, public.service_options, public.education_stages,
  public.grades, public.subjects, public.product_images, public.printing_price_rules,
  public.delivery_zones, public.banners to authenticated;
-- الخدمات والمنتجات تُؤرشف ولا تُحذف حتى لا يفسد تاريخ الطلبات
grant insert, update on public.services to authenticated;
grant insert on public.products, public.product_variants to authenticated;
-- الكمية تتغير فقط عبر adjust_inventory و place_order (سجل حركات كامل)
grant update (category_id, name, description, pricing_mode, price_iqd, track_stock, low_stock_threshold,
  has_variants, extra_options, request_fields, stage_id, grade_id, subject_id, teacher_name, author,
  cover_path, is_featured, is_visible, sort, archived_at) on public.products to authenticated;
grant update (name, color, color_hex, size, sku, price_iqd, is_active, sort) on public.product_variants to authenticated;

create policy categories_read on public.categories for select to anon, authenticated
  using (is_visible or private.has_perm('catalog'));
create policy categories_write on public.categories for all to authenticated
  using (private.has_perm('catalog')) with check (private.has_perm('catalog'));

create policy services_read on public.services for select to anon, authenticated
  using ((is_visible and archived_at is null) or private.has_perm('catalog') or private.has_perm('orders'));
create policy services_write on public.services for all to authenticated
  using (private.has_perm('catalog')) with check (private.has_perm('catalog'));

create policy service_options_read on public.service_options for select to anon, authenticated
  using (is_visible or private.has_perm('catalog'));
create policy service_options_write on public.service_options for all to authenticated
  using (private.has_perm('catalog')) with check (private.has_perm('catalog'));

create policy stages_read on public.education_stages for select to anon, authenticated using (true);
create policy stages_write on public.education_stages for all to authenticated
  using (private.has_perm('catalog')) with check (private.has_perm('catalog'));
create policy grades_read on public.grades for select to anon, authenticated using (true);
create policy grades_write on public.grades for all to authenticated
  using (private.has_perm('catalog')) with check (private.has_perm('catalog'));
create policy subjects_read on public.subjects for select to anon, authenticated using (true);
create policy subjects_write on public.subjects for all to authenticated
  using (private.has_perm('catalog')) with check (private.has_perm('catalog'));

create policy products_read on public.products for select to anon, authenticated
  using ((is_visible and archived_at is null)
         or private.has_perm('catalog') or private.has_perm('inventory') or private.has_perm('orders'));
create policy products_write on public.products for all to authenticated
  using (private.has_perm('catalog')) with check (private.has_perm('catalog'));

create policy variants_read on public.product_variants for select to anon, authenticated
  using (is_active or private.has_perm('catalog') or private.has_perm('inventory'));
create policy variants_write on public.product_variants for all to authenticated
  using (private.has_perm('catalog')) with check (private.has_perm('catalog'));

create policy product_images_read on public.product_images for select to anon, authenticated using (true);
create policy product_images_write on public.product_images for all to authenticated
  using (private.has_perm('catalog')) with check (private.has_perm('catalog'));

create policy pricing_read on public.printing_price_rules for select to anon, authenticated
  using (is_active or private.has_perm('pricing'));
create policy pricing_write on public.printing_price_rules for all to authenticated
  using (private.has_perm('pricing')) with check (private.has_perm('pricing'));

create policy zones_read on public.delivery_zones for select to anon, authenticated
  using (is_active or private.has_perm('delivery'));
create policy zones_write on public.delivery_zones for all to authenticated
  using (private.has_perm('delivery')) with check (private.has_perm('delivery'));

create policy banners_read on public.banners for select to anon, authenticated
  using ((is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()))
         or private.has_perm('content'));
create policy banners_write on public.banners for all to authenticated
  using (private.has_perm('content')) with check (private.has_perm('content'));

-- ---------------------------------------------------------------------
-- العناوين: للمالك فقط
-- ---------------------------------------------------------------------
grant select, insert, update, delete on public.addresses to authenticated;
create policy addresses_own on public.addresses for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy addresses_staff_read on public.addresses for select to authenticated
  using (private.has_perm('customers'));

-- ---------------------------------------------------------------------
-- الطلبات وما يتبعها: قراءة فقط (الكتابة عبر الدوال)
-- ---------------------------------------------------------------------
create or replace function private.can_see_order(p_order uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orders o where o.id = p_order and o.user_id = (select auth.uid()))
      or private.has_perm('orders');
$$;
grant execute on function private.can_see_order(uuid) to authenticated;

grant select on public.orders, public.order_items, public.order_status_history,
  public.quotes, public.quote_items, public.payments to authenticated;

create policy orders_read on public.orders for select to authenticated
  using (user_id = (select auth.uid()) or private.has_perm('orders')
         or private.has_perm('quotes') or private.has_perm('messages'));
create policy order_items_read on public.order_items for select to authenticated
  using (private.can_see_order(order_id) or private.has_perm('quotes'));
create policy order_status_history_read on public.order_status_history for select to authenticated
  using (private.can_see_order(order_id));
create policy quotes_read on public.quotes for select to authenticated
  using (private.can_see_order(order_id) or private.has_perm('quotes'));
create policy quote_items_read on public.quote_items for select to authenticated
  using (exists (select 1 from public.quotes q where q.id = quote_id
                  and (private.can_see_order(q.order_id) or private.has_perm('quotes'))));
create policy payments_read on public.payments for select to authenticated
  using (private.can_see_order(order_id));

-- ملفات الطلبات: المالك يرفع ويحذف غير المرتبط؛ الموظف المخول يقرأ
grant select on public.order_files to authenticated;
grant insert (path, original_name, mime_type, size_bytes) on public.order_files to authenticated;
grant delete on public.order_files to authenticated;
create policy order_files_read on public.order_files for select to authenticated
  using (owner_id = (select auth.uid()) or private.has_perm('orders'));
create policy order_files_insert on public.order_files for insert to authenticated
  with check (owner_id = (select auth.uid())
              and status = 'uploaded' and order_id is null
              and split_part(path, '/', 1) = (select auth.uid())::text);
create policy order_files_delete on public.order_files for delete to authenticated
  using (owner_id = (select auth.uid()) and status = 'uploaded');

-- المحادثة
grant select on public.messages to authenticated;
grant insert (order_id, body) on public.messages to authenticated;
create policy messages_read on public.messages for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid()))
         or private.has_perm('messages') or private.has_perm('orders'));
create policy messages_insert on public.messages for insert to authenticated
  with check (
    (exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())))
    or private.has_perm('messages'));

-- الملاحظات الداخلية: للموظفين فقط ولا تظهر للزبون أبدًا
grant select on public.internal_order_notes to authenticated;
grant insert (order_id, body) on public.internal_order_notes to authenticated;
create policy internal_notes_read on public.internal_order_notes for select to authenticated
  using (private.has_perm('orders') or private.has_perm('messages'));
create policy internal_notes_insert on public.internal_order_notes for insert to authenticated
  with check ((private.has_perm('orders') or private.has_perm('messages')) and author_id = (select auth.uid()));

-- الإشعارات ورموز الأجهزة: للمالك فقط
grant select on public.notifications, public.push_tokens to authenticated;
create policy notifications_own on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy push_tokens_own on public.push_tokens for select to authenticated
  using (user_id = (select auth.uid()));

-- حركات المخزون
grant select on public.inventory_movements to authenticated;
create policy inventory_read on public.inventory_movements for select to authenticated
  using (private.has_perm('inventory'));
