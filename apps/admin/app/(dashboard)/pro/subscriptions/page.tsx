import Link from 'next/link';
import { formatDate, formatPhoneForDisplay } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Input, Submit } from '@/components/forms';
import { Empty, Ltr, PageHeader, Pagination, ProStateBadge, Section, Tabs } from '@/components/ui';
import { cancelProSubscription } from '../actions';

const PAGE = 50;
const TABS = [
  { value: 'active', label: 'فعالة' },
  { value: 'expired', label: 'منتهية' },
  { value: 'cancelled', label: 'ملغاة' },
  { value: 'all', label: 'الكل' },
];

type Row = {
  user_id: string;
  customer_name: string | null;
  customer_phone: string | null;
  partner_name: string;
  state: 'active' | 'expired' | 'cancelled';
  first_activated_at: string;
  current_period_start: string;
  expires_at: string;
  cancel_reason: string | null;
  sales_count: number;
  plan_version: number;
  total_count: number;
};

export default async function ProSubscriptionsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; page?: string }> }) {
  const access = await requirePermPage('subscriptions');
  const sp = await searchParams;
  const tab = TABS.some((t) => t.value === sp.tab) ? sp.tab! : 'active';
  const page = Math.max(1, Number(sp.page ?? 1) || 1);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_pro_subscriptions', {
    p_state: tab,
    p_search: sp.q?.trim() || null,
    p_limit: PAGE,
    p_offset: (page - 1) * PAGE,
  });
  const rows = (data ?? []) as Row[];
  const total = rows[0]?.total_count ?? 0;

  return (
    <>
      <PageHeader
        title="المشتركون والتجديدات"
        subtitle="التجديد قبل الانتهاء يُضاف إلى تاريخ الانتهاء، وبعده يبدأ من وقت التفعيل الجديد. انتهاء المدة يوقف المزايا على الطلبات الجديدة تلقائيًا."
      />
      <Tabs items={TABS} current={tab} base="/pro/subscriptions" keep={{ q: sp.q }} />
      <form className="mb-4 flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value={tab} />
        <label className="min-w-64 flex-1">
          <span className="label">بحث بالاسم أو الهاتف</span>
          <input name="q" defaultValue={sp.q ?? ''} className="field" />
        </label>
        <button className="btn-primary">بحث</button>
      </form>
      <Section>
        {error ? (
          <Empty title="تعذر تحميل الاشتراكات" />
        ) : rows.length ? (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>المشترك</th>
                  <th>الجهة</th>
                  <th>الحالة</th>
                  <th>أول تفعيل</th>
                  <th>الفترة الحالية</th>
                  <th>ينتهي</th>
                  <th>العمليات</th>
                  <th><span className="sr-only">إجراءات</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.user_id}>
                    <td>
                      {r.customer_name ?? '—'}
                      <div><Ltr className="text-[12px] text-muted">{formatPhoneForDisplay(r.customer_phone)}</Ltr></div>
                    </td>
                    <td>{r.partner_name}</td>
                    <td>
                      <ProStateBadge state={r.state} />
                      {r.cancel_reason ? <div className="mt-1 max-w-48 text-[12px] text-muted">{r.cancel_reason}</div> : null}
                    </td>
                    <td className="whitespace-nowrap">{formatDate(r.first_activated_at)}</td>
                    <td className="whitespace-nowrap">{formatDate(r.current_period_start)}</td>
                    <td className="whitespace-nowrap">{formatDate(r.expires_at)}</td>
                    <td>
                      <Link className="text-ink underline-offset-4 hover:underline" href={`/pro/requests?tab=all&q=${encodeURIComponent(r.customer_phone ?? r.customer_name ?? '')}`}>
                        {r.sales_count} (شروط إصدار {r.plan_version})
                      </Link>
                    </td>
                    <td>
                      {r.state === 'active' && access.role === 'admin' ? (
                        <details>
                          <summary className="cursor-pointer whitespace-nowrap text-[13px] text-danger">إلغاء</summary>
                          <ActionForm action={cancelProSubscription} confirm="إلغاء الاشتراك دون استرداد؟ تتوقف المزايا فورًا وتبقى حصة الجهة." className="mt-2 space-y-2">
                            <input type="hidden" name="user_id" value={r.user_id} />
                            <Input label="السبب" name="reason" required minLength={3} maxLength={300} />
                            <Submit variant="danger">إلغاء الاشتراك</Submit>
                          </ActionForm>
                        </details>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="لا مشتركين في هذا التصنيف" />
        )}
        <p className="mt-3 text-[12px] text-muted">للاسترداد افتح العملية من «طلبات الاشتراك» (تبويب المفعّلة).</p>
        <Pagination page={page} hasMore={page * PAGE < total} base={`/pro/subscriptions?tab=${tab}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ''}`} />
      </Section>
    </>
  );
}
