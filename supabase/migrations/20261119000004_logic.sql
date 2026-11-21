-- =====================================================================
-- مكتب ريتاج — 04: منطق الخادم (التسعير، الطلب، العروض، الحالات، المخزون)
-- كل العمليات الحساسة هنا، داخل معاملات، بأقفال صفوف، وبتحقق صلاحيات.
-- =====================================================================

-- ---------------------------------------------------------------------
-- أدوات نصية
-- ---------------------------------------------------------------------
create or replace function private.ascii_digits(p text)
returns text language sql immutable set search_path = '' as $$
  select translate(coalesce(p, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
$$;

create or replace function private.clean_text(p text, p_max int)
returns text language sql immutable set search_path = '' as $$
  select nullif(left(btrim(coalesce(p, '')), p_max), '');
$$;

-- نطاق الصفحات مثل «1-5,8,10» → عدد الصفحات الفريدة. فارغ = كل الصفحات.
create or replace function private.count_page_range(p_range text, p_page_count int)
returns int language plpgsql immutable set search_path = '' as $$
declare
  v text := private.ascii_digits(p_range);
  part text;
  a int;
  b int;
  pages int[] := '{}';
begin
  v := replace(replace(replace(replace(v, '،', ','), ' ', ''), '–', '-'), '—', '-');
  if v = '' then
    return p_page_count;
  end if;
  if v !~ '^[0-9]{1,5}(-[0-9]{1,5})?(,[0-9]{1,5}(-[0-9]{1,5})?)*$' then
    raise exception 'INVALID_PAGE_RANGE' using errcode = '22023';
  end if;
  foreach part in array string_to_array(v, ',') loop
    if position('-' in part) > 0 then
      a := split_part(part, '-', 1)::int;
      b := split_part(part, '-', 2)::int;
    else
      a := part::int;
      b := a;
    end if;
    if a < 1 or b < a or (p_page_count is not null and b > p_page_count) then
      raise exception 'INVALID_PAGE_RANGE' using errcode = '22023', detail = part;
    end if;
    pages := pages || array(select generate_series(a, b));
  end loop;
  return (select count(distinct x)::int from unnest(pages) as x);
end $$;

-- ---------------------------------------------------------------------
-- تسعير ملف طباعة واحد. مطابق لـ packages/shared/src/pricing.ts
-- ---------------------------------------------------------------------
create or replace function private.price_print(p_config jsonb, p_page_count int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_size   text := p_config ->> 'paper_size';
  v_color  text := p_config ->> 'color_mode';
  v_sides  text := p_config ->> 'sides';
  v_paper  text := p_config ->> 'paper_type';
  v_range  text := nullif(btrim(coalesce(p_config ->> 'page_range', '')), '');
  v_copies int;
  v_rule   public.printing_price_rules;
  v_fin    public.printing_price_rules;
  v_code   text;
  v_pages  int;
  v_sheets_per_copy int;
  v_printed int;
  v_sheets  int;
  v_print_cost int;
  v_fin_cost int := 0;
  v_fin_line int;
  v_fin_lines jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_config) is distinct from 'object' then
    raise exception 'INVALID_PRINT_CONFIG' using errcode = '22023';
  end if;
  begin
    v_copies := (p_config ->> 'copies')::int;
  exception when others then
    raise exception 'INVALID_COPIES' using errcode = '22023';
  end;
  if v_copies is null or v_copies < 1 or v_copies > 500 then
    raise exception 'INVALID_COPIES' using errcode = '22023';
  end if;

  select * into v_rule
    from public.printing_price_rules r
   where r.rule_type = 'print' and r.is_active
     and r.paper_size = v_size and r.color_mode = v_color
     and r.sides = v_sides and r.paper_type = v_paper;
  if not found then
    raise exception 'PRINT_OPTION_UNAVAILABLE' using errcode = '22023',
      detail = concat_ws('/', v_size, v_color, v_sides, v_paper);
  end if;

  if p_config ? 'finishing' and jsonb_typeof(p_config -> 'finishing') <> 'array' then
    raise exception 'INVALID_PRINT_CONFIG' using errcode = '22023';
  end if;

  for v_code in
    select distinct f from jsonb_array_elements_text(coalesce(p_config -> 'finishing', '[]'::jsonb)) as f
  loop
    select * into v_fin
      from public.printing_price_rules r
     where r.rule_type = 'finishing' and r.is_active and r.code = v_code;
    if not found then
      raise exception 'FINISHING_UNAVAILABLE' using errcode = '22023', detail = v_code;
    end if;
    v_fin_line := case when v_fin.basis = 'per_copy' then v_fin.unit_price_iqd * v_copies
                       else v_fin.unit_price_iqd end;
    v_fin_cost := v_fin_cost + v_fin_line;
    v_fin_lines := v_fin_lines || jsonb_build_object(
      'code', v_fin.code, 'label', v_fin.label, 'basis', v_fin.basis,
      'unit_price_iqd', v_fin.unit_price_iqd, 'total_iqd', v_fin_line);
  end loop;

  if p_page_count is null then
    -- لا نخمّن عدد الصفحات (Word بلا خدمة تحويل، أو ملف لم يُفحص)
    if v_range is not null then
      perform private.count_page_range(v_range, null);  -- تحقق من الصيغة فقط
    end if;
    return jsonb_build_object(
      'needs_quote', true,
      'reason', 'PAGE_COUNT_UNKNOWN',
      'copies', v_copies,
      'rule_id', v_rule.id,
      'paper_type_label', v_rule.paper_type_label,
      'finishing', v_fin_lines);
  end if;

  v_pages := private.count_page_range(v_range, p_page_count);
  v_sheets_per_copy := case when v_sides = 'double' then ceil(v_pages / 2.0)::int else v_pages end;
  v_printed := v_pages * v_copies;
  v_sheets := v_sheets_per_copy * v_copies;
  v_print_cost := case when v_rule.basis = 'per_page' then v_printed * v_rule.unit_price_iqd
                       else v_sheets * v_rule.unit_price_iqd end;
  v_print_cost := greatest(v_print_cost, v_rule.min_charge_iqd);

  return jsonb_build_object(
    'needs_quote', false,
    'copies', v_copies,
    'selected_pages', v_pages,
    'printed_pages', v_printed,
    'sheets', v_sheets,
    'basis', v_rule.basis,
    'unit_price_iqd', v_rule.unit_price_iqd,
    'min_charge_iqd', v_rule.min_charge_iqd,
    'print_cost_iqd', v_print_cost,
    'finishing', v_fin_lines,
    'finishing_cost_iqd', v_fin_cost,
    'line_total_iqd', v_print_cost + v_fin_cost,
    'rule_id', v_rule.id,
    'paper_type_label', v_rule.paper_type_label);
end $$;

-- ---------------------------------------------------------------------
-- الإشعارات داخل التطبيق (+ حالة الإرسال للجهاز)
-- ---------------------------------------------------------------------
create or replace function private.notify(
  p_user uuid, p_type text, p_title text, p_body text, p_data jsonb, p_dedupe text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_prefs jsonb;
  v_key text;
  v_push text := 'pending';
begin
  if p_user is null then
    return;
  end if;
  select notification_prefs into v_prefs from public.profiles where id = p_user;
  v_key := case p_type when 'quote' then 'quotes' when 'message' then 'messages' else 'order_updates' end;
  if coalesce((v_prefs ->> v_key)::boolean, true) = false then
    v_push := 'skipped';
  end if;
  insert into public.notifications (user_id, type, title, body, data, dedupe_key, push_status)
  values (p_user, p_type, p_title, p_body, coalesce(p_data, '{}'::jsonb), p_dedupe, v_push)
  on conflict (dedupe_key) do nothing;
end $$;

create or replace function private.status_label(s public.order_status)
returns text language sql immutable set search_path = '' as $$
  select case s
    when 'pending_review' then 'بانتظار المراجعة'
    when 'awaiting_customer_approval' then 'بانتظار موافقتك على عرض السعر'
    when 'confirmed' then 'تم تأكيد طلبك'
    when 'in_progress' then 'طلبك قيد التجهيز'
    when 'ready_for_pickup' then 'طلبك جاهز للاستلام من المكتب'
    when 'out_for_delivery' then 'طلبك خرج للتوصيل'
    when 'completed' then 'اكتمل طلبك، شكرًا لك'
    when 'cancelled' then 'أُلغي طلبك'
  end;
$$;

-- ---------------------------------------------------------------------
-- سجل الحالات وانتقالاتها
-- ---------------------------------------------------------------------
create or replace function private.record_status(
  p_order uuid, p_from public.order_status, p_to public.order_status, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role;
begin
  select coalesce((select r.role from public.user_roles r
                    where r.user_id = (select auth.uid()) and r.is_active), 'customer')
    into v_role;
  insert into public.order_status_history (order_id, from_status, to_status, changed_by, actor_role, note)
  values (p_order, p_from, p_to, (select auth.uid()), v_role, p_note);
end $$;

-- الانتقالات اليدوية المسموحة للموظف (عروض الأسعار لها مسارها الخاص)
create or replace function private.can_transition(
  p_from public.order_status, p_to public.order_status, p_fulfillment public.fulfillment_method)
returns boolean language sql immutable set search_path = '' as $$
  select case p_from
    when 'pending_review' then p_to in ('confirmed', 'cancelled')
    when 'awaiting_customer_approval' then p_to in ('cancelled')
    when 'confirmed' then p_to in ('in_progress', 'cancelled')
    when 'in_progress' then
      p_to = 'cancelled'
      or (p_to = 'ready_for_pickup' and p_fulfillment = 'pickup')
      or (p_to = 'out_for_delivery' and p_fulfillment = 'delivery')
    when 'ready_for_pickup' then p_to in ('completed', 'cancelled')
    when 'out_for_delivery' then p_to in ('completed', 'cancelled')
    else false
  end;
$$;

-- إرجاع المخزون مرة واحدة فقط لكل عنصر (الفهرس الفريد يضمن عدم المضاعفة)
create or replace function private.restore_order_stock(p_order uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  m record;
  v_count int := 0;
begin
  for m in
    select im.* from public.inventory_movements im
     where im.order_id = p_order and im.reason = 'order'
       and not exists (select 1 from public.inventory_movements c
                        where c.order_item_id = im.order_item_id and c.reason = 'cancel')
     order by im.id
     for update
  loop
    if m.variant_id is not null then
      update public.product_variants set stock_qty = stock_qty - m.delta where id = m.variant_id;
    else
      update public.products set stock_qty = stock_qty - m.delta where id = m.product_id;
    end if;
    insert into public.inventory_movements (product_id, variant_id, delta, reason, order_id, order_item_id, created_by, note)
    values (m.product_id, m.variant_id, -m.delta, 'cancel', p_order, m.order_item_id, (select auth.uid()), 'إرجاع بسبب إلغاء الطلب')
    on conflict do nothing;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- ---------------------------------------------------------------------
-- إنشاء الطلب — يعيد حساب الأسعار والمخزون على الخادم ويمنع التكرار
-- ---------------------------------------------------------------------
create or replace function public.place_order(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.profiles;
  v_settings public.store_settings;
  v_key uuid;
  v_fulfillment public.fulfillment_method;
  v_order public.orders;
  v_existing public.orders;
  v_item jsonb;
  v_idx int := 0;
  v_kind text;
  v_qty int;
  v_product public.products;
  v_variant public.product_variants;
  v_service public.services;
  v_file public.order_files;
  v_unit int;
  v_line int;
  v_needs boolean;
  v_note text;
  v_name text;
  v_opts jsonb;
  v_opt record;
  v_code text;
  v_price jsonb;
  v_item_id uuid;
  v_file_ids uuid[];
  v_attached int;
  v_subtotal int := 0;
  v_any_quote boolean := false;
  v_zone public.delivery_zones;
  v_addr public.addresses;
  v_snapshot jsonb;
  v_recipient_name text;
  v_recipient_phone text;
  v_fields jsonb;
  v_allowed_fields text[] := array['title', 'due_date', 'occasion', 'card_text', 'details', 'size', 'report_type', 'service_type'];
  k text;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  select * into v_profile from public.profiles where id = v_uid;
  if not found or not v_profile.is_complete then
    raise exception 'PROFILE_INCOMPLETE' using errcode = '22023';
  end if;
  select * into v_settings from public.store_settings where id;

  begin
    v_key := (p_payload ->> 'idempotency_key')::uuid;
    v_fulfillment := (p_payload ->> 'fulfillment')::public.fulfillment_method;
  exception when others then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end;
  if v_key is null or v_fulfillment is null then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  if coalesce(p_payload ->> 'payment_method', 'cod') <> 'cod' or not v_settings.cod_enabled then
    raise exception 'PAYMENT_METHOD_UNAVAILABLE' using errcode = '22023';
  end if;
  if jsonb_typeof(p_payload -> 'items') is distinct from 'array'
     or jsonb_array_length(p_payload -> 'items') = 0
     or jsonb_array_length(p_payload -> 'items') > 50 then
    raise exception 'EMPTY_OR_TOO_MANY_ITEMS' using errcode = '22023';
  end if;

  -- منع التكرار: نفس المفتاح يعيد نفس الطلب
  select * into v_existing from public.orders where user_id = v_uid and idempotency_key = v_key;
  if found then
    return jsonb_build_object('order_id', v_existing.id, 'order_number', v_existing.order_number,
      'total_iqd', v_existing.total_iqd, 'needs_quote', v_existing.needs_quote,
      'status', v_existing.status, 'duplicate', true);
  end if;

  -- طريقة الاستلام والعنوان
  if v_fulfillment = 'pickup' then
    if not v_settings.pickup_enabled then
      raise exception 'PICKUP_UNAVAILABLE' using errcode = '22023';
    end if;
    v_recipient_name := coalesce(private.clean_text(p_payload ->> 'recipient_name', 80), v_profile.full_name);
    v_recipient_phone := coalesce(private.clean_text(p_payload ->> 'recipient_phone', 16), v_profile.phone);
  else
    if not v_settings.delivery_enabled then
      raise exception 'DELIVERY_UNAVAILABLE' using errcode = '22023';
    end if;
    if p_payload ? 'address_id' and nullif(p_payload ->> 'address_id', '') is not null then
      select * into v_addr from public.addresses
       where id = (p_payload ->> 'address_id')::uuid and user_id = v_uid;
      if not found then
        raise exception 'ADDRESS_NOT_FOUND' using errcode = '22023';
      end if;
      select * into v_zone from public.delivery_zones where id = v_addr.zone_id and is_active;
      v_recipient_name := v_addr.recipient_name;
      v_recipient_phone := v_addr.recipient_phone;
      v_snapshot := jsonb_build_object('label', v_addr.label, 'governorate', v_addr.governorate,
        'area', v_addr.area, 'address_line', v_addr.address_line, 'landmark', v_addr.landmark,
        'lat', v_addr.lat, 'lng', v_addr.lng);
    else
      select * into v_zone from public.delivery_zones
       where id = nullif(p_payload #>> '{address,zone_id}', '')::uuid and is_active;
      v_recipient_name := private.clean_text(p_payload #>> '{address,recipient_name}', 80);
      v_recipient_phone := private.clean_text(p_payload #>> '{address,recipient_phone}', 16);
      if private.clean_text(p_payload #>> '{address,address_line}', 300) is null then
        raise exception 'ADDRESS_REQUIRED' using errcode = '22023';
      end if;
      v_snapshot := jsonb_build_object(
        'governorate', v_zone.governorate, 'area', v_zone.area,
        'address_line', private.clean_text(p_payload #>> '{address,address_line}', 300),
        'landmark', private.clean_text(p_payload #>> '{address,landmark}', 200),
        'lat', (p_payload #>> '{address,lat}')::double precision,
        'lng', (p_payload #>> '{address,lng}')::double precision);
    end if;
    if v_zone.id is null then
      raise exception 'DELIVERY_ZONE_UNAVAILABLE' using errcode = '22023';
    end if;
    if v_recipient_name is null or v_recipient_phone is null or v_recipient_phone !~ '^\+[1-9][0-9]{6,14}$' then
      raise exception 'RECIPIENT_REQUIRED' using errcode = '22023';
    end if;
  end if;

  -- إنشاء رأس الطلب أولًا داخل كتلة فرعية لالتقاط سباق المفتاح المكرر
  begin
    insert into public.orders (
      order_number, user_id, idempotency_key, fulfillment, recipient_name, recipient_phone,
      address_snapshot, delivery_zone_id, delivery_fee_iqd, customer_notes)
    values (
      'RT-' || to_char(now() at time zone 'Asia/Baghdad', 'YYMM') || '-' ||
        lpad(nextval('public.order_number_seq')::text, 5, '0'),
      v_uid, v_key, v_fulfillment, v_recipient_name, v_recipient_phone,
      v_snapshot, v_zone.id, coalesce(v_zone.fee_iqd, 0),
      private.clean_text(p_payload ->> 'customer_notes', 1000))
    returning * into v_order;
  exception when unique_violation then
    select * into v_existing from public.orders where user_id = v_uid and idempotency_key = v_key;
    return jsonb_build_object('order_id', v_existing.id, 'order_number', v_existing.order_number,
      'total_iqd', v_existing.total_iqd, 'needs_quote', v_existing.needs_quote,
      'status', v_existing.status, 'duplicate', true);
  end;

  -- العناصر
  for v_item in select * from jsonb_array_elements(p_payload -> 'items') loop
    v_idx := v_idx + 1;
    v_kind := v_item ->> 'kind';
    v_needs := false;
    v_unit := null;
    v_line := null;
    v_note := null;
    v_opts := '{}'::jsonb;
    v_price := null;
    v_file_ids := '{}';
    begin
      v_qty := coalesce((v_item ->> 'quantity')::int, 1);
    exception when others then
      raise exception 'INVALID_QUANTITY' using errcode = '22023';
    end;
    if v_qty < 1 or v_qty > 1000 then
      raise exception 'INVALID_QUANTITY' using errcode = '22023';
    end if;

    -- حقول نصية مسموحة فقط
    v_fields := '{}'::jsonb;
    if jsonb_typeof(v_item -> 'fields') = 'object' then
      for k in select jsonb_object_keys(v_item -> 'fields') loop
        if k = any (v_allowed_fields) and jsonb_typeof(v_item -> 'fields' -> k) = 'string' then
          v_fields := v_fields || jsonb_build_object(k, left(v_item -> 'fields' ->> k, 500));
        end if;
      end loop;
    end if;

    if jsonb_typeof(v_item -> 'file_ids') = 'array' then
      select coalesce(array_agg(distinct x::uuid), '{}') into v_file_ids
        from jsonb_array_elements_text(v_item -> 'file_ids') as x;
    end if;

    if v_kind = 'product' then
      select * into v_product from public.products
       where id = (v_item ->> 'product_id')::uuid
         and is_visible and archived_at is null
       for update;
      if not found then
        raise exception 'PRODUCT_UNAVAILABLE' using errcode = '22023', detail = v_item ->> 'product_id';
      end if;
      v_name := v_product.name;
      v_unit := v_product.price_iqd;
      v_variant := null;

      if v_product.has_variants then
        select * into v_variant from public.product_variants
         where id = nullif(v_item ->> 'variant_id', '')::uuid and product_id = v_product.id and is_active
         for update;
        if not found then
          raise exception 'VARIANT_REQUIRED' using errcode = '22023', detail = v_product.name;
        end if;
        v_name := v_product.name || ' — ' || v_variant.name;
        v_unit := coalesce(v_variant.price_iqd, v_product.price_iqd);
        v_opts := v_opts || jsonb_build_object('variant', v_variant.name);
      end if;

      -- الخيارات الإضافية (تجليد/تغليف) من قائمة المنتج فقط
      if jsonb_typeof(v_item -> 'selected_options') = 'array' then
        for v_code in select distinct jsonb_array_elements_text(v_item -> 'selected_options') loop
          select (e ->> 'label') as label, coalesce((e ->> 'price_iqd')::int, 0) as price into v_opt
            from jsonb_array_elements(v_product.extra_options) as e
           where e ->> 'code' = v_code;
          if not found then
            raise exception 'OPTION_UNAVAILABLE' using errcode = '22023', detail = v_code;
          end if;
          v_unit := coalesce(v_unit, 0) + v_opt.price;
          v_opts := jsonb_set(v_opts, '{extras}',
            coalesce(v_opts -> 'extras', '[]'::jsonb) || jsonb_build_object('code', v_code, 'label', v_opt.label, 'price_iqd', v_opt.price));
        end loop;
      end if;

      if v_product.pricing_mode = 'quote' then
        v_needs := true;
        v_unit := null;
        v_note := 'يحدد السعر بعد مراجعة المكتب';
      else
        v_line := v_unit * v_qty;
      end if;

      insert into public.order_items (order_id, kind, product_id, variant_id, name_snapshot, options_snapshot,
        fields, quantity, unit_price_iqd, line_total_iqd, needs_quote, pricing_note, notes, sort)
      values (v_order.id, 'product', v_product.id, v_variant.id, v_name, v_opts, v_fields, v_qty,
        v_unit, v_line, v_needs, v_note, private.clean_text(v_item ->> 'notes', 1000), v_idx)
      returning id into v_item_id;

      -- خصم المخزون بقفل الصف (يمنع التعارض والبيع فوق المتوفر)
      if v_product.track_stock then
        if v_variant.id is not null then
          if v_variant.stock_qty < v_qty then
            raise exception 'OUT_OF_STOCK' using errcode = '22023', detail = v_name;
          end if;
          update public.product_variants set stock_qty = stock_qty - v_qty where id = v_variant.id;
        else
          if v_product.stock_qty < v_qty then
            raise exception 'OUT_OF_STOCK' using errcode = '22023', detail = v_name;
          end if;
          update public.products set stock_qty = stock_qty - v_qty where id = v_product.id;
        end if;
        insert into public.inventory_movements (product_id, variant_id, delta, reason, order_id, order_item_id, created_by)
        values (v_product.id, v_variant.id, -v_qty, 'order', v_order.id, v_item_id, v_uid);
      end if;

    elsif v_kind = 'print' then
      select * into v_file from public.order_files
       where id = nullif(v_item ->> 'file_id', '')::uuid and owner_id = v_uid
       for update;
      if not found or v_file.status <> 'uploaded' then
        raise exception 'FILE_NOT_AVAILABLE' using errcode = '22023', detail = v_item ->> 'file_id';
      end if;
      if coalesce(v_file.is_encrypted, false) or coalesce(v_file.is_corrupt, false) then
        raise exception 'FILE_INVALID' using errcode = '22023', detail = v_file.original_name;
      end if;
      v_qty := 1;  -- النسخ داخل إعداد الطباعة
      v_price := private.price_print(
        v_item -> 'print_config',
        case
          when v_file.mime_type in ('image/jpeg', 'image/png') then 1
          when v_file.mime_type = 'application/pdf' and v_file.inspected_at is not null then v_file.page_count
          else null  -- Word أو ملف لم يُفحص: لا نخمن
        end);
      v_needs := (v_price ->> 'needs_quote')::boolean;
      if v_needs then
        v_note := case when v_file.mime_type like 'application/vnd.openxmlformats%'
                       then 'ملف Word: يحدد عدد الصفحات والسعر بعد مراجعة المكتب'
                       else 'يحدد السعر بعد مراجعة المكتب' end;
      else
        v_line := (v_price ->> 'line_total_iqd')::int;
        v_unit := v_line;
      end if;
      v_file_ids := array[v_file.id];

      insert into public.order_items (order_id, kind, name_snapshot, options_snapshot, print_config, fields,
        quantity, unit_price_iqd, line_total_iqd, needs_quote, pricing_note, notes, sort)
      values (v_order.id, 'print', v_file.original_name, v_price,
        jsonb_build_object(
          'paper_size', v_item #>> '{print_config,paper_size}',
          'color_mode', v_item #>> '{print_config,color_mode}',
          'sides', v_item #>> '{print_config,sides}',
          'paper_type', v_item #>> '{print_config,paper_type}',
          'copies', (v_item #>> '{print_config,copies}')::int,
          'page_range', nullif(v_item #>> '{print_config,page_range}', ''),
          'finishing', coalesce(v_item #> '{print_config,finishing}', '[]'::jsonb),
          'page_count', v_file.page_count),
        v_fields, 1, v_unit, v_line, v_needs, v_note, private.clean_text(v_item ->> 'notes', 1000), v_idx)
      returning id into v_item_id;

    elsif v_kind = 'service' then
      select * into v_service from public.services
       where id = (v_item ->> 'service_id')::uuid and is_visible and archived_at is null;
      if not found then
        raise exception 'SERVICE_UNAVAILABLE' using errcode = '22023', detail = v_item ->> 'service_id';
      end if;
      if v_qty > v_service.max_quantity then
        raise exception 'INVALID_QUANTITY' using errcode = '22023';
      end if;
      if v_service.requires_file and cardinality(v_file_ids) = 0 then
        raise exception 'FILE_REQUIRED' using errcode = '22023', detail = v_service.name;
      end if;
      if v_service.needs_title and (v_fields ->> 'title') is null then
        raise exception 'TITLE_REQUIRED' using errcode = '22023', detail = v_service.name;
      end if;
      if v_service.needs_due_date and (v_fields ->> 'due_date') is null then
        raise exception 'DUE_DATE_REQUIRED' using errcode = '22023', detail = v_service.name;
      end if;
      v_unit := v_service.base_price_iqd;
      if jsonb_typeof(v_item -> 'option_ids') = 'array' then
        for v_opt in
          select so.* from public.service_options so
           where so.service_id = v_service.id and so.is_visible
             and so.id in (select x::uuid from jsonb_array_elements_text(v_item -> 'option_ids') as x)
        loop
          v_unit := coalesce(v_unit, 0) + v_opt.price_delta_iqd;
          v_opts := jsonb_set(v_opts, array[v_opt.group_key],
            jsonb_build_object('label', v_opt.label, 'group', v_opt.group_label, 'price_delta_iqd', v_opt.price_delta_iqd));
        end loop;
        if (select count(*) from jsonb_array_elements_text(v_item -> 'option_ids'))
           <> (select count(*) from jsonb_object_keys(v_opts)) then
          raise exception 'OPTION_UNAVAILABLE' using errcode = '22023', detail = v_service.name;
        end if;
      end if;
      if v_service.pricing_mode = 'quote' then
        v_needs := true;
        v_unit := null;
        v_note := 'يحدد السعر بعد مراجعة المكتب';
      else
        v_line := v_unit * v_qty;
      end if;
      insert into public.order_items (order_id, kind, service_id, name_snapshot, options_snapshot, fields,
        quantity, unit_price_iqd, line_total_iqd, needs_quote, pricing_note, notes, sort)
      values (v_order.id, 'service', v_service.id, v_service.name, v_opts, v_fields, v_qty,
        v_unit, v_line, v_needs, v_note, private.clean_text(v_item ->> 'notes', 1000), v_idx)
      returning id into v_item_id;
    else
      raise exception 'INVALID_ITEM_KIND' using errcode = '22023', detail = coalesce(v_kind, 'null');
    end if;

    -- ربط الملفات بعد التحقق من ملكيتها وأنها غير مرتبطة بطلب آخر
    if cardinality(v_file_ids) > 0 then
      update public.order_files
         set status = 'attached', order_id = v_order.id, order_item_id = v_item_id
       where id = any (v_file_ids) and owner_id = v_uid and status = 'uploaded'
         and coalesce(is_encrypted, false) = false and coalesce(is_corrupt, false) = false;
      get diagnostics v_attached = row_count;
      if v_attached <> cardinality(v_file_ids) then
        raise exception 'FILE_NOT_AVAILABLE' using errcode = '22023';
      end if;
    end if;

    v_subtotal := v_subtotal + coalesce(v_line, 0);
    v_any_quote := v_any_quote or v_needs;
  end loop;

  update public.orders
     set subtotal_iqd = v_subtotal,
         total_iqd = v_subtotal + delivery_fee_iqd,
         needs_quote = v_any_quote,
         total_is_final = not v_any_quote
   where id = v_order.id
   returning * into v_order;

  perform private.record_status(v_order.id, null, 'pending_review', null);

  return jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number,
    'total_iqd', v_order.total_iqd, 'needs_quote', v_order.needs_quote,
    'status', v_order.status, 'duplicate', false);
end $$;

-- ---------------------------------------------------------------------
-- تحديث الحالة من الإدارة
-- ---------------------------------------------------------------------
create or replace function public.update_order_status(p_order_id uuid, p_to public.order_status, p_note text default null)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_note text := private.clean_text(p_note, 500);
  v_from public.order_status;
begin
  perform private.require_perm('orders');
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = '22023';
  end if;
  v_from := v_order.status;
  if not private.can_transition(v_order.status, p_to, v_order.fulfillment) then
    raise exception 'INVALID_TRANSITION' using errcode = '22023',
      detail = v_order.status::text || ' -> ' || p_to::text;
  end if;
  if p_to = 'confirmed' and not v_order.total_is_final then
    raise exception 'QUOTE_REQUIRED' using errcode = '22023';
  end if;
  if p_to = 'cancelled' then
    if v_note is null then
      raise exception 'CANCEL_REASON_REQUIRED' using errcode = '22023';
    end if;
    perform private.restore_order_stock(v_order.id);
    update public.orders set status = 'cancelled', cancel_reason = v_note,
           cancelled_by = (select auth.uid()), cancelled_at = now()
     where id = v_order.id returning * into v_order;
    update public.quotes set status = 'superseded' where order_id = v_order.id and status = 'sent';
  else
    update public.orders set status = p_to,
           completed_at = case when p_to = 'completed' then now() else completed_at end
     where id = v_order.id returning * into v_order;
  end if;
  perform private.record_status(v_order.id, v_from, p_to, v_note);
  perform private.log('status_change', 'orders', v_order.id::text,
    jsonb_build_object('to', p_to, 'note', v_note));
  return v_order;
end $$;

create or replace function public.set_order_eta(p_order_id uuid, p_eta timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('orders');
  update public.orders set expected_ready_at = p_eta where id = p_order_id;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = '22023';
  end if;
  perform private.log('set_eta', 'orders', p_order_id::text, jsonb_build_object('eta', p_eta));
end $$;

-- إلغاء من الزبون ضمن الحالات المسموحة في الإعدادات
create or replace function public.cancel_my_order(p_order_id uuid, p_reason text)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_order public.orders;
  v_allowed public.order_status[];
  v_reason text := private.clean_text(p_reason, 500);
  v_from public.order_status;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if v_reason is null then
    raise exception 'CANCEL_REASON_REQUIRED' using errcode = '22023';
  end if;
  select customer_cancellable_statuses into v_allowed from public.store_settings where id;
  select * into v_order from public.orders where id = p_order_id and user_id = v_uid for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = '22023';
  end if;
  if not (v_order.status = any (v_allowed)) then
    raise exception 'CANNOT_CANCEL_NOW' using errcode = '22023';
  end if;
  v_from := v_order.status;
  perform private.restore_order_stock(v_order.id);
  update public.orders set status = 'cancelled', cancel_reason = v_reason,
         cancelled_by = v_uid, cancelled_at = now()
   where id = v_order.id returning * into v_order;
  update public.quotes set status = 'superseded' where order_id = v_order.id and status = 'sent';
  perform private.record_status(v_order.id, v_from, 'cancelled', v_reason);
  return v_order;
end $$;

-- ---------------------------------------------------------------------
-- عروض الأسعار
-- ---------------------------------------------------------------------
create or replace function public.send_quote(
  p_order_id uuid, p_items jsonb, p_delivery_fee_iqd int default null,
  p_notes text default null, p_valid_until timestamptz default null)
returns public.quotes language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_quote public.quotes;
  v_version int;
  v_item jsonb;
  v_qty int;
  v_unit int;
  v_sub int := 0;
  v_fee int;
  v_from public.order_status;
  v_sort int := 0;
begin
  perform private.require_perm('quotes');
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = '22023';
  end if;
  if v_order.status not in ('pending_review', 'awaiting_customer_approval', 'confirmed') then
    raise exception 'QUOTE_NOT_ALLOWED_NOW' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'QUOTE_ITEMS_REQUIRED' using errcode = '22023';
  end if;
  v_fee := coalesce(p_delivery_fee_iqd, v_order.delivery_fee_iqd);
  if v_fee < 0 then
    raise exception 'INVALID_AMOUNT' using errcode = '22023';
  end if;

  -- أي عرض سابق مُرسل أو مقبول يصبح نسخة قديمة؛ التعديل يحتاج موافقة جديدة
  update public.quotes set status = 'superseded'
   where order_id = v_order.id and status in ('sent', 'accepted');
  select coalesce(max(version), 0) + 1 into v_version from public.quotes where order_id = v_order.id;

  insert into public.quotes (order_id, version, status, subtotal_iqd, delivery_fee_iqd, total_iqd,
    notes, valid_until, created_by)
  values (v_order.id, v_version, 'sent', 0, v_fee, 0, private.clean_text(p_notes, 1000),
    p_valid_until, (select auth.uid()))
  returning * into v_quote;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sort := v_sort + 1;
    v_qty := (v_item ->> 'quantity')::int;
    v_unit := (v_item ->> 'unit_price_iqd')::int;
    if v_qty is null or v_qty < 1 or v_unit is null or v_unit < 0
       or private.clean_text(v_item ->> 'description', 300) is null then
      raise exception 'INVALID_QUOTE_ITEM' using errcode = '22023';
    end if;
    if nullif(v_item ->> 'order_item_id', '') is not null and not exists (
         select 1 from public.order_items oi
          where oi.id = (v_item ->> 'order_item_id')::uuid and oi.order_id = v_order.id) then
      raise exception 'INVALID_QUOTE_ITEM' using errcode = '22023';
    end if;
    insert into public.quote_items (quote_id, order_item_id, description, quantity, unit_price_iqd, line_total_iqd, sort)
    values (v_quote.id, nullif(v_item ->> 'order_item_id', '')::uuid,
      private.clean_text(v_item ->> 'description', 300), v_qty, v_unit, v_qty * v_unit, v_sort);
    v_sub := v_sub + v_qty * v_unit;
  end loop;

  update public.quotes set subtotal_iqd = v_sub, total_iqd = v_sub + v_fee
   where id = v_quote.id returning * into v_quote;

  v_from := v_order.status;
  update public.orders set status = 'awaiting_customer_approval', total_is_final = false,
         accepted_quote_id = null
   where id = v_order.id;
  perform private.record_status(v_order.id, v_from, 'awaiting_customer_approval',
    'عرض سعر رقم ' || v_version);
  perform private.log('send_quote', 'orders', v_order.id::text,
    jsonb_build_object('quote_id', v_quote.id, 'version', v_version, 'total_iqd', v_quote.total_iqd));
  return v_quote;
end $$;

create or replace function public.respond_to_quote(p_quote_id uuid, p_accept boolean, p_note text default null)
returns public.quotes language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_quote public.quotes;
  v_order public.orders;
  v_latest int;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  select * into v_quote from public.quotes where id = p_quote_id for update;
  if not found then
    raise exception 'QUOTE_NOT_FOUND' using errcode = '22023';
  end if;
  select * into v_order from public.orders where id = v_quote.order_id and user_id = v_uid for update;
  if not found then
    raise exception 'QUOTE_NOT_FOUND' using errcode = '22023';
  end if;
  select max(version) into v_latest from public.quotes where order_id = v_order.id;
  if v_quote.status <> 'sent' or v_quote.version <> v_latest
     or v_order.status <> 'awaiting_customer_approval' then
    raise exception 'QUOTE_NOT_PENDING' using errcode = '22023';
  end if;
  if v_quote.valid_until is not null and v_quote.valid_until < now() then
    update public.quotes set status = 'expired' where id = v_quote.id;
    raise exception 'QUOTE_EXPIRED' using errcode = '22023';
  end if;

  if p_accept then
    update public.quotes set status = 'accepted', responded_at = now(),
           response_note = private.clean_text(p_note, 500)
     where id = v_quote.id returning * into v_quote;
    update public.orders set status = 'confirmed', subtotal_iqd = v_quote.subtotal_iqd,
           delivery_fee_iqd = v_quote.delivery_fee_iqd, total_iqd = v_quote.total_iqd,
           total_is_final = true, accepted_quote_id = v_quote.id
     where id = v_order.id;
    perform private.record_status(v_order.id, 'awaiting_customer_approval', 'confirmed', 'وافق الزبون على العرض');
  else
    update public.quotes set status = 'rejected', responded_at = now(),
           response_note = private.clean_text(p_note, 500)
     where id = v_quote.id returning * into v_quote;
    update public.orders set status = 'pending_review' where id = v_order.id;
    perform private.record_status(v_order.id, 'awaiting_customer_approval', 'pending_review',
      coalesce('رفض الزبون العرض: ' || private.clean_text(p_note, 300), 'رفض الزبون العرض'));
  end if;
  return v_quote;
end $$;

-- تستدعيها وظيفة cleanup-files المجدولة (مفتاح الخدمة فقط)
create or replace function public.expire_quotes()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_count int;
begin
  update public.quotes set status = 'expired'
   where status = 'sent' and valid_until is not null and valid_until < now();
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------------------------------------------------------------------
-- الدفع
-- ---------------------------------------------------------------------
create or replace function public.record_payment(p_order_id uuid, p_status public.payment_status, p_note text default null)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  perform private.require_perm('orders');
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = '22023';
  end if;
  if not ((v_order.payment_status = 'unpaid' and p_status = 'paid')
       or (v_order.payment_status = 'paid' and p_status in ('refunded', 'unpaid'))) then
    raise exception 'INVALID_PAYMENT_TRANSITION' using errcode = '22023';
  end if;
  if p_status = 'paid' and not v_order.total_is_final then
    raise exception 'QUOTE_REQUIRED' using errcode = '22023';
  end if;
  insert into public.payments (order_id, method, amount_iqd, status, recorded_by, note)
  values (v_order.id, v_order.payment_method, v_order.total_iqd, p_status, (select auth.uid()),
    private.clean_text(p_note, 300));
  update public.orders set payment_status = p_status where id = v_order.id returning * into v_order;
  perform private.log('payment', 'orders', v_order.id::text, jsonb_build_object('status', p_status));
  return v_order;
end $$;

-- ---------------------------------------------------------------------
-- المخزون
-- ---------------------------------------------------------------------
create or replace function public.adjust_inventory(
  p_product_id uuid, p_variant_id uuid, p_delta int, p_reason text default 'adjust', p_note text default null)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_new int;
begin
  perform private.require_perm('inventory');
  if p_delta is null or p_delta = 0 or p_reason not in ('restock', 'adjust') then
    raise exception 'INVALID_AMOUNT' using errcode = '22023';
  end if;
  if p_variant_id is not null then
    update public.product_variants set stock_qty = stock_qty + p_delta
     where id = p_variant_id and product_id = p_product_id
     returning stock_qty into v_new;
  else
    update public.products set stock_qty = stock_qty + p_delta
     where id = p_product_id and not has_variants
     returning stock_qty into v_new;
  end if;
  if v_new is null then
    raise exception 'PRODUCT_NOT_FOUND' using errcode = '22023';
  end if;
  insert into public.inventory_movements (product_id, variant_id, delta, reason, created_by, note)
  values (p_product_id, p_variant_id, p_delta, p_reason, (select auth.uid()), private.clean_text(p_note, 300));
  return v_new;
exception when check_violation then
  raise exception 'STOCK_NEGATIVE' using errcode = '22023';
end $$;

create or replace function private.log_initial_stock()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.stock_qty > 0 then
    insert into public.inventory_movements (product_id, variant_id, delta, reason, created_by, note)
    values (case when tg_table_name = 'products' then new.id else (to_jsonb(new) ->> 'product_id')::uuid end,
            case when tg_table_name = 'product_variants' then new.id else null end,
            new.stock_qty, 'initial', (select auth.uid()), 'رصيد افتتاحي');
  end if;
  return new;
end $$;
create trigger products_initial_stock after insert on public.products
  for each row execute function private.log_initial_stock();
create trigger variants_initial_stock after insert on public.product_variants
  for each row execute function private.log_initial_stock();

create or replace function public.low_stock_items()
returns table (product_id uuid, variant_id uuid, name text, stock_qty int, threshold int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm('inventory');
  return query
    select p.id, null::uuid, p.name, p.stock_qty, p.low_stock_threshold
      from public.products p
     where p.track_stock and not p.has_variants and p.archived_at is null
       and p.stock_qty <= p.low_stock_threshold
    union all
    select p.id, v.id, p.name || ' — ' || v.name, v.stock_qty, p.low_stock_threshold
      from public.product_variants v join public.products p on p.id = v.product_id
     where p.track_stock and p.has_variants and v.is_active and p.archived_at is null
       and v.stock_qty <= p.low_stock_threshold
    order by 4 asc;
end $$;

-- ---------------------------------------------------------------------
-- رموز الأجهزة (إعادة ربط الرمز بالمستخدم الحالي عند تبديل الحساب)
-- ---------------------------------------------------------------------
create or replace function public.register_push_token(p_token text, p_platform text, p_device_name text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  insert into public.push_tokens (user_id, token, platform, device_name, is_valid, last_seen_at)
  values (v_uid, p_token, p_platform, private.clean_text(p_device_name, 80), true, now())
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, device_name = excluded.device_name,
        is_valid = true, invalid_reason = null, last_seen_at = now();
end $$;

create or replace function public.unregister_push_token(p_token text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token = p_token and user_id = (select auth.uid());
$$;

create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns void language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now()
   where user_id = (select auth.uid()) and read_at is null
     and (p_ids is null or id = any (p_ids));
$$;

create or replace function public.mark_messages_read(p_order_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if exists (select 1 from public.orders where id = p_order_id and user_id = v_uid) then
    update public.messages set read_at = now()
     where order_id = p_order_id and sender_role <> 'customer' and read_at is null;
  elsif private.has_perm('messages') or private.has_perm('orders') then
    update public.messages set read_at = now()
     where order_id = p_order_id and sender_role = 'customer' and read_at is null;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- إعادة الطلب: العناصر المتاحة الآن بأسعارها الحالية (لا تعتمد على السعر القديم)
-- ---------------------------------------------------------------------
create or replace function public.get_reorder_items(p_order_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not exists (select 1 from public.orders where id = p_order_id and user_id = v_uid) then
    raise exception 'ORDER_NOT_FOUND' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'product_id', p.id, 'variant_id', v.id, 'name', p.name,
      'variant_name', v.name, 'quantity', oi.quantity,
      'unit_price_iqd', coalesce(v.price_iqd, p.price_iqd),
      'pricing_mode', p.pricing_mode,
      'available', (not p.track_stock) or coalesce(v.stock_qty, p.stock_qty) >= oi.quantity,
      'stock_qty', case when p.track_stock then coalesce(v.stock_qty, p.stock_qty) end,
      'cover_path', p.cover_path) order by oi.sort)
      from public.order_items oi
      join public.products p on p.id = oi.product_id and p.is_visible and p.archived_at is null
      left join public.product_variants v on v.id = oi.variant_id and v.is_active
     where oi.order_id = p_order_id and oi.kind = 'product'
       and (not p.has_variants or v.id is not null)), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- الموظفون والصلاحيات (المدير فقط)
-- ---------------------------------------------------------------------
create or replace function public.my_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user_id', (select auth.uid()),
    'role', coalesce((select r.role::text from public.user_roles r
                       where r.user_id = (select auth.uid()) and r.is_active), 'customer'),
    'display_name', (select r.display_name from public.user_roles r where r.user_id = (select auth.uid())),
    'permissions', case
      when private.is_admin() then (select to_jsonb(array_agg(e)) from unnest(enum_range(null::public.staff_permission)) e)
      else coalesce((select to_jsonb(array_agg(sp.permission)) from public.staff_permissions sp
                      join public.user_roles r on r.user_id = sp.user_id and r.is_active
                     where sp.user_id = (select auth.uid())), '[]'::jsonb)
    end);
$$;

create or replace function public.set_staff_access(
  p_user_id uuid, p_role public.app_role, p_permissions public.staff_permission[],
  p_is_active boolean default true, p_display_name text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_admins int;
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_role not in ('staff', 'admin') then
    raise exception 'INVALID_ROLE' using errcode = '22023';
  end if;
  if not exists (select 1 from public.user_roles where user_id = p_user_id) then
    raise exception 'STAFF_NOT_FOUND' using errcode = '22023';
  end if;
  -- لا يمكن ترك المكتب بلا مدير فعّال
  select count(*) into v_admins from public.user_roles
   where role = 'admin' and is_active and user_id <> p_user_id;
  if v_admins = 0 and (p_role <> 'admin' or not p_is_active) then
    raise exception 'LAST_ADMIN' using errcode = '22023';
  end if;
  update public.user_roles
     set role = p_role, is_active = p_is_active,
         display_name = coalesce(private.clean_text(p_display_name, 80), display_name)
   where user_id = p_user_id;
  delete from public.staff_permissions
   where user_id = p_user_id and not (permission = any (coalesce(p_permissions, '{}')));
  insert into public.staff_permissions (user_id, permission)
  select p_user_id, x from unnest(coalesce(p_permissions, '{}')) x
  on conflict do nothing;
end $$;

-- ---------------------------------------------------------------------
-- العملاء والتقارير ولوحة المؤشرات
-- ---------------------------------------------------------------------
create or replace function public.list_customers(p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (id uuid, full_name text, phone text, created_at timestamptz,
               orders_count bigint, completed_total_iqd bigint, last_order_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := private.clean_text(private.ascii_digits(p_search), 80);
begin
  perform private.require_perm('customers');
  return query
    select p.id, p.full_name, p.phone, p.created_at,
           count(o.id), coalesce(sum(o.total_iqd) filter (where o.status = 'completed'), 0)::bigint,
           max(o.created_at)
      from public.profiles p
      left join public.orders o on o.user_id = p.id
     where not exists (select 1 from public.user_roles r where r.user_id = p.id)
       and (v_q is null or p.full_name ilike '%' || v_q || '%' or p.phone like '%' || v_q || '%')
     group by p.id
     order by max(o.created_at) desc nulls last, p.created_at desc
     limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end $$;

create or replace function public.dashboard_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today timestamptz := date_trunc('day', now() at time zone 'Asia/Baghdad') at time zone 'Asia/Baghdad';
  v_low int := 0;
begin
  if not private.is_staff() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if private.has_perm('inventory') then
    select count(*) into v_low from public.low_stock_items();
  end if;
  return jsonb_build_object(
    'today_orders', (select count(*) from public.orders where created_at >= v_today),
    'today_sales_iqd', (select coalesce(sum(total_iqd), 0) from public.orders
                         where completed_at >= v_today and status = 'completed'),
    'pending_review', (select count(*) from public.orders where status = 'pending_review'),
    'awaiting_approval', (select count(*) from public.orders where status = 'awaiting_customer_approval'),
    'in_progress', (select count(*) from public.orders where status in ('confirmed', 'in_progress')),
    'ready', (select count(*) from public.orders where status in ('ready_for_pickup', 'out_for_delivery')),
    'unread_messages', (select count(*) from public.messages where sender_role = 'customer' and read_at is null),
    'low_stock', v_low,
    'month_sales_iqd', (select coalesce(sum(total_iqd), 0) from public.orders
                         where status = 'completed' and completed_at >= date_trunc('month', now())));
end $$;

create or replace function public.report_summary(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm('reports');
  return jsonb_build_object(
    'totals', (
      select jsonb_build_object(
        'orders', count(*),
        'completed', count(*) filter (where status = 'completed'),
        'cancelled', count(*) filter (where status = 'cancelled'),
        'revenue_iqd', coalesce(sum(total_iqd) filter (where status = 'completed'), 0),
        'avg_order_iqd', coalesce(round(avg(total_iqd) filter (where status = 'completed')), 0))
      from public.orders where created_at >= p_from and created_at < p_to),
    'by_day', coalesce((
      select jsonb_agg(d order by d ->> 'day') from (
        select jsonb_build_object(
          'day', to_char(created_at at time zone 'Asia/Baghdad', 'YYYY-MM-DD'),
          'orders', count(*),
          'revenue_iqd', coalesce(sum(total_iqd) filter (where status = 'completed'), 0)) as d
          from public.orders where created_at >= p_from and created_at < p_to
         group by to_char(created_at at time zone 'Asia/Baghdad', 'YYYY-MM-DD')) s), '[]'::jsonb),
    'top_items', coalesce((
      select jsonb_agg(t) from (
        select jsonb_build_object('name', oi.name_snapshot, 'kind', oi.kind,
                 'quantity', sum(oi.quantity), 'revenue_iqd', coalesce(sum(oi.line_total_iqd), 0)) as t
          from public.order_items oi join public.orders o on o.id = oi.order_id
         where o.status = 'completed' and o.created_at >= p_from and o.created_at < p_to
           and oi.kind <> 'print'
         group by oi.name_snapshot, oi.kind
         order by sum(oi.quantity) desc limit 10) s), '[]'::jsonb),
    'print_jobs', (
      select count(*) from public.order_items oi join public.orders o on o.id = oi.order_id
       where oi.kind = 'print' and o.status = 'completed' and o.created_at >= p_from and o.created_at < p_to),
    'by_status', coalesce((
      select jsonb_object_agg(status, c) from (
        select status, count(*) c from public.orders
         where created_at >= p_from and created_at < p_to group by status) s), '{}'::jsonb));
end $$;

create or replace function public.report_orders_export(p_from timestamptz, p_to timestamptz)
returns table (order_number text, created_at timestamptz, customer_name text, customer_phone text,
               status public.order_status, payment_status public.payment_status,
               fulfillment public.fulfillment_method, items_count bigint, subtotal_iqd int,
               delivery_fee_iqd int, total_iqd int, total_is_final boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm('reports');
  return query
    select o.order_number, o.created_at, p.full_name, p.phone, o.status, o.payment_status, o.fulfillment,
           (select count(*) from public.order_items oi where oi.order_id = o.id),
           o.subtotal_iqd, o.delivery_fee_iqd, o.total_iqd, o.total_is_final
      from public.orders o left join public.profiles p on p.id = o.user_id
     where o.created_at >= p_from and o.created_at < p_to
     order by o.created_at;
end $$;

-- ---------------------------------------------------------------------
-- المشغلات: الإشعارات عند الحالات والرسائل
-- ---------------------------------------------------------------------
create or replace function private.on_status_history()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = new.order_id;
  if new.from_status is null then
    perform private.notify(v_order.user_id, 'order_received', 'استلمنا طلبك',
      'طلب رقم ' || v_order.order_number || ' وصل للمكتب وسنراجعه قريبًا.',
      jsonb_build_object('order_id', v_order.id), 'received:' || v_order.id);
  elsif new.to_status = 'awaiting_customer_approval' then
    perform private.notify(v_order.user_id, 'quote', 'وصلك عرض سعر',
      'راجع عرض السعر لطلب ' || v_order.order_number || ' ووافق عليه أو ارفضه.',
      jsonb_build_object('order_id', v_order.id), 'status:' || new.id);
  elsif new.actor_role is distinct from 'customer' or new.to_status = 'confirmed' then
    perform private.notify(v_order.user_id, 'order_status', private.status_label(new.to_status),
      'طلب رقم ' || v_order.order_number || coalesce(' — ' || new.note, ''),
      jsonb_build_object('order_id', v_order.id, 'status', new.to_status), 'status:' || new.id);
  end if;
  return new;
end $$;
create trigger order_status_history_notify after insert on public.order_status_history
  for each row execute function private.on_status_history();

create or replace function private.before_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
begin
  new.sender_id := (select auth.uid());
  new.read_at := null;
  select user_id into v_owner from public.orders where id = new.order_id;
  if new.sender_id is not null and new.sender_id = v_owner then
    new.sender_role := 'customer';
  else
    new.sender_role := coalesce((select r.role from public.user_roles r
                                  where r.user_id = new.sender_id and r.is_active), 'customer');
    if new.sender_role = 'customer' then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger messages_before_insert before insert on public.messages
  for each row execute function private.before_message();

create or replace function private.after_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  if new.sender_role <> 'customer' then
    select * into v_order from public.orders where id = new.order_id;
    perform private.notify(v_order.user_id, 'message', 'رسالة من المكتب',
      left(new.body, 140), jsonb_build_object('order_id', v_order.id, 'message_id', new.id),
      'msg:' || new.id);
  end if;
  return new;
end $$;
create trigger messages_after_insert after insert on public.messages
  for each row execute function private.after_message();

-- ---------------------------------------------------------------------
-- تنظيف: الملفات المهجورة تُعلّم هنا وتُحذف من التخزين عبر وظيفة cleanup-files
-- ---------------------------------------------------------------------
create or replace function public.files_due_for_cleanup(p_limit int default 200)
returns table (id uuid, path text, reason text)
language sql stable security definer set search_path = '' as $$
  with s as (select * from public.store_settings where id)
  select f.id, f.path, 'abandoned' from public.order_files f, s
   where f.status = 'uploaded' and f.created_at < now() - make_interval(hours => s.abandoned_upload_hours)
  union all
  select f.id, f.path, 'retention' from public.order_files f
    join public.orders o on o.id = f.order_id, s
   where f.status = 'attached' and o.status in ('completed', 'cancelled')
     and coalesce(o.completed_at, o.cancelled_at, o.updated_at) < now() - make_interval(days => s.file_retention_days)
  limit p_limit;
$$;


-- ---------------------------------------------------------------------
-- صلاحيات تنفيذ الدوال العامة
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.complete_profile(text, text),
  public.place_order(jsonb),
  public.cancel_my_order(uuid, text),
  public.respond_to_quote(uuid, boolean, text),
  public.register_push_token(text, text, text),
  public.unregister_push_token(text),
  public.mark_notifications_read(uuid[]),
  public.mark_messages_read(uuid),
  public.get_reorder_items(uuid),
  public.my_access(),
  public.update_order_status(uuid, public.order_status, text),
  public.set_order_eta(uuid, timestamptz),
  public.send_quote(uuid, jsonb, int, text, timestamptz),
  public.record_payment(uuid, public.payment_status, text),
  public.adjust_inventory(uuid, uuid, int, text, text),
  public.low_stock_items(),
  public.set_staff_access(uuid, public.app_role, public.staff_permission[], boolean, text),
  public.list_customers(text, int, int),
  public.dashboard_stats(),
  public.report_summary(timestamptz, timestamptz),
  public.report_orders_export(timestamptz, timestamptz)
to authenticated;
grant execute on all functions in schema public to service_role;
-- دوال الصيانة: لمفتاح الخدمة فقط (وظيفة cleanup-files)
revoke execute on function public.files_due_for_cleanup(int), public.expire_quotes() from authenticated;
