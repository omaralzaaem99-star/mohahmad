import { redirect } from 'next/navigation';
import { PARTNER_KIND_LABELS, formatIQD, formatNumber, type PartnerKind } from '@retaj/shared';
import { can, requireStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Empty, PageHeader, Section } from '@/components/ui';
import { rangeFromParams } from '../../reports/range';

type Totals = {
  sales_count: number;
  new_count: number;
  renewal_count: number;
  unique_subscribers: number;
  gross_iqd: number;
  refunds_iqd: number;
  commission_iqd: number;
  active_now: number;
  expiring_30d: number;
  pending_requests: number;
  orders_with_pro: number;
  order_discounts_iqd: number;
};
type PartnerRow = {
  partner_id: string;
  name: string;
  kind: PartnerKind;
  is_active: boolean;
  commission_pct: number;
  unique_subscribers: number;
  active_now: number;
  sales_count: number;
  new_count: number;
  renewal_count: number;
  refunds_count: number;
  sales_amount_iqd: number;
  commission_iqd: number;
};

export default async function ProReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const access = await requireStaff();
  if (!can(access, 'reports') && !can(access, 'subscriptions')) redirect('/?error=forbidden');
  const { from, to, fromIso, toIso } = rangeFromParams(await searchParams);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('pro_report', { p_from: fromIso, p_to: toIso });
  const r = data as { totals: Totals; by_partner: PartnerRow[] } | null;
  const t = r?.totals;
  const net = t ? t.gross_iqd - t.refunds_iqd : 0;

  return (
    <>
      <PageHeader
        title="تقرير الاشتراكات وحصص الجهات"
        subtitle="الحصة تُستحق عند تأكيد الدفع والتفعيل، وتشمل التجديدات المنسوبة للجهة. الاسترداد يسجل تسوية عكسية. مشتريات الطباعة والمنتجات لا تنشئ حصة."
      />
      <form className="mb-6 flex flex-wrap items-end gap-2">
        <label><span className="label">من</span><input type="date" name="from" defaultValue={from} className="field" dir="ltr" /></label>
        <label><span className="label">إلى</span><input type="date" name="to" defaultValue={to} className="field" dir="ltr" /></label>
        <button className="btn-primary">عرض</button>
      </form>
      {error || !t || !r ? (
        <Empty title="تعذر تحميل التقرير" />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { l: 'صافي مبيعات الاشتراكات', v: formatIQD(net), s: t.refunds_iqd ? `بعد استرداد ${formatIQD(t.refunds_iqd)}` : 'بلا استردادات' },
              { l: 'حصص الجهات', v: formatIQD(t.commission_iqd), s: 'استحقاقات ناقص التسويات' },
              { l: 'المتبقي لريتاج قبل المصاريف', v: formatIQD(net - t.commission_iqd), s: '' },
              { l: 'عمليات البيع', v: formatNumber(t.sales_count), s: `${t.new_count} جديد، ${t.renewal_count} تجديد` },
              { l: 'مشتركون فريدون في الفترة', v: formatNumber(t.unique_subscribers), s: 'التجديد لا يزيد العدد' },
              { l: 'فعالون الآن', v: formatNumber(t.active_now), s: `${t.expiring_30d} ينتهي خلال 30 يومًا` },
              { l: 'طلبات بانتظار الدفع', v: formatNumber(t.pending_requests), s: 'الآن' },
              { l: 'طلبات شراء بسعر Pro', v: formatNumber(t.orders_with_pro), s: `خصومات ${formatIQD(t.order_discounts_iqd)}` },
            ].map((k) => (
              <div key={k.l} className="sheet p-4">
                <p className="text-[13px] text-muted">{k.l}</p>
                <p className="font-display text-[22px]">{k.v}</p>
                {k.s ? <p className="text-[12px] text-faint">{k.s}</p> : null}
              </div>
            ))}
          </div>

          <Section title="حسب الجهة">
            {r.by_partner.length ? (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>الجهة</th>
                      <th>النسبة الحالية</th>
                      <th>مشتركون فريدون</th>
                      <th>فعالون الآن</th>
                      <th>عمليات (جديد/تجديد)</th>
                      <th>المبيعات المعتمدة</th>
                      <th>حصة الجهة</th>
                      <th>المتبقي لريتاج</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.by_partner.map((p) => (
                      <tr key={p.partner_id} className={p.is_active ? '' : 'text-muted'}>
                        <td>
                          {p.name}
                          <div className="text-[12px] text-muted">{PARTNER_KIND_LABELS[p.kind]}{p.is_active ? '' : ' — موقوفة'}</div>
                        </td>
                        <td>{Number(p.commission_pct)}%</td>
                        <td>{formatNumber(p.unique_subscribers)}</td>
                        <td>{formatNumber(p.active_now)}</td>
                        <td>{p.sales_count} ({p.new_count}/{p.renewal_count}){p.refunds_count ? <span className="block text-[12px] text-muted">{p.refunds_count} استرداد</span> : null}</td>
                        <td className="whitespace-nowrap">{formatIQD(p.sales_amount_iqd)}</td>
                        <td className="whitespace-nowrap">{formatIQD(p.commission_iqd)}</td>
                        <td className="whitespace-nowrap">{formatIQD(p.sales_amount_iqd - p.commission_iqd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="لا جهات بعد" />
            )}
            <p className="mt-3 text-[12px] text-muted">
              النسبة الحالية للعرض فقط؛ كل عملية حُسبت بالنسبة المحفوظة وقت طلبها. مثال: اشتراك 25,000 د.ع بحصة 10% = 2,500 للجهة و22,500 لريتاج قبل المصاريف.
            </p>
          </Section>
        </div>
      )}
    </>
  );
}
