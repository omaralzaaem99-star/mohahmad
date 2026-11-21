import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  FULFILLMENT_LABELS,
  ORDER_STATUS_LABELS,
  PRINT_LABELS,
  allowedNextStatuses,
  formatBytes,
  formatDateTime,
  formatIQD,
  formatPhoneForDisplay,
  type OrderDetailAdmin,
} from '@/lib/types';
import { can, requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Submit } from '@/components/forms';
import { Ltr, Notice, PaymentBadge, QuoteBadge, Section, StatusBadge } from '@/components/ui';
import { addInternalNote, recordPayment, replyMessage, setEta, updateStatus } from '../actions';
import { QuoteBuilder } from './QuoteBuilder';
import { MarkMessagesRead } from './MarkMessagesRead';
import { StorySection } from './StorySection';

const FIELD_LABELS: Record<string, string> = { title: 'العنوان', due_date: 'الموعد المطلوب', occasion: 'المناسبة', card_text: 'نص البطاقة', details: 'تفاصيل', size: 'المقاس' };

export default async function OrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const access = await requirePermPage('orders');
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase
    .from('orders')
    .select('*, profiles(full_name, phone), order_items(*), order_files(*), order_status_history(*), quotes!quotes_order_id_fkey(*, quote_items(*)), messages(*), internal_order_notes(*), payments(*)')
    .eq('id', id)
    .maybeSingle();
  if (!data) notFound();
  const o = data as unknown as OrderDetailAdmin;
  const { data: onlineRows } = await supabase
    .from('online_payments')
    .select('id, status, amount_iqd, paid_amount_iqd, gateway_provider, gateway_txn_id, is_live, error_message, created_at, paid_at')
    .eq('order_id', id)
    .order('created_at', { ascending: false })
    .limit(5);
  const online = (onlineRows ?? []) as {
    id: string; status: string; amount_iqd: number; paid_amount_iqd: number | null; gateway_provider: string | null;
    gateway_txn_id: string | null; is_live: boolean | null; error_message: string | null; created_at: string; paid_at: string | null;
  }[];
  const isOnline = (o as { payment_method?: string }).payment_method === 'online';
  const { data: storyRows } = await supabase.from('story_requests').select('*, story_preview_files(*)').eq('order_id', id).order('created_at');
  const stories = (storyRows ?? []) as unknown as Parameters<typeof StorySection>[0]['r'][];

  const items = [...o.order_items].sort((a, b) => a.sort - b.sort);
  const quotes = [...o.quotes].sort((a, b) => b.version - a.version);
  const history = [...o.order_status_history].sort((a, b) => a.id - b.id);
  const messages = [...o.messages].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const unreadIds = messages.filter((m) => m.sender_role === 'customer' && !m.read_at).map((m) => m.id);
  const notes = [...o.internal_order_notes].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const next = allowedNextStatuses(o.status, o.fulfillment);
  const canQuote = can(access, 'quotes') && ['pending_review', 'awaiting_customer_approval', 'confirmed'].includes(o.status);
  const addr = o.address_snapshot as Record<string, string | number | null> | null;
  const etaLocal = o.expected_ready_at
    ? new Date(new Date(o.expected_ready_at).getTime() + 3 * 3600_000).toISOString().slice(0, 16)
    : '';

  return (
    <>
      {/* رأس الطلب كتذكرة شغل — نفس هوية التطبيق */}
      <div className="sheet mb-6 overflow-hidden">
        <div className="flex flex-wrap items-start gap-4 p-5">
          <div className="min-w-0 flex-1">
            <Link href="/orders" className="text-[13px] text-muted hover:underline">الطلبات</Link>
            <h1 className="font-display text-[32px] leading-tight text-ink">
              <Ltr>{o.order_number}</Ltr>
            </h1>
            <p className="text-[14px] text-muted">
              {formatDateTime(o.created_at)} — {FULFILLMENT_LABELS[o.fulfillment]} — {isOnline ? 'دفع إلكتروني (SwiftPay)' : 'الدفع عند الاستلام'}
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <StatusBadge status={o.status} stamp />
            <PaymentBadge status={o.payment_status} />
          </div>
        </div>
        <div className="perforation" />
        <div className="grid gap-4 p-5 sm:grid-cols-4">
          <div>
            <p className="text-[12px] text-muted">الزبون</p>
            {o.user_id ? (
              <Link href={`/customers/${o.user_id}`} className="font-semibold text-ink hover:underline">{o.profiles?.full_name ?? 'زبون'}</Link>
            ) : (
              <span className="font-semibold">حساب محذوف</span>
            )}
            <div><Ltr className="text-[13px] text-muted">{formatPhoneForDisplay(o.profiles?.phone)}</Ltr></div>
          </div>
          <div>
            <p className="text-[12px] text-muted">المستلم</p>
            <p className="font-semibold">{o.recipient_name}</p>
            <Ltr className="text-[13px] text-muted">{formatPhoneForDisplay(o.recipient_phone)}</Ltr>
          </div>
          <div>
            <p className="text-[12px] text-muted">{o.total_is_final ? 'الإجمالي' : 'الإجمالي (غير نهائي)'}</p>
            <p className="font-display text-[24px]">{formatIQD(o.total_iqd)}</p>
            {o.pro_applied ? (
              <p className="text-[12px] text-gold-text">
                مشترك Pro{o.pro_discount_iqd ? ` — خصم ${formatIQD(o.pro_discount_iqd)} من ${formatIQD(o.subtotal_iqd)}` : ''}
              </p>
            ) : null}
            {o.fulfillment === 'delivery' ? (
              <p className="text-[12px] text-muted">
                {o.delivery_discount_iqd ? `التوصيل ${formatIQD(o.delivery_fee_iqd)} — مجاني مع Pro` : `منها توصيل ${formatIQD(o.delivery_fee_iqd)}`}
              </p>
            ) : null}
          </div>
          <div className="flex items-end justify-end gap-2">
            <Link href={`/orders/${o.id}/print`} className="btn-outline" target="_blank">طباعة ملخص</Link>
          </div>
        </div>
      </div>

      {o.needs_quote && !o.total_is_final ? (
        <div className="mb-6">
          <Notice tone="attention">هذا الطلب فيه عناصر تحتاج تسعيرًا. أرسل عرض سعر للزبون قبل التأكيد.</Notice>
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          {stories.map((r) => (
            <StorySection key={r.id} r={r} orderId={o.id} orderStatus={o.status} />
          ))}
          <Section title="العناصر والملفات">
            <ul className="divide-y divide-rule">
              {items.map((it) => {
                const files = o.order_files.filter((f) => f.order_item_id === it.id);
                const snap = it.options_snapshot as Record<string, unknown>;
                return (
                  <li key={it.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">
                          {it.kind === 'print' ? 'طباعة: ' : it.kind === 'service' ? 'خدمة: ' : ''}
                          {it.name_snapshot}
                          {it.kind !== 'print' && it.quantity > 1 ? ` × ${it.quantity}` : ''}
                        </p>
                        {it.print_config ? (
                          <p className="text-[13px] text-muted">
                            {it.print_config.paper_size}، {PRINT_LABELS.color_mode[it.print_config.color_mode]}، {PRINT_LABELS.sides[it.print_config.sides]}، {it.print_config.paper_type}، {it.print_config.copies} نسخة
                            {it.print_config.page_range ? `، الصفحات ${it.print_config.page_range}` : '، كل الصفحات'}
                            {it.print_config.page_count ? ` (الملف ${it.print_config.page_count} صفحة)` : ''}
                          </p>
                        ) : null}
                        {!it.needs_quote && it.kind === 'print' && snap?.sheets ? (
                          <p className="text-[12px] text-faint">
                            {String(snap.printed_pages)} صفحة مطبوعة، {String(snap.sheets)} ورقة، أساس السعر: {PRINT_LABELS.basis[snap.basis as 'per_page']}
                          </p>
                        ) : null}
                        {[...((snap?.extras as { label: string }[]) ?? []), ...((snap?.finishing as { label: string }[]) ?? [])].map((x, i) => (
                          <p key={i} className="text-[13px] text-muted">+ {x.label}</p>
                        ))}
                        {Object.entries(snap ?? {})
                          .filter(([, v]) => v && typeof v === 'object' && 'group' in (v as object))
                          .map(([k, v]) => (
                            <p key={k} className="text-[13px] text-muted">{(v as { group: string; label: string }).group}: {(v as { label: string }).label}</p>
                          ))}
                        {Object.entries(it.fields ?? {}).map(([k, v]) => (
                          <p key={k} className="text-[13px]"><span className="text-muted">{FIELD_LABELS[k] ?? k}:</span> {v}</p>
                        ))}
                        {it.notes ? <p className="mt-1 rounded bg-paper px-2 py-1 text-[13px]">ملاحظة الزبون: {it.notes}</p> : null}
                        {it.pricing_note ? <p className="text-[13px] text-gold-text">{it.pricing_note}</p> : null}
                      </div>
                      <div className="text-end">
                        <p className="whitespace-nowrap font-semibold">{it.line_total_iqd == null ? <span className="text-gold-text">يحتاج تسعير</span> : formatIQD(it.line_total_iqd)}</p>
                        {o.pro_applied && it.pro_discount_pct > 0 ? (
                          <p className="whitespace-nowrap text-[12px] text-gold-text">
                            {it.pro_discount_iqd != null
                              ? `Pro −${it.pro_discount_pct}%: ${formatIQD((it.line_total_iqd ?? 0) - it.pro_discount_iqd)}`
                              : `Pro −${it.pro_discount_pct}% بعد التسعير`}
                          </p>
                        ) : o.pro_applied ? (
                          <p className="text-[12px] text-faint">غير مشمول بخصم Pro</p>
                        ) : null}
                      </div>
                    </div>
                    {files.length ? (
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {files.map((f) => (
                          <li key={f.id} className="flex items-center gap-2 rounded-lg border border-rule bg-paper px-3 py-1.5 text-[13px]">
                            <span className="max-w-56 truncate">{f.original_name}</span>
                            <span className="text-faint">{formatBytes(f.size_bytes)}{f.page_count ? ` — ${f.page_count} ص` : ''}</span>
                            {f.status === 'deleted' ? (
                              <span className="text-faint">حُذف حسب سياسة الاحتفاظ</span>
                            ) : (
                              <>
                                <a href={`/admin/files/${f.id}`} target="_blank" rel="noreferrer" className="text-ink underline-offset-4 hover:underline">فتح</a>
                                <a href={`/admin/files/${f.id}?download=1`} className="text-ink underline-offset-4 hover:underline">تنزيل</a>
                              </>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {o.customer_notes ? <p className="mt-4 rounded-lg bg-gold-soft px-3 py-2 text-[14px]">ملاحظات الطلب: {o.customer_notes}</p> : null}
          </Section>

          {canQuote ? (
            <Section title={quotes.length ? 'إرسال عرض سعر جديد' : 'عرض السعر'}>
              <QuoteBuilder
                orderId={o.id}
                isRevision={quotes.some((q) => q.status === 'sent' || q.status === 'accepted')}
                deliveryFee={o.delivery_fee_iqd}
                pro={o.pro_applied}
                initial={items.map((it) => ({
                  pct: o.pro_applied ? it.pro_discount_pct : 0,
                  order_item_id: it.id,
                  desc: it.kind === 'print' ? `طباعة ${it.name_snapshot}` : it.name_snapshot,
                  qty: it.kind === 'print' ? 1 : it.quantity,
                  unit: it.unit_price_iqd,
                }))}
              />
            </Section>
          ) : null}

          {quotes.length ? (
            <Section title="سجل عروض الأسعار">
              <ul className="space-y-4">
                {quotes.map((q) => (
                  <li key={q.id} className="rounded-lg border border-rule p-4">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="font-semibold">النسخة {q.version}</span>
                      <QuoteBadge status={q.status} />
                      <span className="text-[13px] text-muted">أُرسل {formatDateTime(q.sent_at)}</span>
                      <span className="flex-1" />
                      <span className="font-display text-[18px]">{formatIQD(q.total_iqd)}</span>
                    </div>
                    {q.pro_discount_iqd || q.delivery_discount_iqd ? (
                      <p className="mb-1 text-[13px] text-gold-text">
                        قبل الخصم {formatIQD(q.subtotal_iqd + q.delivery_fee_iqd)}
                        {q.pro_discount_iqd ? ` — خصم Pro ${formatIQD(q.pro_discount_iqd)}` : ''}
                        {q.delivery_discount_iqd ? ' — توصيل مجاني مع Pro' : ''}
                      </p>
                    ) : null}
                    <ul className="text-[13px] text-muted">
                      {[...(q.quote_items ?? [])].sort((a, b) => a.sort - b.sort).map((qi) => (
                        <li key={qi.id}>{qi.description} — {qi.quantity} × {formatIQD(qi.unit_price_iqd)}</li>
                      ))}
                    </ul>
                    {q.response_note ? <p className="mt-2 text-[13px]">رد الزبون: {q.response_note}</p> : null}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          <Section title="المراسلة مع الزبون">
            {unreadIds.length ? <MarkMessagesRead key={unreadIds.join(',')} orderId={o.id} /> : null}
            <ul className="mb-4 space-y-3">
              {messages.length ? (
                messages.map((m) => (
                  <li key={m.id} className={`max-w-[85%] rounded-xl px-3 py-2 text-[14px] ${m.sender_role === 'customer' ? 'bg-raised' : 'ms-auto bg-ink text-on-ink'}`}>
                    <p className="whitespace-pre-wrap">{m.body}</p>
                    <p className={`mt-1 text-[11px] ${m.sender_role === 'customer' ? 'text-muted' : 'text-on-ink/70'}`}>
                      {m.sender_role === 'customer' ? 'الزبون' : 'المكتب'} — {formatDateTime(m.created_at)}
                      {unreadIds.includes(m.id) ? <span className="ms-2 rounded-full bg-gold px-2 font-semibold text-on-gold">جديدة</span> : null}
                    </p>
                  </li>
                ))
              ) : (
                <li className="text-[14px] text-muted">لا توجد رسائل.</li>
              )}
            </ul>
            {can(access, 'messages') ? (
              <ActionForm action={replyMessage} resetOnSuccess className="flex flex-col gap-2">
                <input type="hidden" name="order_id" value={o.id} />
                <textarea name="body" rows={2} className="field" placeholder="ردك على الزبون — يصله إشعار" required maxLength={2000} />
                <div><Submit>إرسال</Submit></div>
              </ActionForm>
            ) : null}
          </Section>
        </div>

        <div className="space-y-6">
          <Section title="تحديث الحالة">
            {next.length ? (
              <ActionForm action={updateStatus} resetOnSuccess className="space-y-3">
                <input type="hidden" name="order_id" value={o.id} />
                <fieldset className="space-y-2">
                  <legend className="label">الحالة التالية</legend>
                  {next.map((s) => (
                    <label key={s} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-rule px-3 has-[:checked]:border-ink has-[:checked]:bg-paper">
                      <input type="radio" name="to" value={s} required className="accent-[var(--color-ink)]" />
                      <span className={s === 'cancelled' ? 'text-danger' : ''}>{ORDER_STATUS_LABELS[s]}</span>
                      {s === 'confirmed' && !o.total_is_final ? <span className="text-[12px] text-gold-text">(يحتاج عرضًا مقبولًا)</span> : null}
                    </label>
                  ))}
                </fieldset>
                <textarea name="note" rows={2} className="field" placeholder="ملاحظة تظهر للزبون (مطلوبة عند الإلغاء)" />
                <Submit>تحديث وإبلاغ الزبون</Submit>
              </ActionForm>
            ) : (
              <p className="text-[14px] text-muted">{o.status === 'awaiting_customer_approval' ? 'بانتظار رد الزبون على العرض.' : 'الطلب في حالة نهائية.'}</p>
            )}
          </Section>

          <Section title="الموعد المتوقع">
            <ActionForm action={setEta} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="order_id" value={o.id} />
              <input type="datetime-local" name="eta" defaultValue={etaLocal} className="field flex-1" dir="ltr" aria-label="الموعد المتوقع" />
              <Submit variant="outline">حفظ</Submit>
            </ActionForm>
          </Section>

          <Section title="الدفع">
            <p className="mb-3 text-[14px]">{isOnline ? 'إلكتروني عبر SwiftPay' : 'نقدًا عند الاستلام'} — <PaymentBadge status={o.payment_status} /></p>
            {isOnline && o.payment_status === 'unpaid' && o.status !== 'cancelled' ? (
              <p className="mb-3 text-[13px] text-muted">لا يبدأ التجهيز قبل الدفع. يدفع الزبون من التطبيق، ويتحول الطلب إلى «مدفوع» تلقائيًا عند وصول إشعار SwiftPay.</p>
            ) : null}
            {isOnline && o.payment_status === 'paid' && o.status !== 'completed' ? (
              <p className="mb-3 text-[13px] text-muted">إن ألغيت الطلب، أعد المبلغ من لوحة SwiftPay؛ يصل إشعار الاسترداد هنا تلقائيًا.</p>
            ) : null}
            {online.length ? (
              <ul className="mb-3 space-y-1 text-[13px]">
                {online.map((p) => (
                  <li key={p.id} className="flex flex-wrap gap-2 rounded-lg bg-raised px-3 py-2">
                    <span className="font-semibold">{({ creating: 'جارٍ الإنشاء', pending: 'رابط مفتوح', succeeded: 'مدفوع', refunded: 'مسترد', expired: 'منتهٍ', error: 'خطأ' } as Record<string, string>)[p.status] ?? p.status}</span>
                    <span>{formatIQD(p.paid_amount_iqd ?? p.amount_iqd)}</span>
                    {p.gateway_provider ? <span className="text-muted">{p.gateway_provider}</span> : null}
                    {p.gateway_txn_id ? <span dir="ltr" className="font-mono text-faint">{p.gateway_txn_id}</span> : null}
                    {p.is_live === false ? <span className="text-faint">تجريبي</span> : null}
                    {p.error_message ? <span className="text-danger">{p.error_message}</span> : null}
                    <span className="ms-auto text-faint">{formatDateTime(p.paid_at ?? p.created_at)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {o.status !== 'cancelled' ? (
              <ActionForm action={recordPayment} className="flex flex-wrap gap-2">
                <input type="hidden" name="order_id" value={o.id} />
                {o.payment_status === 'unpaid' ? (
                  <button name="status" value="paid" className="btn-outline" disabled={!o.total_is_final}>تسجيل الدفع ({formatIQD(o.total_iqd)})</button>
                ) : o.payment_status === 'paid' ? (
                  <button name="status" value="refunded" className="btn-danger">تسجيل استرداد</button>
                ) : null}
              </ActionForm>
            ) : null}
          </Section>

          {o.fulfillment === 'delivery' && addr ? (
            <Section title="عنوان التوصيل">
              <p className="text-[14px]">{[addr.governorate, addr.area, addr.address_line].filter(Boolean).join('، ')}</p>
              {addr.landmark ? <p className="text-[13px] text-muted">أقرب نقطة: {addr.landmark}</p> : null}
              {addr.lat && addr.lng ? (
                <a className="mt-2 inline-block text-[13px] text-ink underline" target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${addr.lat},${addr.lng}`}>فتح الموقع على الخريطة</a>
              ) : null}
            </Section>
          ) : null}

          <Section title="ملاحظات داخلية">
            <p className="mb-3 text-[12px] text-muted">لا يراها الزبون أبدًا.</p>
            <ul className="mb-3 space-y-2">
              {notes.map((n) => (
                <li key={n.id} className="rounded-lg bg-gold-soft/60 px-3 py-2 text-[14px]">
                  <p className="whitespace-pre-wrap">{n.body}</p>
                  <p className="text-[11px] text-muted">{formatDateTime(n.created_at)}</p>
                </li>
              ))}
            </ul>
            <ActionForm action={addInternalNote} resetOnSuccess className="space-y-2">
              <input type="hidden" name="order_id" value={o.id} />
              <textarea name="body" rows={2} className="field" placeholder="ملاحظة للفريق" required />
              <Submit variant="outline">إضافة</Submit>
            </ActionForm>
          </Section>

          <Section title="سجل الحالات">
            <ol className="space-y-3 border-s-2 border-rule ps-4">
              {history.map((h) => (
                <li key={h.id} className="relative">
                  <span className="absolute -start-[23px] top-1.5 size-3 rounded-full bg-ink" aria-hidden />
                  <p className="text-[14px] font-medium">{ORDER_STATUS_LABELS[h.to_status]}</p>
                  <p className="text-[12px] text-muted">
                    {formatDateTime(h.created_at)} — {h.actor_role === 'customer' ? 'الزبون' : h.actor_role ? 'المكتب' : 'النظام'}
                  </p>
                  {h.note ? <p className="text-[13px]">{h.note}</p> : null}
                </li>
              ))}
            </ol>
          </Section>
        </div>
      </div>
    </>
  );
}
