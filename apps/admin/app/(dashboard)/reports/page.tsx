import Link from 'next/link';
import { ORDER_STATUS_LABELS, formatIQD, formatNumber, type OrderStatus } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Empty, PageHeader, Section } from '@/components/ui';
import { rangeFromParams } from './range';

type Report = {
  totals: { orders: number; completed: number; cancelled: number; revenue_iqd: number; avg_order_iqd: number };
  by_day: { day: string; orders: number; revenue_iqd: number }[];
  top_items: { name: string; kind: string; quantity: number; revenue_iqd: number }[];
  print_jobs: number;
  by_status: Partial<Record<OrderStatus, number>>;
};

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requirePermPage('reports');
  const sp = await searchParams;
  const { from, to, fromIso, toIso } = rangeFromParams(sp);
  const supabase = await createClient();
  const { data } = await supabase.rpc('report_summary', { p_from: fromIso, p_to: toIso });
  const r = data as Report | null;
  const max = Math.max(1, ...(r?.by_day ?? []).map((d) => d.revenue_iqd));

  return (
    <>
      <PageHeader
        title="التقارير"
        subtitle="المبيعات تُحسب من الطلبات المكتملة فقط"
        actions={<Link className="btn-outline" href={`/reports/export?from=${from}&to=${to}`} prefetch={false}>تصدير CSV</Link>}
      />
      <form className="mb-6 flex flex-wrap items-end gap-2">
        <label><span className="label">من</span><input type="date" name="from" defaultValue={from} className="field" dir="ltr" /></label>
        <label><span className="label">إلى</span><input type="date" name="to" defaultValue={to} className="field" dir="ltr" /></label>
        <button className="btn-primary">عرض</button>
      </form>
      {!r ? (
        <Empty title="تعذر تحميل التقرير" />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { l: 'المبيعات', v: formatIQD(r.totals.revenue_iqd) },
              { l: 'متوسط الطلب', v: formatIQD(r.totals.avg_order_iqd) },
              { l: 'كل الطلبات', v: formatNumber(r.totals.orders) },
              { l: 'المكتملة', v: formatNumber(r.totals.completed) },
              { l: 'ملفات طباعة منجزة', v: formatNumber(r.print_jobs) },
            ].map((k) => (
              <div key={k.l} className="sheet p-4">
                <p className="text-[13px] text-muted">{k.l}</p>
                <p className="font-display text-[22px]">{k.v}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
            <Section title="المبيعات اليومية">
              {r.by_day.length ? (
                <ul className="space-y-1.5" aria-label="مبيعات كل يوم">
                  {r.by_day.map((d) => (
                    <li key={d.day} className="grid grid-cols-[90px_1fr_110px] items-center gap-3 text-[13px]">
                      <span className="text-muted" dir="ltr">{d.day}</span>
                      <span className="h-3 overflow-hidden rounded-full bg-paper">
                        <span className="block h-full rounded-full bg-ink" style={{ width: `${(d.revenue_iqd / max) * 100}%` }} />
                      </span>
                      <span className="text-end">{formatIQD(d.revenue_iqd)} <span className="text-faint">({d.orders})</span></span>
                    </li>
                  ))}
                </ul>
              ) : <Empty title="لا توجد طلبات في هذه الفترة" />}
            </Section>
            <Section title="حسب الحالة">
              <ul className="space-y-1 text-[14px]">
                {Object.entries(r.by_status).map(([k, v]) => (
                  <li key={k} className="flex justify-between"><span>{ORDER_STATUS_LABELS[k as OrderStatus]}</span><span className="font-semibold">{v}</span></li>
                ))}
              </ul>
            </Section>
          </div>
          <Section title="الأكثر طلبًا (منتجات وخدمات)">
            {r.top_items.length ? (
              <table className="tbl">
                <thead><tr><th>العنصر</th><th>النوع</th><th>الكمية</th><th>الإيراد</th></tr></thead>
                <tbody>
                  {r.top_items.map((t) => (
                    <tr key={t.name + t.kind}><td>{t.name}</td><td className="text-muted">{t.kind === 'product' ? 'منتج' : 'خدمة'}</td><td>{t.quantity}</td><td>{formatIQD(t.revenue_iqd)}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty title="لا توجد بيانات" />}
          </Section>
        </div>
      )}
    </>
  );
}
