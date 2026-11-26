-- =====================================================================
-- مكتب ريتاج — 19: التحكم بأقسام التطبيق من الإعدادات
-- لكل قسم في «الخدمات» مفتاحان: «ظاهر» (يظهر في التطبيق) و«متوفر» (يستقبل طلبات)،
-- ورسالة تظهر للزبون عندما يكون القسم غير متوفر. «حكايتي» بنفس المفتاحين.
-- المنع على مستوى قاعدة البيانات: place_order يرفض أي عنصر من قسم مخفي أو غير متوفر.
-- =====================================================================

alter table public.categories
  add column if not exists is_available boolean not null default true,
  add column if not exists unavailable_note text;
alter table public.categories drop constraint if exists categories_unavailable_note_len;
alter table public.categories add constraint categories_unavailable_note_len
  check (unavailable_note is null or char_length(unavailable_note) <= 200);

-- «حكايتي»: is_open الحالي = «متوفر»، والعمود الجديد show_in_app = «ظاهر».
-- نحافظ على السلوك الحالي: القسم المغلق كان مخفيًا، فيبقى مخفيًا حتى يغيّره المكتب.
alter table public.story_settings
  add column if not exists show_in_app boolean not null default true,
  add column if not exists unavailable_note text;
alter table public.story_settings drop constraint if exists story_settings_unavailable_note_len;
alter table public.story_settings add constraint story_settings_unavailable_note_len
  check (unavailable_note is null or char_length(unavailable_note) <= 200);
update public.story_settings set show_in_app = is_open where id;

-- صاحب صلاحية الإعدادات يرى الأقسام المخفية أيضًا ليعيد إظهارها
drop policy if exists categories_read on public.categories;
create policy categories_read on public.categories for select to anon, authenticated
  using (is_visible or private.has_perm('catalog') or private.has_perm('settings'));

-- الحفظ من صفحة الإعدادات في اللوحة (صلاحية settings)
create or replace function public.admin_save_app_sections(p_sections jsonb, p_story jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  v_note text;
begin
  perform private.require_perm('settings');
  if jsonb_typeof(coalesce(p_sections, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_sections, '[]'::jsonb)) > 50 then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;

  for r in select value from jsonb_array_elements(coalesce(p_sections, '[]'::jsonb)) loop
    v_note := nullif(btrim(coalesce(r ->> 'unavailable_note', '')), '');
    update public.categories set
      is_visible       = coalesce((r ->> 'is_visible')::boolean, is_visible),
      is_available     = coalesce((r ->> 'is_available')::boolean, is_available),
      unavailable_note = v_note,
      sort             = coalesce((r ->> 'sort')::int, sort)
    where id = (r ->> 'id')::uuid;
  end loop;

  if p_story is not null and jsonb_typeof(p_story) = 'object' then
    v_note := nullif(btrim(coalesce(p_story ->> 'unavailable_note', '')), '');
    update public.story_settings set
      show_in_app      = coalesce((p_story ->> 'show_in_app')::boolean, show_in_app),
      is_open          = coalesce((p_story ->> 'is_open')::boolean, is_open),
      unavailable_note = v_note,
      updated_by       = (select auth.uid()),
      updated_at       = now()
    where id;
  end if;

  perform private.log('app_sections.save', 'categories', null,
    jsonb_build_object('sections', coalesce(p_sections, '[]'::jsonb), 'story', p_story));
end $$;
revoke all on function public.admin_save_app_sections(jsonb, jsonb) from public, anon;
grant execute on function public.admin_save_app_sections(jsonb, jsonb) to authenticated;

-- أول قسم مخفي أو غير متوفر بين عناصر الطلب (null إن كانت كلها متاحة)
create or replace function private.order_blocked_section(p_order_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select c.name
  from public.order_items oi
  left join public.products p on oi.kind = 'product' and p.id = oi.product_id
  left join public.services s on oi.kind = 'service' and s.id = oi.service_id
  join public.categories c
    on c.id = case oi.kind when 'product' then p.category_id when 'service' then s.category_id end
  where oi.order_id = p_order_id and (not c.is_available or not c.is_visible)
  union all
  -- الطباعة: متاحة ما دام قسم طباعة واحد على الأقل ظاهرًا ومتوفرًا
  select (select c2.name from public.categories c2 where c2.kind = 'print' order by c2.sort limit 1)
  where exists (select 1 from public.order_items oi where oi.order_id = p_order_id and oi.kind = 'print')
    and not exists (select 1 from public.categories c3 where c3.kind = 'print' and c3.is_available and c3.is_visible)
  limit 1;
$$;
revoke all on function private.order_blocked_section(uuid) from public, anon, authenticated;

create or replace function public.place_order(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_res jsonb;
  v_order public.orders;
  v_blocked text;
begin
  v_res := private.place_order_base(p_payload);
  if not coalesce((v_res ->> 'duplicate')::boolean, false) then
    -- رفض الطلب كاملًا (تراجع المعاملة) إن احتوى عنصرًا من قسم أوقفه المكتب
    v_blocked := private.order_blocked_section((v_res ->> 'order_id')::uuid);
    if v_blocked is not null then
      raise exception 'SECTION_UNAVAILABLE' using errcode = '22023', detail = v_blocked;
    end if;
    perform private.apply_pro_to_order((v_res ->> 'order_id')::uuid);
    if (select online_payment_active from public.store_settings where id) then
      update public.orders set payment_method = 'online' where id = (v_res ->> 'order_id')::uuid;
    end if;
  end if;
  select * into v_order from public.orders where id = (v_res ->> 'order_id')::uuid;
  return v_res || jsonb_build_object(
    'subtotal_iqd', v_order.subtotal_iqd,
    'pro_applied', v_order.pro_applied,
    'pro_discount_iqd', v_order.pro_discount_iqd,
    'delivery_fee_iqd', v_order.delivery_fee_iqd,
    'delivery_discount_iqd', v_order.delivery_discount_iqd,
    'total_iqd', v_order.total_iqd,
    'payment_method', v_order.payment_method,
    'total_is_final', v_order.total_is_final);
end $$;
