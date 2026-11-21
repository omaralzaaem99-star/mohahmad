import Link from 'next/link';
import { formatDateTime, formatIQD } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Empty, Ltr, PageHeader, QuoteBadge, Section, StatusBadge } from '@/components/ui';

export default async function QuotesPage() {
  await requirePermPage('quotes');
  const supabase = await createClient();
  const [{ data: needing }, { data: recent }] = await Promise.all([
    supabase.from('orders').select('id, order_number, status, recipient_name, created_at, order_items(name_snapshot, needs_quote)').eq('needs_quote', true).eq('total_is_final', false).in('status', ['pending_review']).order('created_at'),
    supabase.from('quotes').select('id, version, status, total_iqd, sent_at, responded_at, response_note, order_id, orders!quotes_order_id_fkey(order_number, status)').order('sent_at', { ascending: false }).limit(50),
  ]);

  return (
    <>
      <PageHeader title="عروض الأسعار" subtitle="الطلبات التي تنتظر تسعيرًا، ومتابعة ردود الزبائن" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="تحتاج عرض سعر">
          {needing?.length ? (
            <ul className="divide-y divide-rule">
              {needing.map((o) => (
                <li key={o.id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <Link href={`/orders/${o.id}`} className="font-display text-ink"><Ltr>{o.order_number}</Ltr></Link>
                    <p className="truncate text-[13px] text-muted">
                      {o.recipient_name} — {(o.order_items as { name_snapshot: string; needs_quote: boolean }[]).filter((i) => i.needs_quote).map((i) => i.name_snapshot).join('، ')}
                    </p>
                  </div>
                  <span className="text-[12px] text-faint">{formatDateTime(o.created_at)}</span>
                  <Link href={`/orders/${o.id}`} className="btn-accent">تسعير</Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="لا توجد طلبات بانتظار التسعير" />
          )}
        </Section>
        <Section title="آخر العروض المرسلة">
          {recent?.length ? (
            <table className="tbl">
              <thead><tr><th>الطلب</th><th>النسخة</th><th>الحالة</th><th>الإجمالي</th><th>الرد</th></tr></thead>
              <tbody>
                {recent.map((q) => {
                  const o = q.orders as unknown as { order_number: string; status: string } | null;
                  return (
                    <tr key={q.id}>
                      <td><Link className="text-ink" href={`/orders/${q.order_id}`}><Ltr>{o?.order_number ?? ''}</Ltr></Link></td>
                      <td>{q.version}</td>
                      <td><QuoteBadge status={q.status} /></td>
                      <td>{formatIQD(q.total_iqd)}</td>
                      <td className="text-[12px] text-muted">{q.responded_at ? formatDateTime(q.responded_at) : `أُرسل ${formatDateTime(q.sent_at)}`}{q.response_note ? <div>{q.response_note}</div> : null}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <Empty title="لم تُرسل عروض بعد" />
          )}
        </Section>
      </div>
      <p className="mt-4 text-[13px] text-muted">الطلبات بانتظار موافقة الزبون: <Link href="/orders?status=awaiting_customer_approval" className="text-ink underline">عرضها</Link>. <StatusBadge status="awaiting_customer_approval" /></p>
    </>
  );
}
