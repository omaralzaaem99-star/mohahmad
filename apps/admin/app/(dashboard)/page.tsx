import Link from 'next/link';
import { formatDateTime, formatIQD, type Order } from '@retaj/shared';
import { can, requireStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Empty, Ltr, Notice, PageHeader, Section, StatusBadge } from '@/components/ui';

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const access = await requireStaff();
  const supabase = await createClient();
  const { data: statsRaw } = await supabase.rpc('dashboard_stats');
  const s = (statsRaw ?? {}) as Record<string, number>;
  const { data: recent } = can(access, 'orders')
    ? await supabase.from('orders').select('id, order_number, status, total_iqd, total_is_final, created_at, fulfillment, recipient_name').order('created_at', { ascending: false }).limit(8)
    : { data: [] as Order[] };

  // صواني العمل: ما يحتاج إجراء الآن
  const trays = [
    { label: 'بانتظار المراجعة', value: s.pending_review, href: '/orders?status=pending_review', hint: 'راجع الملفات وأكّد أو أرسل عرض سعر', urgent: true, perm: 'orders' as const },
    { label: 'بانتظار موافقة الزبون', value: s.awaiting_approval, href: '/orders?status=awaiting_customer_approval', hint: 'عروض أسعار مرسلة', perm: 'orders' as const },
    { label: 'قيد التجهيز', value: s.in_progress, href: '/orders?status=active', hint: 'مؤكدة أو تحت العمل', perm: 'orders' as const },
    { label: 'جاهزة أو في الطريق', value: s.ready, href: '/orders?status=ready', hint: 'بانتظار الاستلام أو التوصيل', perm: 'orders' as const },
    { label: 'رسائل غير مقروءة', value: s.unread_messages, href: '/messages', hint: 'من الزبائن', urgent: true, perm: 'messages' as const },
    { label: 'مخزون منخفض', value: s.low_stock, href: '/inventory', hint: 'منتجات تحت حد التنبيه', perm: 'inventory' as const },
  ].filter((t) => can(access, t.perm));

  return (
    <>
      <PageHeader title={`أهلًا ${access.display_name ?? ''}`.trim()} subtitle="هذا ما يحتاج انتباهك اليوم" />
      {sp.error === 'forbidden' ? <div className="mb-4"><Notice tone="danger">ليس لديك صلاحية لفتح تلك الصفحة.</Notice></div> : null}

      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {trays.map((t) => (
          <Link key={t.label} href={t.href} className={`sheet group flex items-center gap-4 p-4 transition-colors hover:border-ink ${t.urgent && t.value ? 'border-gold' : ''}`}>
            <span className={`flex size-14 items-center justify-center rounded-xl font-display text-[24px] ${t.urgent && t.value ? 'bg-gold-soft text-gold-text' : 'bg-paper text-ink'}`}>{t.value ?? 0}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t.label}</span>
              <span className="block text-[13px] text-muted">{t.hint}</span>
            </span>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        {can(access, 'orders') ? (
          <Section title="أحدث الطلبات" actions={<Link href="/orders" className="text-[14px] text-ink underline-offset-4 hover:underline">كل الطلبات</Link>}>
            {recent?.length ? (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>الرقم</th>
                      <th>الزبون</th>
                      <th>الحالة</th>
                      <th>الإجمالي</th>
                      <th>الوقت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map((o) => (
                      <tr key={o.id} className="hover:bg-raised">
                        <td>
                          <Link href={`/orders/${o.id}`} className="font-display text-ink">
                            <Ltr>{o.order_number}</Ltr>
                          </Link>
                        </td>
                        <td>{o.recipient_name}</td>
                        <td><StatusBadge status={o.status} /></td>
                        <td>{o.total_is_final ? formatIQD(o.total_iqd) : <span className="text-gold-text">يحتاج تسعير</span>}</td>
                        <td className="text-muted">{formatDateTime(o.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="لا توجد طلبات بعد" body="الطلبات الجديدة تظهر هنا مباشرة." />
            )}
          </Section>
        ) : null}
        <Section title="المبيعات">
          <dl className="space-y-4">
            <div>
              <dt className="text-[13px] text-muted">مبيعات اليوم (المكتملة)</dt>
              <dd className="font-display text-[28px] text-ink">{formatIQD(s.today_sales_iqd ?? 0)}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">هذا الشهر</dt>
              <dd className="font-display text-[22px]">{formatIQD(s.month_sales_iqd ?? 0)}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">طلبات اليوم</dt>
              <dd className="font-display text-[22px]">{s.today_orders ?? 0}</dd>
            </div>
          </dl>
          {can(access, 'reports') ? <Link href="/reports" className="btn-outline mt-4 w-full">التقارير التفصيلية</Link> : null}
        </Section>
      </div>
    </>
  );
}
