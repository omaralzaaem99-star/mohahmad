-- لوحة الجهات: عدد المشتركين (أشخاص مميزون) لكل جهة بجانب النسبة والمبلغ المطلوب.
-- الحصة من اشتراكات Pro وتجديداتها فقط؛ المنتجات والطباعة لا تدخل فيها.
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
             'unique_subscribers', (select count(distinct r.subscriber_ref) from public.pro_requests r
                                     where r.partner_id = p.id and r.status = 'approved'),
             'active_now', (select count(*) from public.pro_subscriptions s
                             where s.partner_id = p.id and s.status = 'active' and s.expires_at > now()),
             'sales_count', (select count(*) from public.pro_requests r where r.partner_id = p.id and r.status = 'approved'),
             'commission_iqd', coalesce((select sum(c.amount_iqd) from public.partner_commissions c where c.partner_id = p.id), 0)))
      from public.partners p), '[]'::jsonb);
end $$;
