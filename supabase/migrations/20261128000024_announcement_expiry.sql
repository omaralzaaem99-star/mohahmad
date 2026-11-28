-- إشعارات الإعلانات تختفي من التطبيق بعد 24 ساعة وتنحذف من القاعدة
-- 1) الإخفاء فوري لكل نسخ التطبيق (سياسة القراءة)، بدون انتظار تحديث التطبيق.
-- 2) الحذف كل ساعة، مع حفظ إحصاءات الإعلان («قرأه» و«على الهاتف») قبل الحذف حتى يبقى سجل اللوحة صحيحًا.

alter table public.announcements
  add column final_read_count int,
  add column final_push_sent  int,
  add column cleared_at       timestamptz;

create index if not exists notifications_announcement_created_idx
  on public.notifications (created_at) where type = 'announcement';

drop policy if exists notifications_own on public.notifications;
create policy notifications_own on public.notifications for select to authenticated
  using (user_id = (select auth.uid())
         and (type <> 'announcement' or created_at > now() - interval '24 hours'));

create or replace function private.cleanup_announcements()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_cut timestamptz := now() - interval '24 hours';
  v_deleted int;
begin
  update public.announcements a set
    final_read_count = (select count(*) from public.notifications n
                         where n.type = 'announcement' and n.data ->> 'announcement_id' = a.id::text and n.read_at is not null),
    final_push_sent  = (select count(*) from public.notifications n
                         where n.type = 'announcement' and n.data ->> 'announcement_id' = a.id::text and n.push_status = 'sent'),
    cleared_at = now()
  where a.cleared_at is null and a.created_at <= v_cut;

  delete from public.notifications n where n.type = 'announcement' and n.created_at <= v_cut;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end $$;
revoke all on function private.cleanup_announcements() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('retaj-announcements-cleanup', '17 * * * *', 'select private.cleanup_announcements()');
  end if;
end $$;

-- سجل الإعلانات باللوحة: الإحصاءات المحفوظة بعد الحذف، والحية قبله
create or replace function public.admin_announcements(p_limit int default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm('content');
  return coalesce((
    select jsonb_agg(row_to_json(x) order by x.created_at desc)
    from (
      select a.id, a.title, a.body, a.image_path, a.link_type, a.link_value, a.recipients, a.created_at,
             (select coalesce(r.display_name, r.email) from public.user_roles r where r.user_id = a.created_by) as sent_by,
             coalesce(a.final_read_count, (select count(*) from public.notifications n
               where n.type = 'announcement' and n.data ->> 'announcement_id' = a.id::text and n.read_at is not null)) as read_count,
             coalesce(a.final_push_sent, (select count(*) from public.notifications n
               where n.type = 'announcement' and n.data ->> 'announcement_id' = a.id::text and n.push_status = 'sent')) as push_sent,
             (a.cleared_at is not null or a.created_at <= now() - interval '24 hours') as expired,
             a.created_at + interval '24 hours' as expires_at
      from public.announcements a
      order by a.created_at desc
      limit least(greatest(coalesce(p_limit, 30), 1), 100)
    ) x), '[]'::jsonb);
end $$;
revoke all on function public.admin_announcements(int) from public, anon;
grant execute on function public.admin_announcements(int) to authenticated;
