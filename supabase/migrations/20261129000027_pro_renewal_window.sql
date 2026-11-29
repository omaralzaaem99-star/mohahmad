-- تجديد Pro يُفتح بالشهر الأخير من الاشتراك فقط
-- قبل ذلك لا يظهر زر التجديد في التطبيق، والخادم يرفض الطلب (PRO_RENEWAL_TOO_EARLY).
-- الاشتراك المنتهي أو الملغى يُجدَّد في أي وقت كما كان.

-- بداية نافذة التجديد: قبل شهر تقويمي من الانتهاء بتوقيت بغداد
create or replace function private.pro_renewal_opens_at(p_expires timestamptz)
returns timestamptz language sql immutable set search_path = '' as $$
  select ((p_expires at time zone 'Asia/Baghdad') - interval '1 month') at time zone 'Asia/Baghdad';
$$;
revoke all on function private.pro_renewal_opens_at(timestamptz) from public, anon, authenticated;

create or replace function public.my_pro()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_sub record;
  v_state text := 'none';
  v_sub_json jsonb;
  v_pending jsonb;
  v_history jsonb;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  select s.*, p.name as partner_name, v.terms, v.price_iqd, v.duration_days, v.version as plan_version
    into v_sub
    from public.pro_subscriptions s
    join public.partners p on p.id = s.partner_id
    join public.pro_plan_versions v on v.id = s.plan_version_id
   where s.user_id = v_uid;
  if found then
    v_state := case when v_sub.status = 'cancelled' then 'cancelled'
                    when v_sub.expires_at > now() then 'active'
                    else 'expired' end;
    v_sub_json := jsonb_build_object(
      'state', v_state,
      'partner_id', v_sub.partner_id,
      'partner_name', v_sub.partner_name,
      'first_activated_at', v_sub.first_activated_at,
      'current_period_start', v_sub.current_period_start,
      'expires_at', v_sub.expires_at,
      'cancelled_at', v_sub.cancelled_at,
      'cancel_reason', v_sub.cancel_reason,
      'plan_version', v_sub.plan_version,
      'price_iqd', v_sub.price_iqd,
      'duration_days', v_sub.duration_days,
      'terms', v_sub.terms,
      'free_delivery_zone_names', private.pro_zone_names(v_sub.terms),
      'renewal_opens_at', private.pro_renewal_opens_at(v_sub.expires_at),
      'renewal_open', v_state <> 'active' or now() >= private.pro_renewal_opens_at(v_sub.expires_at));
  end if;

  select jsonb_build_object('id', r.id, 'ref_number', r.ref_number, 'kind', r.kind, 'price_iqd', r.price_iqd,
           'duration_days', r.duration_days, 'partner_id', r.partner_id, 'partner_name', p.name, 'created_at', r.created_at)
    into v_pending
    from public.pro_requests r join public.partners p on p.id = r.partner_id
   where r.user_id = v_uid and r.status = 'pending_payment';

  select coalesce(jsonb_agg(h order by (h ->> 'created_at') desc), '[]'::jsonb) into v_history from (
    select jsonb_build_object('id', r.id, 'ref_number', r.ref_number, 'kind', r.kind, 'status', r.status,
             'price_iqd', r.price_iqd, 'partner_name', p.name, 'created_at', r.created_at,
             'decided_at', r.decided_at, 'reject_reason', r.reject_reason,
             'period_start', r.period_start, 'period_end', r.period_end, 'refunded_at', r.refunded_at) as h
      from public.pro_requests r join public.partners p on p.id = r.partner_id
     where r.user_id = v_uid
     order by r.created_at desc limit 10) x;

  return jsonb_build_object('state', v_state, 'subscription', v_sub_json, 'pending', v_pending, 'history', v_history);
end $$;

create or replace function public.request_pro(p_partner_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.profiles;
  v_settings public.pro_settings;
  v_partner public.partners;
  v_version public.pro_plan_versions;
  v_kind text;
  v_req public.pro_requests;
  v_active_until timestamptz;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  select * into v_profile from public.profiles where id = v_uid;
  if not found or not v_profile.is_complete then
    raise exception 'PROFILE_INCOMPLETE' using errcode = '22023';
  end if;
  select * into v_settings from public.pro_settings where id;
  if not found or not v_settings.accepting_requests then
    raise exception 'PRO_NOT_ACCEPTING' using errcode = '22023';
  end if;
  select * into v_partner from public.partners where id = p_partner_id and is_active;
  if not found then
    raise exception 'PARTNER_UNAVAILABLE' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('retaj:pro_request:' || v_uid::text));
  if exists (select 1 from public.pro_requests where user_id = v_uid and status = 'pending_payment') then
    raise exception 'PRO_REQUEST_PENDING' using errcode = '22023';
  end if;
  -- اشتراك فعّال: التجديد يُفتح بالشهر الأخير فقط
  v_active_until := (private.active_pro(v_uid)).expires_at;
  if v_active_until is not null and now() < private.pro_renewal_opens_at(v_active_until) then
    raise exception 'PRO_RENEWAL_TOO_EARLY' using errcode = '22023';
  end if;
  v_kind := case when exists (select 1 from public.pro_requests where user_id = v_uid and status = 'approved')
                 then 'renewal' else 'new' end;
  v_version := private.pro_current_version();

  begin
    insert into public.pro_requests (ref_number, user_id, subscriber_ref, kind, partner_id, plan_version_id,
      price_iqd, duration_days, commission_pct, commission_iqd)
    values ('PRO-' || to_char(now() at time zone 'Asia/Baghdad', 'YYMM') || '-' ||
              lpad(nextval('public.pro_request_seq')::text, 5, '0'),
            v_uid, v_uid, v_kind, v_partner.id, v_version.id, v_version.price_iqd, v_version.duration_days,
            v_partner.commission_pct, floor(v_version.price_iqd * v_partner.commission_pct / 100)::int)
    returning * into v_req;
  exception when unique_violation then
    raise exception 'PRO_REQUEST_PENDING' using errcode = '22023';
  end;

  perform private.log('pro_request', 'pro_requests', v_req.id::text,
    jsonb_build_object('ref_number', v_req.ref_number, 'kind', v_kind, 'partner_id', v_partner.id, 'price_iqd', v_req.price_iqd));
  return jsonb_build_object('id', v_req.id, 'ref_number', v_req.ref_number, 'kind', v_req.kind,
    'price_iqd', v_req.price_iqd, 'duration_days', v_req.duration_days, 'partner_name', v_partner.name,
    'status', v_req.status, 'created_at', v_req.created_at);
end $$;
