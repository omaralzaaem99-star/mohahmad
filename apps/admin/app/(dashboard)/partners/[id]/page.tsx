import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PARTNER_KIND_LABELS, formatDate, formatIQD, formatNumber } from '@retaj/shared';
import { requireAdminPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { dayLabel, monthLabel, pctText, type Ledger } from '@/lib/partners';
import { ActionForm, Input, Submit } from '@/components/forms';
import { Ltr, Notice, PageHeader, Pill, Section } from '@/components/ui';
import {
  createPartnerAccount,
  deletePartnerPayout,
  recordPartnerPayout,
  resetPartnerPassword,
  setPartnerAccountActive,
  updatePartner,
} from '../actions';
import { PartnerFields, type PartnerRow } from '../PartnerFields';

type Account = { user_id: string; display_name: string; email: string; is_active: boolean; created_at: string };

const baghdadToday = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);

export default async function PartnerDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: p }, { data: accounts }, { data: ledger }, { data: settings }] = await Promise.all([
    supabase.from('partners').select('*').eq('id', id).maybeSingle(),
    supabase.from('partner_accounts').select('user_id, display_name, email, is_active, created_at').eq('partner_id', id).order('created_at'),
    supabase.rpc('admin_partner_ledger', { p_partner_id: id }),
    supabase.from('pro_settings').select('price_iqd').maybeSingle(),
  ]);
  if (!p) notFound();
  const partner = p as PartnerRow;
  const l = (ledger ?? null) as Ledger | null;
  const pct = Number(partner.commission_pct);
  const usedPct = l?.uniform_pct == null ? null : Number(l.uniform_pct);
  const due = Math.max(Number(l?.due_iqd ?? 0), 0);
  const months = l?.months ?? [];
  const payouts = l?.payouts ?? [];
  const price = settings?.price_iqd ?? 25000;

  return (
    <>
      <PageHeader
        title={partner.name}
        subtitle={`${PARTNER_KIND_LABELS[partner.kind]} — حصتها ${pctText(pct)} من كل اشتراك أو تجديد Pro يأتي عن طريقها. المنتجات والطباعة لا تدخل.`}
        actions={<Link href="/partners" className="btn-outline">كل الجهات</Link>}
      />
      {sp.created ? (
        <div className="mb-6"><Notice tone="success">أُضيفت الجهة. أنشئ حساب مشاهدة لمسؤولها من قسم «حسابات المشاهدة».</Notice></div>
      ) : null}
      {!partner.is_active ? <div className="mb-6"><Notice tone="attention">الجهة موقوفة: لا تظهر للطلاب عند الاشتراك. أرقامها السابقة محفوظة.</Notice></div> : null}

      {/* الأرقام الثلاثة — نفس ما يراه مسؤول الجهة */}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="sheet p-5">
          <p className="text-[13px] text-muted">عدد المشتركين</p>
          <p className="font-display text-[30px] leading-tight">{formatNumber(l?.subscribers ?? 0)}</p>
          <p className="text-[12px] text-faint">{formatNumber(l?.active_now ?? 0)} اشتراكهم فعال الآن</p>
        </div>
        <div className="sheet p-5">
          <p className="text-[13px] text-muted">النسبة</p>
          <p className="font-display text-[30px] leading-tight">{pctText(pct)}</p>
          <p className="text-[12px] text-faint">{formatIQD(Math.floor((price * pct) / 100))} عن كل اشتراك بسعر {formatIQD(price)}</p>
        </div>
        <div className="sheet border-2 border-gold p-5">
          <p className="text-[13px] text-muted">المبلغ المطلوب</p>
          <p className="font-display text-[30px] leading-tight text-gold-text">{formatIQD(due)}</p>
          <p className="text-[12px] text-faint">لم يُسلَّم للجهة بعد</p>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">
          <Section title="الحساب">
            <dl className="grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-[auto_1fr]">
              <dt className="text-muted">قيمة اشتراكات Pro عن طريق الجهة</dt>
              <dd className="font-semibold">
                {formatIQD(l?.sales_amount_iqd ?? 0)}
                <span className="ms-2 text-[13px] font-normal text-faint">({formatNumber(l?.subscriptions_count ?? 0)} اشتراك وتجديد، بعد الاستردادات)</span>
              </dd>
              <dt className="text-muted">الحصة المستحقة</dt>
              <dd className="font-semibold">
                {usedPct != null ? (
                  <>{formatIQD(l?.sales_amount_iqd ?? 0)} × {pctText(usedPct)} = {formatIQD(l?.earned_iqd ?? 0)}</>
                ) : (
                  <>{formatIQD(l?.earned_iqd ?? 0)} <span className="text-[13px] font-normal text-faint">(كل عملية بنسبتها وقت الاشتراك)</span></>
                )}
              </dd>
              <dt className="text-muted">المسدَّد للجهة</dt>
              <dd className="font-semibold">− {formatIQD(l?.paid_iqd ?? 0)}</dd>
              <dt className="border-t border-rule pt-3 text-muted">المبلغ المطلوب</dt>
              <dd className="border-t border-rule pt-3 font-display text-[20px] text-gold-text">{formatIQD(due)}</dd>
            </dl>
            {usedPct != null && usedPct !== pct ? (
              <p className="mt-3 text-[12px] text-muted">العمليات السابقة حُسبت بنسبة {pctText(usedPct)}؛ النسبة الحالية {pctText(pct)} تسري على الاشتراكات الجديدة فقط.</p>
            ) : null}
          </Section>

          <Section title="تسليم مبلغ للجهة">
            {due > 0 ? (
              <ActionForm action={recordPartnerPayout} resetOnSuccess className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_1.4fr_auto]">
                <input type="hidden" name="partner_id" value={partner.id} />
                <Input label="المبلغ (د.ع)" name="amount_iqd" type="number" min={1} max={due} step={1} defaultValue={due} required ltr />
                <Input label="تاريخ التسليم" name="paid_on" type="date" max={baghdadToday()} defaultValue={baghdadToday()} ltr />
                <Input label="ملاحظة (للإدارة فقط)" name="note" maxLength={300} placeholder="مثال: نقدًا لمسؤول الجهة" />
                <Submit variant="accent">تسجيل التسليم</Submit>
              </ActionForm>
            ) : (
              <p className="text-[14px] text-muted">لا مبلغ مطلوب حاليًا. يظهر النموذج عند استحقاق حصة جديدة.</p>
            )}
            {payouts.length ? (
              <ul className="mt-4 divide-y divide-rule">
                {payouts.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center gap-3 py-2.5">
                    <span className="w-40 text-[14px] text-muted">{dayLabel(x.paid_on)}</span>
                    <span className="font-semibold">{formatIQD(x.amount_iqd)}</span>
                    <span className="min-w-0 flex-1 truncate text-[13px] text-faint">{x.note ?? ''}</span>
                    <ActionForm action={deletePartnerPayout} confirm={`حذف تسليم ${formatIQD(x.amount_iqd)}؟ يعود المبلغ إلى المطلوب.`}>
                      <input type="hidden" name="partner_id" value={partner.id} />
                      <input type="hidden" name="id" value={x.id} />
                      <Submit variant="ghost">حذف</Submit>
                    </ActionForm>
                  </li>
                ))}
              </ul>
            ) : null}
          </Section>

          <Section title="حسب الشهر">
            {months.length ? (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr><th>الشهر</th><th>المشتركون</th><th>الاشتراكات</th><th>قيمة الاشتراكات</th><th>الحصة</th></tr>
                  </thead>
                  <tbody>
                    {months.map((m) => (
                      <tr key={m.month}>
                        <td className="whitespace-nowrap">{monthLabel(m.month)}</td>
                        <td>{formatNumber(m.subscribers)}</td>
                        <td>{formatNumber(m.subscriptions_count)}</td>
                        <td className="whitespace-nowrap">{formatIQD(m.sales_amount_iqd)}</td>
                        <td className="whitespace-nowrap font-semibold">{formatIQD(m.earned_iqd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-[14px] text-muted">لا اشتراكات عن طريق هذه الجهة بعد.</p>
            )}
          </Section>
        </div>

        <div className="space-y-6">
          <Section title="حسابات المشاهدة">
            <p className="mb-3 text-[13px] text-muted">
              يدخل المسؤول من رابط لوحة الويب بالبريد وكلمة المرور، ويرى لجهته فقط: عدد المشتركين، والنسبة، والمبلغ المطلوب، والتسليمات. بلا أسماء طلاب أو هواتف أو طلبات، ولا يستطيع تنفيذ أي إجراء.
            </p>
            {(accounts ?? []).length ? (
              <ul className="mb-4 divide-y divide-rule">
                {(accounts as Account[]).map((a) => (
                  <li key={a.user_id} className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex-1 font-semibold">{a.display_name}</span>
                      {a.is_active ? <Pill tone="success">فعال</Pill> : <Pill tone="danger">معطّل</Pill>}
                    </div>
                    <p className="text-[13px] text-muted"><Ltr>{a.email}</Ltr> — منذ {formatDate(a.created_at)}</p>
                    <div className="mt-2 flex flex-wrap items-start gap-3">
                      <ActionForm action={setPartnerAccountActive} confirm={a.is_active ? 'تعطيل الحساب؟ لن يستطيع الدخول حتى تعيد تفعيله.' : undefined}>
                        <input type="hidden" name="user_id" value={a.user_id} />
                        <input type="hidden" name="partner_id" value={partner.id} />
                        <input type="hidden" name="active" value={a.is_active ? '0' : '1'} />
                        <Submit variant="outline">{a.is_active ? 'تعطيل' : 'تفعيل'}</Submit>
                      </ActionForm>
                      <details>
                        <summary className="cursor-pointer text-[13px] text-ink">كلمة مرور جديدة</summary>
                        <ActionForm action={resetPartnerPassword} resetOnSuccess className="mt-2 flex flex-wrap items-end gap-2">
                          <input type="hidden" name="user_id" value={a.user_id} />
                          <Input label="كلمة مرور مؤقتة" name="password" type="password" minLength={10} required autoComplete="new-password" ltr />
                          <Submit variant="outline">تعيين</Submit>
                        </ActionForm>
                      </details>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-4 text-[14px] text-muted">لا حسابات بعد.</p>
            )}
            <ActionForm action={createPartnerAccount} resetOnSuccess className="space-y-3 rounded-lg border border-rule p-4">
              <input type="hidden" name="partner_id" value={partner.id} />
              <Input label="اسم المسؤول" name="display_name" required maxLength={80} />
              <Input label="البريد الإلكتروني" name="email" type="email" required ltr />
              <Input label="كلمة مرور أولية" name="password" type="password" minLength={10} required autoComplete="new-password" ltr hint="10 أحرف على الأقل. لا تُحفظ في التطبيق ولا تُعرض بعد الإنشاء." />
              <Submit variant="outline">إنشاء حساب المشاهدة</Submit>
            </ActionForm>
          </Section>

          <Section title="بيانات الجهة">
            <ActionForm action={updatePartner} className="space-y-4">
              <input type="hidden" name="id" value={partner.id} />
              <PartnerFields p={partner} proPrice={price} />
              <p className="text-[12px] text-muted">تغيير النسبة يسري على الاشتراكات الجديدة فقط؛ العمليات السابقة تحتفظ بنسبتها. إيقاف الجهة يخفيها من الاختيار ولا يمس اشتراكات قائمة.</p>
              <Submit>حفظ</Submit>
            </ActionForm>
          </Section>
        </div>
      </div>
    </>
  );
}
