-- =====================================================================
-- الدفع الإلكتروني عبر SwiftPay IQ (الطلبات واشتراك Pro)
-- ---------------------------------------------------------------------
-- * مفتاح API وسر التوقيع يُدخلان من لوحة الإدارة ويُحفظان مشفّرين في Vault فقط.
--   لا تعيدهما أي دالة لمستخدم؛ تقرؤهما وظائف الخادم بمفتاح الخدمة فقط.
-- * تأكيد الدفع لا يأتي من التطبيق أبدًا: فقط من إشعار SwiftPay موقّع (HMAC-SHA256)
--   تتحقق منه وظيفة swiftpay-webhook، ثم تطبقه swiftpay_apply_event هنا مرة واحدة.
-- * حين تُفعَّل البوابة يصبح الدفع إلكترونيًا فقط: الطلب الجديد payment_method = online
--   ولا يبدأ تجهيزه قبل الدفع. قبل التفعيل يبقى النظام كما هو (نقدًا).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) الإعدادات (الأسرار نفسها في Vault؛ هنا تلميح آخر 4 أحرف فقط)
-- ---------------------------------------------------------------------
alter table public.store_settings add column online_payment_active boolean not null default false;

create table public.payment_gateway (
  id                  boolean primary key default true check (id),
  provider            text not null default 'swiftpay' check (provider = 'swiftpay'),
  enabled             boolean not null default false,
  api_base_url        text check (api_base_url is null
                                  or api_base_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]{2,5})?(/[A-Za-z0-9._~%/-]*)?$'),
  api_key_hint        text,
  api_key_mode        text check (api_key_mode in ('test', 'live')),
  webhook_secret_hint text,
  last_test_at        timestamptz,
  last_test_ok        boolean,
  last_test_message   text,
  updated_by          uuid references auth.users (id) on delete set null,
  updated_at          timestamptz not null default now()
);
insert into public.payment_gateway (id) values (true) on conflict do nothing;
alter table public.payment_gateway enable row level security;
revoke all on public.payment_gateway from anon, authenticated;
grant all on public.payment_gateway to service_role;

-- Vault: كتابة واستبدال بالاسم، وقراءة للدوال الداخلية فقط
create or replace function private.vault_put(p_name text, p_value text, p_desc text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = p_name;
  if v_id is null then
    perform vault.create_secret(p_value, p_name, p_desc);
  else
    perform vault.update_secret(v_id, p_value, p_name, p_desc);
  end if;
end $$;

create or replace function private.vault_get(p_name text)
returns text language sql stable security definer set search_path = '' as $$
  select nullif(decrypted_secret, '') from vault.decrypted_secrets where name = p_name;
$$;
revoke all on function private.vault_put(text, text, text) from public, anon, authenticated;
revoke all on function private.vault_get(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2) محاولات الدفع الإلكتروني وسجل إشعارات البوابة
-- ---------------------------------------------------------------------
create table public.online_payments (
  id                 uuid primary key default gen_random_uuid(),
  kind               text not null check (kind in ('order', 'pro')),
  order_id           uuid references public.orders (id) on delete cascade,
  pro_request_id     uuid references public.pro_requests (id) on delete cascade,
  user_id            uuid references public.profiles (id) on delete set null,
  provider           text not null default 'swiftpay',
  amount_iqd         int not null check (amount_iqd > 0),
  -- creating: قبل إنشاء الفاتورة | pending: رابط الدفع جاهز | succeeded | refunded | expired | error
  status             text not null default 'creating'
                       check (status in ('creating', 'pending', 'succeeded', 'refunded', 'expired', 'error')),
  invoice_id         text unique,
  pay_url            text,
  is_live            boolean,
  gateway_payment_id text,
  gateway_txn_id     text,
  gateway_provider   text,
  paid_amount_iqd    int,
  last_event         text,
  error_message      text,
  paid_at            timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check ((kind = 'order') = (order_id is not null)),
  check ((kind = 'pro') = (pro_request_id is not null))
);
create unique index online_payments_open_order on public.online_payments (order_id) where status in ('creating', 'pending');
create unique index online_payments_open_pro on public.online_payments (pro_request_id) where status in ('creating', 'pending');
create index online_payments_user_idx on public.online_payments (user_id, created_at desc);
create trigger online_payments_touch before update on public.online_payments
  for each row execute function private.touch_updated_at();

alter table public.online_payments enable row level security;
revoke all on public.online_payments from anon, authenticated;
grant select on public.online_payments to authenticated;
grant all on public.online_payments to service_role;
create policy online_payments_read on public.online_payments for select to authenticated
  using (user_id = (select auth.uid())
         or (kind = 'order' and (private.has_perm('orders') or private.has_perm('messages')))
         or (kind = 'pro' and private.has_perm('subscriptions')));

create table public.payment_webhook_events (
  id          bigint generated always as identity primary key,
  event_key   text not null unique,
  event       text not null,
  is_live     boolean,
  payment_id  uuid references public.online_payments (id) on delete set null,
  result      text not null default 'received',
  payload     jsonb not null,
  received_at timestamptz not null default now()
);
create index payment_webhook_events_recent on public.payment_webhook_events (received_at desc);
alter table public.payment_webhook_events enable row level security;
revoke all on public.payment_webhook_events from anon, authenticated;
grant all on public.payment_webhook_events to service_role;

-- طرق الدفع الجديدة
alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders add constraint orders_payment_method_check check (payment_method in ('cod', 'online'));
alter table public.pro_payments drop constraint if exists pro_payments_method_check;
alter table public.pro_payments add constraint pro_payments_method_check check (method in ('cash_in_store', 'swiftpay'));

-- ---------------------------------------------------------------------
-- 3) لوحة الإدارة: قراءة الحالة (بلا أسرار)، حفظ/حذف الأسرار، التفعيل
-- ---------------------------------------------------------------------
create or replace function public.admin_payment_gateway()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  g public.payment_gateway;
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into g from public.payment_gateway where id;
  return jsonb_build_object(
    'enabled', g.enabled,
    'active', (select online_payment_active from public.store_settings where id),
    'api_base_url', g.api_base_url,
    'has_api_key', private.vault_get('swiftpay_api_key') is not null,
    'api_key_hint', g.api_key_hint,
    'api_key_mode', g.api_key_mode,
    'has_webhook_secret', private.vault_get('swiftpay_webhook_secret') is not null,
    'webhook_secret_hint', g.webhook_secret_hint,
    'last_test_at', g.last_test_at, 'last_test_ok', g.last_test_ok, 'last_test_message', g.last_test_message,
    'updated_at', g.updated_at,
    'recent_events', coalesce((
      select jsonb_agg(jsonb_build_object('received_at', e.received_at, 'event', e.event, 'is_live', e.is_live,
                                          'result', e.result, 'amount', e.payload #>> '{data,amount}')
                       order by e.received_at desc)
        from (select * from public.payment_webhook_events order by received_at desc limit 20) e), '[]'::jsonb),
    'stats', jsonb_build_object(
      'succeeded', (select count(*) from public.online_payments where status = 'succeeded'),
      'pending', (select count(*) from public.online_payments where status = 'pending'),
      'succeeded_iqd', coalesce((select sum(paid_amount_iqd) from public.online_payments where status = 'succeeded'), 0)));
end $$;

-- يحفظ المفتاح أو سر التوقيع في Vault. لا يُعاد أبدًا؛ يُحفظ منه تلميح فقط.
create or replace function public.admin_set_payment_secret(p_kind text, p_value text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v text := btrim(coalesce(p_value, ''));
  v_hint text;
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_kind = 'api_key' then
    if v !~ '^spi_(live|test)_[A-Za-z0-9_-]{8,255}$' then
      raise exception 'INVALID_SECRET_FORMAT' using errcode = '22023', detail = 'api_key';
    end if;
    v_hint := substring(v from '^spi_(?:live|test)_') || '…' || right(v, 4);
    perform private.vault_put('swiftpay_api_key', v, 'Retaj: SwiftPay merchant secret key');
    update public.payment_gateway
       set api_key_hint = v_hint,
           api_key_mode = case when v like 'spi_live_%' then 'live' else 'test' end,
           last_test_at = null, last_test_ok = null, last_test_message = null,
           updated_by = (select auth.uid()), updated_at = now()
     where id;
  elsif p_kind = 'webhook_secret' then
    if v !~ '^whsec_[A-Za-z0-9_-]{8,255}$' then
      raise exception 'INVALID_SECRET_FORMAT' using errcode = '22023', detail = 'webhook_secret';
    end if;
    v_hint := 'whsec_…' || right(v, 4);
    perform private.vault_put('swiftpay_webhook_secret', v, 'Retaj: SwiftPay webhook signing secret');
    update public.payment_gateway set webhook_secret_hint = v_hint, updated_by = (select auth.uid()), updated_at = now()
     where id;
  else
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  perform private.log('payment_secret_set', 'payment_gateway', p_kind, jsonb_build_object('hint', v_hint));
  return public.admin_payment_gateway();
end $$;

create or replace function public.admin_clear_payment_secret(p_kind text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_kind not in ('api_key', 'webhook_secret') then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  perform private.vault_put(case p_kind when 'api_key' then 'swiftpay_api_key' else 'swiftpay_webhook_secret' end, '',
                            'Retaj: cleared');
  -- بلا مفتاح أو سر لا تعمل البوابة: تُوقف ويعود الدفع النقدي
  update public.payment_gateway
     set enabled = false,
         api_key_hint = case when p_kind = 'api_key' then null else api_key_hint end,
         api_key_mode = case when p_kind = 'api_key' then null else api_key_mode end,
         webhook_secret_hint = case when p_kind = 'webhook_secret' then null else webhook_secret_hint end,
         updated_by = (select auth.uid()), updated_at = now()
   where id;
  update public.store_settings set online_payment_active = false where id;
  perform private.log('payment_secret_clear', 'payment_gateway', p_kind, '{}'::jsonb);
  return public.admin_payment_gateway();
end $$;

create or replace function public.admin_update_payment_gateway(p_enabled boolean, p_api_base_url text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_url text := nullif(regexp_replace(btrim(coalesce(p_api_base_url, '')), '/+$', ''), '');
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_url is not null and v_url !~ '^https://[A-Za-z0-9.-]+(:[0-9]{2,5})?(/[A-Za-z0-9._~%/-]*)?$' then
    raise exception 'INVALID_URL' using errcode = '22023';
  end if;
  if coalesce(p_enabled, false) and (v_url is null or private.vault_get('swiftpay_api_key') is null
                                     or private.vault_get('swiftpay_webhook_secret') is null) then
    raise exception 'GATEWAY_NOT_CONFIGURED' using errcode = '22023';
  end if;
  update public.payment_gateway
     set enabled = coalesce(p_enabled, false), api_base_url = v_url,
         last_test_at = case when api_base_url is distinct from v_url then null else last_test_at end,
         last_test_ok = case when api_base_url is distinct from v_url then null else last_test_ok end,
         updated_by = (select auth.uid()), updated_at = now()
   where id;
  update public.store_settings set online_payment_active = coalesce(p_enabled, false) where id;
  perform private.log('payment_gateway_update', 'payment_gateway', 'swiftpay',
    jsonb_build_object('enabled', coalesce(p_enabled, false), 'api_base_url', v_url));
  return public.admin_payment_gateway();
end $$;

-- ---------------------------------------------------------------------
-- 4) لوظائف الخادم فقط (مفتاح الخدمة)
-- ---------------------------------------------------------------------
create or replace function public.swiftpay_config()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'enabled', g.enabled, 'api_base_url', g.api_base_url, 'api_key_mode', g.api_key_mode,
    'api_key', private.vault_get('swiftpay_api_key'),
    'webhook_secret', private.vault_get('swiftpay_webhook_secret'))
    from public.payment_gateway g where g.id;
$$;

-- يبدأ محاولة دفع: يتحقق من صاحب الطلب والمبلغ من قاعدة البيانات (لا يثق بالتطبيق)
create or replace function public.swiftpay_begin(p_user uuid, p_kind text, p_ref uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  g public.payment_gateway;
  o public.orders;
  r public.pro_requests;
  pr public.profiles;
  v_amount int;
  v_title text;
  v_name text;
  v_phone text;
  v_open public.online_payments;
  v_cancel text;
  v_new public.online_payments;
begin
  select * into g from public.payment_gateway where id;
  if not g.enabled or g.api_base_url is null or private.vault_get('swiftpay_api_key') is null then
    raise exception 'ONLINE_PAYMENT_UNAVAILABLE' using errcode = '22023';
  end if;
  select * into pr from public.profiles where id = p_user;
  if not found then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  if p_kind = 'order' then
    select * into o from public.orders where id = p_ref and user_id = p_user for update;
    if not found then
      raise exception 'ORDER_NOT_FOUND' using errcode = '22023';
    end if;
    if o.status = 'cancelled' then
      raise exception 'PAYMENT_NOT_ALLOWED' using errcode = '22023';
    end if;
    if o.payment_status <> 'unpaid' then
      raise exception 'ALREADY_PAID' using errcode = '22023';
    end if;
    if not o.total_is_final then
      raise exception 'QUOTE_REQUIRED' using errcode = '22023';
    end if;
    v_amount := o.total_iqd;
    v_title := 'طلب ' || o.order_number || ' — مكتب ريتاج';
    v_name := coalesce(nullif(btrim(pr.full_name), ''), o.recipient_name);
    v_phone := coalesce(pr.phone, o.recipient_phone);
    select * into v_open from public.online_payments where order_id = o.id and status in ('creating', 'pending') for update;
  elsif p_kind = 'pro' then
    select * into r from public.pro_requests where id = p_ref and user_id = p_user for update;
    if not found then
      raise exception 'PRO_REQUEST_NOT_FOUND' using errcode = '22023';
    end if;
    if r.status <> 'pending_payment' then
      raise exception 'PRO_REQUEST_NOT_PENDING' using errcode = '22023';
    end if;
    v_amount := r.price_iqd;
    v_title := 'اشتراك ريتاج Pro — ' || r.ref_number;
    v_name := nullif(btrim(pr.full_name), '');
    v_phone := pr.phone;
    select * into v_open from public.online_payments where pro_request_id = r.id and status in ('creating', 'pending') for update;
  else
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;

  if v_amount is null or v_amount <= 0 then
    raise exception 'PAYMENT_NOT_ALLOWED' using errcode = '22023';
  end if;
  -- SwiftPay يقبل أرقامًا عراقية فقط بصيغة +964
  if v_phone is null or v_phone !~ '^\+9647[0-9]{9}$' then
    raise exception 'CONTACT_PHONE_REQUIRED' using errcode = '22023';
  end if;

  if v_open.id is not null then
    -- نفس الرابط ما دام المبلغ نفسه وعمره أقل من يوم
    if v_open.status = 'pending' and v_open.amount_iqd = v_amount and v_open.pay_url is not null
       and v_open.created_at > now() - interval '1 day' then
      return jsonb_build_object('reuse', true, 'payment_id', v_open.id, 'pay_url', v_open.pay_url, 'amount_iqd', v_amount);
    end if;
    if v_open.status = 'creating' and v_open.created_at > now() - interval '2 minutes' then
      raise exception 'PAYMENT_IN_PROGRESS' using errcode = '22023';
    end if;
    update public.online_payments set status = 'expired' where id = v_open.id;
    v_cancel := v_open.invoice_id;
  end if;

  insert into public.online_payments (kind, order_id, pro_request_id, user_id, amount_iqd)
  values (p_kind, case when p_kind = 'order' then p_ref end, case when p_kind = 'pro' then p_ref end, p_user, v_amount)
  returning * into v_new;
  return jsonb_build_object('reuse', false, 'payment_id', v_new.id, 'amount_iqd', v_amount, 'title', v_title,
    'customer_name', coalesce(v_name, 'زبون ريتاج'), 'customer_phone', v_phone, 'cancel_invoice_id', v_cancel);
end $$;

create or replace function public.swiftpay_attach(p_payment_id uuid, p_invoice_id text, p_pay_url text, p_is_live boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_invoice_id is null or p_pay_url is null or p_pay_url !~ '^https://' then
    raise exception 'GATEWAY_ERROR' using errcode = '22023';
  end if;
  update public.online_payments
     set status = 'pending', invoice_id = p_invoice_id, pay_url = p_pay_url, is_live = p_is_live
   where id = p_payment_id and status = 'creating';
  if not found then
    raise exception 'GATEWAY_ERROR' using errcode = '22023';
  end if;
end $$;

create or replace function public.swiftpay_fail(p_payment_id uuid, p_message text)
returns void language sql security definer set search_path = '' as $$
  update public.online_payments set status = 'error', error_message = left(p_message, 300)
   where id = p_payment_id and status = 'creating';
$$;

create or replace function public.swiftpay_record_test(p_ok boolean, p_message text)
returns void language sql security definer set search_path = '' as $$
  update public.payment_gateway set last_test_at = now(), last_test_ok = p_ok, last_test_message = left(p_message, 300)
   where id;
$$;

-- يطبق إشعارًا موقّعًا (تحقق التوقيع في الوظيفة). مرة واحدة لكل event_key.
create or replace function public.swiftpay_apply_event(p_event_key text, p_event text, p_data jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_evt bigint;
  p public.online_payments;
  o public.orders;
  r public.pro_requests;
  v_amount int;
  v_live boolean := case when p_data ? 'isLive' then (p_data ->> 'isLive')::boolean end;
  v_result text;
begin
  insert into public.payment_webhook_events (event_key, event, is_live, payload)
  values (left(p_event_key, 300), left(p_event, 60), v_live, jsonb_build_object('event', p_event, 'data', p_data))
  on conflict (event_key) do nothing
  returning id into v_evt;
  if v_evt is null then
    return 'duplicate';
  end if;

  select * into p from public.online_payments
   where invoice_id = coalesce(p_data ->> 'invoiceId', p_data #>> '{invoice,id}', p_data ->> 'id')
   for update;
  if not found then
    update public.payment_webhook_events set result = 'unmatched' where id = v_evt;
    return 'unmatched';
  end if;
  update public.payment_webhook_events set payment_id = p.id where id = v_evt;
  if p.is_live is not null and v_live is not null and p.is_live <> v_live then
    update public.payment_webhook_events set result = 'mode_mismatch' where id = v_evt;
    return 'mode_mismatch';
  end if;

  begin
    v_amount := floor(coalesce(p_data ->> 'amount', p_data ->> 'amountPaid', p_data #>> '{invoice,amountPaid}')::numeric)::int;
  exception when others then
    v_amount := null;
  end;

  if p_event in ('payment.succeeded', 'invoice.paid') then
    if p.status = 'succeeded' then
      v_result := 'already_paid';
    elsif p.status not in ('pending', 'expired') then
      v_result := 'ignored_status_' || p.status;
    elsif v_amount is null then
      v_result := 'no_amount';
    elsif v_amount < p.amount_iqd then
      update public.online_payments set last_event = p_event, error_message = 'مبلغ أقل من المطلوب: ' || v_amount
       where id = p.id;
      v_result := 'underpaid';
    else
      update public.online_payments
         set status = 'succeeded', paid_amount_iqd = v_amount, paid_at = now(), last_event = p_event,
             gateway_payment_id = coalesce(p_data ->> 'paymentId', gateway_payment_id),
             gateway_txn_id = coalesce(p_data ->> 'gatewayTxnId', gateway_txn_id),
             gateway_provider = coalesce(p_data ->> 'provider', gateway_provider)
       where id = p.id returning * into p;
      if p.kind = 'order' then
        select * into o from public.orders where id = p.order_id for update;
        if o.payment_status = 'unpaid' then
          insert into public.payments (order_id, method, amount_iqd, status, provider, provider_ref, note)
          values (o.id, 'online', v_amount, 'paid', 'swiftpay', p.gateway_txn_id,
                  'SwiftPay ' || coalesce(p.gateway_provider, ''));
          update public.orders set payment_status = 'paid', payment_method = 'online' where id = o.id;
          perform private.notify(o.user_id, 'order_status', 'تم استلام الدفع',
            'وصلنا مبلغ طلبك ' || o.order_number || ' إلكترونيًا. سنبدأ التجهيز.',
            jsonb_build_object('order_id', o.id), 'pay:' || p.id);
          perform private.log('online_payment', 'orders', o.id::text,
            jsonb_build_object('amount_iqd', v_amount, 'txn', p.gateway_txn_id));
          v_result := 'order_paid';
        else
          v_result := 'order_already_' || o.payment_status;  -- دُفع بطريقة أخرى: يحتاج مراجعة واسترداد يدوي
        end if;
      else
        select * into r from public.pro_requests where id = p.pro_request_id for update;
        if r.status = 'pending_payment' then
          perform private.approve_pro_core(r.id, 'SwiftPay ' || coalesce(p.gateway_txn_id, ''), 'swiftpay', null);
          v_result := 'pro_approved';
        else
          v_result := 'pro_request_' || r.status;  -- أُلغي/رُفض قبل وصول الدفع: يحتاج مراجعة واسترداد
        end if;
      end if;
    end if;
  elsif p_event = 'payment.failed' then
    update public.online_payments set last_event = p_event, error_message = 'فشلت محاولة دفع (يمكن المحاولة مجددًا)'
     where id = p.id and status = 'pending';
    v_result := 'failed_attempt';
  elsif p_event = 'payment.refunded' then
    if p.status <> 'succeeded' then
      v_result := 'refund_ignored_' || p.status;
    else
      update public.online_payments set status = 'refunded', last_event = p_event where id = p.id;
      if p.kind = 'order' then
        select * into o from public.orders where id = p.order_id for update;
        if o.payment_status = 'paid' then
          insert into public.payments (order_id, method, amount_iqd, status, provider, provider_ref, note)
          values (o.id, 'online', coalesce(v_amount, p.paid_amount_iqd), 'refunded', 'swiftpay', p.gateway_txn_id,
                  'استرداد عبر SwiftPay');
          update public.orders set payment_status = 'refunded' where id = o.id;
          perform private.notify(o.user_id, 'order_status', 'استرداد مبلغ طلبك',
            'أُعيد مبلغ طلبك ' || o.order_number || ' عبر بوابة الدفع.', jsonb_build_object('order_id', o.id),
            'refund:' || p.id);
        end if;
        v_result := 'order_refunded';
      else
        select * into r from public.pro_requests where id = p.pro_request_id for update;
        if r.status = 'approved' and r.refunded_at is null then
          perform private.refund_pro_core(r.id, 'استرداد عبر SwiftPay', null);
        end if;
        v_result := 'pro_refunded';
      end if;
    end if;
  else
    v_result := 'ignored';
  end if;

  update public.payment_webhook_events set result = v_result where id = v_evt;
  return v_result;
end $$;

-- ---------------------------------------------------------------------
-- 5) اشتراك Pro: موافقة واسترداد مشتركان بين النقد والبوابة
-- ---------------------------------------------------------------------
create or replace function private.approve_pro_core(p_request_id uuid, p_note text, p_method text, p_actor uuid)
returns public.pro_requests language plpgsql security definer set search_path = '' as $$
declare
  v_req public.pro_requests;
  v_sub public.pro_subscriptions;
  v_start timestamptz;
  v_end timestamptz;
  v_active boolean;
begin
  select * into v_req from public.pro_requests where id = p_request_id for update;
  if not found then
    raise exception 'PRO_REQUEST_NOT_FOUND' using errcode = '22023';
  end if;
  if v_req.status <> 'pending_payment' then
    raise exception 'PRO_REQUEST_NOT_PENDING' using errcode = '22023';
  end if;
  if v_req.user_id is null then
    raise exception 'CUSTOMER_NOT_FOUND' using errcode = '22023';
  end if;

  select * into v_sub from public.pro_subscriptions where user_id = v_req.user_id for update;
  v_active := found and v_sub.status = 'active' and v_sub.expires_at > now();
  if v_active then
    -- تجديد اشتراك فعال: المدة تُضاف إلى تاريخ الانتهاء
    v_start := v_sub.expires_at;
  else
    -- اشتراك جديد أو منتهٍ أو ملغي: يبدأ من وقت التفعيل
    v_start := now();
  end if;
  v_end := v_start + make_interval(days => v_req.duration_days);

  insert into public.pro_subscriptions as s (user_id, partner_id, plan_version_id, status,
    first_activated_at, current_period_start, expires_at)
  values (v_req.user_id, v_req.partner_id, v_req.plan_version_id, 'active', now(), now(), v_end)
  on conflict (user_id) do update
    set partner_id = excluded.partner_id,
        plan_version_id = excluded.plan_version_id,
        status = 'active',
        current_period_start = case when v_active then s.current_period_start else now() end,
        expires_at = excluded.expires_at,
        cancelled_at = null,
        cancel_reason = null;

  update public.pro_requests
     set status = 'approved', paid_amount_iqd = price_iqd, payment_note = private.clean_text(p_note, 500),
         decided_by = p_actor, decided_at = now(), period_start = v_start, period_end = v_end
   where id = v_req.id
   returning * into v_req;

  insert into public.pro_payments (request_id, kind, amount_iqd, method, recorded_by, note)
  values (v_req.id, 'payment', v_req.paid_amount_iqd, p_method, p_actor, v_req.payment_note);
  insert into public.partner_commissions (request_id, partner_id, kind, base_amount_iqd, pct, amount_iqd, created_by)
  values (v_req.id, v_req.partner_id, 'earned', v_req.paid_amount_iqd, v_req.commission_pct, v_req.commission_iqd,
          p_actor);

  perform private.notify(v_req.user_id, 'system',
    case when v_req.kind = 'renewal' then 'تجدد اشتراكك في Pro' else 'تفعّل اشتراكك في Pro' end,
    'اشتراكك فعال حتى ' || to_char(v_end at time zone 'Asia/Baghdad', 'YYYY-MM-DD') || '. سعر Pro يُطبق على طلباتك الجديدة.',
    jsonb_build_object('screen', 'pro', 'request_id', v_req.id), 'pro:approved:' || v_req.id);
  perform private.log('pro_approve', 'pro_requests', v_req.id::text,
    jsonb_build_object('ref_number', v_req.ref_number, 'method', p_method, 'paid_amount_iqd', v_req.paid_amount_iqd,
      'commission_iqd', v_req.commission_iqd, 'period_start', v_start, 'period_end', v_end));
  return v_req;
end $$;

create or replace function public.approve_pro_request(p_request_id uuid, p_note text default null)
returns public.pro_requests language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('subscriptions');
  return private.approve_pro_core(p_request_id, p_note, 'cash_in_store', (select auth.uid()));
end $$;

create or replace function private.refund_pro_core(p_request_id uuid, p_reason text, p_actor uuid)
returns public.pro_requests language plpgsql security definer set search_path = '' as $$
declare
  v_req public.pro_requests;
  v_sub public.pro_subscriptions;
  v_reason text := private.clean_text(p_reason, 300);
  v_earned public.partner_commissions;
  v_remaining interval;
begin
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  select * into v_req from public.pro_requests where id = p_request_id for update;
  if not found or v_req.status <> 'approved' or v_req.refunded_at is not null then
    raise exception 'PRO_REFUND_NOT_ALLOWED' using errcode = '22023';
  end if;

  update public.pro_requests
     set refunded_at = now(), refunded_by = p_actor, refund_amount_iqd = paid_amount_iqd,
         refund_reason = v_reason
   where id = v_req.id
   returning * into v_req;
  insert into public.pro_payments (request_id, kind, amount_iqd, recorded_by, note)
  values (v_req.id, 'refund', v_req.refund_amount_iqd, p_actor, v_reason);
  select * into v_earned from public.partner_commissions where request_id = v_req.id and kind = 'earned';
  if found then
    insert into public.partner_commissions (request_id, partner_id, kind, base_amount_iqd, pct, amount_iqd, created_by)
    values (v_req.id, v_earned.partner_id, 'reversal', v_earned.base_amount_iqd, v_earned.pct, -v_earned.amount_iqd,
            p_actor);
  end if;

  -- الجزء غير المستخدم من فترة هذه العملية يُحذف من الاشتراك (الفترات اللاحقة تتقدم معه)
  if v_req.user_id is not null then
    select * into v_sub from public.pro_subscriptions where user_id = v_req.user_id for update;
    if found then
      v_remaining := greatest(interval '0', v_req.period_end - greatest(v_req.period_start, now()));
      update public.pro_subscriptions
         set expires_at = expires_at - v_remaining,
             status = case when expires_at - v_remaining <= now() then 'cancelled'::public.pro_sub_status else status end,
             cancelled_at = case when expires_at - v_remaining <= now() then now() else cancelled_at end,
             cancel_reason = case when expires_at - v_remaining <= now() then 'استرداد: ' || v_reason else cancel_reason end
       where user_id = v_req.user_id;
    end if;
    perform private.notify(v_req.user_id, 'system', 'استرداد مبلغ اشتراك Pro',
      'تم تسجيل استرداد طلب ' || v_req.ref_number || '.', jsonb_build_object('screen', 'pro', 'request_id', v_req.id),
      'pro:refund:' || v_req.id);
  end if;
  perform private.log('pro_refund', 'pro_requests', v_req.id::text,
    jsonb_build_object('ref_number', v_req.ref_number, 'refund_amount_iqd', v_req.refund_amount_iqd,
      'commission_reversal_iqd', -coalesce(v_earned.amount_iqd, 0), 'reason', v_reason));
  return v_req;
end $$;

create or replace function public.refund_pro_request(p_request_id uuid, p_reason text)
returns public.pro_requests language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return private.refund_pro_core(p_request_id, p_reason, (select auth.uid()));
end $$;

-- ---------------------------------------------------------------------
-- 6) الطلبات: الدفع الإلكتروني فقط عند التفعيل
-- ---------------------------------------------------------------------
create or replace function private.place_order_base(p_payload jsonb)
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
  -- الدفع: إلكتروني فقط عند تفعيل البوابة، وإلا نقدًا عند الاستلام إن كان مفعّلًا
  if coalesce(p_payload ->> 'payment_method', 'cod') not in ('cod', 'online')
     or (not v_settings.online_payment_active
         and (coalesce(p_payload ->> 'payment_method', 'cod') <> 'cod' or not v_settings.cod_enabled)) then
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

-- الطلب الجديد يُعلَّم «إلكتروني» حين تكون البوابة مفعّلة
create or replace function public.place_order(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_res jsonb;
  v_order public.orders;
begin
  v_res := private.place_order_base(p_payload);
  if not coalesce((v_res ->> 'duplicate')::boolean, false) then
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
  -- الدفع الإلكتروني: لا يبدأ التجهيز قبل استلام المبلغ
  if p_to in ('in_progress', 'ready_for_pickup', 'out_for_delivery', 'completed')
     and v_order.payment_method = 'online' and v_order.payment_status <> 'paid' then
    raise exception 'PAYMENT_REQUIRED' using errcode = '22023';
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
  if not (v_order.status = any (v_allowed)) or v_order.payment_status = 'paid' then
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
-- 7) الصلاحيات
-- ---------------------------------------------------------------------
revoke all on function private.approve_pro_core(uuid, text, text, uuid) from public, anon, authenticated;
revoke all on function private.refund_pro_core(uuid, text, uuid) from public, anon, authenticated;
revoke all on function private.place_order_base(jsonb) from public, anon, authenticated;

revoke all on function public.admin_payment_gateway() from public, anon;
grant execute on function public.admin_payment_gateway() to authenticated;
revoke all on function public.admin_set_payment_secret(text, text) from public, anon;
grant execute on function public.admin_set_payment_secret(text, text) to authenticated;
revoke all on function public.admin_clear_payment_secret(text) from public, anon;
grant execute on function public.admin_clear_payment_secret(text) to authenticated;
revoke all on function public.admin_update_payment_gateway(boolean, text) from public, anon;
grant execute on function public.admin_update_payment_gateway(boolean, text) to authenticated;

revoke all on function public.swiftpay_config() from public, anon, authenticated;
grant execute on function public.swiftpay_config() to service_role;
revoke all on function public.swiftpay_begin(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.swiftpay_begin(uuid, text, uuid) to service_role;
revoke all on function public.swiftpay_attach(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.swiftpay_attach(uuid, text, text, boolean) to service_role;
revoke all on function public.swiftpay_fail(uuid, text) from public, anon, authenticated;
grant execute on function public.swiftpay_fail(uuid, text) to service_role;
revoke all on function public.swiftpay_record_test(boolean, text) from public, anon, authenticated;
grant execute on function public.swiftpay_record_test(boolean, text) to service_role;
revoke all on function public.swiftpay_apply_event(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.swiftpay_apply_event(text, text, jsonb) to service_role;

revoke all on function public.approve_pro_request(uuid, text) from public, anon;
grant execute on function public.approve_pro_request(uuid, text) to authenticated;
revoke all on function public.refund_pro_request(uuid, text) from public, anon;
grant execute on function public.refund_pro_request(uuid, text) to authenticated;
revoke all on function public.place_order(jsonb) from public, anon;
grant execute on function public.place_order(jsonb) to authenticated;
