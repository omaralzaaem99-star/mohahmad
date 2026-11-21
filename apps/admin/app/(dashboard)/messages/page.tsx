import Link from 'next/link';
import { timeAgo } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Empty, Ltr, PageHeader, Section } from '@/components/ui';
import { ActionForm, Submit } from '@/components/forms';
import { markAllMessagesRead } from '../orders/actions';

export default async function MessagesPage() {
  await requirePermPage('messages');
  const supabase = await createClient();
  const { data } = await supabase
    .from('messages')
    .select('id, body, created_at, read_at, sender_role, order_id, orders(order_number, recipient_name)')
    .order('created_at', { ascending: false })
    .limit(200);

  // آخر رسالة لكل طلب
  const latest = new Map<string, NonNullable<typeof data>[number] & { unread: number }>();
  for (const m of data ?? []) {
    const cur = latest.get(m.order_id);
    const unread = m.sender_role === 'customer' && !m.read_at ? 1 : 0;
    if (!cur) latest.set(m.order_id, { ...m, unread });
    else cur.unread += unread;
  }
  const totalUnread = [...latest.values()].reduce((n, t) => n + t.unread, 0);
  const threads = [...latest.values()].sort((a, b) => b.unread - a.unread || b.created_at.localeCompare(a.created_at));

  return (
    <>
      <PageHeader
        title="الرسائل"
        subtitle="محادثات الزبائن مرتبطة بطلباتهم. افتح المحادثة لقراءتها والرد عليها؛ تُعلَّم كمقروءة عند فتحها."
        actions={
          totalUnread ? (
            <ActionForm action={markAllMessagesRead}>
              <Submit variant="outline">تعليم الكل كمقروءة ({totalUnread})</Submit>
            </ActionForm>
          ) : null
        }
      />
      <Section>
        {threads.length ? (
          <ul className="divide-y divide-rule">
            {threads.map((t) => {
              const o = t.orders as unknown as { order_number: string; recipient_name: string } | null;
              return (
                <li key={t.order_id}>
                  <Link href={`/orders/${t.order_id}`} className="flex items-start gap-3 px-2 py-3 hover:bg-raised">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        {o?.recipient_name} — <Ltr className="font-display text-ink">{o?.order_number ?? ''}</Ltr>
                      </p>
                      <p className="truncate text-[14px] text-muted">{t.sender_role === 'customer' ? '' : 'أنت: '}{t.body}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-[12px] text-faint">{timeAgo(t.created_at)}</span>
                      {t.unread ? <span className="rounded-full bg-gold px-2 text-[12px] font-semibold text-on-gold">{t.unread}</span> : null}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty title="لا توجد رسائل" />
        )}
      </Section>
    </>
  );
}
