import Link from 'next/link';
import { formatDate, formatIQD, formatPhoneForDisplay } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Empty, Ltr, PageHeader, Pagination, Section } from '@/components/ui';

const PAGE = 50;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requirePermPage('customers');
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? 1) || 1);
  const supabase = await createClient();
  const { data } = await supabase.rpc('list_customers', { p_search: sp.q ?? null, p_limit: PAGE + 1, p_offset: (page - 1) * PAGE });
  const rows = ((data ?? []) as { id: string; full_name: string | null; phone: string | null; phone_verified: boolean; email: string | null; created_at: string; orders_count: number; completed_total_iqd: number; last_order_at: string | null }[]);
  return (
    <>
      <PageHeader title="العملاء" subtitle="لا تُعرض رموز التحقق أو أي أسرار مصادقة هنا" />
      <form className="mb-4 flex gap-2" role="search">
        <input name="q" defaultValue={sp.q} placeholder="الاسم أو الهاتف أو البريد" className="field max-w-xs" aria-label="بحث" />
        <button className="btn-outline">بحث</button>
      </form>
      <Section>
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>الاسم</th><th>التواصل</th><th>الطلبات</th><th>المشتريات المكتملة</th><th>آخر طلب</th><th>منذ</th></tr></thead>
              <tbody>
                {rows.slice(0, PAGE).map((c) => (
                  <tr key={c.id} className="hover:bg-raised">
                    <td><Link href={`/customers/${c.id}`} className="font-medium text-ink hover:underline">{c.full_name ?? 'لم يكمل الاسم'}</Link></td>
                    <td>
                      {c.phone ? <Ltr>{formatPhoneForDisplay(c.phone)}</Ltr> : <span className="text-faint">—</span>}
                      {c.phone && !c.phone_verified ? <span className="ms-2 text-[11px] text-muted">(غير موثّق)</span> : null}
                      {c.email ? <span className="block text-[12px] text-muted" dir="ltr">{c.email}</span> : null}
                    </td>
                    <td>{c.orders_count}</td>
                    <td>{formatIQD(c.completed_total_iqd)}</td>
                    <td className="text-muted">{c.last_order_at ? formatDate(c.last_order_at) : '—'}</td>
                    <td className="text-muted">{formatDate(c.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="لا يوجد عملاء بعد" />
        )}
        <Pagination page={page} hasMore={rows.length > PAGE} base={`/customers${sp.q ? `?q=${encodeURIComponent(sp.q)}` : ''}`} />
      </Section>
    </>
  );
}
