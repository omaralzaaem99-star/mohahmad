import Link from 'next/link';
import { formatDateTime, storyLabels, type OrderStatus, type StatusTone, type StoryPreviewStatus } from '@retaj/shared';
import { can, requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Empty, Ltr, PageHeader, Pagination, PaymentBadge, Pill, Section, StatusBadge, Tabs } from '@/components/ui';

const PAGE = 30;
const PREVIEW_TONE: Record<StoryPreviewStatus, StatusTone> = { none: 'neutral', sent: 'info', approved: 'success', changes_requested: 'attention' };

type Row = {
  id: string;
  child_name: string;
  child_age: number;
  world: string;
  world_custom: string | null;
  package_name: string;
  preview_status: StoryPreviewStatus;
  preview_round: number;
  child_photo_file_id: string | null;
  created_at: string;
  order_id: string;
  orders: { order_number: string; status: OrderStatus; payment_status: 'unpaid' | 'paid' | 'refunded' } | null;
};

export default async function StoryRequestsPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  const access = await requirePermPage('orders');
  const sp = await searchParams;
  const tab = sp.tab ?? 'todo';
  const page = Math.max(1, Number(sp.page ?? 1) || 1);
  const supabase = await createClient();

  let query = supabase
    .from('story_requests')
    .select('id, child_name, child_age, world, world_custom, package_name, preview_status, preview_round, child_photo_file_id, created_at, order_id, orders!inner(order_number, status, payment_status)')
    .order('created_at', { ascending: false })
    .range((page - 1) * PAGE, page * PAGE);
  if (tab !== 'all' && tab !== 'done') query = query.not('orders.status', 'in', '(completed,cancelled)');
  if (tab === 'todo') query = query.in('preview_status', ['none', 'changes_requested']);
  else if (tab === 'sent') query = query.eq('preview_status', 'sent');
  else if (tab === 'approved') query = query.eq('preview_status', 'approved');
  else if (tab === 'done') query = query.in('orders.status', ['completed', 'cancelled']);

  const { data, error } = await query;
  const rows = ((data ?? []) as unknown as Row[]).slice(0, PAGE);
  const hasMore = (data?.length ?? 0) > PAGE;

  return (
    <>
      <PageHeader
        title="طلبات حكايتي"
        subtitle="القصة تُصنع وتُرفع معاينتها من صفحة الطلب. لا تُطبع قبل موافقة الزبون."
        actions={can(access, 'content') ? <Link href="/hikayati/content" className="btn-outline">صفحة حكايتي والتسعير</Link> : null}
      />
      <Tabs
        base="/hikayati/requests"
        current={tab}
        items={[
          { value: 'todo', label: 'تحتاج عملًا (معاينة أو تعديل)' },
          { value: 'sent', label: 'بانتظار رد الزبون' },
          { value: 'approved', label: 'جاهزة للطباعة' },
          { value: 'done', label: 'مكتملة أو ملغاة' },
          { value: 'all', label: 'الكل' },
        ]}
      />
      <Section>
        {error ? (
          <p className="text-danger">تعذر تحميل الطلبات.</p>
        ) : rows.length ? (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>الطلب</th>
                  <th>الطفل</th>
                  <th>عالم المغامرة</th>
                  <th>الباكيج</th>
                  <th>المعاينة</th>
                  <th>حالة الطلب</th>
                  <th>التاريخ</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/orders/${r.order_id}`} className="font-semibold text-ink hover:underline">
                        <Ltr>{r.orders?.order_number ?? '—'}</Ltr>
                      </Link>
                    </td>
                    <td>
                      <span className="font-semibold">{r.child_name}</span>
                      <span className="block text-[12px] text-muted">{r.child_age} سنوات{r.child_photo_file_id ? '' : ' — بلا صورة'}</span>
                    </td>
                    <td className="max-w-56 truncate">{storyLabels.world(r.world, r.world_custom)}</td>
                    <td>{r.package_name}</td>
                    <td>
                      <Pill tone={PREVIEW_TONE[r.preview_status]}>{storyLabels.preview(r.preview_status)}</Pill>
                      {r.preview_round > 1 ? <span className="block text-[12px] text-faint">الجولة {r.preview_round}</span> : null}
                    </td>
                    <td className="space-y-1">
                      {r.orders ? <StatusBadge status={r.orders.status} /> : null}
                      {r.orders ? <PaymentBadge status={r.orders.payment_status} /> : null}
                    </td>
                    <td className="whitespace-nowrap text-[13px] text-muted">{formatDateTime(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="لا توجد طلبات هنا" body={tab === 'todo' ? 'كل القصص المفتوحة أُرسلت معايناتها.' : undefined} />
        )}
        <Pagination page={page} hasMore={hasMore} base={`/hikayati/requests?tab=${tab}`} />
      </Section>
    </>
  );
}
