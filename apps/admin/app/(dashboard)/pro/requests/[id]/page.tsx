import Link from 'next/link';
import { notFound } from 'next/navigation';
import { describeFreeDelivery, formatDate, formatDateTime, formatIQD, formatPhoneForDisplay, formatProDuration, type ProTerms } from '@retaj/shared';
import { can, requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Input, Submit } from '@/components/forms';
import { Ltr, Notice, PageHeader, ProRequestBadge, ProStateBadge, Section } from '@/components/ui';
import { approveProRequest, refundProRequest, rejectProRequest } from '../../actions';

type Review = {
  request: {
    id: string;
    ref_number: string;
    kind: 'new' | 'renewal';
    status: 'pending_payment' | 'approved' | 'rejected' | 'cancelled';
    price_iqd: number;
    duration_days: number;
    commission_pct: number;
    commission_iqd: number;
    created_at: string;
    paid_amount_iqd: number | null;
    payment_note: string | null;
    decided_at: string | null;
    decided_by_name: string | null;
    reject_reason: string | null;
    period_start: string | null;
    period_end: string | null;
    refunded_at: string | null;
    refunded_by_name: string | null;
    refund_amount_iqd: number | null;
    refund_reason: string | null;
    partner_name: string;
    partner_active: boolean;
    plan_version: number;
  };
  customer: { id: string; full_name: string | null; phone: string | null; email: string | null } | null;
  subscription: { status: 'active' | 'cancelled'; expires_at: string; partner_name: string; is_active_now: boolean } | null;
  proposed: { period_start: string; period_end: string; extends_active: boolean } | null;
  terms: ProTerms;
  previous_sales: number;
};

export default async function ProRequestReview({ params }: { params: Promise<{ id: string }> }) {
  const access = await requirePermPage('subscriptions');
  const { id } = await params;
  const supabase = await createClient();
  const [{ data, error }, { data: storeRow }] = await Promise.all([
    supabase.rpc('admin_pro_request', { p_request_id: id }),
    supabase.from('store_settings').select('online_payment_active').single(),
  ]);
  const onlineActive = !!(storeRow as { online_payment_active?: boolean } | null)?.online_payment_active;
  if (error || !data) notFound();
  const r = data as Review;
  const q = r.request;
  const subState = r.subscription ? (r.subscription.status === 'cancelled' ? 'cancelled' : r.subscription.is_active_now ? 'active' : 'expired') : 'none';
  const delivery = describeFreeDelivery(r.terms);

  return (
    <>
      <PageHeader
        title={`طلب اشتراك ${q.ref_number}`}
        subtitle={`${q.kind === 'renewal' ? 'تجديد' : 'اشتراك جديد'} — أُرسل ${formatDateTime(q.created_at)}`}
        actions={<><ProRequestBadge status={q.status} refunded={!!q.refunded_at} /><Link href="/pro/requests" className="btn-outline">كل الطلبات</Link></>}
      />

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-6">
          <Section title="الزبون">
            {r.customer ? (
              <dl className="grid gap-3 text-[14px] sm:grid-cols-3">
                <div><dt className="text-muted">الاسم</dt><dd className="font-semibold">{r.customer.full_name ?? '—'}</dd></div>
                <div><dt className="text-muted">الهاتف</dt><dd><Ltr>{formatPhoneForDisplay(r.customer.phone)}</Ltr></dd></div>
                <div><dt className="text-muted">البريد</dt><dd><Ltr>{r.customer.email ?? '—'}</Ltr></dd></div>
                <div><dt className="text-muted">الاشتراك الحالي</dt><dd><ProStateBadge state={subState} />{r.subscription ? <span className="ms-2 text-muted">حتى {formatDate(r.subscription.expires_at)}</span> : null}</dd></div>
                <div><dt className="text-muted">عمليات سابقة</dt><dd>{r.previous_sales}</dd></div>
                {can(access, 'customers') ? <div className="flex items-end"><Link className="text-ink underline-offset-4 hover:underline" href={`/customers/${r.customer.id}`}>ملف الزبون</Link></div> : null}
              </dl>
            ) : (
              <Notice tone="danger">حُذف حساب الزبون. ارفض الطلب.</Notice>
            )}
          </Section>

          <Section title="نسخة العملية (محفوظة وقت الطلب)">
            <table className="tbl">
              <tbody>
                <tr><th className="w-1/2">سعر الاشتراك</th><td className="font-semibold">{formatIQD(q.price_iqd)}</td></tr>
                <tr><th>المدة</th><td>{formatProDuration(q.duration_days)} ({q.duration_days} يومًا)</td></tr>
                <tr><th>الجهة</th><td>{q.partner_name}{!q.partner_active ? ' — موقوفة حاليًا' : ''}</td></tr>
                <tr><th>حصة الجهة {Number(q.commission_pct)}%</th><td>{formatIQD(q.commission_iqd)}</td></tr>
                <tr><th>المتبقي لريتاج قبل المصاريف</th><td>{formatIQD(q.price_iqd - q.commission_iqd)}</td></tr>
                <tr><th>إصدار الشروط</th><td>الإصدار {q.plan_version} — خصم {r.terms.default_pct}% افتراضيًا{delivery ? `، ${delivery}` : ''}</td></tr>
              </tbody>
            </table>
            <p className="mt-2 text-[12px] text-muted">تغيير السعر أو نسبة الجهة لاحقًا لا يغير هذه الأرقام.</p>
          </Section>
        </div>

        <div className="space-y-6">
          {q.status === 'pending_payment' && r.customer ? (
            <>
              <Section title="تأكيد استلام المبلغ وتفعيل الاشتراك">
                {onlineActive ? (
                  <p className="mb-3 rounded-lg bg-gold-soft px-3 py-2 text-[13px]">
                    الدفع الإلكتروني مفعّل: يتفعّل هذا الطلب تلقائيًا حين يدفع الزبون عبر SwiftPay. أكّد يدويًا فقط إن استلمت المبلغ نقدًا فعلًا، حتى لا يُحصَّل مرتين.
                  </p>
                ) : null}
                {r.proposed ? (
                  <p className="mb-3 text-[14px]">
                    {r.proposed.extends_active ? 'الاشتراك فعال: تُضاف المدة إلى تاريخ انتهائه.' : 'يبدأ الاشتراك من لحظة التفعيل.'}
                    <br />
                    الفترة: من <strong>{formatDate(r.proposed.period_start)}</strong> إلى <strong>{formatDate(r.proposed.period_end)}</strong>
                  </p>
                ) : null}
                <ActionForm
                  action={approveProRequest}
                  confirm={`تأكيد استلام ${formatIQD(q.price_iqd)} نقدًا من ${r.customer.full_name ?? 'الزبون'} وتفعيل الاشتراك؟ لا يمكن التراجع إلا بالاسترداد.`}
                  className="space-y-3"
                >
                  <input type="hidden" name="id" value={q.id} />
                  <Input label="ملاحظة (اختياري)" name="note" maxLength={500} placeholder="مثال: دفع نقدًا، وصل رقم 214" />
                  <Submit variant="accent">تأكيد استلام {formatIQD(q.price_iqd)} وتفعيل الاشتراك</Submit>
                </ActionForm>
              </Section>
              <Section title="رفض الطلب">
                <ActionForm action={rejectProRequest} className="space-y-3">
                  <input type="hidden" name="id" value={q.id} />
                  <Input label="السبب (يصل للزبون)" name="reason" required minLength={3} maxLength={300} placeholder="مثال: لم يُدفع المبلغ خلال أسبوع" />
                  <Submit variant="outline">رفض الطلب</Submit>
                </ActionForm>
              </Section>
            </>
          ) : null}

          {q.status === 'approved' ? (
            <Section title="الدفع والتفعيل">
              <dl className="space-y-2 text-[14px]">
                <div className="flex justify-between"><dt className="text-muted">المبلغ المستلم</dt><dd>{formatIQD(q.paid_amount_iqd)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">أكده</dt><dd>{q.decided_by_name ?? (q.decided_at ? 'تلقائيًا — دفع إلكتروني SwiftPay' : '—')}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">تاريخ التفعيل</dt><dd>{formatDateTime(q.decided_at)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">الفترة</dt><dd>{formatDate(q.period_start)} — {formatDate(q.period_end)}</dd></div>
                {q.payment_note ? <div className="flex justify-between"><dt className="text-muted">ملاحظة</dt><dd>{q.payment_note}</dd></div> : null}
              </dl>
              {q.refunded_at ? (
                <div className="mt-4">
                  <Notice tone="info">
                    استُرد {formatIQD(q.refund_amount_iqd)} في {formatDateTime(q.refunded_at)} بواسطة {q.refunded_by_name ?? '—'}: {q.refund_reason}. سُجلت تسوية عكسية لحصة الجهة.
                  </Notice>
                </div>
              ) : access.role === 'admin' ? (
                <details className="mt-4">
                  <summary className="cursor-pointer text-[13px] text-danger">استرداد المبلغ</summary>
                  <ActionForm action={refundProRequest} confirm="تسجيل استرداد المبلغ؟ يُحذف ما لم يُستخدم من مدة هذه العملية وتُسجل تسوية عكسية لحصة الجهة." className="mt-3 space-y-3">
                    <input type="hidden" name="id" value={q.id} />
                    <Input label="سبب الاسترداد" name="reason" required minLength={3} maxLength={300} />
                    <Submit variant="danger">تسجيل الاسترداد</Submit>
                  </ActionForm>
                </details>
              ) : null}
            </Section>
          ) : null}

          {q.status === 'rejected' ? (
            <Section title="الرفض">
              <p className="text-[14px]">{q.reject_reason}</p>
              <p className="mt-1 text-[13px] text-muted">{q.decided_by_name ?? '—'} — {formatDateTime(q.decided_at)}</p>
            </Section>
          ) : null}
          {q.status === 'cancelled' ? (
            <Section title="ملغى">
              <p className="text-[14px] text-muted">ألغى الزبون الطلب في {formatDateTime(q.decided_at)}.</p>
            </Section>
          ) : null}
        </div>
      </div>
    </>
  );
}
