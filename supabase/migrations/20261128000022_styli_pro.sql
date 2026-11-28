-- «ستايلي» لمشتركين Pro: خيار رابع في «من يستخدم ستايلي»
-- off = مخفي عن الجميع، testers = المختبرون فقط، pro = مشتركو Pro الفعّالون + المختبرون، all = كل الزبائن المسجلين
-- انتهاء الاشتراك أو إلغاؤه يغلق القسم تلقائيًا (نفس قاعدة مزايا Pro: private.active_pro)

alter table public.styli_settings drop constraint if exists styli_settings_access_check;
alter table public.styli_settings add constraint styli_settings_access_check
  check (access in ('off', 'testers', 'pro', 'all'));

create or replace function private.styli_access(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p_user is null then 'AUTH_REQUIRED'
    when s.access = 'off' then 'OFF'
    when s.access = 'all' then 'OK'
    when exists (select 1 from public.styli_testers t where t.user_id = p_user) then 'OK'
    when s.access = 'pro' and (private.active_pro(p_user)).user_id is not null then 'OK'
    when s.access = 'pro' then 'NOT_PRO'
    else 'NOT_TESTER' end
  from public.styli_settings s where s.id;
$$;
revoke all on function private.styli_access(uuid) from public, anon, authenticated;

-- لوحة التحكم: نفس النظرة العامة + عدد مشتركي Pro الفعّالين الآن
create or replace function public.admin_styli_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s public.styli_settings;
  v_since timestamptz := now() - interval '30 days';
begin
  perform private.require_perm('settings');
  select * into s from public.styli_settings where id;
  return jsonb_build_object(
    'settings', to_jsonb(s) - 'id',
    'users', (select count(*) from public.styli_profiles),
    'ready_users', (select count(*) from public.styli_profiles p where private.styli_ready(p.user_id)),
    'items', (select count(*) from public.styli_items where status <> 'rejected'),
    'rejected', (select count(*) from public.styli_items where status = 'rejected'),
    'outfits_today', (select count(*) from public.styli_outfits where day = private.styli_today()),
    'calls_today', (select count(*) from public.styli_ai_log
                     where created_at >= ((private.styli_today())::timestamp at time zone 'Asia/Baghdad')),
    'pro_active', (select count(*) from public.pro_subscriptions ps where ps.status = 'active' and ps.expires_at > now()),
    'usage', coalesce((select jsonb_agg(u order by u.kind) from (
        select kind, count(*) as calls, count(*) filter (where not ok) as failed,
               coalesce(sum(input_tokens), 0) as input_tokens, coalesce(sum(output_tokens), 0) as output_tokens
        from public.styli_ai_log where created_at >= v_since group by kind) u), '[]'::jsonb),
    'testers', coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', t.user_id, 'name', p.full_name, 'phone', p.phone, 'email', u.email, 'added_at', t.created_at) order by t.created_at)
      from public.styli_testers t
      left join public.profiles p on p.id = t.user_id
      left join auth.users u on u.id = t.user_id), '[]'::jsonb));
end $$;
revoke all on function public.admin_styli_overview() from public, anon;
grant execute on function public.admin_styli_overview() to authenticated;
