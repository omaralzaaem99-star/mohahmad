-- حذف البيانات التجريبية قبل الإطلاق — شغّله من SQL Editor مرة واحدة.
-- يحذف فقط الصفوف المعلّمة is_demo = true. الطلبات الحقيقية تبقى بلقطاتها.
begin;
delete from public.service_options where is_demo;
delete from public.product_variants where is_demo
  and id not in (select variant_id from public.order_items where variant_id is not null);
update public.product_variants set is_active = false where is_demo;
delete from public.products where is_demo
  and id not in (select product_id from public.order_items where product_id is not null);
update public.products set archived_at = now(), is_visible = false where is_demo and archived_at is null;
delete from public.services where is_demo
  and id not in (select service_id from public.order_items where service_id is not null);
update public.services set archived_at = now(), is_visible = false where is_demo and archived_at is null;
delete from public.printing_price_rules where is_demo;
delete from public.delivery_zones where is_demo;
delete from public.banners where is_demo;
commit;
-- بعد الحذف: أضف أسعار الطباعة ومناطق التوصيل الحقيقية من لوحة الإدارة.
