import { formatDateTime, formatIQD, formatNumber } from '@retaj/shared';
import { requireAdminPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Check, Input, Submit } from '@/components/forms';
import { CopyField } from '@/components/CopyField';
import { Notice, PageHeader, Pill, Section } from '@/components/ui';
import { clearPaymentSecret, savePaymentSecret, testPaymentGateway, updatePaymentGateway } from './actions';

type Gateway = {
  enabled: boolean;
  active: boolean;
  api_base_url: string | null;
  has_api_key: boolean;
  api_key_hint: string | null;
  api_key_mode: 'test' | 'live' | null;
  has_webhook_secret: boolean;
  webhook_secret_hint: string | null;
  last_test_at: string | null;
  last_test_ok: boolean | null;
  last_test_message: string | null;
  recent_events: { received_at: string; event: string; is_live: boolean | null; result: string; amount: string | null }[];
  stats: { succeeded: number; pending: number; succeeded_iqd: number };
};

const RESULT: Record<string, { l: string; tone: 'success' | 'danger' | 'attention' | 'neutral' }> = {
  order_paid: { l: 'طلب مدفوع', tone: 'success' },
  pro_approved: { l: 'اشتراك Pro تفعّل', tone: 'success' },
  already_paid: { l: 'مدفوع مسبقًا', tone: 'neutral' },
  duplicate: { l: 'مكرر', tone: 'neutral' },
  failed_attempt: { l: 'محاولة فاشلة', tone: 'attention' },
  underpaid: { l: 'مبلغ أقل — راجع', tone: 'danger' },
  unmatched: { l: 'فاتورة غير معروفة', tone: 'attention' },
  mode_mismatch: { l: 'وضع حقيقي/تجريبي مختلف', tone: 'danger' },
  order_refunded: { l: 'استرداد طلب', tone: 'attention' },
  pro_refunded: { l: 'استرداد Pro', tone: 'attention' },
};
const result = (r: string) =>
  RESULT[r] ?? (r.startsWith('order_already_') || r.startsWith('pro_request_') ? { l: 'دُفع بعد إلغاء/دفع آخر — استرد المبلغ', tone: 'danger' as const } : { l: r, tone: 'neutral' as const });

export default async function PaymentsPage() {
  await requireAdminPage();
  const supabase = await createClient();
  const { data } = await supabase.rpc('admin_payment_gateway');
  const g = data as Gateway | null;
  const webhookUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/swiftpay-webhook`;
  const ready = !!(g?.api_base_url && g.has_api_key && g.has_webhook_secret);

  return (
    <>
      <PageHeader
        title="بوابة الدفع SwiftPay"
        subtitle="الدفع الإلكتروني للطلبات واشتراك Pro. عند التفعيل يصبح الدفع إلكترونيًا فقط ولا يبدأ تجهيز طلب قبل دفعه."
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className={`sheet p-4 ${g?.active ? 'border-2 border-ink' : ''}`}>
          <p className="text-[13px] text-muted">الحالة</p>
          <p className="font-display text-[20px]">{g?.active ? 'الدفع الإلكتروني مفعّل' : 'متوقف — الدفع نقدًا'}</p>
          <p className="text-[12px] text-faint">
            {g?.api_key_mode === 'live' ? 'مفتاح حقيقي (spi_live)' : g?.api_key_mode === 'test' ? 'مفتاح تجريبي (spi_test) — لا تُحصَّل أموال' : 'لا مفتاح بعد'}
          </p>
        </div>
        <div className="sheet p-4">
          <p className="text-[13px] text-muted">مدفوعات ناجحة</p>
          <p className="font-display text-[20px]">{formatNumber(g?.stats.succeeded ?? 0)}</p>
          <p className="text-[12px] text-faint">{formatIQD(g?.stats.succeeded_iqd ?? 0)}</p>
        </div>
        <div className="sheet p-4">
          <p className="text-[13px] text-muted">روابط دفع مفتوحة</p>
          <p className="font-display text-[20px]">{formatNumber(g?.stats.pending ?? 0)}</p>
          <p className="text-[12px] text-faint">بانتظار أن يدفع الزبون</p>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">
          <Section title="1. المفتاح السري (API Key)">
            <p className="mb-3 text-[13px] text-muted">
              من لوحة SwiftPay ← المطورون ← مفاتيح API. يبدأ بـ <span dir="ltr">spi_test_</span> للتجربة أو <span dir="ltr">spi_live_</span> للدفع الحقيقي.
              يُحفظ مشفّرًا في الخادم ولا يُعرض مرة أخرى، ولا يصل للتطبيق أو المتصفح. لا ترسله لأحد في المحادثات.
            </p>
            {g?.has_api_key ? (
              <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg bg-raised px-3 py-2 text-[14px]">
                <span>محفوظ:</span>
                <span dir="ltr" className="font-mono">{g.api_key_hint}</span>
                <Pill tone={g.api_key_mode === 'live' ? 'success' : 'attention'}>{g.api_key_mode === 'live' ? 'حقيقي' : 'تجريبي'}</Pill>
                <ActionForm action={clearPaymentSecret} confirm="حذف المفتاح؟ سيتوقف الدفع الإلكتروني فورًا.">
                  <input type="hidden" name="kind" value="api_key" />
                  <Submit variant="ghost">حذف</Submit>
                </ActionForm>
              </div>
            ) : null}
            <ActionForm action={savePaymentSecret} resetOnSuccess className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="kind" value="api_key" />
              <div className="min-w-0 flex-1">
                <Input label={g?.has_api_key ? 'استبدال المفتاح' : 'المفتاح السري'} name="value" type="password" autoComplete="off" ltr required placeholder="spi_test_…" />
              </div>
              <Submit>حفظ المفتاح</Submit>
            </ActionForm>
          </Section>

          <Section title="2. الإشعارات (Webhooks)">
            <p className="mb-3 text-[13px] text-muted">
              في لوحة SwiftPay ← المطورون ← Webhooks: أضف هذا الرابط، ثم انسخ سر التوقيع الذي يظهر (يبدأ بـ <span dir="ltr">whsec_</span>) والصقه هنا.
              بهذا الإشعار وحده يتأكد النظام من الدفع: يتحقق من توقيعه ثم يعلّم الطلب مدفوعًا أو يفعّل اشتراك Pro.
            </p>
            <div className="mb-4">
              <CopyField label="رابط الإشعارات (انسخه إلى SwiftPay)" value={webhookUrl} />
            </div>
            {g?.has_webhook_secret ? (
              <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg bg-raised px-3 py-2 text-[14px]">
                <span>محفوظ:</span>
                <span dir="ltr" className="font-mono">{g.webhook_secret_hint}</span>
                <ActionForm action={clearPaymentSecret} confirm="حذف سر التوقيع؟ سيتوقف الدفع الإلكتروني فورًا.">
                  <input type="hidden" name="kind" value="webhook_secret" />
                  <Submit variant="ghost">حذف</Submit>
                </ActionForm>
              </div>
            ) : null}
            <ActionForm action={savePaymentSecret} resetOnSuccess className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="kind" value="webhook_secret" />
              <div className="min-w-0 flex-1">
                <Input label={g?.has_webhook_secret ? 'استبدال سر التوقيع' : 'سر التوقيع'} name="value" type="password" autoComplete="off" ltr required placeholder="whsec_…" />
              </div>
              <Submit>حفظ السر</Submit>
            </ActionForm>
            <p className="mt-3 text-[12px] text-faint">اختر في SwiftPay هذه الأحداث: payment.succeeded، invoice.paid، payment.failed، payment.refunded.</p>
          </Section>

          <Section title="3. عنوان الواجهة والتفعيل">
            <ActionForm action={updatePaymentGateway} className="space-y-4">
              <Input
                label="عنوان واجهة SwiftPay (API Base URL)"
                name="api_base_url"
                defaultValue={g?.api_base_url ?? ''}
                placeholder="https://…"
                ltr
                hint="يظهر في لوحة SwiftPay بجانب مفاتيح API (التوثيق لا يذكره). يبدأ بـ https://"
              />
              <Check label="تفعيل الدفع الإلكتروني (يوقف الدفع النقدي للطلبات الجديدة)" name="enabled" defaultChecked={g?.enabled} />
              {!ready ? <Notice tone="attention">لا يمكن التفعيل قبل حفظ المفتاح وسر التوقيع والعنوان.</Notice> : null}
              <Submit>حفظ</Submit>
            </ActionForm>
            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-rule pt-4">
              <ActionForm action={testPaymentGateway}>
                <Submit variant="outline">اختبار الاتصال</Submit>
              </ActionForm>
              {g?.last_test_at ? (
                <span className={`text-[13px] ${g.last_test_ok ? 'text-success' : 'text-danger'}`}>
                  {g.last_test_message} — {formatDateTime(g.last_test_at)}
                </span>
              ) : (
                <span className="text-[13px] text-faint">لم يُختبر بعد.</span>
              )}
            </div>
          </Section>
        </div>

        <div className="space-y-6">
          <Section title="طريقة العمل">
            <ol className="list-decimal space-y-2 ps-5 text-[14px]">
              <li>الزبون يضغط «ادفع الآن» في الطلب (بعد تحديد سعره النهائي) أو في طلب اشتراك Pro.</li>
              <li>الخادم ينشئ فاتورة SwiftPay بالمبلغ من قاعدة البيانات ويفتح صفحة الدفع للزبون.</li>
              <li>بعد الدفع ترسل SwiftPay إشعارًا موقّعًا؛ يُعلَّم الطلب «مدفوع» أو يتفعّل اشتراك Pro وحصة الجهة تلقائيًا.</li>
              <li>لا يبدأ تجهيز طلب إلكتروني قبل الدفع. الاسترداد يتم من لوحة SwiftPay ويصل إشعاره هنا تلقائيًا.</li>
            </ol>
            <p className="mt-3 text-[12px] text-faint">ابدأ بمفتاح spi_test_ وجرّب طلبًا كاملًا، ثم استبدله بمفتاح spi_live_.</p>
          </Section>

          <Section title="آخر الإشعارات">
            {g?.recent_events.length ? (
              <ul className="divide-y divide-rule">
                {g.recent_events.map((e, i) => {
                  const r = result(e.result);
                  return (
                    <li key={i} className="flex flex-wrap items-center gap-2 py-2 text-[13px]">
                      <span dir="ltr" className="font-mono text-muted">{e.event}</span>
                      <Pill tone={r.tone}>{r.l}</Pill>
                      {e.amount ? <span>{formatIQD(Number(e.amount))}</span> : null}
                      {e.is_live === false ? <span className="text-faint">تجريبي</span> : null}
                      <span className="ms-auto text-faint">{formatDateTime(e.received_at)}</span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[14px] text-muted">لم يصل أي إشعار بعد.</p>
            )}
          </Section>
        </div>
      </div>
    </>
  );
}
