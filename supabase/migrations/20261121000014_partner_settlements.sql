-- =====================================================================
-- الجهات التعليمية المتعاونة: حصة من اشتراكات Pro فقط + تسديد الحصص
-- ---------------------------------------------------------------------
-- * الحصة تُستحق من دفتر partner_commissions فقط (يُكتب عند تفعيل اشتراك Pro
--   أو تجديده، ويُعكس عند الاسترداد). المنتجات والطباعة لا تكتب فيه أبدًا.
-- * partner_payouts: ما سلّمه المكتب للجهة نقدًا. المبلغ المطلوب = المستحق − المسدد.
-- * كل الوصول عبر دوال security definer: الجهة ترى أرقام جهتها فقط.
-- * حذف المنتج: يحذف المنتج نهائيًا مع حفظ اسمه وسعره في الطلبات السابقة
--   (order_items تحتفظ بنسخة الاسم والسعر)، ويُمنع إن كان في طلب قيد التنفيذ.
-- =====================================================================

create table public.partner_payouts (
  id         bigint generated always as identity primary key,
  partner_id uuid not null references public.partners (id) on delete restrict,
  amount_iqd int not null check (amount_iqd > 0 and amount_iqd <= 1000000000),
  paid_on    date not null default ((now() at time zone 'Asia/Baghdad')::date),
  note       text check (note is null or char_length(note) <= 300),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index partner_payouts_partner_idx on public.partner_payouts (partner_id, paid_on desc);
alter table public.partner_payouts enable row level security;
revoke all on public.partner_payouts from anon, authenticated;
grant all on public.partner_payouts to service_role;
create trigger audit_partner_payouts after insert or delete on public.partner_payouts
  for each row execute function private.audit_row();

-- ---------------------------------------------------------------------
-- دفتر الجهة: المشتركون، قيمة اشتراكات Pro، النسبة، المستحق، المسدد، المطلوب
-- ---------------------------------------------------------------------
create or replace function private.partner_ledger(p_partner uuid, p_with_notes boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_pct numeric(5, 2);
  v_earned bigint;
  v_paid bigint;
  v_base bigint;
  v_net int;
  v_pcts int;
  v_one_pct numeric(5, 2);
begin
  select commission_pct into v_pct from public.partners where id = p_partner;
  select coalesce(sum(c.amount_iqd), 0),
         coalesce(sum(case when c.kind = 'earned' then c.base_amount_iqd else -c.base_amount_iqd end), 0),
         count(*) filter (where c.kind = 'earned') - count(*) filter (where c.kind = 'reversal'),
         -- النسب المستخدمة في العمليات القائمة (المستردة لا تُحتسب)
         count(distinct c.pct) filter (where c.kind = 'earned' and not exists (
           select 1 from public.partner_commissions x where x.request_id = c.request_id and x.kind = 'reversal')),
         min(c.pct) filter (where c.kind = 'earned' and not exists (
           select 1 from public.partner_commissions x where x.request_id = c.request_id and x.kind = 'reversal'))
    into v_earned, v_base, v_net, v_pcts, v_one_pct
    from public.partner_commissions c
   where c.partner_id = p_partner;
  select coalesce(sum(amount_iqd), 0) into v_paid from public.partner_payouts where partner_id = p_partner;

  return jsonb_build_object(
    'commission_pct', v_pct,
    -- أشخاص مميزون لهم اشتراك Pro مُفعّل عن طريق الجهة ولم يُسترد
    'subscribers', (select count(distinct r.subscriber_ref) from public.pro_requests r
                     where r.partner_id = p_partner and r.status = 'approved' and r.refunded_at is null),
    'active_now', (select count(*) from public.pro_subscriptions s
                    where s.partner_id = p_partner and s.status = 'active' and s.expires_at > now()),
    'subscriptions_count', v_net,          -- اشتراكات وتجديدات صافية بعد الاستردادات
    'sales_amount_iqd', v_base,            -- قيمة اشتراكات Pro التي تُحسب منها الحصة
    'earned_iqd', v_earned,                -- الحصة المستحقة منذ البداية
    'paid_iqd', v_paid,                    -- ما سُلّم للجهة
    'due_iqd', v_earned - v_paid,          -- المبلغ المطلوب
    -- النسبة نفسها في كل العمليات؟ (لعرض المعادلة: القيمة × النسبة = الحصة)
    'uniform_pct', case when v_pcts = 0 then v_pct when v_pcts = 1 then v_one_pct else null end,
    'months', coalesce((
      select jsonb_agg(jsonb_build_object('month', x.mo, 'subscribers', x.subs, 'subscriptions_count', x.cnt,
                                          'sales_amount_iqd', x.base, 'earned_iqd', x.earned) order by x.mo desc)
        from (
        select to_char(c.created_at at time zone 'Asia/Baghdad', 'YYYY-MM') as mo,
               count(distinct r.subscriber_ref) filter (where c.kind = 'earned') as subs,
               count(*) filter (where c.kind = 'earned') - count(*) filter (where c.kind = 'reversal') as cnt,
               sum(case when c.kind = 'earned' then c.base_amount_iqd else -c.base_amount_iqd end) as base,
               sum(c.amount_iqd) as earned
          from public.partner_commissions c
          join public.pro_requests r on r.id = c.request_id
         where c.partner_id = p_partner
         group by 1
         order by 1 desc
         limit 24) x), '[]'::jsonb),
    'payouts', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'amount_iqd', p.amount_iqd, 'paid_on', p.paid_on,
                                          'note', case when p_with_notes then p.note end,
                                          'created_at', p.created_at)
                       order by p.paid_on desc, p.id desc)
        from (select * from public.partner_payouts where partner_id = p_partner
               order by paid_on desc, id desc limit 100) p), '[]'::jsonb));
end $$;

-- لوحة الجهة: نفس الإرجاع السابق + الدفتر الجديد (بلا ملاحظات الإدارة)
create or replace function public.partner_stats(p_from timestamptz default null, p_to timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_acc public.partner_accounts;
  v_partner public.partners;
  v_from timestamptz := coalesce(p_from, '2000-01-01'::timestamptz);
  v_to timestamptz := coalesce(p_to, now() + interval '1 day');
begin
  if (select auth.uid()) is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  select * into v_acc from public.partner_accounts where user_id = (select auth.uid()) and is_active;
  if not found then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_to <= v_from then
    raise exception 'INVALID_RANGE' using errcode = '22023';
  end if;
  select * into v_partner from public.partners where id = v_acc.partner_id;
  return jsonb_build_object(
    'partner', jsonb_build_object('name', v_partner.name, 'kind', v_partner.kind, 'logo_path', v_partner.logo_path,
                                  'commission_pct', v_partner.commission_pct, 'is_active', v_partner.is_active),
    'account', jsonb_build_object('display_name', v_acc.display_name),
    'from', p_from, 'to', p_to,
    'period', private.partner_totals(v_partner.id, v_from, v_to),
    'all_time', private.partner_totals(v_partner.id, '2000-01-01'::timestamptz, now() + interval '1 day'),
    'ledger', private.partner_ledger(v_partner.id, false));
end $$;

-- نظرة الإدارة على كل الجهات (الجدول الرئيسي)
create or replace function public.admin_partners_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', p.id,
             'accounts', (select count(*) from public.partner_accounts a where a.partner_id = p.id),
             -- حقول قديمة تبقى لتوافق النسخ السابقة من اللوحة
             'unique_subscribers', (select count(distinct r.subscriber_ref) from public.pro_requests r
                                     where r.partner_id = p.id and r.status = 'approved'),
             'sales_count', (select count(*) from public.pro_requests r where r.partner_id = p.id and r.status = 'approved'),
             'commission_iqd', (l ->> 'earned_iqd')::bigint)
           || (l - 'months' - 'payouts'))
      from public.partners p
      cross join lateral private.partner_ledger(p.id, false) l), '[]'::jsonb);
end $$;

-- دفتر جهة واحدة للإدارة (مع ملاحظات التسديد)
create or replace function public.admin_partner_ledger(p_partner_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.partners where id = p_partner_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  return private.partner_ledger(p_partner_id, true);
end $$;

-- تسجيل تسديد للجهة (تسليم نقدي). لا يتجاوز المبلغ المطلوب.
create or replace function public.record_partner_payout(p_partner_id uuid, p_amount_iqd int,
                                                        p_paid_on date default null, p_note text default null)
returns public.partner_payouts language plpgsql security definer set search_path = '' as $$
declare
  v_due bigint;
  v_row public.partner_payouts;
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  perform 1 from public.partners where id = p_partner_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if p_amount_iqd is null or p_amount_iqd <= 0 then
    raise exception 'INVALID_AMOUNT' using errcode = '22023';
  end if;
  if p_paid_on is not null and p_paid_on > (now() at time zone 'Asia/Baghdad')::date then
    raise exception 'INVALID_DATE' using errcode = '22023';
  end if;
  select coalesce((select sum(amount_iqd) from public.partner_commissions where partner_id = p_partner_id), 0)
       - coalesce((select sum(amount_iqd) from public.partner_payouts where partner_id = p_partner_id), 0)
    into v_due;
  if p_amount_iqd > v_due then
    raise exception 'PAYOUT_EXCEEDS_DUE' using errcode = '22023', detail = v_due::text;
  end if;
  insert into public.partner_payouts (partner_id, amount_iqd, paid_on, note, created_by)
  values (p_partner_id, p_amount_iqd, coalesce(p_paid_on, (now() at time zone 'Asia/Baghdad')::date),
          private.clean_text(p_note, 300), (select auth.uid()))
  returning * into v_row;
  return v_row;
end $$;

-- حذف تسديد سُجّل بالخطأ (يبقى أثره في سجل النشاط)
create or replace function public.delete_partner_payout(p_payout_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  delete from public.partner_payouts where id = p_payout_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- حذف منتج نهائيًا
-- ---------------------------------------------------------------------
create or replace function public.delete_product(p_product_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p public.products;
  v_paths text[];
  v_open int;
begin
  if not private.has_perm('catalog') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_p from public.products where id = p_product_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  select count(distinct o.id) into v_open
    from public.order_items oi join public.orders o on o.id = oi.order_id
   where oi.product_id = p_product_id and o.status not in ('completed', 'cancelled');
  if v_open > 0 then
    raise exception 'PRODUCT_IN_OPEN_ORDER' using errcode = '22023', detail = v_open::text;
  end if;
  select array_remove(array_agg(i.path), null) into v_paths from public.product_images i where i.product_id = p_product_id;
  v_paths := coalesce(v_paths, '{}'::text[]);
  if v_p.cover_path is not null then
    v_paths := v_paths || v_p.cover_path;
  end if;
  -- البانرات التي تفتح هذا المنتج لا تعود تفتح شيئًا
  update public.banners set link_type = 'none', link_value = null
   where link_type = 'product' and link_value = p_product_id::text;
  -- الطلبات السابقة تحتفظ بالاسم والسعر (order_items.product_id يصبح فارغًا)
  delete from public.products where id = p_product_id;
  return jsonb_build_object('id', p_product_id, 'name', v_p.name,
    'paths', to_jsonb(array(select distinct x from unnest(v_paths) x where x !~ '^https?://')));
end $$;

-- ---------------------------------------------------------------------
-- الصلاحيات
-- ---------------------------------------------------------------------
revoke all on function private.partner_ledger(uuid, boolean) from public, anon, authenticated;
revoke all on function public.partner_stats(timestamptz, timestamptz) from public, anon;
grant execute on function public.partner_stats(timestamptz, timestamptz) to authenticated;
revoke all on function public.admin_partners_overview() from public, anon;
grant execute on function public.admin_partners_overview() to authenticated;
revoke all on function public.admin_partner_ledger(uuid) from public, anon;
grant execute on function public.admin_partner_ledger(uuid) to authenticated;
revoke all on function public.record_partner_payout(uuid, int, date, text) from public, anon;
grant execute on function public.record_partner_payout(uuid, int, date, text) to authenticated;
revoke all on function public.delete_partner_payout(bigint) from public, anon;
grant execute on function public.delete_partner_payout(bigint) to authenticated;
revoke all on function public.delete_product(uuid) from public, anon;
grant execute on function public.delete_product(uuid) to authenticated;
