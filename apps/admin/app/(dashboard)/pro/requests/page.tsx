import Link from 'next/link';
import { formatDateTime, formatIQD, formatPhoneForDisplay } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Empty, Ltr, PageHeader, Pagination, ProRequestBadge, Section, Tabs } from '@/components/ui';

const PAGE = 50;
const TABS = [
  { value: 'pending_payment', label: 'بانتظار الدفع' },
  { value: 'approved', label: 'مفعّلة' },
  { value: 'rejected', label: 'مرفوضة' },
  { value: 'cancelled', label: 'ملغاة' },
  { value: 'refunded', label: 'مستردة' },
  { value: 'all', label: 'الكل' },
];

type Row = {
  id: string;
  ref_number: string;
  kind: 'new' | 'renewal';
  status: 'pending_payment' | 'approved' | 'rejected' | 'cancelled';
  created_at: string;
  price_iqd: number;
  partner_name: string;
  customer_name: string | null;
  customer_phone: string | null;
  decided_at: string | null;
  refunded_at: string | null;
  total_count: number;
};

export default async function ProRequestsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; page?: string }> }) {
  await requirePermPage('subscriptions');
  const sp = await searchParams;
  const tab = TABS.some((t) => t.value === sp.tab) ? sp.tab! : 'pending_payment';
  const page = Math.max(1, Number(sp.page ?? 1) || 1);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_pro_requests', {
    p_status: tab,
    p_search: sp.q?.trim() || null,
    p_limit: PAGE,
    p_offset: (page - 1) * PAGE,
  });
  const rows = (data ?? []) as Row[];
  const total = rows[0]?.total_count ?? 0;

  return (
    <>
      <PageHeader
        title="طلبات اشتراك Pro"
        subtitle="الزبون يدفع في المحل ويذكر الرقم المرجعي. افتح الطلب لتأكيد استلام المبلغ وتفعيل الاشتراك أو رفضه."
      />
      <Tabs items={TABS} current={tab} base="/pro/requests" keep={{ q: sp.q }} />
      <form className="mb-4 flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value={tab} />
        <label className="min-w-64 flex-1">
          <span className="label">بحث بالرقم المرجعي أو الاسم أو الهاتف</span>
          <input name="q" defaultValue={sp.q ?? ''} className="field" placeholder="PRO-2611-00012" />
        </label>
        <button className="btn-primary">بحث</button>
      </form>
      <Section>
        {error ? (
          <Empty title="تعذر تحميل الطلبات" body="تأكد من تطبيق migration الاشتراكات وصلاحية «اشتراكات Pro»." />
        ) : rows.length ? (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>الرقم المرجعي</th>
                  <th>الزبون</th>
                  <th>النوع</th>
                  <th>الجهة</th>
                  <th>المبلغ</th>
                  <th>الحالة</th>
                  <th>التاريخ</th>
                  <th><span className="sr-only">فتح</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><Ltr className="font-semibold">{r.ref_number}</Ltr></td>
                    <td>
                      {r.customer_name ?? 'حساب محذوف'}
                      <div><Ltr className="text-[12px] text-muted">{formatPhoneForDisplay(r.customer_phone)}</Ltr></div>
                    </td>
                    <td>{r.kind === 'renewal' ? 'تجديد' : 'جديد'}</td>
                    <td>{r.partner_name}</td>
                    <td className="whitespace-nowrap">{formatIQD(r.price_iqd)}</td>
                    <td><ProRequestBadge status={r.status} refunded={!!r.refunded_at} /></td>
                    <td className="whitespace-nowrap text-muted">{formatDateTime(r.created_at)}</td>
                    <td>
                      <Link href={`/pro/requests/${r.id}`} className="btn-outline whitespace-nowrap">
                        {r.status === 'pending_payment' ? 'مراجعة وتأكيد' : 'التفاصيل'}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title={tab === 'pending_payment' ? 'لا طلبات بانتظار الدفع' : 'لا نتائج'} body={sp.q ? 'جرّب بحثًا آخر.' : undefined} />
        )}
        <Pagination page={page} hasMore={page * PAGE < total} base={`/pro/requests?tab=${tab}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ''}`} />
      </Section>
    </>
  );
}
