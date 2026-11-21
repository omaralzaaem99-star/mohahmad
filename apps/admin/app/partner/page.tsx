import { PARTNER_KIND_LABELS, formatIQD, formatNumber, type PartnerKind } from '@retaj/shared';
import { createClient } from '@/lib/supabase/server';
import { publicUrl } from '@/lib/storage';
import { dayLabel, monthLabel, pctText, type Ledger } from '@/lib/partners';
import { ActionForm, Input, Submit } from '@/components/forms';
import { Empty, Notice, Section } from '@/components/ui';
import { changePartnerPassword } from './actions';

type Stats = {
  partner: { name: string; kind: PartnerKind; logo_path: string | null; commission_pct: number; is_active: boolean };
  ledger: Ledger;
};

export default async function PartnerStatsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('partner_stats', { p_from: null, p_to: null });
  const s = data as Stats | null;
  if (error || !s?.ledger) return <Empty title="تعذر تحميل الأرقام" body="حاول مجددًا، أو تواصل مع مكتب ريتاج إن تكرر ذلك." />;
  const l = s.ledger;
  const logo = publicUrl(s.partner.logo_path);
  const pct = Number(s.partner.commission_pct);
  const usedPct = l.uniform_pct == null ? null : Number(l.uniform_pct);
  const months = l.months ?? [];
  const payouts = l.payouts ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        {logo ? <img src={logo} alt="" className="size-14 rounded-lg border border-rule object-cover" /> : null}
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[26px] leading-tight">{s.partner.name}</h1>
          <p className="text-[14px] text-muted">{PARTNER_KIND_LABELS[s.partner.kind]} — جهة تعليمية متعاونة مع ريتاج Pro</p>
        </div>
      </div>
      {!s.partner.is_active ? <Notice tone="attention">الجهة موقوفة حاليًا من الاختيار للاشتراكات الجديدة. الأرقام السابقة محفوظة.</Notice> : null}

      {/* الأرقام الثلاثة */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sheet p-5">
          <p className="text-[14px] text-muted">عدد المشتركين</p>
          <p className="font-display text-[38px] leading-tight">{formatNumber(l.subscribers)}</p>
          <p className="text-[12px] text-faint">طالب اشترك في Pro عن طريقكم</p>
        </div>
        <div className="sheet p-5">
          <p className="text-[14px] text-muted">النسبة</p>
          <p className="font-display text-[38px] leading-tight">{pctText(pct)}</p>
          <p className="text-[12px] text-faint">من قيمة كل اشتراك أو تجديد Pro</p>
        </div>
        <div className="sheet border-2 border-gold p-5">
          <p className="text-[14px] text-muted">المبلغ المطلوب</p>
          <p className="font-display text-[38px] leading-tight text-gold-text">{formatIQD(Math.max(l.due_iqd, 0))}</p>
          <p className="text-[12px] text-faint">حصتكم التي لم تُسلَّم بعد</p>
        </div>
      </div>

      {/* كيف حُسب المبلغ */}
      <Section title="كيف حُسب المبلغ">
        <dl className="grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-[auto_1fr]">
          <dt className="text-muted">قيمة اشتراكات Pro عن طريقكم</dt>
          <dd className="font-semibold">
            {formatIQD(l.sales_amount_iqd)}
            <span className="ms-2 text-[13px] font-normal text-faint">({formatNumber(l.subscriptions_count)} اشتراك وتجديد)</span>
          </dd>
          <dt className="text-muted">حصتكم المستحقة</dt>
          <dd className="font-semibold">
            {usedPct != null ? (
              <>{formatIQD(l.sales_amount_iqd)} × {pctText(usedPct)} = {formatIQD(l.earned_iqd)}</>
            ) : (
              <>{formatIQD(l.earned_iqd)} <span className="text-[13px] font-normal text-faint">(كل اشتراك بنسبته وقت الاشتراك)</span></>
            )}
          </dd>
          <dt className="text-muted">سُلِّم لكم</dt>
          <dd className="font-semibold">− {formatIQD(l.paid_iqd)}</dd>
          <dt className="border-t border-rule pt-3 text-muted">المبلغ المطلوب</dt>
          <dd className="border-t border-rule pt-3 font-display text-[20px] text-gold-text">{formatIQD(Math.max(l.due_iqd, 0))}</dd>
        </dl>
        <p className="mt-4 text-[13px] text-muted">
          الحصة من اشتراكات Pro وتجديداتها فقط، ولا تشمل المنتجات أو الطباعة أو أي طلبات أخرى. تُحتسب بعد دفع الطالب مبلغ الاشتراك في المكتب وتفعيله، وإن استُرد اشتراك تُخصم حصته.
          {usedPct != null && usedPct !== pct ? ` النسبة الحالية ${pctText(pct)} تسري على الاشتراكات الجديدة.` : ''}
        </p>
      </Section>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Section title="حسب الشهر">
          {months.length ? (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr><th>الشهر</th><th>المشتركون</th><th>قيمة الاشتراكات</th><th>الحصة</th></tr>
                </thead>
                <tbody>
                  {months.map((m) => (
                    <tr key={m.month}>
                      <td className="whitespace-nowrap">{monthLabel(m.month)}</td>
                      <td>{formatNumber(m.subscribers)}</td>
                      <td className="whitespace-nowrap">{formatIQD(m.sales_amount_iqd)}</td>
                      <td className="whitespace-nowrap font-semibold">{formatIQD(m.earned_iqd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[14px] text-muted">لا اشتراكات عن طريقكم بعد. تظهر هنا شهرًا بشهر عند أول اشتراك.</p>
          )}
        </Section>

        <Section title="المبالغ المسلَّمة لكم">
          {payouts.length ? (
            <ul className="divide-y divide-rule">
              {payouts.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-[14px] text-muted">{dayLabel(p.paid_on)}</span>
                  <span className="font-semibold">{formatIQD(p.amount_iqd)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[14px] text-muted">لم يُسلَّم أي مبلغ بعد.</p>
          )}
        </Section>
      </div>

      <Section title="كلمة المرور">
        <ActionForm action={changePartnerPassword} resetOnSuccess className="flex max-w-md flex-wrap items-end gap-2">
          <Input label="كلمة مرور جديدة" name="password" type="password" minLength={10} required autoComplete="new-password" ltr />
          <Submit variant="outline">تغيير</Submit>
        </ActionForm>
        <p className="mt-3 text-[12px] text-faint">هذه الصفحة للمشاهدة فقط: لا تعرض أسماء الطلاب أو أرقامهم أو طلباتهم.</p>
      </Section>
    </div>
  );
}
