-- =====================================================================
-- اختبارات قاعدة بيانات مكتب ريتاج (psql)
-- تشغيل محلي: ./supabase/tests/run_local.sh
-- تشغيل على Supabase محلي: psql "$DB_URL" -f supabase/tests/database/retaj_test.sql
-- (على قاعدة اختبار فقط: ينشئ مستخدمين وطلبات وهمية)
-- =====================================================================
\set ON_ERROR_STOP 1
\pset pager off
set client_min_messages = warning;

drop schema if exists tests cascade;
create schema tests;
create table tests.results (id serial, ok boolean, msg text);
grant usage on schema tests to anon, authenticated, service_role;
grant insert, select on tests.results to anon, authenticated, service_role;
grant usage on sequence tests.results_id_seq to anon, authenticated, service_role;

create function tests.check(p_ok boolean, p_msg text) returns void language sql as $$
  insert into tests.results (ok, msg) values (coalesce(p_ok, false), p_msg);
$$;
create function tests.throws(p_sql text, p_like text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    perform tests.check(sqlerrm like p_like, p_msg || case when sqlerrm like p_like then '' else ' (got: ' || sqlerrm || ')' end);
    return;
  end;
  perform tests.check(false, p_msg || ' (no error raised)');
end $$;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, false);
  execute 'set role authenticated';
end $$;
create function tests.logout() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', false);
end $$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

-- المستخدمون
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set S '''55555555-0000-0000-0000-000000000003'''
\set X '''99999999-0000-0000-0000-000000000004'''
\set C '''cccccccc-0000-0000-0000-000000000005'''

insert into auth.users (id, phone) values (:A, '9647701234567'), (:B, '9647811111111');
-- حسابات الموظفين تُنشأ من الخادم بتأكيد البريد (admin-staff) فلا يمنعها إيقاف دخول البريد
insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data) values (:S, 'staff@example.test', now(), '{"retaj_staff": true}'), (:X, 'owner@example.test', now(), '{"retaj_staff": true}'), (:C, 'catalog@example.test', now(), '{"retaj_staff": true}');

select tests.check((select phone from public.profiles where id = :A) = '+9647701234567', 'trigger creates profile with E.164 phone');
select tests.check((select count(*) from public.profiles where id = :A) = 1, 'exactly one profile per auth user');

select private.bootstrap_first_admin('owner@example.test');
select tests.throws($$select private.bootstrap_first_admin('owner@example.test')$$, '%يوجد مدير%', 'bootstrap admin works only once');
insert into public.user_roles (user_id, role, email) values (:S, 'staff', 'staff@example.test'), (:C, 'staff', 'catalog@example.test');
insert into public.staff_permissions values (:S, 'orders'), (:S, 'quotes'), (:S, 'messages'), (:C, 'catalog');

-- ---------------------------------------------------------------------
-- الملف الشخصي
-- ---------------------------------------------------------------------
select tests.login(:A);
select tests.throws($$select public.place_order('{"idempotency_key":"00000000-0000-0000-0000-0000000000aa","fulfillment":"pickup","items":[{"kind":"product"}]}')$$,
  'PROFILE_INCOMPLETE', 'order blocked until profile completed');
select tests.throws($$select public.complete_profile('أحمد علي', '1999-01-01')$$, 'TERMS_VERSION_MISMATCH', 'terms version must match current');
select tests.throws($$select public.complete_profile(' ', '2026-11-01')$$, 'INVALID_NAME', 'empty name rejected');
select public.complete_profile('  أحمد   علي ', '2026-11-01');
select tests.check((select full_name from public.profiles where id = :A) = 'أحمد علي', 'name normalized and saved');
select terms_accepted_at as first_terms_at from public.profiles where id = :A \gset
select public.complete_profile('أحمد علي حسن', '2026-11-01');
select tests.check((select full_name = 'أحمد علي حسن' and terms_accepted_at = :'first_terms_at'::timestamptz
                      and phone = '+9647701234567' from public.profiles where id = :A),
  'second complete_profile updates name only, keeps phone and acceptance time');
select tests.throws($$update public.profiles set phone = '+9640000000000' where id = auth.uid()$$, '%permission denied%', 'customer cannot change verified phone via profiles');
select tests.throws($$insert into public.user_roles (user_id, role) values (auth.uid(), 'admin')$$, '%permission denied%', 'customer cannot grant self a role');
select tests.throws($$select public.set_staff_access(auth.uid(), 'admin', '{}', true, null)$$, 'FORBIDDEN', 'customer cannot call set_staff_access');
select tests.throws($$select public.dashboard_stats()$$, 'FORBIDDEN', 'customer cannot read dashboard stats');
select tests.throws($$select public.report_summary(now() - interval '1 day', now())$$, 'FORBIDDEN', 'customer cannot read reports');
select tests.check((select role from public.my_access() as a(x), lateral (select x ->> 'role' as role) r) = 'customer', 'my_access reports customer');
select tests.logout();

select tests.login(:B);
select public.complete_profile('زينب محمد', '2026-11-01');
select tests.logout();

-- ---------------------------------------------------------------------
-- طلب منتجات: أسعار الخادم، متغيرات، خيارات، خصم المخزون، منع التكرار
-- ---------------------------------------------------------------------
select v.id as blue_id, p.id as notebook_id from public.product_variants v join public.products p on p.id = v.product_id
 where p.name like 'دفتر سلك%' and v.name = 'أزرق' \gset
select id as booklet_id from public.products where name like 'ملزمة الرياضيات%' \gset
select stock_qty as booklet_stock from public.products where id = :'booklet_id' \gset

select tests.login(:A);
select public.place_order(jsonb_build_object(
  'idempotency_key', '11111111-1111-1111-1111-111111111111',
  'fulfillment', 'pickup',
  'items', jsonb_build_array(
    jsonb_build_object('kind', 'product', 'product_id', :'notebook_id', 'variant_id', :'blue_id', 'quantity', 2,
                       'unit_price_iqd', 1),  -- السعر القادم من العميل يُتجاهل
    jsonb_build_object('kind', 'product', 'product_id', :'booklet_id', 'quantity', 1, 'selected_options', jsonb_build_array('spiral'))
  ))) ->> 'order_id' as order1 \gset
select tests.check((select subtotal_iqd = 10000 and total_iqd = 10000 and total_is_final and not needs_quote
                      from public.orders where id = :'order1'), 'product order priced on server: 2×1500 + (6000+1000)');
select tests.check((select order_number ~ '^RT-[0-9]{4}-[0-9]{5}$' from public.orders where id = :'order1'), 'order number format');
select tests.check((select options_snapshot -> 'extras' -> 0 ->> 'label' = 'تجليد حلزوني' from public.order_items
                     where order_id = :'order1' and product_id = :'booklet_id'), 'item snapshot keeps selected option label');
select (public.place_order(jsonb_build_object(
  'idempotency_key', '11111111-1111-1111-1111-111111111111', 'fulfillment', 'pickup',
  'items', jsonb_build_array(jsonb_build_object('kind', 'product', 'product_id', :'booklet_id', 'quantity', 1))))) as dup \gset
select tests.check((:'dup'::jsonb ->> 'duplicate')::boolean and (:'dup'::jsonb ->> 'order_id') = :'order1', 'same idempotency key returns same order');
select tests.check((select count(*) = 1 from public.orders where idempotency_key = '11111111-1111-1111-1111-111111111111'), 'no duplicate order rows');
select tests.throws(format($$select public.place_order('{"idempotency_key":"22222222-2222-2222-2222-222222222222","fulfillment":"pickup","items":[{"kind":"product","product_id":"%s","quantity":999}]}')$$, :'booklet_id'),
  'OUT_OF_STOCK', 'cannot order more than stock');
select tests.throws(format($$select public.place_order('{"idempotency_key":"22222222-2222-2222-2222-222222222223","fulfillment":"pickup","items":[{"kind":"product","product_id":"%s","quantity":1}]}')$$, :'notebook_id'),
  'VARIANT_REQUIRED', 'variant required for products with variants');
select tests.throws(format($$select public.place_order('{"idempotency_key":"22222222-2222-2222-2222-222222222224","fulfillment":"pickup","items":[{"kind":"product","product_id":"%s","quantity":1,"selected_options":["gold_cover"]}]}')$$, :'booklet_id'),
  'OPTION_UNAVAILABLE', 'unknown extra option rejected');
select tests.logout();
select tests.check((select stock_qty from public.product_variants where id = :'blue_id') = 18, 'variant stock deducted once (20 → 18)');
select tests.check((select stock_qty from public.products where id = :'booklet_id') = :booklet_stock - 1, 'booklet stock deducted once');
select tests.check(not exists (select 1 from public.orders where idempotency_key = '22222222-2222-2222-2222-222222222222'), 'failed order fully rolled back');

-- ---------------------------------------------------------------------
-- طباعة: رفع ملف، فحص، تسعير الوجهين والنطاقات، توصيل
-- ---------------------------------------------------------------------
select tests.check(private.count_page_range('1-5,8,10', 12) = 7, 'page range 1-5,8,10 = 7 pages');
select tests.check(private.count_page_range('١-٥، ٣ ,8', 12) = 6, 'arabic digits/comma and overlap handled');
select tests.check(private.count_page_range('', 12) = 12, 'empty range = all pages');
select tests.throws($$select private.count_page_range('5-2', 12)$$, 'INVALID_PAGE_RANGE', 'reversed range rejected');
select tests.throws($$select private.count_page_range('1-20', 12)$$, 'INVALID_PAGE_RANGE', 'range beyond page count rejected');
select tests.throws($$select private.count_page_range('1;2', 12)$$, 'INVALID_PAGE_RANGE', 'bad characters rejected');
select tests.check((private.price_print('{"paper_size":"A4","color_mode":"bw","sides":"single","paper_type":"normal","copies":1}', 1) ->> 'line_total_iqd')::int = 250,
  'minimum charge applied (1 page × 100 → 250)');
select tests.check((private.price_print('{"paper_size":"A4","color_mode":"color","sides":"single","paper_type":"normal","copies":3,"page_range":"2-4"}', 10) ->> 'line_total_iqd')::int = 4500,
  'per_page: 3 pages × 3 copies × 500 = 4500');
select tests.throws($$select private.price_print('{"paper_size":"A3","color_mode":"bw","sides":"double","paper_type":"normal","copies":1}', 3)$$,
  'PRINT_OPTION_UNAVAILABLE', 'disabled print combination rejected');

select tests.login(:A);
insert into public.order_files (path, original_name, mime_type, size_bytes)
values ('aaaaaaaa-0000-0000-0000-000000000001/f1/lecture.pdf', 'lecture.pdf', 'application/pdf', 120000)
returning id as file1 \gset
insert into public.order_files (path, original_name, mime_type, size_bytes)
values ('aaaaaaaa-0000-0000-0000-000000000001/f2/report.docx', 'report.docx',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 50000)
returning id as file2 \gset
select tests.throws($$insert into public.order_files (path, original_name, mime_type, size_bytes)
  values ('bbbbbbbb-0000-0000-0000-000000000002/x/a.pdf', 'a.pdf', 'application/pdf', 10)$$, '%row-level security%', 'cannot register file under another user folder');
select tests.throws(format($$update public.order_files set page_count = 1 where id = '%s'$$, :'file1'), '%permission denied%', 'customer cannot set page_count');
select tests.logout();

-- وظيفة inspect-file (service role) تكتب نتيجة الفحص
update public.order_files set page_count = 10, is_encrypted = false, is_corrupt = false, inspected_at = now() where id = :'file1';
update public.order_files set inspected_at = now() where id = :'file2';
select id as zone_id, fee_iqd as zone_fee from public.delivery_zones where area = 'الكرادة' \gset

select tests.login(:A);
select public.place_order(jsonb_build_object(
  'idempotency_key', '33333333-3333-3333-3333-333333333333',
  'fulfillment', 'delivery',
  'address', jsonb_build_object('recipient_name', 'أم أحمد', 'recipient_phone', '+9647709999999',
     'zone_id', :'zone_id', 'address_line', 'شارع 52 قرب الجامع', 'landmark', 'مقابل الصيدلية'),
  'items', jsonb_build_array(jsonb_build_object('kind', 'print', 'file_id', :'file1',
     'print_config', jsonb_build_object('paper_size', 'A4', 'color_mode', 'bw', 'sides', 'double',
        'paper_type', 'normal', 'copies', 2, 'page_range', '1-5,8,10', 'finishing', jsonb_build_array('spiral'))))
)) ->> 'order_id' as order2 \gset
select tests.check((select subtotal_iqd = 4200 and delivery_fee_iqd = :zone_fee and total_iqd = 4200 + :zone_fee
                      and recipient_phone = '+9647709999999' from public.orders where id = :'order2'),
  'double-sided per_sheet: 7 pages→4 sheets×2 copies×150 + spiral 2×1500 = 4200, plus zone fee');
select tests.check((select (options_snapshot ->> 'sheets')::int = 8 and (options_snapshot ->> 'printed_pages')::int = 14
                      from public.order_items where order_id = :'order2'), 'breakdown stores sheets and printed pages');
select tests.check((select status = 'attached' and order_id = :'order2' from public.order_files where id = :'file1'), 'file attached to order');
select tests.throws(format($$select public.place_order('{"idempotency_key":"44444444-4444-4444-4444-444444444444","fulfillment":"pickup","items":[{"kind":"print","file_id":"%s","print_config":{"paper_size":"A4","color_mode":"bw","sides":"single","paper_type":"normal","copies":1}}]}')$$, :'file1'),
  'FILE_NOT_AVAILABLE', 'attached file cannot be reused in another order');
delete from public.order_files where id = :'file1';
select tests.check(exists (select 1 from public.order_files where id = :'file1'), 'attached file row cannot be deleted by customer');

select public.place_order(jsonb_build_object(
  'idempotency_key', '55555555-5555-5555-5555-555555555555', 'fulfillment', 'pickup',
  'items', jsonb_build_array(jsonb_build_object('kind', 'print', 'file_id', :'file2',
     'print_config', jsonb_build_object('paper_size', 'A4', 'color_mode', 'bw', 'sides', 'single', 'paper_type', 'normal', 'copies', 1))))
) ->> 'order_id' as order3 \gset
select tests.check((select needs_quote and not total_is_final and total_iqd = 0 from public.orders where id = :'order3'),
  'Word file → needs quote, total not final, no guessed pages');
select tests.logout();

-- ---------------------------------------------------------------------
-- عزل البيانات بين الزبائن
-- ---------------------------------------------------------------------
select tests.login(:B);
select tests.check((select count(*) from public.orders) = 0, 'customer B sees none of A orders');
select tests.check((select count(*) from public.order_files) = 0, 'customer B sees none of A files');
select tests.check((select count(*) from public.notifications) = 0, 'customer B sees none of A notifications');
select tests.throws(format($$insert into public.messages (order_id, body) values ('%s', 'hi')$$, :'order1'), '%FORBIDDEN%', 'B cannot message on A order');
select tests.throws(format($$select public.cancel_my_order('%s', 'test')$$, :'order1'), 'ORDER_NOT_FOUND', 'B cannot cancel A order');
select tests.throws(format($$select public.get_reorder_items('%s')$$, :'order1'), 'ORDER_NOT_FOUND', 'B cannot reorder A order');
select tests.logout();

select tests.login(:A);
select tests.check((select count(*) from public.notifications where type = 'order_received') = 3, 'A got order_received notifications');
insert into public.messages (order_id, body) values (:'order1', 'متى يجهز الطلب؟');
select tests.check((select sender_role = 'customer' and sender_id = :A from public.messages where order_id = :'order1'), 'message sender forced from session');
select tests.check((select count(*) from public.internal_order_notes) = 0, 'customer cannot read internal notes');
select tests.throws(format($$insert into public.internal_order_notes (order_id, body) values ('%s', 'x')$$, :'order1'), '%row-level security%', 'customer cannot write internal notes');
select tests.throws($$select * from public.list_customers()$$, 'FORBIDDEN', 'customer cannot list customers');
select tests.logout();

-- تخزين الملفات
select tests.login(:A);
insert into storage.objects (bucket_id, name) values ('customer-files', 'aaaaaaaa-0000-0000-0000-000000000001/f1/lecture.pdf');
select tests.throws($$insert into storage.objects (bucket_id, name) values ('customer-files', 'bbbbbbbb-0000-0000-0000-000000000002/z/a.pdf')$$,
  '%row-level security%', 'cannot upload into another user folder');
select tests.throws($$insert into storage.objects (bucket_id, name) values ('catalog', 'products/x.png')$$, '%row-level security%', 'customer cannot write catalog images');
delete from storage.objects where name = 'aaaaaaaa-0000-0000-0000-000000000001/f1/lecture.pdf';
select tests.check(exists (select 1 from storage.objects where name = 'aaaaaaaa-0000-0000-0000-000000000001/f1/lecture.pdf'), 'attached file object cannot be deleted by owner');
select tests.logout();
select tests.login(:B);
select tests.check((select count(*) from storage.objects where bucket_id = 'customer-files') = 0, 'B cannot read A storage objects');
select tests.logout();
select tests.login(:S);
select tests.check((select count(*) from storage.objects where bucket_id = 'customer-files') = 1, 'staff with orders permission can read customer files');
select tests.logout();

set role anon;
select tests.check((select count(*) from public.products) > 0, 'anon can browse products');
select tests.throws($$select count(*) from public.orders$$, '%permission denied%', 'anon has no access to orders table');
select tests.throws($$select count(*) from public.order_files$$, '%permission denied%', 'anon has no access to files table');
select tests.throws($$select public.place_order('{}')$$, '%permission denied%', 'anon cannot call place_order');
reset role;

-- ---------------------------------------------------------------------
-- الموظف: الحالات وعروض الأسعار والملاحظات
-- ---------------------------------------------------------------------
select tests.login(:S);
select tests.check((select count(*) from public.orders) = 3, 'staff sees all orders');
select public.update_order_status(:'order1', 'confirmed', null);
select tests.throws(format($$select public.update_order_status('%s', 'completed', null)$$, :'order1'), 'INVALID_TRANSITION', 'cannot jump confirmed → completed');
select tests.throws(format($$select public.update_order_status('%s', 'out_for_delivery', null)$$, :'order1'), 'INVALID_TRANSITION', 'pickup order cannot go out for delivery');
select public.update_order_status(:'order1', 'in_progress', null);
select public.update_order_status(:'order1', 'ready_for_pickup', null);
select public.record_payment(:'order1', 'paid', null);
select public.update_order_status(:'order1', 'completed', null);
select tests.check((select status = 'completed' and payment_status = 'paid' and completed_at is not null from public.orders where id = :'order1'), 'order completed and paid');
select tests.throws(format($$select public.update_order_status('%s', 'confirmed', null)$$, :'order3'), 'QUOTE_REQUIRED', 'needs-quote order cannot be confirmed without accepted quote');
select tests.throws(format($$select public.update_order_status('%s', 'cancelled', null)$$, :'order3'), 'CANCEL_REASON_REQUIRED', 'cancel needs reason');
insert into public.internal_order_notes (order_id, body) values (:'order3', 'الزبون يريد التسليم صباحًا');
insert into public.messages (order_id, body) values (:'order1', 'طلبك جاهز، تفضل');
select tests.check((select sender_role = 'staff' from public.messages where order_id = :'order1' and body like 'طلبك جاهز%'), 'staff message role set by server');
select id as order3_item from public.order_items where order_id = :'order3' \gset
select (public.send_quote(:'order3', jsonb_build_array(
   jsonb_build_object('order_item_id', :'order3_item', 'description', 'طباعة report.docx — 18 صفحة', 'quantity', 18, 'unit_price_iqd', 100)),
   null, 'السعر بعد تحويل الملف', null)).id as quote1 \gset
select tests.check((select status = 'awaiting_customer_approval' from public.orders where id = :'order3'), 'sending quote moves order to awaiting approval');
select tests.throws($$update public.quotes set total_iqd = 1$$, '%permission denied%', 'quotes immutable outside RPC');
update public.printing_price_rules set unit_price_iqd = 1;
select tests.logout();
select tests.check((select unit_price_iqd from public.printing_price_rules where code = 'spiral') = 1500, 'staff without pricing permission cannot change prices');

select tests.login(:C);
select tests.throws(format($$update public.products set stock_qty = 999 where id = '%s'$$, :'booklet_id'), '%permission denied%', 'stock cannot be edited directly (only via movements)');
update public.products set price_iqd = 6500 where id = :'booklet_id';
select tests.throws(format($$select public.adjust_inventory('%s', null, 5, 'restock', null)$$, :'booklet_id'), 'FORBIDDEN', 'catalog staff without inventory permission cannot adjust stock');
select tests.throws(format($$select public.update_order_status('%s', 'confirmed', null)$$, :'order2'), 'FORBIDDEN', 'catalog staff cannot change order status');
select tests.logout();
select tests.check((select unit_price_iqd from public.order_items where order_id = :'order1' and product_id = :'booklet_id') = 7000,
  'catalog price change does not alter past order snapshot');
select tests.check(exists (select 1 from public.activity_logs where entity = 'products' and actor_id = :C), 'activity log records catalog edit');

-- الزبون يقبل العرض
select tests.login(:A);
select tests.check((select count(*) from public.notifications where type = 'quote') = 1, 'customer notified about quote');
select tests.check((select count(*) from public.notifications where type = 'message') = 1, 'customer notified about staff message');
select public.respond_to_quote(:'quote1', true, null);
select tests.check((select status = 'confirmed' and total_iqd = 1800 and total_is_final and accepted_quote_id = :'quote1'
                      from public.orders where id = :'order3'), 'accepting quote confirms order with quoted total');
select tests.throws(format($$select public.respond_to_quote('%s', false, null)$$, :'quote1'), 'QUOTE_NOT_PENDING', 'cannot respond twice');
select tests.logout();

-- تعديل عرض مقبول يحتاج موافقة جديدة ويحفظ النسخ
select tests.login(:S);
select (public.send_quote(:'order3', jsonb_build_array(
   jsonb_build_object('description', 'طباعة report.docx — 18 صفحة', 'quantity', 18, 'unit_price_iqd', 100),
   jsonb_build_object('description', 'تجليد حراري', 'quantity', 1, 'unit_price_iqd', 2000)),
   null, null, null)).id as quote2 \gset
select tests.check((select status from public.quotes where id = :'quote1') = 'superseded'
   and (select status = 'awaiting_customer_approval' and not total_is_final from public.orders where id = :'order3'),
  'revising accepted quote supersedes v1 and requires new approval');
select tests.logout();
select tests.login(:A);
select tests.throws(format($$select public.respond_to_quote('%s', true, null)$$, :'quote1'), 'QUOTE_NOT_PENDING', 'old quote version cannot be accepted');
select public.respond_to_quote(:'quote2', false, 'السعر مرتفع');
select tests.check((select status = 'pending_review' from public.orders where id = :'order3'), 'rejecting quote returns order to review');
select tests.logout();

-- ---------------------------------------------------------------------
-- الإلغاء وإرجاع المخزون مرة واحدة
-- ---------------------------------------------------------------------
select stock_qty as blue_before from public.product_variants where id = :'blue_id' \gset
select tests.login(:A);
select public.place_order(jsonb_build_object('idempotency_key', '66666666-6666-6666-6666-666666666666', 'fulfillment', 'pickup',
  'items', jsonb_build_array(jsonb_build_object('kind', 'product', 'product_id', :'notebook_id', 'variant_id', :'blue_id', 'quantity', 3)))) ->> 'order_id' as order4 \gset
select tests.logout();
select tests.check((select stock_qty from public.product_variants where id = :'blue_id') = :blue_before - 3, 'stock reserved on order');
select tests.login(:A);
select tests.throws(format($$select public.cancel_my_order('%s', '')$$, :'order4'), 'CANCEL_REASON_REQUIRED', 'customer cancel requires reason');
select public.cancel_my_order(:'order4', 'غيرت رأيي');
select tests.throws(format($$select public.cancel_my_order('%s', 'again')$$, :'order4'), 'CANNOT_CANCEL_NOW', 'cannot cancel twice');
select tests.throws(format($$select public.cancel_my_order('%s', 'late')$$, :'order1'), 'CANNOT_CANCEL_NOW', 'completed order cannot be cancelled by customer');
select tests.logout();
select tests.check((select stock_qty from public.product_variants where id = :'blue_id') = :blue_before, 'stock restored after cancel');
select tests.check(private.restore_order_stock(:'order4') = 0, 'second restore is a no-op');
select tests.check((select stock_qty from public.product_variants where id = :'blue_id') = :blue_before, 'stock not doubled');

select tests.login(:S);
select public.update_order_status(:'order2', 'cancelled', 'الزبون اعتذر هاتفيًا');
select tests.throws(format($$select public.update_order_status('%s', 'in_progress', null)$$, :'order2'), 'INVALID_TRANSITION', 'cancelled is terminal');
select tests.logout();

-- ---------------------------------------------------------------------
-- المدير
-- ---------------------------------------------------------------------
select tests.login(:X);
select tests.throws(format($$select public.set_staff_access('%s', 'staff', '{}', true, null)$$, :X), 'LAST_ADMIN', 'cannot demote last admin');
select public.set_staff_access(:S, 'staff', array['orders', 'quotes', 'messages', 'reports']::public.staff_permission[], true, 'سارة');
select tests.check((select count(*) from public.staff_permissions where user_id = :S) = 4, 'admin updates staff permissions');
select tests.check((public.dashboard_stats() ->> 'pending_review')::int >= 1, 'dashboard stats for admin');
select tests.check((public.report_summary(now() - interval '1 day', now() + interval '1 day') -> 'totals' ->> 'revenue_iqd')::int = 10000, 'report revenue counts completed orders');
select tests.check((select count(*) from public.list_customers()) = 2, 'customer list excludes staff');
select tests.check((select count(*) from public.activity_logs) > 0, 'admin reads activity log');
select tests.logout();
select tests.login(:S);
select tests.check((select count(*) from public.activity_logs) = 0, 'staff cannot read activity log');
select tests.logout();

-- دوال الصيانة لمفتاح الخدمة فقط
select tests.login(:X);
select tests.throws($$select * from public.files_due_for_cleanup(10)$$, '%permission denied%', 'even admin session cannot call cleanup listing');
select tests.throws($$select public.expire_quotes()$$, '%permission denied%', 'authenticated cannot call expire_quotes');
select tests.logout();
set role service_role;
select tests.check((select count(*) >= 0 from public.files_due_for_cleanup(10)), 'service role can list files due for cleanup');
reset role;

-- إرسال الإشعارات للأجهزة عبر pg_net وسر داخلي في Vault
select tests.check((select count(*) from net.requests) = 0, 'no push dispatch before vault secrets are configured');
insert into vault.decrypted_secrets values ('project_url', 'https://example.supabase.co'), ('push_webhook_secret', 's3cr3t');
select tests.login(:S);
insert into public.messages (order_id, body) values (:'order3', 'جاهز للمراجعة');
select tests.logout();
select tests.check((select count(*) = 1 and max(url) = 'https://example.supabase.co/functions/v1/send-push'
                      and max(headers ->> 'x-webhook-secret') = 's3cr3t' from net.requests),
  'new notification queues exactly one push dispatch with the secret header');
set role service_role;
select tests.check(public.verify_internal_secret('push_webhook_secret', 's3cr3t'), 'service role verifies the internal secret');
select tests.check(not public.verify_internal_secret('push_webhook_secret', 'wrong'), 'wrong internal secret rejected');
reset role;
select tests.login(:A);
select tests.throws($$select public.verify_internal_secret('push_webhook_secret', 'x')$$, '%permission denied%', 'customers cannot probe internal secrets');
select tests.logout();

-- رمز الجهاز ينتقل للحساب الجديد على نفس الجهاز
select tests.login(:A);
select public.register_push_token('ExponentPushToken[device-1]', 'android', 'Pixel');
select tests.logout();
select tests.login(:B);
select public.register_push_token('ExponentPushToken[device-1]', 'android', 'Pixel');
select tests.check((select count(*) from public.push_tokens) = 1, 'token rebound to current user');
select tests.logout();
select tests.login(:A);
select tests.check((select count(*) from public.push_tokens) = 0, 'previous user no longer owns the token');
select tests.logout();

-- ---------------------------------------------------------------------
-- طرق الدخول: SMS والبريد، تشغيل وإيقاف من الإعدادات
-- ---------------------------------------------------------------------
\set E '''eeeeeeee-0000-0000-0000-000000000006'''
\set E2 '''eeeeeeee-0000-0000-0000-000000000007'''
\set P2 '''dddddddd-0000-0000-0000-000000000008'''
begin;
set constraints all immediate;
select tests.throws($$insert into auth.users (id, email) values ('eeeeeeee-0000-0000-0000-000000000006', 'cust@example.test')$$,
  'LOGIN_METHOD_DISABLED', 'email self-signup blocked while email login is off');
commit;
-- كما يفعل Supabase Auth عند إيقاف تأكيد البريد: إدخال ثم تأكيد في نفس المعاملة، والفحص عند الحفظ
select tests.throws($q$do $x$ begin
    insert into auth.users (id, email) values ('eeeeeeee-0000-0000-0000-000000000009', 'pw@example.test');
    update auth.users set email_confirmed_at = now() where id = 'eeeeeeee-0000-0000-0000-000000000009';
    set constraints all immediate;
  end $x$ $q$,
  'LOGIN_METHOD_DISABLED', 'auto-confirmed password signup is still blocked while email login is off');
-- كما يفعل admin-staff: إدخال ثم علامة retaj_staff وتأكيد البريد في نفس المعاملة
begin;
insert into auth.users (id, email) values ('eeeeeeee-0000-0000-0000-00000000000a', 'staff2@example.test');
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"retaj_staff": true}', email_confirmed_at = now()
 where id = 'eeeeeeee-0000-0000-0000-00000000000a';
commit;
select tests.check((select count(*) from public.profiles where id = 'eeeeeeee-0000-0000-0000-00000000000a') = 1,
  'staff created by the server is allowed while email login is off');
-- التأكيد وحده لا يكفي للاستثناء (العلامة فقط)
select tests.throws($q$do $x$ begin
    insert into auth.users (id, email, email_confirmed_at) values ('eeeeeeee-0000-0000-0000-00000000000b', 'confirmed@example.test', now());
    set constraints all immediate;
  end $x$ $q$,
  'LOGIN_METHOD_DISABLED', 'confirmed email without staff marker is not exempt');
select tests.throws($$update public.store_settings set phone_login_enabled = false, email_login_enabled = false where id$$,
  '%login_method_check%', 'at least one login method must stay enabled');
update public.store_settings set email_login_enabled = true where id;
insert into auth.users (id, email) values (:E, 'Cust@Example.test');
select tests.check((select email from public.profiles where id = :E) = 'cust@example.test', 'email signup creates profile with lowercase email');
select tests.check((select phone is null and not phone_verified from public.profiles where id = :E), 'email account starts without phone');
update public.store_settings set phone_login_enabled = false where id;
begin;
set constraints all immediate;
select tests.throws($$insert into auth.users (id, phone) values ('dddddddd-0000-0000-0000-000000000008', '9647709998887')$$,
  'LOGIN_METHOD_DISABLED', 'phone self-signup blocked while SMS login is off');
commit;
insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data) values (:E2, 'newstaff@example.test', now(), '{"retaj_staff": true}');
select tests.check((select count(*) from public.profiles where id = :E2) = 1, 'server-created (staff marker) accounts are not blocked');
update public.store_settings set phone_login_enabled = true where id;

select tests.login(:E);
select tests.throws($$select public.complete_profile('زهراء علي', '2026-11-01')$$, 'CONTACT_PHONE_REQUIRED', 'email account must give a contact phone');
select tests.throws($$select public.complete_profile('زهراء علي', '2026-11-01', '0770')$$, 'INVALID_PHONE', 'contact phone must be E.164');
select public.complete_profile('زهراء علي', '2026-11-01', '+9647705550001');
select tests.check((select phone = '+9647705550001' and not phone_verified and is_complete from public.profiles where id = :E),
  'email account stores contact phone as unverified');
select public.complete_profile('زهراء علي حسن', '2026-11-01');
select tests.check((select phone from public.profiles where id = :E) = '+9647705550001', 'later completion keeps the contact phone');
select public.update_contact_phone('+9647705550002');
select tests.check((select phone from public.profiles where id = :E) = '+9647705550002', 'email account can update contact phone');
select tests.throws($$update public.profiles set phone_verified = true where id = auth.uid()$$, '%permission denied%', 'customers cannot mark their phone verified');
select tests.logout();
select tests.login(:A);
select tests.throws($$select public.update_contact_phone('+9647705550003')$$, 'PHONE_IS_VERIFIED', 'SMS accounts change phone only through verification');
select tests.check((select phone_verified from public.profiles where id = :A), 'SMS account phone is verified');
select tests.logout();
update public.store_settings set email_login_enabled = false where id;

-- =====================================================================
-- اشتراك Pro والجهات التعليمية — الرحلة كاملة
-- =====================================================================
\set PC '''f0f0f0f0-0000-0000-0000-000000000011'''
\set PN '''f0f0f0f0-0000-0000-0000-000000000012'''
\set PA '''f0f0f0f0-0000-0000-0000-000000000013'''
\set PB '''f0f0f0f0-0000-0000-0000-000000000014'''
update public.store_settings set phone_login_enabled = true where id;
insert into auth.users (id, phone) values (:PC, '9647712220001'), (:PN, '9647712220002');
-- حسابات الجهات تُنشأ من وظيفة admin-partners بعلامة الخادم وتأكيد البريد
insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data) values
  (:PA, 'school1@example.test', now(), '{"retaj_partner": true}'),
  (:PB, 'college2@example.test', now(), '{"retaj_partner": true}');
select tests.check((select count(*) from auth.users where id in (:PA, :PB)) = 2,
  'partner accounts can be created by the server even when email sign-up is off');
select tests.login(:PC);
select public.complete_profile('سارة كريم', '2026-11-01');
select tests.check((public.pro_offer() ->> 'accepting')::boolean = false, 'Pro offer hidden until the admin opens it');
select tests.throws($$select public.request_pro('00000000-0000-0000-0000-000000000000')$$, 'PRO_NOT_ACCEPTING', 'no Pro requests while Pro is off');
select tests.logout();
select tests.login(:PN);
select public.complete_profile('علي حسين', '2026-11-01');
select tests.logout();

-- المدير: جهة بحصة 10% وأخرى 15%، وإعداد Pro: 25,000 لـ 180 يومًا، خصم 50%، توصيل مجاني للكرادة فوق 10,000
select tests.login(:X);
insert into public.partners (name, kind, commission_pct, contact_name, contact_phone)
values ('مدرسة النخبة', 'school', 10, 'أ. حسن', '+9647701112223') returning id as partner1 \gset
insert into public.partners (name, kind, commission_pct) values ('كلية بغداد', 'college', 15) returning id as partner2 \gset
update public.pro_settings set price_iqd = 25000, duration_days = 180, default_discount_pct = 50, discount_scope = 'all',
  quote_discount = true, free_delivery_enabled = true, free_delivery_all_zones = false, free_delivery_min_iqd = 10000,
  accepting_requests = true where id;
insert into public.pro_free_delivery_zones (zone_id) values (:'zone_id');
insert into public.pro_discount_rules (target_type, product_id, mode) values ('product', :'notebook_id', 'exclude');
insert into public.pro_discount_rules (target_type, product_id, mode, discount_pct) values ('product', :'booklet_id', 'include', 20);
select tests.throws($$insert into public.pro_discount_rules (target_type, mode, discount_pct) values ('print', 'exclude', 30)$$,
  '%check constraint%', 'an excluded item cannot carry a discount percentage');
select tests.logout();
select tests.check(exists (select 1 from public.activity_logs where entity = 'pro_settings' and actor_id = :X),
  'Pro settings changes are recorded in the activity log');
-- ربط الحسابات بالجهات (تفعله وظيفة الخادم بعد إنشاء المستخدم)
insert into public.partner_accounts (user_id, partner_id, display_name, email)
values (:PA, :'partner1', 'مسؤول النخبة', 'school1@example.test'), (:PB, :'partner2', 'مسؤول الكلية', 'college2@example.test');

select tests.login(:S);
update public.pro_settings set price_iqd = 1 where id;
select tests.throws($$insert into public.partners (name) values ('جهة غير مخولة')$$, '%row-level security%', 'staff cannot create partners');
update public.pro_discount_rules set discount_pct = 99 where product_id = :'booklet_id';
select tests.logout();
select tests.check((select price_iqd from public.pro_settings) = 25000
   and (select discount_pct from public.pro_discount_rules where product_id = :'booklet_id') = 20,
  'staff without admin role cannot change Pro price or rules');

-- الزبون غير المشترك يرى العرض والجهات (بلا بيانات تواصل أو نسب)
select tests.login(:PN);
select public.pro_offer() as offer \gset
select tests.check((:'offer'::jsonb ->> 'price_iqd')::int = 25000 and (:'offer'::jsonb #>> '{terms,default_pct}')::int = 50
   and (:'offer'::jsonb #>> '{terms,free_delivery,min_iqd}')::int = 10000, 'offer shows price, discount and delivery conditions');
select tests.check((select count(*) from public.pro_partners(null)) = 2 and (select count(*) from public.pro_partners('نخبة')) = 1,
  'customer can search active partners');
select tests.check((select count(*) from public.partners) = 0 and (select count(*) from public.partner_accounts) = 0,
  'customer cannot read partner contacts or shares');
select public.place_order(jsonb_build_object('idempotency_key', 'f1000000-0000-0000-0000-000000000001', 'fulfillment', 'pickup',
  'items', jsonb_build_array(jsonb_build_object('kind', 'product', 'product_id', :'booklet_id', 'quantity', 1)))) as o_np \gset
select tests.check(not (:'o_np'::jsonb ->> 'pro_applied')::boolean and (:'o_np'::jsonb ->> 'pro_discount_iqd')::int = 0
   and (:'o_np'::jsonb ->> 'total_iqd')::int = 6500, 'non-subscriber pays the regular price');
select tests.logout();

-- الزبون يختار جهته ويطلب الاشتراك
select tests.login(:PC);
select tests.throws($$select public.request_pro('00000000-0000-0000-0000-000000000000')$$, 'PARTNER_UNAVAILABLE', 'unknown partner rejected');
select public.request_pro(:'partner1') as req1 \gset
select (:'req1'::jsonb ->> 'id') as req1_id \gset
select tests.check((:'req1'::jsonb ->> 'ref_number') ~ '^PRO-[0-9]{4}-[0-9]{5}$' and (:'req1'::jsonb ->> 'kind') = 'new'
   and (:'req1'::jsonb ->> 'status') = 'pending_payment', 'request gets a reference number and waits for payment');
select tests.throws(format($$select public.request_pro('%s')$$, :'partner2'), 'PRO_REQUEST_PENDING', 'a second pending request is blocked');
select tests.check((public.my_pro() ->> 'state') = 'none' and (public.my_pro() #>> '{pending,ref_number}') = (:'req1'::jsonb ->> 'ref_number'),
  'pending request visible to the customer, no subscription yet');
select public.place_order(jsonb_build_object('idempotency_key', 'f1000000-0000-0000-0000-000000000002', 'fulfillment', 'pickup',
  'items', jsonb_build_array(jsonb_build_object('kind', 'product', 'product_id', :'booklet_id', 'quantity', 1)))) as o_pre \gset
select tests.check(not (:'o_pre'::jsonb ->> 'pro_applied')::boolean, 'no discount before payment is confirmed');
select tests.throws(format($$select public.approve_pro_request('%s')$$, :'req1_id'), 'FORBIDDEN', 'customer cannot activate own request');
select tests.logout();
select tests.login(:PN);
select tests.check((select count(*) from public.pro_requests) = 0, 'another customer cannot see the request');
select tests.logout();

-- تغيير السعر ونسبة الجهة بعد الطلب لا يمس الطلب القائم
select tests.login(:X);
update public.pro_settings set price_iqd = 30000 where id;
update public.partners set commission_pct = 12 where id = :'partner1';
select tests.logout();

select tests.login(:S);
select tests.throws(format($$select public.approve_pro_request('%s')$$, :'req1_id'), 'FORBIDDEN', 'staff without subscriptions permission cannot activate');
select tests.logout();

select tests.login(:X);
select public.admin_pro_request(:'req1_id') as review \gset
select tests.check((:'review'::jsonb #>> '{request,price_iqd}')::int = 25000 and (:'review'::jsonb #>> '{request,commission_iqd}')::int = 2500
   and not (:'review'::jsonb #>> '{proposed,extends_active}')::boolean and (:'review'::jsonb #>> '{customer,full_name}') = 'سارة كريم',
  'review screen shows snapshot price 25,000, share 2,500 and the proposed period');
select public.approve_pro_request(:'req1_id', 'دفع نقدًا في المحل');
select tests.throws(format($$select public.approve_pro_request('%s')$$, :'req1_id'), 'PRO_REQUEST_NOT_PENDING', 'double activation blocked');
select tests.logout();
select tests.check((select status = 'approved' and paid_amount_iqd = 25000 and decided_by = :X and decided_at is not null
                      and period_end - period_start = interval '180 days' from public.pro_requests where id = :'req1_id'),
  'activation stores paid amount, who approved and when, and a 180-day period');
select tests.check((select count(*) = 1 and sum(amount_iqd) = 2500 from public.partner_commissions
                     where request_id = :'req1_id' and kind = 'earned' and partner_id = :'partner1'),
  'partner share recorded once: 10% of 25,000 = 2,500');
select tests.check((select status = 'active' and partner_id = :'partner1' and expires_at > now() + interval '179 days'
                      from public.pro_subscriptions where user_id = :PC), 'subscription is active for 180 days');
select tests.check(exists (select 1 from public.notifications where user_id = :PC and type = 'system' and dedupe_key = 'pro:approved:' || :'req1_id'),
  'customer notified on activation');
select tests.throws(format($$insert into public.partner_commissions (request_id, partner_id, kind, base_amount_iqd, pct, amount_iqd)
  values ('%s', '%s', 'earned', 25000, 10, 2500)$$, :'req1_id', :'partner1'), '%duplicate key%', 'database blocks a second share for the same sale');

-- الجهة ترى مجاميعها فقط
select tests.login(:PA);
select public.partner_stats(null, null) as ps1 \gset
select tests.check((:'ps1'::jsonb #>> '{all_time,commission_iqd}')::int = 2500 and (:'ps1'::jsonb #>> '{all_time,sales_count}')::int = 1
   and (:'ps1'::jsonb #>> '{all_time,unique_subscribers}')::int = 1 and (:'ps1'::jsonb #>> '{all_time,active_now}')::int = 1
   and (:'ps1'::jsonb #>> '{all_time,sales_amount_iqd}')::int = 25000, 'partner sees 1 subscriber, 1 sale, 25,000 sales and 2,500 share');
select tests.check(not ((:'ps1'::jsonb)::text like '%سارة%') and not ((:'ps1'::jsonb)::text like '%9647712220001%'),
  'partner stats contain no customer names or phones');
select tests.check((select count(*) from public.profiles) = 1 and (select count(*) from public.orders) = 0
   and (select count(*) from public.pro_requests) = 0 and (select count(*) from public.pro_subscriptions) = 0
   and (select count(*) from public.partner_commissions) = 0, 'partner account cannot read customers, orders or operations');
select tests.check((select count(*) from public.partners) = 1 and (select name from public.partners) = 'مدرسة النخبة',
  'partner account reads only its own partner');
select tests.throws($$select public.admin_pro_requests('all', null, 50, 0)$$, 'FORBIDDEN', 'partner cannot list subscription requests');
select tests.throws($$select public.pro_report(now() - interval '1 year', now())$$, 'FORBIDDEN', 'partner cannot read the admin report');
select tests.throws(format($$select public.approve_pro_request('%s')$$, :'req1_id'), 'FORBIDDEN', 'partner cannot confirm payments');
update public.partners set commission_pct = 90;
select tests.throws($$insert into public.partner_accounts (user_id, partner_id, display_name, email) values (auth.uid(), gen_random_uuid(), 'x', 'x@x.x')$$,
  '%permission denied%', 'partner cannot add accounts');
select tests.logout();
select tests.check((select commission_pct from public.partners where id = :'partner1') = 12, 'partner cannot change its share');
select tests.login(:PB);
select public.partner_stats(null, null) as ps2 \gset
select tests.check((:'ps2'::jsonb #>> '{all_time,sales_count}')::int = 0 and (:'ps2'::jsonb #>> '{partner,name}') = 'كلية بغداد',
  'other partner sees only its own zero totals');
select tests.logout();
select tests.login(:PN);
select tests.throws($$select public.partner_stats(null, null)$$, 'FORBIDDEN', 'customer has no partner stats');
select tests.logout();

-- طلب مؤهل: ملزمة 20% خاصة، دفتر مستثنى، صور شخصية 50% — التوصيل لا يستوفي الحد
select id as photos_id from public.services where slug = 'id-photos' \gset
select id as gift_quote_id from public.products where name like 'هدية مخصصة%' \gset
select tests.login(:PC);
select public.place_order(jsonb_build_object('idempotency_key', 'f1000000-0000-0000-0000-000000000003', 'fulfillment', 'delivery',
  'address', jsonb_build_object('recipient_name', 'سارة كريم', 'recipient_phone', '+9647712220001', 'zone_id', :'zone_id',
     'address_line', 'شارع 62 قرب المدرسة'),
  'items', jsonb_build_array(
    jsonb_build_object('kind', 'product', 'product_id', :'booklet_id', 'quantity', 1),
    jsonb_build_object('kind', 'product', 'product_id', :'notebook_id', 'variant_id', :'blue_id', 'quantity', 1),
    jsonb_build_object('kind', 'service', 'service_id', :'photos_id', 'quantity', 1)))) as oa \gset
select tests.check((:'oa'::jsonb ->> 'subtotal_iqd')::int = 11000 and (:'oa'::jsonb ->> 'pro_discount_iqd')::int = 2800
   and (:'oa'::jsonb ->> 'delivery_discount_iqd')::int = 0 and (:'oa'::jsonb ->> 'total_iqd')::int = 11200,
  'eligible order: 11,000 − (1,300 + 0 + 1,500) = 8,200 under the 10,000 minimum, so delivery 3,000 is charged → 11,200');
select tests.check((select pro_discount_pct = 0 and pro_discount_iqd = 0 from public.order_items
                     where order_id = (:'oa'::jsonb ->> 'order_id')::uuid and product_id = :'notebook_id'),
  'excluded product keeps the regular price');
select tests.check((select pro_discount_pct = 20 and pro_discount_iqd = 1300 from public.order_items
                     where order_id = (:'oa'::jsonb ->> 'order_id')::uuid and product_id = :'booklet_id'),
  'product-specific 20% overrides the default 50%');
select public.place_order(jsonb_build_object('idempotency_key', 'f1000000-0000-0000-0000-000000000004', 'fulfillment', 'delivery',
  'address', jsonb_build_object('recipient_name', 'سارة كريم', 'recipient_phone', '+9647712220001', 'zone_id', :'zone_id',
     'address_line', 'شارع 62 قرب المدرسة'),
  'items', jsonb_build_array(jsonb_build_object('kind', 'product', 'product_id', :'booklet_id', 'quantity', 2)))) as ob \gset
select tests.check((:'ob'::jsonb ->> 'pro_discount_iqd')::int = 2600 and (:'ob'::jsonb ->> 'delivery_discount_iqd')::int = 3000
   and (:'ob'::jsonb ->> 'total_iqd')::int = 10400, 'after discount 10,400 ≥ 10,000 in a free zone → delivery free');
select id as zone2_id from public.delivery_zones where area = 'المنصور' \gset
select public.place_order(jsonb_build_object('idempotency_key', 'f1000000-0000-0000-0000-000000000005', 'fulfillment', 'delivery',
  'address', jsonb_build_object('recipient_name', 'سارة كريم', 'recipient_phone', '+9647712220001', 'zone_id', :'zone2_id',
     'address_line', 'شارع 14 رمضان'),
  'items', jsonb_build_array(jsonb_build_object('kind', 'product', 'product_id', :'booklet_id', 'quantity', 2)))) as oz \gset
select tests.check((:'oz'::jsonb ->> 'delivery_discount_iqd')::int = 0 and (:'oz'::jsonb ->> 'total_iqd')::int = 10400 + 4000,
  'zone outside the free-delivery list pays its fee');
-- منتج يُسعّر بعد المراجعة: النسبة محفوظة والخصم يُحسب عند إرسال العرض
select public.place_order(jsonb_build_object('idempotency_key', 'f1000000-0000-0000-0000-000000000006', 'fulfillment', 'pickup',
  'items', jsonb_build_array(jsonb_build_object('kind', 'product', 'product_id', :'gift_quote_id', 'quantity', 1)))) as oc \gset
select tests.check((select pro_discount_pct = 50 and pro_discount_iqd is null and needs_quote from public.order_items
                     where order_id = (:'oc'::jsonb ->> 'order_id')::uuid), 'reviewed-price item keeps 50% for the quote, no guessed discount');
select tests.logout();
select id as oc_item from public.order_items where order_id = (:'oc'::jsonb ->> 'order_id')::uuid \gset
select tests.login(:S);
select to_jsonb(public.send_quote((:'oc'::jsonb ->> 'order_id')::uuid, jsonb_build_array(
   jsonb_build_object('order_item_id', :'oc_item', 'description', 'هدية مخصصة', 'quantity', 1, 'unit_price_iqd', 12000),
   jsonb_build_object('description', 'بطاقة إضافية', 'quantity', 1, 'unit_price_iqd', 1000)), null, null, null)) as qc \gset
select tests.check((:'qc'::jsonb ->> 'pro_discount_iqd')::int = 6000 and (:'qc'::jsonb ->> 'total_iqd')::int = 7000,
  'quote applies Pro to the linked item only: 13,000 − 6,000 = 7,000');
select tests.logout();
select tests.login(:PC);
select public.respond_to_quote((:'qc'::jsonb ->> 'id')::uuid, true, null);
select tests.check((select total_iqd = 7000 and pro_discount_iqd = 6000 and subtotal_iqd = 13000 from public.orders
                     where id = (:'oc'::jsonb ->> 'order_id')::uuid), 'accepted quote keeps the Pro discount on the order');
select tests.logout();

-- تغيير الإعدادات لا يمس مزايا المشترك الحالي
select tests.login(:X);
update public.pro_settings set default_discount_pct = 30 where id;
select tests.logout();
select tests.login(:PN);
select tests.check((public.pro_offer() #>> '{terms,default_pct}')::int = 30 and (public.pro_offer() ->> 'price_iqd')::int = 30000,
  'non-subscriber sees the new offer');
select tests.logout();
select tests.login(:PC);
select tests.check((public.my_pro() #>> '{subscription,terms,default_pct}')::int = 50, 'subscriber keeps the terms they agreed to');
select (public.place_order(jsonb_build_object('idempotency_key', 'f1000000-0000-0000-0000-000000000007', 'fulfillment', 'pickup',
  'items', jsonb_build_array(jsonb_build_object('kind', 'service', 'service_id', :'photos_id', 'quantity', 1)))) ->> 'pro_discount_iqd')::int as od \gset
select tests.check(:od = 1500, 'existing subscriber still gets 50% after the admin lowers it to 30%');
select tests.check((select total_iqd from public.orders where id = (:'oa'::jsonb ->> 'order_id')::uuid) = 11200,
  'confirmed orders are not recalculated after settings change');
select tests.logout();

-- انتهاء الاشتراك يوقف المزايا على الطلبات الجديدة
update public.pro_subscriptions set expires_at = now() - interval '1 minute', current_period_start = now() - interval '181 days' where user_id = :PC;
select tests.login(:PC);
select tests.check((public.my_pro() ->> 'state') = 'expired', 'subscription shows as expired');
select tests.check((public.my_pro() #>> '{subscription,renewal_open}')::boolean, 'an expired subscription can be renewed any time');
select (public.place_order(jsonb_build_object('idempotency_key', 'f1000000-0000-0000-0000-000000000008', 'fulfillment', 'pickup',
  'items', jsonb_build_array(jsonb_build_object('kind', 'service', 'service_id', :'photos_id', 'quantity', 1)))) ->> 'pro_applied')::boolean as oe \gset
select tests.check(not :'oe'::boolean, 'expired subscription gives no discount');
-- تجديد اشتراك منتهٍ: يبدأ من وقت التفعيل الجديد بالسعر والنسبة الحاليين
select public.request_pro(:'partner1') as req2 \gset
select (:'req2'::jsonb ->> 'id') as req2_id \gset
select tests.check((:'req2'::jsonb ->> 'kind') = 'renewal' and (:'req2'::jsonb ->> 'price_iqd')::int = 30000, 'renewal request uses the current price');
select tests.logout();
select tests.check((select commission_iqd from public.pro_requests where id = :'req2_id') = 3600, 'renewal share uses the current 12% → 3,600');
select tests.login(:X);
select public.approve_pro_request(:'req2_id', null);
select tests.logout();
select tests.check((select period_start > now() - interval '1 minute' from public.pro_requests where id = :'req2_id')
   and (select expires_at > now() + interval '179 days' and current_period_start > now() - interval '1 minute'
          from public.pro_subscriptions where user_id = :PC), 'renewing an expired subscription starts from the new activation');
select tests.login(:PC);
select (public.place_order(jsonb_build_object('idempotency_key', 'f1000000-0000-0000-0000-000000000009', 'fulfillment', 'pickup',
  'items', jsonb_build_array(jsonb_build_object('kind', 'service', 'service_id', :'photos_id', 'quantity', 1)))) ->> 'pro_discount_iqd')::int as of \gset
select tests.check(:of = 900, 'renewal adopts the new terms (30% of 3,000 = 900)');
-- تجديد اشتراك فعال يُفتح بالشهر الأخير فقط
select tests.check(not (public.my_pro() #>> '{subscription,renewal_open}')::boolean
   and (public.my_pro() #>> '{subscription,renewal_opens_at}')::timestamptz > now() + interval '140 days',
  'renewal of an active subscription stays closed until its last month');
select tests.throws(format($$select public.request_pro('%s')$$, :'partner1'), 'PRO_RENEWAL_TOO_EARLY', 'early renewal of an active subscription is refused');
select tests.logout();
select tests.check(private.pro_renewal_opens_at('2027-11-23 10:00+03') = '2027-10-23 10:00+03'::timestamptz
   and private.pro_renewal_opens_at('2027-03-31 12:00+03') = '2027-02-28 12:00+03'::timestamptz,
  'renewal opens one calendar month before expiry (Baghdad time)');
update public.pro_subscriptions set expires_at = now() + interval '20 days' where user_id = :PC;
select tests.login(:PC);
select tests.check((public.my_pro() #>> '{subscription,renewal_open}')::boolean, 'renewal opens in the last month');
-- تجديد اشتراك فعال: المدة تُضاف إلى تاريخ الانتهاء
select (public.request_pro(:'partner1') ->> 'id') as req3_id \gset
select tests.logout();
select expires_at as exp_before from public.pro_subscriptions where user_id = :PC \gset
select tests.login(:X);
select public.approve_pro_request(:'req3_id', null);
select tests.logout();
select tests.check((select period_start = :'exp_before'::timestamptz from public.pro_requests where id = :'req3_id')
   and (select expires_at = :'exp_before'::timestamptz + interval '180 days' from public.pro_subscriptions where user_id = :PC),
  'renewing an active subscription adds the duration to its end date');

-- الاسترداد: تسوية عكسية للحصة، العملية الأصلية باقية
select tests.login(:S);
select tests.throws(format($$select public.refund_pro_request('%s', 'طلب الزبون')$$, :'req3_id'), 'FORBIDDEN', 'only the admin can refund');
select tests.logout();
select tests.login(:X);
select tests.throws(format($$select public.refund_pro_request('%s', '')$$, :'req3_id'), 'REASON_REQUIRED', 'refund needs a reason');
select public.refund_pro_request(:'req3_id', 'استرداد التجديد المسبق');
select tests.throws(format($$select public.refund_pro_request('%s', 'مرة ثانية')$$, :'req3_id'), 'PRO_REFUND_NOT_ALLOWED', 'cannot refund twice');
select tests.logout();
select tests.check((select status = 'approved' and refunded_at is not null and refund_amount_iqd = 30000 from public.pro_requests where id = :'req3_id'),
  'refunded sale stays recorded, with the refund');
select tests.check((select array_agg(amount_iqd order by id) = array[3600, -3600] from public.partner_commissions where request_id = :'req3_id'),
  'refund writes a reversing share entry instead of deleting');
select tests.check((select status = 'active' and expires_at = :'exp_before'::timestamptz from public.pro_subscriptions where user_id = :PC),
  'refunding the unused renewal removes only its period');
select tests.login(:X);
select public.refund_pro_request(:'req2_id', 'استرداد الفترة الحالية');
select tests.logout();
select tests.check((select status = 'cancelled' from public.pro_subscriptions where user_id = :PC), 'refunding the current period cancels the subscription');
select tests.login(:PC);
select tests.check((public.my_pro() ->> 'state') = 'cancelled', 'customer sees the subscription as cancelled');
select tests.logout();
select tests.check((select count(*) from public.partner_commissions where request_id = :'req1_id') = 1,
  'natural expiry does not cancel an earned share');

select tests.login(:PA);
select public.partner_stats(null, null) as ps3 \gset
select tests.check((:'ps3'::jsonb #>> '{all_time,sales_count}')::int = 3 and (:'ps3'::jsonb #>> '{all_time,unique_subscribers}')::int = 1
   and (:'ps3'::jsonb #>> '{all_time,refunds_count}')::int = 2 and (:'ps3'::jsonb #>> '{all_time,commission_iqd}')::int = 2500
   and (:'ps3'::jsonb #>> '{all_time,sales_amount_iqd}')::int = 25000 and (:'ps3'::jsonb #>> '{all_time,active_now}')::int = 0,
  'renewals count as sales, not as new people; refunds net out of sales and share');
select tests.check((public.partner_stats(now() + interval '1 day', now() + interval '2 days') #>> '{period,sales_count}')::int = 0,
  'period filter limits the totals');
select tests.throws($$select public.admin_partners_overview()$$, 'FORBIDDEN', 'partner account cannot read the admin overview');
select tests.logout();
select tests.login(:X);
select tests.check((select (e ->> 'unique_subscribers')::int = 1 and (e ->> 'sales_count')::int = 3 and (e ->> 'commission_iqd')::int = 2500
                      from jsonb_array_elements(public.admin_partners_overview()) e where e ->> 'id' = :'partner1'),
  'admin overview: subscribers counted once per person, share from Pro only');
select tests.logout();

-- دفتر الجهة: الحصة من Pro فقط، والتسديد يُنقص المبلغ المطلوب
select tests.login(:X);
select public.admin_partner_ledger(:'partner1') as led1 \gset
select tests.check((:'led1'::jsonb ->> 'earned_iqd')::int = 2500 and (:'led1'::jsonb ->> 'paid_iqd')::int = 0
   and (:'led1'::jsonb ->> 'due_iqd')::int = 2500 and (:'led1'::jsonb ->> 'sales_amount_iqd')::int = 25000
   and (:'led1'::jsonb ->> 'subscribers')::int = 1 and (:'led1'::jsonb ->> 'subscriptions_count')::int = 1,
  'ledger: net Pro sales after refunds, share = sales × pct, nothing paid yet');
select tests.check((:'led1'::jsonb ->> 'sales_amount_iqd')::numeric * (:'led1'::jsonb ->> 'uniform_pct')::numeric / 100
                     = (:'led1'::jsonb ->> 'earned_iqd')::numeric,
  'ledger formula holds: sales × pct = share');
select tests.check((select coalesce(sum(amount_iqd), 0) from public.partner_commissions c
                     join public.pro_requests r on r.id = c.request_id where c.partner_id = :'partner1')
                   = (:'led1'::jsonb ->> 'earned_iqd')::int,
  'share comes only from Pro subscription requests');
select tests.throws(format($$select public.record_partner_payout('%s', 3000, null, null)$$, :'partner1'), 'PAYOUT_EXCEEDS_DUE',
  'cannot pay a partner more than is due');
select tests.throws(format($$select public.record_partner_payout('%s', 0, null, null)$$, :'partner1'), 'INVALID_AMOUNT',
  'payout must be positive');
select (public.record_partner_payout(:'partner1', 1000, null, 'تسليم نقدي للمدير')).id as payout1 \gset
select tests.check((public.admin_partner_ledger(:'partner1') ->> 'due_iqd')::int = 1500
   and (public.admin_partner_ledger(:'partner1') #>> '{payouts,0,note}') = 'تسليم نقدي للمدير',
  'payout lowers the amount due; admin sees the note');
select tests.check((select (e ->> 'due_iqd')::int = 1500 and (e ->> 'paid_iqd')::int = 1000
                           and (e ->> 'commission_pct')::numeric = (select commission_pct from public.partners where id = :'partner1')
                           and (e ->> 'uniform_pct')::numeric = 10
                      from jsonb_array_elements(public.admin_partners_overview()) e where e ->> 'id' = :'partner1'),
  'overview shows subscribers, pct, earned, paid and due per partner');
select tests.logout();
select tests.login(:PA);
select public.partner_stats(null, null) as ps4 \gset
select tests.check((:'ps4'::jsonb #>> '{ledger,due_iqd}')::int = 1500 and (:'ps4'::jsonb #>> '{ledger,subscribers}')::int = 1
   and (:'ps4'::jsonb #>> '{ledger,commission_pct}')::numeric = (:'ps4'::jsonb #>> '{partner,commission_pct}')::numeric
   and (:'ps4'::jsonb #> '{ledger,payouts,0}') ? 'amount_iqd' and (:'ps4'::jsonb #>> '{ledger,payouts,0,note}') is null,
  'partner view: subscribers, pct and amount due; payouts without internal notes');
select tests.throws(format($$select public.record_partner_payout('%s', 100, null, null)$$, :'partner1'), 'FORBIDDEN', 'partner cannot record payouts');
select tests.throws(format($$select public.admin_partner_ledger('%s')$$, :'partner2'), 'FORBIDDEN', 'partner cannot read another ledger');
select tests.throws($$select * from public.partner_payouts$$, '%permission denied%', 'payout table is closed to direct reads');
select tests.logout();
select tests.login(:S);
select tests.throws(format($$select public.delete_partner_payout(%s)$$, :'payout1'), 'FORBIDDEN', 'staff cannot delete payouts');
select tests.logout();
select tests.login(:X);
select public.delete_partner_payout(:'payout1');
select tests.check((public.admin_partner_ledger(:'partner1') ->> 'due_iqd')::int = 2500, 'deleting a mistaken payout restores the amount due');
select tests.check(exists (select 1 from public.activity_logs where entity = 'partner_payouts' and action = 'delete'),
  'payout changes are kept in the activity log');
select tests.logout();

-- الرفض بسبب، وإلغاء الزبون لطلبه
select tests.login(:PN);
select (public.request_pro(:'partner2') ->> 'id') as req4_id \gset
select tests.logout();
select tests.login(:X);
select tests.throws(format($$select public.reject_pro_request('%s', '')$$, :'req4_id'), 'REASON_REQUIRED', 'rejecting needs a reason');
select public.reject_pro_request(:'req4_id', 'لم يحضر للدفع');
select tests.logout();
select tests.check((select status = 'rejected' and reject_reason = 'لم يحضر للدفع' from public.pro_requests where id = :'req4_id')
   and not exists (select 1 from public.partner_commissions where request_id = :'req4_id'), 'rejected request earns no share');
select tests.login(:PN);
select (public.request_pro(:'partner2') ->> 'id') as req5_id \gset
select public.cancel_my_pro_request(:'req5_id');
select tests.check((public.my_pro() -> 'pending') is null or (public.my_pro() -> 'pending') = 'null'::jsonb, 'customer can withdraw a pending request');
select tests.logout();

-- النطاق «المشمول فقط» وحساب الحصة بنسبة كسرية
select tests.check(private.pro_pct('{"default_pct":40,"scope":"selected","rules":{}}', 'product', gen_random_uuid(), null, null) = 0
   and private.pro_pct(jsonb_build_object('default_pct', 40, 'scope', 'selected', 'rules', jsonb_build_object('c:' || :'zone_id', jsonb_build_object('m', 'include'))),
                       'service', gen_random_uuid(), null, :'zone_id') = 40,
  'selected scope: only included items get the discount');
select tests.check(private.pro_line_discount(1250, 3, 33) = 1236, 'rounding: floor per unit then × quantity (412 × 3)');
select tests.check(floor(25000 * 7.5 / 100)::int = 1875, 'fractional share rounds down to whole dinars');

-- مزايا Pro وأسعاره محفوظة كإصدارات
select tests.check((select count(*) >= 2 from public.pro_plan_versions) and
  (select count(distinct plan_version_id) = 2 from public.pro_requests where id in (:'req1_id', :'req2_id')),
  'each sale points to the plan version the customer agreed to');
-- حذف المنتج نهائيًا: يُمنع في طلب قيد التنفيذ، والطلبات السابقة تحتفظ بالاسم
select tests.login(:C);
insert into public.products (category_id, name, price_iqd, track_stock, cover_path)
select id, 'منتج للحذف', 750, false, 'products/del-cover.jpg' from public.categories where slug = 'stationery'
returning id as del_prod \gset
insert into public.product_images (product_id, path) values (:'del_prod', 'products/del-1.jpg');
select tests.logout();
select tests.login(:B);
select (public.place_order(jsonb_build_object('idempotency_key', 'de1e7e00-0000-0000-0000-000000000001', 'fulfillment', 'pickup',
  'items', jsonb_build_array(jsonb_build_object('kind', 'product', 'product_id', :'del_prod', 'quantity', 1)))) ->> 'order_id') as del_order \gset
select tests.logout();
select tests.login(:S);
select tests.throws(format($$select public.delete_product('%s')$$, :'del_prod'), 'FORBIDDEN', 'only catalog permission can delete products');
select tests.logout();
select tests.login(:C);
select tests.throws(format($$select public.delete_product('%s')$$, :'del_prod'), 'PRODUCT_IN_OPEN_ORDER', 'cannot delete a product in an open order');
select tests.logout();
select tests.login(:B);
select public.cancel_my_order(:'del_order', 'تجربة الحذف');
select tests.logout();
select tests.login(:C);
select public.delete_product(:'del_prod') as del_res \gset
select tests.check(not exists (select 1 from public.products where id = :'del_prod')
   and (:'del_res'::jsonb -> 'paths') @> '["products/del-cover.jpg", "products/del-1.jpg"]'::jsonb,
  'product deleted; its image paths returned for storage cleanup');
select tests.throws(format($$select public.delete_product('%s')$$, :'del_prod'), 'NOT_FOUND', 'deleting twice reports not found');
select tests.logout();
select tests.check((select product_id is null and name_snapshot = 'منتج للحذف' and line_total_iqd = 750
                      from public.order_items where order_id = :'del_order'),
  'past order keeps the deleted product name and price');

-- ---------------------------------------------------------------------
-- بوابة الدفع SwiftPay: الأسرار لا تُقرأ، والدفع يُؤكَّد من إشعار البوابة فقط
-- ---------------------------------------------------------------------
select tests.login(:S);
select tests.throws($$select public.admin_set_payment_secret('api_key', 'spi_test_abcdefgh1234')$$, 'FORBIDDEN', 'staff cannot set gateway keys');
select tests.throws($$select * from public.payment_gateway$$, '%permission denied%', 'gateway settings table is closed');
select tests.throws($$select public.swiftpay_config()$$, '%permission denied%', 'staff cannot read gateway secrets');
select tests.logout();
select tests.login(:X);
select tests.throws($$select public.admin_set_payment_secret('api_key', 'sk_live_123')$$, 'INVALID_SECRET_FORMAT', 'rejects a key that is not a SwiftPay secret key');
select public.admin_set_payment_secret('api_key', 'spi_test_abcdefgh1234') as gw1 \gset
select tests.check((:'gw1'::jsonb ->> 'api_key_hint') = 'spi_test_…1234' and (:'gw1'::jsonb ->> 'api_key_mode') = 'test'
   and (:'gw1'::jsonb ->> 'has_api_key')::boolean and position('abcdefgh' in :'gw1') = 0,
  'saved key is never returned: only a hint and the mode');
select tests.throws($$select public.admin_update_payment_gateway(true, 'https://api.example.test/v1')$$, 'GATEWAY_NOT_CONFIGURED',
  'cannot enable without the webhook signing secret');
select tests.throws($$select public.admin_update_payment_gateway(false, 'http://api.example.test')$$, 'INVALID_URL', 'API address must be https');
select public.admin_set_payment_secret('webhook_secret', 'whsec_testsigning9876') as gw2 \gset
select public.admin_update_payment_gateway(true, 'https://api.example.test/v1/') as gw3 \gset
select tests.check((:'gw3'::jsonb ->> 'active')::boolean and (:'gw3'::jsonb ->> 'api_base_url') = 'https://api.example.test/v1'
   and (select online_payment_active from public.store_settings where id),
  'enabling the gateway switches the shop to online payment');
select tests.logout();
select tests.check((public.swiftpay_config() ->> 'api_key') = 'spi_test_abcdefgh1234'
   and (public.swiftpay_config() ->> 'webhook_secret') = 'whsec_testsigning9876',
  'server functions (service role) can read the stored secrets');

-- طلب جديد بعد التفعيل: إلكتروني، ولا يبدأ تجهيزه قبل الدفع
select tests.login(:C);
insert into public.products (category_id, name, price_iqd, track_stock)
select id, 'منتج للدفع الإلكتروني', 2500, false from public.categories where slug = 'stationery'
returning id as pay_prod \gset
select tests.logout();
select tests.login(:B);
select (public.place_order(jsonb_build_object('idempotency_key', 'ba1d0000-0000-0000-0000-000000000001', 'fulfillment', 'pickup',
  'payment_method', 'online', 'items', jsonb_build_array(jsonb_build_object('kind', 'product', 'product_id', :'pay_prod', 'quantity', 2)))) ->> 'order_id') as pay_order \gset
select tests.logout();
select tests.check((select payment_method = 'online' and payment_status = 'unpaid' and total_iqd = 5000 from public.orders where id = :'pay_order'),
  'orders placed while the gateway is active are online orders');
select tests.throws(format($$select public.swiftpay_begin('%s', 'order', '%s')$$, :A, :'pay_order'), 'ORDER_NOT_FOUND',
  'a customer cannot start payment for someone else''s order');
select public.swiftpay_begin(:B, 'order', :'pay_order') as pb1 \gset
select tests.check((:'pb1'::jsonb ->> 'amount_iqd')::int = 5000 and (:'pb1'::jsonb ->> 'customer_phone') = '+9647811111111'
   and not (:'pb1'::jsonb ->> 'reuse')::boolean,
  'payment amount and phone come from the database, not the app');
select tests.throws(format($$select public.swiftpay_begin('%s', 'order', '%s')$$, :B, :'pay_order'), 'PAYMENT_IN_PROGRESS',
  'a second tap while the invoice is being created does not create a duplicate');
select public.swiftpay_attach((:'pb1'::jsonb ->> 'payment_id')::uuid, 'inv_test_1', 'https://swiftpayiq.com/pay?slug=abc', false);
select tests.check((public.swiftpay_begin(:B, 'order', :'pay_order') ->> 'pay_url') = 'https://swiftpayiq.com/pay?slug=abc',
  'reopening payment reuses the same SwiftPay page');
select tests.login(:B);
select tests.check((select count(*) = 1 and bool_and(status = 'pending') from public.online_payments where order_id = :'pay_order'),
  'customer sees their own payment attempt');
select tests.logout();
select tests.login(:A);
select tests.check((select count(*) from public.online_payments where order_id = :'pay_order') = 0, 'other customers cannot see the attempt');
select tests.logout();
select tests.login(:S);
select public.update_order_status(:'pay_order', 'confirmed', null);
select tests.throws(format($$select public.update_order_status('%s', 'in_progress', null)$$, :'pay_order'), 'PAYMENT_REQUIRED',
  'staff cannot start an unpaid online order');
select tests.logout();

select tests.check(public.swiftpay_apply_event('payment.failed:p1', 'payment.failed',
  '{"paymentId":"p1","status":"FAILED","amount":"5000","isLive":false,"invoiceId":"inv_test_1"}') = 'failed_attempt'
  and (select payment_status = 'unpaid' from public.orders where id = :'pay_order'), 'a failed attempt leaves the order unpaid');
select tests.check(public.swiftpay_apply_event('invoice.paid:p2', 'invoice.paid',
  '{"paymentId":"p2","status":"SUCCEEDED","amount":"4000","isLive":false,"invoiceId":"inv_test_1"}') = 'underpaid'
  and (select payment_status = 'unpaid' from public.orders where id = :'pay_order'), 'a smaller amount does not mark the order paid');
select tests.check(public.swiftpay_apply_event('payment.succeeded:p3', 'payment.succeeded',
  '{"paymentId":"p3","status":"SUCCEEDED","amount":"5000","isLive":true,"invoiceId":"inv_test_1"}') = 'mode_mismatch',
  'a live-mode event cannot pay a test-mode invoice');
select tests.check(public.swiftpay_apply_event('payment.succeeded:p4', 'payment.succeeded',
  '{"paymentId":"p4","status":"SUCCEEDED","amount":"5000","isLive":false,"provider":"ALQASEH","gatewayTxnId":"alq_1","invoiceId":"inv_test_1"}') = 'order_paid',
  'a signed success event pays the order');
select tests.check((select payment_status = 'paid' from public.orders where id = :'pay_order')
   and (select count(*) = 1 from public.payments where order_id = :'pay_order' and provider = 'swiftpay' and provider_ref = 'alq_1' and status = 'paid')
   and exists (select 1 from public.notifications n join public.orders o on o.user_id = n.user_id
                where o.id = :'pay_order' and n.title = 'تم استلام الدفع'),
  'payment is recorded once and the customer is notified');
select tests.check(public.swiftpay_apply_event('payment.succeeded:p4', 'payment.succeeded', '{}') = 'duplicate'
   and public.swiftpay_apply_event('invoice.paid:p4', 'invoice.paid',
     '{"paymentId":"p4","amount":"5000","isLive":false,"invoiceId":"inv_test_1"}') = 'already_paid'
   and (select count(*) = 1 from public.payments where order_id = :'pay_order' and status = 'paid'),
  'retries and the second event for the same payment do nothing');
select tests.check(public.swiftpay_apply_event('payment.succeeded:zz', 'payment.succeeded',
  '{"paymentId":"zz","amount":"5000","isLive":false,"invoiceId":"inv_unknown"}') = 'unmatched', 'unknown invoices are logged, not applied');
select tests.login(:S);
select public.update_order_status(:'pay_order', 'in_progress', null);
select tests.check((select status = 'in_progress' from public.orders where id = :'pay_order'), 'paid online order can be started');
select tests.logout();
select public.swiftpay_apply_event('payment.refunded:p4', 'payment.refunded',
  '{"paymentId":"p4","status":"REFUNDED","amount":"5000","isLive":false,"invoiceId":"inv_test_1"}') as rf1 \gset
select tests.check(:'rf1' = 'order_refunded' and (select payment_status = 'refunded' from public.orders where id = :'pay_order'),
  'a refund from SwiftPay marks the order refunded');

-- اشتراك Pro يتفعّل تلقائيًا بالدفع الإلكتروني، والحصة تُحسب كالعادة
select tests.login(:PN);
select (public.request_pro(:'partner2') ->> 'id') as req6_id \gset
select tests.logout();
select public.swiftpay_begin(:PN, 'pro', :'req6_id') as pb2 \gset
select public.swiftpay_attach((:'pb2'::jsonb ->> 'payment_id')::uuid, 'inv_test_pro', 'https://swiftpayiq.com/pay?slug=pro', false);
select tests.check(public.swiftpay_apply_event('invoice.paid:pp1', 'invoice.paid',
  format('{"paymentId":"pp1","status":"SUCCEEDED","amount":"%s","isLive":false,"invoiceId":"inv_test_pro","gatewayTxnId":"alq_pro"}',
         (:'pb2'::jsonb ->> 'amount_iqd'))::jsonb) = 'pro_approved', 'online payment activates the Pro request');
select tests.check((select status = 'approved' and decided_by is null from public.pro_requests where id = :'req6_id')
   and exists (select 1 from public.pro_payments where request_id = :'req6_id' and method = 'swiftpay')
   and exists (select 1 from public.partner_commissions where request_id = :'req6_id' and kind = 'earned')
   and exists (select 1 from public.pro_subscriptions s join public.pro_requests r on r.user_id = s.user_id
                where r.id = :'req6_id' and s.status = 'active'),
  'subscription active, payment recorded as SwiftPay, partner share earned');
select public.swiftpay_apply_event('payment.refunded:pp1', 'payment.refunded',
  '{"paymentId":"pp1","status":"REFUNDED","isLive":false,"invoiceId":"inv_test_pro"}') as rf2 \gset
select tests.check(:'rf2' = 'pro_refunded'
  and exists (select 1 from public.partner_commissions where request_id = :'req6_id' and kind = 'reversal')
  and (select refunded_at is not null from public.pro_requests where id = :'req6_id'),
  'a SwiftPay refund reverses the Pro activation and the partner share');

-- إيقاف البوابة يعيد الدفع النقدي
select tests.login(:X);
select public.admin_clear_payment_secret('webhook_secret') as gw4 \gset
select tests.check(not (:'gw4'::jsonb ->> 'enabled')::boolean and not (:'gw4'::jsonb ->> 'has_webhook_secret')::boolean
   and not (select online_payment_active from public.store_settings where id),
  'removing a secret switches the gateway off and cash returns');
select tests.logout();

update public.store_settings set email_login_enabled = false where id;

-- ---------------------------------------------------------------------
-- «حكايتي»: المحتوى، الطلب، الصور، المعاينة والموافقة
-- ---------------------------------------------------------------------
create function tests.story_order(p_story jsonb, p_extra jsonb default '{}') returns jsonb language sql as $$
  select public.place_order(jsonb_build_object('idempotency_key', gen_random_uuid(), 'fulfillment', 'pickup',
    'items', jsonb_build_array(jsonb_build_object('kind', 'story',
      'package_id', (select id from public.story_packages where price_iqd = 35000), 'story', p_story) || p_extra)));
$$;
grant execute on function tests.story_order(jsonb, jsonb) to authenticated;
select tests.login(:B);
select tests.check((select count(*) from public.story_packages where price_iqd = 35000 and is_active) = 1,
  'customers see the 35,000 story package');
update public.story_settings set is_open = true where id;
select tests.check(not (select is_open from public.story_settings where id), 'a customer cannot open the story section');
select tests.logout();

select tests.login(:A);
insert into public.order_files (path, original_name, mime_type, size_bytes)
values ('aaaaaaaa-0000-0000-0000-000000000001/st1/child.jpg', 'child.jpg', 'image/jpeg', 90000) returning id as st_child \gset
insert into public.order_files (path, original_name, mime_type, size_bytes)
values ('aaaaaaaa-0000-0000-0000-000000000001/st2/mom.png', 'mom.png', 'image/png', 80000) returning id as st_mom \gset
insert into public.order_files (path, original_name, mime_type, size_bytes)
values ('aaaaaaaa-0000-0000-0000-000000000001/st3/doc.pdf', 'doc.pdf', 'application/pdf', 80000) returning id as st_pdf \gset
select id as st_pkg from public.story_packages where price_iqd = 35000 \gset
select tests.throws(format($$select public.place_order('{"idempotency_key":"%s","fulfillment":"pickup","items":[{"kind":"story","package_id":"%s","story":{"child_name":"سارة","world":"deep_sea"}}]}')$$,
  gen_random_uuid(), :'st_pkg'), '%STORY_UNAVAILABLE%', 'story orders are refused while the section is closed');
select tests.logout();

select tests.login(:X);
update public.story_settings set is_open = true, steps = '[{"title":"خطوة","body":"نص"}]' where id;
select tests.check((select is_open from public.story_settings where id), 'content staff opens the story section');
select tests.throws($$update public.story_settings set faq = '[{"q":"سؤال"}]' where id$$, '%check%', 'malformed FAQ is rejected');
select tests.logout();

select tests.login(:A);
select tests.throws($$select tests.story_order('{"world":"deep_sea"}')$$, '%STORY_CHILD_NAME_REQUIRED%', 'child name is required');
select tests.throws($$select tests.story_order('{"child_name":"سارة","world":"other"}')$$, '%STORY_WORLD_REQUIRED%', 'world «other» needs a description');
select tests.throws($$select tests.story_order('{"child_name":"سارة","world":"mars"}')$$, '%STORY_INVALID%', 'unknown world rejected');
select tests.throws($$select tests.story_order('{"child_name":"سارة","world":"deep_sea","child_age":11}')$$, '%STORY_INVALID%', 'age outside 3–10 rejected');
select tests.throws($$select tests.story_order('{"child_name":"سارة","world":"deep_sea","companion_relation":"mother"}')$$, '%STORY_COMPANION_NAME_REQUIRED%', 'companion needs a name');
select tests.throws($$select tests.story_order('{"child_name":"سارة","world":"deep_sea","outfit":"photo"}')$$, '%STORY_PHOTO_REQUIRED%', '«same clothes as photo» needs a photo');
select tests.throws(format($$select tests.story_order('{"child_name":"سارة","world":"deep_sea"}', '{"child_photo_id":"%s"}')$$, :'st_pdf'),
  '%FILE_NOT_AVAILABLE%', 'a PDF cannot be the child photo');
select tests.throws(format($$select tests.story_order('{"child_name":"سارة","world":"deep_sea"}', '{"child_photo_id":"%s"}')$$, :'file1'),
  '%FILE_NOT_AVAILABLE%', 'an already attached file cannot be reused');
select tests.logout();

-- خصم Pro لا يشمل القصة
insert into public.pro_plan_versions (version, price_iqd, duration_days, terms, terms_hash)
values (900, 25000, 30, '{"scope":"all","default_pct":10,"rules":{}}', 'tests-story-pro') returning id as st_plan \gset
insert into public.pro_subscriptions (user_id, partner_id, plan_version_id, first_activated_at, current_period_start, expires_at)
values (:A, (select id from public.partners limit 1), :'st_plan', now(), now(), now() + interval '30 days')
on conflict (user_id) do update set plan_version_id = excluded.plan_version_id, status = 'active', expires_at = excluded.expires_at;

select tests.login(:A);
select tests.story_order(
  '{"child_name":"  سارة  ","world":"other","world_custom":"مع سبايدرمان","child_gender":"girl","lesson":"honesty","art_style":"watercolor","outfit":"photo","occasion":"birthday","dedication":"إلى سارة بمناسبة عيد ميلادها","companion_relation":"mother","companion_name":"أم سارة","favorites":"قطتها لولو واللون الوردي"}',
  jsonb_build_object('child_photo_id', :'st_child', 'companion_photo_id', :'st_mom')) as st_res \gset
select (:'st_res'::jsonb ->> 'order_id') as st_order \gset
select id as st_req from public.story_requests where order_id = :'st_order' \gset
select tests.check((select total_iqd = 35000 and pro_applied and pro_discount_iqd = 0 and total_is_final and not needs_quote
                      from public.orders where id = :'st_order'),
  'story order: fixed 35,000 total, Pro active but no discount on the story');
select tests.check((select child_name = 'سارة' and child_age = 6 and child_gender = 'girl' and world_custom = 'مع سبايدرمان'
                      and companion_name = 'أم سارة' and preview_status = 'none' and package_name = 'باكيج حكايتي'
                      from public.story_requests where id = :'st_req'),
  'story request stores the cleaned form with defaults');
select tests.check((select count(*) from public.order_files where order_id = :'st_order' and status = 'attached') = 2,
  'child and companion photos are attached to the order');
select tests.check((select name_snapshot from public.order_items oi join public.story_requests r on r.order_item_id = oi.id
                     where r.id = :'st_req') = 'حكايتي — قصة سارة', 'order line is named after the child');
select tests.story_order('{"child_name":"علي","world":"space_moon"}') as st_res2 \gset
select tests.check((select lesson = 'courage' and art_style = 'cinematic_3d' and outfit = 'story' and occasion = 'none'
                      and companion_relation is null and child_photo_file_id is null
                      from public.story_requests where order_id = (:'st_res2'::jsonb ->> 'order_id')::uuid),
  'story without a photo uses the default choices');
select tests.check((select count(*) from public.story_preview_files) = 0, 'customer sees no preview before it is sent');
select tests.throws(format($$select public.story_send_preview('%s')$$, :'st_req'), '%FORBIDDEN%', 'customer cannot send a preview');
select tests.logout();

delete from public.pro_subscriptions where user_id = :A and plan_version_id = :'st_plan';

select tests.login(:B);
select tests.check((select count(*) from public.story_requests) = 0, 'another customer cannot see the story request');
select tests.throws(format($$select public.story_respond_preview('%s', true)$$, :'st_req'), '%NOT_FOUND%', 'another customer cannot respond');
select tests.logout();

select tests.login(:C);
select tests.throws(format($$select public.story_send_preview('%s')$$, :'st_req'), '%FORBIDDEN%', 'staff without orders permission cannot send previews');
select tests.logout();

-- المكتب يرفع المعاينة ويرسلها
insert into storage.objects (bucket_id, name) values ('story-previews', :'st_req' || '/11111111-2222-3333-4444-555555555555.pdf');
select tests.login(:S);
select tests.check((select count(*) from public.story_requests where id = :'st_req') = 1, 'orders staff sees the story request');
select tests.throws(format($$select public.story_send_preview('%s')$$, :'st_req'), '%STORY_PREVIEW_EMPTY%', 'a preview needs at least one file');
select tests.throws(format($$select public.story_add_preview_file('%s', 'elsewhere/11111111-2222-3333-4444-555555555555.pdf', 'p.pdf', 'application/pdf', 1000)$$, :'st_req'),
  '%INVALID_PAYLOAD%', 'preview path must be inside the request folder');
select tests.throws(format($$select public.story_add_preview_file('%s', '%s/99999999-2222-3333-4444-555555555555.pdf', 'p.pdf', 'application/pdf', 1000)$$, :'st_req', :'st_req'),
  '%FILE_NOT_AVAILABLE%', 'preview file must exist in storage');
select (public.story_add_preview_file(:'st_req', :'st_req' || '/11111111-2222-3333-4444-555555555555.pdf', 'القصة.pdf', 'application/pdf', 2000000)).id as st_pf \gset
select public.story_send_preview(:'st_req', 'هذه المسودة الأولى');
select tests.check((select preview_status = 'sent' and preview_round = 1 from public.story_requests where id = :'st_req'),
  'preview sent (round 1)');
select tests.logout();
select tests.check(exists (select 1 from public.notifications where user_id = :A and dedupe_key = 'story:preview:' || :'st_req' || ':1'),
  'customer is notified that the preview is ready');

select tests.login(:A);
select tests.check((select count(*) from public.story_preview_files where story_request_id = :'st_req') = 1
   and (select count(*) from storage.objects where bucket_id = 'story-previews') = 1,
  'customer sees the preview files after sending');
select tests.throws(format($$select public.story_respond_preview('%s', false, '')$$, :'st_req'), '%STORY_NOTE_REQUIRED%', 'a change request needs a note');
select public.story_respond_preview(:'st_req', false, 'كبّروا اسم سارة في الغلاف');
select tests.check((select preview_status = 'changes_requested' from public.story_requests where id = :'st_req')
   and exists (select 1 from public.messages where order_id = :'st_order' and sender_role = 'customer' and body like 'أطلب تعديلًا على قصة سارة%'),
  'change request is saved and posted to the order chat');
select tests.throws(format($$select public.story_respond_preview('%s', true)$$, :'st_req'), '%STORY_PREVIEW_NOT_PENDING%', 'cannot respond twice to the same preview');
select tests.logout();

select tests.login(:S);
select public.story_send_preview(:'st_req');
select tests.logout();
select tests.login(:A);
select public.story_respond_preview(:'st_req', true);
select tests.check((select preview_status = 'approved' and preview_round = 2 and customer_response_at is not null
                      from public.story_requests where id = :'st_req'), 'customer approves the second preview');
select tests.logout();
select tests.login(:S);
select tests.check(public.story_delete_preview_file(:'st_pf') like :'st_req' || '/%', 'staff can delete a preview file (path returned for storage cleanup)');
select tests.logout();

-- ملفات الطلب بعناوين وفيديو الأغنية (17)
insert into storage.objects (bucket_id, name) values ('story-previews', :'st_req' || '/22222222-2222-3333-4444-555555555555.mp4');
select tests.login(:S);
select tests.throws(format($$select public.story_add_preview_file('%s', '%s/22222222-2222-3333-4444-555555555555.mp4', 'song.mp4', 'application/pdf', 1000)$$, :'st_req', :'st_req'),
  '%INVALID_PAYLOAD%', 'file type must match its extension');
select (public.story_add_preview_file(:'st_req', :'st_req' || '/22222222-2222-3333-4444-555555555555.mp4', 'song.mp4', 'video/mp4', 30000000, '  فيديو الأغنية ')).id as st_vid \gset
select tests.check((select label = 'فيديو الأغنية' and mime_type = 'video/mp4' from public.story_preview_files where id = :'st_vid'),
  'song video is accepted with a cleaned label');
select public.story_label_preview_file(:'st_vid', 'أغنية سارة');
select tests.check((select label from public.story_preview_files where id = :'st_vid') = 'أغنية سارة', 'staff can rename a file label');
select tests.logout();
select tests.login(:C);
select tests.throws(format($$select public.story_label_preview_file('%s', 'x')$$, :'st_vid'), '%FORBIDDEN%', 'staff without orders permission cannot relabel files');
select tests.logout();

-- الفقرة التسويقية والنماذج كملفات (17)
select tests.login(:A);
update public.story_settings set promo_enabled = true where id;
select tests.check(not (select promo_enabled from public.story_settings where id), 'a customer cannot enable the promo');
select tests.check((select promo_title from public.story_settings where id) = 'أغنية بطلها طفلك', 'customers can read the promo text');
select tests.logout();
select tests.login(:X);
update public.story_settings set promo_enabled = true, promo_package_id = :'st_pkg' where id;
select tests.check((select promo_enabled and promo_package_id = :'st_pkg' from public.story_settings where id), 'content staff enables the promo for a package');
select tests.throws($$update public.story_settings set promo_body = null where id$$, '%story_settings_promo_ready%', 'an enabled promo needs a title and text');
select tests.throws($$update public.story_settings set promo_image_path = 'hikayati/x.jpg' where id$$, '%check%', 'promo image must be in the samples bucket');
insert into public.story_samples (image_path, kind, label, package_id)
values ('samples/33333333-2222-3333-4444-555555555555.pdf', 'pdf', 'كتاب القصة', :'st_pkg') returning id as st_smp \gset
select tests.check((select kind = 'pdf' and label = 'كتاب القصة' from public.story_samples where id = :'st_smp'), 'a PDF sample is linked to a package');
select tests.throws($$insert into public.story_samples (image_path, kind) values ('samples/44444444-2222-3333-4444-555555555555.mp4', 'pdf')$$,
  '%story_samples_path_kind%', 'sample kind must match its file');
select tests.throws($$insert into public.story_samples (image_path, kind) values ('hikayati/old.jpg', 'image')$$,
  '%story_samples_path_kind%', 'samples must live in the samples bucket folder');
insert into public.story_samples (image_path, kind, label) values ('samples/55555555-2222-3333-4444-555555555555.mp4', 'video', 'فيديو الأغنية');
select tests.logout();
select tests.login(:B);
select tests.check((select count(*) from public.story_samples) = 2, 'customers see PDF and video samples');
select tests.throws($$insert into public.story_samples (image_path, kind) values ('samples/66666666-2222-3333-4444-555555555555.jpg', 'image')$$,
  '%row-level security%', 'customers cannot add samples');
select tests.logout();

-- أقسام التطبيق: «ظاهر» و«متوفر» من الإعدادات (19)
select id as cat_booklets from public.categories where kind = 'booklets' \gset
select id as cat_print from public.categories where kind = 'print' \gset
select tests.login(:A);
select tests.throws(format($$select public.admin_save_app_sections('[{"id":"%s","is_available":false}]')$$, :'cat_booklets'), '%FORBIDDEN%', 'customers cannot change app sections');
select tests.logout();
select tests.login(:C);
select tests.throws(format($$select public.admin_save_app_sections('[{"id":"%s","is_available":false}]')$$, :'cat_booklets'), '%FORBIDDEN%', 'catalog staff without settings permission cannot change app sections');
select tests.logout();
select tests.login(:X);
select public.admin_save_app_sections(jsonb_build_array(jsonb_build_object('id', :'cat_booklets', 'is_visible', true, 'is_available', false, 'unavailable_note', '  نجهز ملازم الفصل الثاني  ', 'sort', 2)));
select tests.check((select not is_available and is_visible and unavailable_note = 'نجهز ملازم الفصل الثاني' from public.categories where id = :'cat_booklets'), 'admin marks a section unavailable with a trimmed note');
select tests.check(exists (select 1 from public.activity_logs where action = 'app_sections.save'), 'section changes are logged');
select tests.throws(format($$select public.admin_save_app_sections('[{"id":"%s","unavailable_note":"%s"}]')$$, :'cat_booklets', repeat('ن', 201)), '%categories_unavailable_note_len%', 'unavailable note is limited to 200 characters');
select tests.logout();
select tests.login(:A);
select tests.check((select not is_available and unavailable_note is not null from public.categories where id = :'cat_booklets'), 'customers see that a section is unavailable and why');
select tests.throws(format($$select public.place_order('{"idempotency_key":"19191919-0000-0000-0000-000000000001","fulfillment":"pickup","items":[{"kind":"product","product_id":"%s","quantity":1}]}')$$, :'booklet_id'),
  '%SECTION_UNAVAILABLE%', 'orders from an unavailable section are refused');
select tests.check(not exists (select 1 from public.orders where idempotency_key = '19191919-0000-0000-0000-000000000001'), 'a refused order leaves no rows behind');
select tests.logout();
select tests.login(:X);
select public.admin_save_app_sections(jsonb_build_array(jsonb_build_object('id', :'cat_booklets', 'is_visible', false, 'is_available', true)));
select tests.logout();
select tests.login(:A);
select tests.check(not exists (select 1 from public.categories where id = :'cat_booklets'), 'a hidden section disappears for customers');
select tests.throws(format($$select public.place_order('{"idempotency_key":"19191919-0000-0000-0000-000000000002","fulfillment":"pickup","items":[{"kind":"product","product_id":"%s","quantity":1}]}')$$, :'booklet_id'),
  '%SECTION_UNAVAILABLE%', 'orders from a hidden section are refused');
insert into public.order_files (path, original_name, mime_type, size_bytes)
values ('aaaaaaaa-0000-0000-0000-000000000001/f19/notes.pdf', 'notes.pdf', 'application/pdf', 90000)
returning id as file19 \gset
select tests.logout();
select tests.login(:X);
select public.admin_save_app_sections(jsonb_build_array(
  jsonb_build_object('id', :'cat_booklets', 'is_visible', true, 'is_available', true),
  jsonb_build_object('id', :'cat_print', 'is_visible', true, 'is_available', false)));
select tests.logout();
select tests.login(:A);
select tests.throws(format($$select public.place_order('{"idempotency_key":"19191919-0000-0000-0000-000000000003","fulfillment":"pickup","items":[{"kind":"print","file_id":"%s","print_config":{"paper_size":"A4","color_mode":"bw","sides":"single","paper_type":"normal","copies":1}}]}')$$, :'file19'),
  '%SECTION_UNAVAILABLE%', 'print orders are refused while printing is unavailable');
select tests.check((public.place_order(jsonb_build_object('idempotency_key', '19191919-0000-0000-0000-000000000004', 'fulfillment', 'pickup',
  'items', jsonb_build_array(jsonb_build_object('kind', 'product', 'product_id', :'booklet_id', 'quantity', 1)))) ->> 'order_id') is not null,
  'other sections keep taking orders');
select tests.throws($$update public.story_settings set show_in_app = false where id$$, '%permission denied%', 'customers cannot hide حكايتي');
select tests.logout();
select tests.login(:X);
select public.admin_save_app_sections(jsonb_build_array(jsonb_build_object('id', :'cat_print', 'is_available', true)),
  jsonb_build_object('show_in_app', true, 'is_open', false, 'unavailable_note', 'يعود بعد العيد'));
select tests.check((select show_in_app and not is_open and unavailable_note = 'يعود بعد العيد' from public.story_settings where id), 'admin shows حكايتي as unavailable with a note');
select tests.check((select is_available from public.categories where id = :'cat_print'), 'printing is available again');
select tests.logout();
select tests.login(:A);
select tests.check((public.place_order(jsonb_build_object('idempotency_key', '19191919-0000-0000-0000-000000000005', 'fulfillment', 'pickup',
  'items', jsonb_build_array(jsonb_build_object('kind', 'print', 'file_id', :'file19', 'print_config',
    jsonb_build_object('paper_size', 'A4', 'color_mode', 'bw', 'sides', 'single', 'paper_type', 'normal', 'copies', 1))))) ->> 'order_id') is not null,
  'print orders work again once printing is available');
select tests.logout();

-- الإعلانات من لوحة التحكم (20)
select tests.login(:A);
select tests.throws($$select public.admin_send_announcement('عرض', 'نص الإعلان')$$, '%FORBIDDEN%', 'customers cannot send announcements');
select tests.throws($$select public.admin_announcement_audience()$$, '%FORBIDDEN%', 'customers cannot see the announcement audience');
select tests.throws($$insert into public.announcements (title, body) values ('عرض', 'نص الإعلان')$$, '%permission denied%', 'customers cannot write announcements directly');
select tests.logout();
select tests.login(:C);
select tests.throws($$select public.admin_send_announcement('عرض', 'نص الإعلان')$$, '%FORBIDDEN%', 'catalog staff without content permission cannot send announcements');
select tests.logout();
select tests.login(:B);
update public.profiles set notification_prefs = notification_prefs || '{"announcements": false}'::jsonb where id = auth.uid();
select tests.logout();
select tests.login(:X);
select tests.throws($$select public.admin_send_announcement('ع', 'نص الإعلان')$$, '%INVALID_PAYLOAD%', 'announcement title needs at least 2 characters');
select tests.throws($$select public.admin_send_announcement('عرض الأسبوع', 'نص', '../secret.png')$$, '%INVALID_PAYLOAD%', 'announcement image must live in the announcements folder');
select tests.throws($$select public.admin_send_announcement('عرض الأسبوع', 'نص الإعلان', null, 'url', 'http://example.com')$$, '%INVALID_PAYLOAD%', 'announcement links must use https');
select tests.throws($$select public.admin_send_announcement('عرض الأسبوع', 'نص الإعلان', null, 'product', 'not-a-uuid')$$, '%INVALID_PAYLOAD%', 'product links need a product id');
select tests.check((public.admin_announcement_audience() ->> 'customers')::int >= 2, 'admin sees how many customers will receive an announcement');
select (public.admin_send_announcement('  عرض الأسبوع  ', 'خصم 20٪ على القرطاسية حتى الخميس', 'announcements/week.png', 'print', 'ignored')) ->> 'id' as ann_id \gset
select tests.check((select recipients > 0 and title = 'عرض الأسبوع' and link_type = 'print' and link_value is null from public.announcements where id = :'ann_id'),
  'announcement is saved trimmed, print links drop their value');
select tests.check(exists (select 1 from public.activity_logs where action = 'announcement.send' and entity_id = :'ann_id'), 'sending an announcement is logged');
select tests.throws($$select public.admin_send_announcement('عرض الأسبوع', 'خصم 20٪ على القرطاسية حتى الخميس')$$, '%DUPLICATE_ANNOUNCEMENT%', 'the same announcement cannot be sent twice within minutes');
select tests.logout();
-- بصلاحيات كاملة (خارج RLS) نتحقق من الجمهور الفعلي
select tests.check((select recipients from public.announcements where id = :'ann_id')
  = (select count(*) from public.notifications where type = 'announcement' and data ->> 'announcement_id' = :'ann_id')
  and (select recipients from public.announcements where id = :'ann_id') > 0, 'recipient count matches the notifications created');
select tests.check(not exists (select 1 from public.notifications n where n.type = 'announcement' and n.data ->> 'announcement_id' = :'ann_id'
  and (exists (select 1 from public.user_roles r where r.user_id = n.user_id) or exists (select 1 from public.partner_accounts a where a.user_id = n.user_id))),
  'staff and partner accounts do not receive announcements');
select tests.check((select count(*) from public.notifications where type = 'announcement' and data ->> 'announcement_id' = :'ann_id'
  and user_id in (:A, :B)) = 2, 'both test customers receive the announcement');
select tests.login(:A);
select tests.check((select push_status = 'pending' and data ->> 'image_path' = 'announcements/week.png' and data ->> 'link_type' = 'print' and data ->> 'screen' = 'notifications'
  from public.notifications where type = 'announcement' and data ->> 'announcement_id' = :'ann_id'), 'customer receives the announcement with its image and link');
select tests.check((select count(*) from public.announcements) = 0, 'customers cannot read the announcements log');
select public.mark_notifications_read(array(select id from public.notifications where type = 'announcement' and data ->> 'announcement_id' = :'ann_id'));
select tests.logout();
select tests.login(:B);
select tests.check((select push_status = 'skipped' from public.notifications where type = 'announcement' and data ->> 'announcement_id' = :'ann_id'),
  'customers who turned off announcements still see them in the app but get no push');
select tests.logout();
select tests.login(:X);
select tests.check((select (x ->> 'read_count')::int >= 1 and (x ->> 'recipients')::int > 0 from jsonb_array_elements(public.admin_announcements()) x where x ->> 'id' = :'ann_id'),
  'announcement history shows recipients and reads');
select tests.logout();

-- الإعلانات تختفي من التطبيق بعد 24 ساعة وتنحذف، والإحصاءات تبقى (24)
update public.notifications set created_at = now() - interval '25 hours' where type = 'announcement' and data ->> 'announcement_id' = :'ann_id';
update public.announcements set created_at = now() - interval '25 hours' where id = :'ann_id';
select count(*) as a_other from public.notifications where user_id = :A and type <> 'announcement' \gset
select tests.login(:A);
select tests.check(not exists (select 1 from public.notifications where type = 'announcement' and data ->> 'announcement_id' = :'ann_id'),
  'announcements disappear from the app after 24 hours');
select tests.check((select count(*) from public.notifications where type <> 'announcement') = :a_other, 'other notifications are not hidden');
select tests.throws($$select private.cleanup_announcements()$$, '%permission denied%', 'customers cannot run the announcement cleanup');
select tests.logout();
select tests.check(private.cleanup_announcements() >= 2, 'expired announcement notifications are deleted');
select tests.check(not exists (select 1 from public.notifications where type = 'announcement' and data ->> 'announcement_id' = :'ann_id'),
  'no expired announcement rows remain');
select tests.check((select count(*) from public.notifications where user_id = :A and type <> 'announcement') = :a_other, 'cleanup leaves other notifications');
select tests.check((select cleared_at is not null and final_read_count >= 1 from public.announcements where id = :'ann_id'), 'announcement stats are saved before cleanup');
select tests.login(:X);
select tests.check((select (x ->> 'read_count')::int >= 1 and (x ->> 'expired')::boolean from jsonb_array_elements(public.admin_announcements()) x where x ->> 'id' = :'ann_id'),
  'admin history keeps reads after the notifications are deleted');
select tests.logout();

-- «ستايلي»: تنسيق الملابس بالذكاء الاصطناعي (21)
select tests.login(:A);
select tests.check((public.styli_status() ->> 'access') = 'NOT_TESTER', 'ستايلي starts closed to customers who are not testers');
select tests.throws($$select public.styli_save_profile('female')$$, '%STYLI_CLOSED%', 'non-testers cannot open ستايلي');
select tests.throws($$select public.admin_styli_add_tester('07701234567')$$, '%FORBIDDEN%', 'customers cannot add ستايلي testers');
select tests.throws($$select * from public.styli_daily_candidates()$$, '%permission denied%', 'customers cannot list morning candidates');
select tests.logout();
select tests.check((select (public.styli_status() ->> 'access')) = 'AUTH_REQUIRED', 'guests are asked to sign in');
select tests.login(:C);
select tests.throws($$select public.admin_save_styli_settings('{"access":"all"}')$$, '%FORBIDDEN%', 'catalog staff cannot change ستايلي settings');
select tests.logout();
select tests.login(:X);
select tests.throws($$select public.admin_styli_add_tester('catalog@example.test')$$, '%STYLI_NOT_CUSTOMER%', 'staff accounts cannot be ستايلي testers');
select tests.throws($$select public.admin_styli_add_tester('07799999999')$$, '%STYLI_USER_NOT_FOUND%', 'unknown phone numbers are reported');
select tests.check((public.admin_styli_add_tester('0770 123 4567') ->> 'user_id') = :A, 'admin adds a tester by local phone number');
select tests.throws($$select public.admin_save_styli_settings('{"min_tops":30}')$$, '%styli_settings_mins%', 'per-type minimums cannot exceed the total minimum');
select tests.throws($$select public.admin_save_styli_settings('{"notify_time":"23:30"}')$$, '%styli_settings_notify_time_check%', 'morning notification time stays between 5:00 and 20:00');
select public.admin_save_styli_settings('{"min_items":5,"min_tops":2,"min_bottoms":2,"min_shoes":1,"daily_uploads":6,"max_items":10}');
select tests.check((select min_items = 5 and daily_uploads = 6 from public.styli_settings where id), 'admin changes ستايلي limits');
select tests.logout();
select tests.login(:A);
select tests.check((public.styli_status() ->> 'access') = 'OK', 'testers can open ستايلي');
insert into storage.objects (bucket_id, name) values ('styli', 'aaaaaaaa-0000-0000-0000-000000000001/00000000-0000-0000-0000-0000000000a1.jpg');
select tests.throws($$insert into storage.objects (bucket_id, name) values ('styli', 'bbbbbbbb-0000-0000-0000-000000000002/00000000-0000-0000-0000-0000000000b1.jpg')$$,
  '%row-level security%', 'students cannot upload into another student''s wardrobe folder');
select tests.throws($$select public.styli_add_item('aaaaaaaa-0000-0000-0000-000000000001/00000000-0000-0000-0000-0000000000a1.jpg')$$, '%STYLI_PROFILE_REQUIRED%', 'the style profile comes before the wardrobe');
select tests.throws($$select public.styli_save_profile('male', 'abaya')$$, '%styli_profiles_modesty%', 'hijab and abaya options are for girls only');
select tests.throws($$select public.styli_save_profile('female', 'standard', 'baghdad', array['neon'])$$, '%styli_profiles_favorite_colors_check%', 'favorite colors come from the fixed list');
select public.styli_save_profile('female', 'hijab', 'kirkuk', array['navy', 'beige'], '  أحب الألوان الهادئة  ', true);
select tests.check((select gender = 'female' and modesty = 'hijab' and style_note = 'أحب الألوان الهادئة' and last_opened_at is not null from public.styli_profiles where user_id = auth.uid()), 'student saves a style profile');
select tests.throws($$select public.styli_add_item('aaaaaaaa-0000-0000-0000-000000000001/00000000-0000-0000-0000-0000000000a9.jpg')$$, '%FILE_NOT_UPLOADED%', 'items need an uploaded photo');
select tests.throws($$select public.styli_add_item('bbbbbbbb-0000-0000-0000-000000000002/00000000-0000-0000-0000-0000000000b1.jpg')$$, '%INVALID_PAYLOAD%', 'items must point into the student''s own folder');
select public.styli_add_item('aaaaaaaa-0000-0000-0000-000000000001/00000000-0000-0000-0000-0000000000a1.jpg') as styli_item \gset
select tests.check((select status = 'pending' from public.styli_items where id = :'styli_item'), 'a new item waits for AI tagging');
select tests.throws($$update public.styli_items set status = 'ready'$$, '%permission denied%', 'students cannot mark items ready directly');
select public.styli_update_item(:'styli_item', 'top', 'قميص أزرق', array['blue'], 'solid', 'casual', array['summer']);
select tests.check((select status = 'ready' and user_edited and category = 'top' from public.styli_items where id = :'styli_item'), 'students can correct an item''s tags');
select tests.throws($$select public.styli_update_item((select id from public.styli_items limit 1), 'top', 'x', array[repeat('x', 5000)], 'solid', 'casual', '{}')$$, '%styli_items_colors_check%', 'item colors come from the fixed list');
select tests.check(not (public.styli_status() ->> 'ready')::boolean, 'one item is not enough for outfits');
select tests.logout();
-- الخادم يصنّف: نملأ الخزانة بصلاحية كاملة (كما تفعل وظيفة الخادم) ثم نتحقق من الجاهزية
insert into storage.objects (bucket_id, name)
select 'styli', 'aaaaaaaa-0000-0000-0000-000000000001/00000000-0000-0000-0000-00000000000' || g || '.jpg' from generate_series(2, 6) g;
insert into public.styli_items (user_id, image_path, status, category, label, colors)
select :A, 'aaaaaaaa-0000-0000-0000-000000000001/00000000-0000-0000-0000-00000000000' || g || '.jpg', 'ready',
       (array['top', 'bottom', 'bottom', 'shoes', 'headwear'])[g - 1], 'قطعة', array['navy'] from generate_series(2, 6) g;
select tests.login(:A);
select tests.check((public.styli_status() ->> 'ready')::boolean, 'wardrobe is ready once totals and per-type minimums are met');
insert into storage.objects (bucket_id, name) values ('styli', 'aaaaaaaa-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000007.jpg');
select tests.throws($$select public.styli_add_item('aaaaaaaa-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000007.jpg')$$, '%STYLI_DAILY_UPLOADS%', 'daily upload limit is enforced');
select tests.check((select count(*) from public.styli_settings) = 0, 'students cannot read ستايلي settings');
select tests.logout();
select tests.check(exists (select 1 from public.styli_daily_candidates() c where c = :A), 'ready testers who opened ستايلي get a morning outfit');
insert into public.styli_outfits (user_id, kind, occasion, item_ids, title, explanation, season)
select :A, 'daily', 'study', array(select id from public.styli_items where user_id = :A and status = 'ready' limit 3), 'تنسيقة اليوم', 'ألوان هادئة', 'winter';
select tests.check(not exists (select 1 from public.styli_daily_candidates() c where c = :A), 'only one morning outfit per day');
delete from public.styli_outfits where user_id = :A;
insert into public.styli_ai_log (user_id, kind, model, ok, error) values (:A, 'daily', 'm', false, 'x'), (:A, 'daily', 'm', false, 'x');
select tests.check(not exists (select 1 from public.styli_daily_candidates() c where c = :A), 'a student whose morning outfit failed twice is not retried all morning');
delete from public.styli_ai_log where user_id = :A;
insert into public.styli_outfits (user_id, kind, occasion, item_ids, title, explanation, season)
select :A, 'daily', 'study', array(select id from public.styli_items where user_id = :A and status = 'ready' limit 3), 'تنسيقة اليوم', 'ألوان هادئة', 'winter';
select tests.throws($$insert into public.styli_outfits (user_id, kind, occasion, item_ids, title, explanation, season)
  select 'aaaaaaaa-0000-0000-0000-000000000001', 'daily', 'study', array(select id from public.styli_items limit 2), 'x', 'y', 'winter'$$, '%styli_outfits_daily_once%', 'the database refuses a second morning outfit');
-- صورة التنسيقة بشخصية مجسمة
select tests.check((select look_status = 'pending' and look_tries = 0 and look_path is null from public.styli_outfits where user_id = :A and kind = 'daily'), 'new outfits are queued for a character image');
insert into public.styli_outfits (user_id, kind, occasion, item_ids, title, explanation, season, look_status, look_path)
select :A, 'manual', 'outing', array(select id from public.styli_items where user_id = :A and status = 'ready' limit 2), 'طلعة', 'مريحة', 'winter', 'ready', 'x';
select tests.check((select look_status = 'pending' and look_path is null from public.styli_outfits where user_id = :A and occasion = 'outing'), 'a new outfit cannot skip the image queue or set its own image path');
insert into public.styli_outfits (user_id, kind, occasion, item_ids, title, explanation, season)
select :A, 'manual', 'occasion', array(select id from public.styli_items where user_id = :A and status = 'ready' limit 2), 'مناسبة', 'أنيقة', 'winter';
select tests.check((select look_status = 'none' from public.styli_outfits where user_id = :A and occasion = 'occasion'), 'each student gets at most the daily number of character images');
select tests.throws($$update public.styli_outfits set look_status = 'ready' where occasion = 'outing'$$, '%styli_outfits_look_ready%', 'a ready image needs its file');
select tests.throws($$update public.styli_outfits set look_path = 'bbbbbbbb-0000-0000-0000-000000000002/look-1.jpg' where occasion = 'outing'$$, '%styli_outfits_look_path%', 'the image file must sit in the student''s own folder under the outfit id');
insert into vault.decrypted_secrets select 'cron_secret', 'c' where not exists (select 1 from vault.decrypted_secrets where name = 'cron_secret');
delete from net.requests;
select private.styli_look_tick() as looks_sent \gset
select tests.check(:looks_sent = 2 and (select count(*) from net.requests where body ->> 'action' = 'look' and headers ->> 'x-cron-secret' = 'c') = 2, 'the image queue sends each pending outfit to the styli function');
select tests.check(private.styli_look_tick() = 0, 'an outfit being drawn is not sent twice within five minutes');
update public.styli_outfits set look_at = now() - interval '6 minutes', look_tries = 3 where user_id = :A and kind = 'daily';
select private.styli_look_tick();
select tests.check((select look_status = 'failed' from public.styli_outfits where user_id = :A and kind = 'daily'), 'after three tries the outfit falls back to its item photos');
update public.styli_outfits set look_status = 'ready', look_path = user_id::text || '/look-' || id::text || '.jpg' where occasion = 'outing';
select tests.check((select look_status = 'ready' from public.styli_outfits where occasion = 'outing'), 'the styli function can store a finished image in the student''s folder');
select tests.login(:B);
select tests.check((select count(*) from public.styli_items) = 0 and (select count(*) from public.styli_outfits) = 0, 'students cannot see another student''s wardrobe or outfits');
select tests.logout();
select tests.login(:X);
select tests.check((select (public.admin_styli_overview() ->> 'ready_users')::int = 1 and jsonb_array_length(public.admin_styli_overview() -> 'testers') = 1), 'admin overview counts ready students and testers');
select tests.check((public.admin_styli_overview() ->> 'looks_today')::int = 1 and (public.admin_styli_overview() ->> 'looks_failed_today')::int = 1, 'admin overview counts today''s character images');
select tests.throws($$select public.admin_save_styli_settings('{"look_quality":"ultra"}')$$, '%styli_settings_look_quality_check%', 'image quality is low, medium or high');
select tests.throws($$select public.admin_save_styli_settings('{"look_model":"gpt image"}')$$, '%styli_settings_look_model_check%', 'image model names are checked');
select public.admin_save_styli_settings('{"look_enabled":false,"look_model":"gpt-image-1.5","look_quality":"high","look_per_user":3,"look_daily_cap":50,"look_price":"0.05"}');
select tests.check((select not look_enabled and look_model = 'gpt-image-1.5' and look_quality = 'high' and look_per_user = 3 and look_daily_cap = 50 and look_price = 0.05 from public.styli_settings where id), 'admin changes the character image settings');
select tests.logout();
insert into public.styli_outfits (user_id, kind, occasion, item_ids, title, explanation, season)
select :A, 'manual', 'sport', array(select id from public.styli_items where user_id = :A and status = 'ready' limit 2), 'رياضة', 'خفيفة', 'winter';
select tests.check((select look_status = 'none' from public.styli_outfits where user_id = :A and occasion = 'sport'), 'no images are queued while the feature is off');
select tests.login(:X);
select public.admin_save_styli_settings('{"look_enabled":true,"look_model":"gpt-image-1-mini","look_quality":"medium","look_per_user":2,"look_daily_cap":300,"look_price":""}');
select tests.check((select look_enabled and look_price is null from public.styli_settings where id), 'admin turns character images back on and clears the price');
select public.admin_styli_remove_tester(:A);
select tests.logout();
select tests.login(:A);
select tests.check((public.styli_status() ->> 'access') = 'NOT_TESTER', 'removing a tester closes ستايلي for them again');
select tests.logout();

-- «ستايلي» لمشتركين Pro (22)
insert into public.pro_subscriptions (user_id, partner_id, plan_version_id, first_activated_at, current_period_start, expires_at)
values (:A, (select id from public.partners limit 1), (select id from public.pro_plan_versions order by version limit 1), now(), now(), now() + interval '30 days')
on conflict (user_id) do update set status = 'active', expires_at = excluded.expires_at;
select tests.login(:X);
select tests.throws($$select public.admin_save_styli_settings('{"access":"vip"}')$$, '%styli_settings_access_check%', 'unknown ستايلي access modes are refused');
select public.admin_save_styli_settings('{"access":"pro"}');
select tests.check((select access = 'pro' from public.styli_settings where id), 'admin opens ستايلي for Pro subscribers');
select tests.check((public.admin_styli_overview() ->> 'pro_active')::int >= 1, 'admin overview counts active Pro subscribers');
select tests.logout();
select tests.check((select (private.active_pro(:B)).user_id is null), 'the second customer has no Pro subscription');
select tests.login(:A);
select tests.check((public.styli_status() ->> 'access') = 'OK', 'an active Pro subscriber can open ستايلي');
select tests.logout();
delete from public.styli_outfits where user_id = :A;
select tests.check(exists (select 1 from public.styli_daily_candidates() c where c = :A), 'Pro subscribers are included in the morning outfit run');
select tests.login(:B);
select tests.check((public.styli_status() ->> 'access') = 'NOT_PRO', 'customers without Pro are told ستايلي is for Pro');
select tests.throws($$select public.styli_save_profile('male')$$, '%STYLI_CLOSED%', 'customers without Pro cannot open ستايلي');
select tests.logout();
select tests.login(:X);
select public.admin_styli_add_tester('07811111111');
select tests.logout();
select tests.login(:B);
select tests.check((public.styli_status() ->> 'access') = 'OK', 'testers keep access in Pro mode without subscribing');
select tests.logout();
select tests.login(:X);
select public.admin_styli_remove_tester(:B);
select tests.logout();
update public.pro_subscriptions set expires_at = now() - interval '1 minute' where user_id = :A;
select tests.login(:A);
select tests.check((public.styli_status() ->> 'access') = 'NOT_PRO', 'ستايلي closes when the Pro subscription expires');
select tests.logout();
select tests.check(not exists (select 1 from public.styli_daily_candidates() c where c = :A), 'expired Pro subscribers get no morning outfit');
update public.pro_subscriptions set expires_at = now() + interval '30 days', status = 'cancelled' where user_id = :A;
select tests.login(:A);
select tests.check((public.styli_status() ->> 'access') = 'NOT_PRO', 'ستايلي closes when the Pro subscription is cancelled');
select tests.logout();
delete from public.pro_subscriptions where user_id = :A;
select tests.login(:X);
select public.admin_save_styli_settings('{"access":"testers"}');
select tests.logout();

-- «ستايلي» على آيفون: إعداد منفصل لا يقبل Pro (23)
select tests.login(:X);
select tests.throws($$select public.admin_save_styli_settings('{"access_ios":"pro"}')$$, '%styli_settings_access_ios_check%', 'iPhone cannot be limited to Pro subscribers');
select public.admin_save_styli_settings('{"access":"pro","access_ios":"all"}');
select tests.check((select access = 'pro' and access_ios = 'all' from public.styli_settings where id), 'admin sets Android and iPhone access separately');
select tests.logout();
select tests.login(:B);
select tests.check((public.styli_status() ->> 'access') = 'NOT_PRO' and (public.styli_status() ->> 'platform') = 'other', 'on Android ستايلي stays for Pro subscribers');
select set_config('request.headers', '{"x-retaj-platform":"ios"}', false);
select tests.check((public.styli_status() ->> 'access') = 'OK' and (public.styli_status() ->> 'platform') = 'ios', 'on iPhone ستايلي is open to every registered customer');
select public.styli_save_profile('male');
select set_config('request.headers', '', false);
select tests.logout();
select tests.check((select platform = 'ios' from public.styli_profiles where user_id = :B), 'the profile remembers the student uses ستايلي on iPhone');
select tests.check(private.styli_access_on(:B, 'ios') = 'OK' and private.styli_access_on(:B, 'other') = 'NOT_PRO', 'access follows the device');
select tests.login(:B);
select public.styli_touch();
select tests.logout();
select tests.check((select platform = 'other' from public.styli_profiles where user_id = :B), 'opening ستايلي on Android updates the remembered device');
select tests.login(:X);
select public.admin_save_styli_settings('{"access_ios":"off"}');
select tests.logout();
select tests.login(:B);
select set_config('request.headers', '{"x-retaj-platform":"ios"}', false);
select tests.check((public.styli_status() ->> 'access') = 'OFF', 'admin can turn ستايلي off on iPhone only');
select set_config('request.headers', '', false);
select tests.logout();
select tests.login(:X);
select public.admin_save_styli_settings('{"access":"testers","access_ios":"all"}');
select tests.logout();

-- روابط التطبيق في المتاجر (26)
select tests.login(:X);
update public.store_settings set play_store_url = 'https://play.google.com/store/apps/details?id=com.ritaj.office',
  app_store_url = 'https://apps.apple.com/iq/app/retaj/id1234567890' where id;
select tests.check((select play_store_url is not null and app_store_url is not null from public.store_settings where id), 'admin saves the store links');
select tests.throws($$update public.store_settings set play_store_url = 'https://evil.example/app' where id$$, '%store_settings_play_store_url%', 'only Google Play links are accepted');
select tests.throws($$update public.store_settings set app_store_url = 'javascript:alert(1)' where id$$, '%store_settings_app_store_url%', 'only App Store links are accepted');
select tests.logout();
select tests.login(:A);
update public.store_settings set play_store_url = null where id;
select tests.logout();
select tests.check((select play_store_url is not null from public.store_settings where id), 'customers cannot change the store links');
select tests.check(exists (select 1 from public.store_settings where id and play_store_url is not null)
  and (select has_column_privilege('anon', 'public.store_settings', 'app_store_url', 'select')), 'store links are readable by the public site');
update public.store_settings set play_store_url = null, app_store_url = null where id;

-- ---------------------------------------------------------------------
-- النتيجة
-- ---------------------------------------------------------------------
\echo
select case when ok then 'PASS' else 'FAIL' end as result, msg from tests.results order by id;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from tests.results;
do $$ begin
  if exists (select 1 from tests.results where not ok) then
    raise exception 'DATABASE TESTS FAILED';
  end if;
end $$;
