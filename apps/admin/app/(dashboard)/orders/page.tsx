import Link from 'next/link';
import { FULFILLMENT_LABELS, ORDER_STATUS_LABELS, formatDateTime, formatIQD, toAsciiDigits, type OrderStatus } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Empty, Ltr, PageHeader, Pagination, PaymentBadge, Section, StatusBadge } from '@/components/ui';

const PAGE = 30;
const GROUPS: Record<string, OrderStatus[]> = {
  active: ['confirmed', 'in_progress'],
  ready: ['ready_for_pickup', 'out_for_delivery'],
  open: ['pending_review', 'awaiting_customer_approval', 'confirmed', 'in_progress', 'ready_for_pickup', 'out_for_delivery'],
};

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; f?: string; page?: string }> }) {
  await requirePermPage('orders');
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? 1) || 1);
  const supabase = await createClient();

  let query = supabase
    .from('orders')
    .select('id, order_number, status, payment_status, fulfillment, total_iqd, total_is_final, needs_quote, created_at, recipient_name, recipient_phone, order_items(count)')
    .order('created_at', { ascending: false })
    .range((page - 1) * PAGE, page * PAGE);

  const status = sp.status ?? 'open';
  if (GROUPS[status]) query = query.in('status', GROUPS[status]);
  else if (status !== 'all' && status in ORDER_STATUS_LABELS) query = query.eq('status', status as OrderStatus);
  if (sp.f === 'pickup' || sp.f === 'delivery') query = query.eq('fulfillment', sp.f);
  const q = toAsciiDigits(sp.q ?? '').trim().replace(/[%,()]/g, '');
  if (q) query = query.or(`order_number.ilike.%${q}%,recipient_phone.ilike.%${q.replace(/^0/, '')}%,recipient_name.ilike.%${q}%`);

  const { data, error } = await query;
  const rows = (data ?? []).slice(0, PAGE);
  const hasMore = (data?.length ?? 0) > PAGE;
  const qs = new URLSearchParams({ status, ...(sp.q ? { q: sp.q } : {}), ...(sp.f ? { f: sp.f } : {}) }).toString();

  const tabs = [
    { v: 'open', l: 'المفتوحة' },
    { v: 'pending_review', l: 'بانتظار المراجعة' },
    { v: 'awaiting_customer_approval', l: 'بانتظار الزبون' },
    { v: 'active', l: 'قيد التجهيز' },
    { v: 'ready', l: 'جاهزة' },
    { v: 'completed', l: 'مكتملة' },
    { v: 'cancelled', l: 'ملغاة' },
    { v: 'all', l: 'الكل' },
  ];

  return (
    <>
      <PageHeader title="الطلبات" subtitle="ابحث برقم الطلب أو اسم المستلم أو هاتفه" />
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="تصفية حسب الحالة">
        {tabs.map((t) => (
          <Link key={t.v} href={`/orders?${new URLSearchParams({ status: t.v, ...(sp.q ? { q: sp.q } : {}) })}`} aria-current={status === t.v ? 'page' : undefined} className={`rounded-full border px-3 py-1 text-[13px] ${status === t.v ? 'border-ink bg-ink text-on-ink' : 'border-rule-strong bg-sheet hover:bg-raised'}`}>
            {t.l}
          </Link>
        ))}
      </nav>
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <input type="hidden" name="status" value={status} />
        <input name="q" defaultValue={sp.q} placeholder="RT-2611-00012 أو 0770…" className="field max-w-sm" aria-label="بحث" />
        <select name="f" defaultValue={sp.f ?? ''} className="field max-w-[180px]" aria-label="طريقة الاستلام">
          <option value="">كل الطرق</option>
          <option value="pickup">استلام من المكتب</option>
          <option value="delivery">توصيل</option>
        </select>
        <button className="btn-outline">بحث</button>
      </form>
      <Section>
        {error ? (
          <p className="text-danger">تعذر تحميل الطلبات.</p>
        ) : rows.length ? (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>الرقم</th>
                  <th>المستلم</th>
                  <th>العناصر</th>
                  <th>الاستلام</th>
                  <th>الحالة</th>
                  <th>الدفع</th>
                  <th>الإجمالي</th>
                  <th>التاريخ</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id} className="hover:bg-raised">
                    <td>
                      <Link href={`/orders/${o.id}`} className="font-display text-[15px] text-ink">
                        <Ltr>{o.order_number}</Ltr>
                      </Link>
                    </td>
                    <td>
                      <div>{o.recipient_name}</div>
                      <Ltr className="text-[12px] text-muted">{o.recipient_phone ?? ''}</Ltr>
                    </td>
                    <td>{(o.order_items as unknown as { count: number }[])?.[0]?.count ?? 0}</td>
                    <td>{FULFILLMENT_LABELS[o.fulfillment as keyof typeof FULFILLMENT_LABELS]}</td>
                    <td><StatusBadge status={o.status as OrderStatus} /></td>
                    <td><PaymentBadge status={o.payment_status} /></td>
                    <td>{o.total_is_final ? formatIQD(o.total_iqd) : <span className="text-gold-text">يحتاج تسعير</span>}</td>
                    <td className="whitespace-nowrap text-muted">{formatDateTime(o.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="لا توجد طلبات بهذه الفلاتر" />
        )}
        <Pagination page={page} hasMore={hasMore} base={`/orders?${qs}`} />
      </Section>
    </>
  );
}
