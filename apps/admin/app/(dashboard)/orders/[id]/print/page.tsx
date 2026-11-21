import { notFound } from 'next/navigation';
import { FULFILLMENT_LABELS, PRINT_LABELS, formatDateTime, formatIQD, formatPhoneForDisplay, type OrderDetailAdmin } from '@/lib/types';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { PrintButton } from './PrintButton';

export default async function PrintSummary({ params }: { params: Promise<{ id: string }> }) {
  await requirePermPage('orders');
  const { id } = await params;
  const supabase = await createClient();
  const [{ data }, { data: settings }] = await Promise.all([
    supabase.from('orders').select('*, profiles(full_name, phone), order_items(*), order_files(*)').eq('id', id).maybeSingle(),
    supabase.from('store_settings').select('name, phone, address').single(),
  ]);
  if (!data) notFound();
  const o = data as unknown as OrderDetailAdmin;
  const addr = o.address_snapshot as Record<string, string | null> | null;

  return (
    <article className="mx-auto max-w-2xl bg-sheet p-8 text-[14px] print:p-0">
      <div className="no-print mb-6 flex justify-end">
        <PrintButton />
      </div>
      <header className="flex items-start justify-between border-b-2 border-ink pb-4">
        <div>
          <p className="font-display text-[22px]">{settings?.name}</p>
          <p className="text-muted">{settings?.address}</p>
          <p className="text-muted"><bdi className="ltr">{settings?.phone}</bdi></p>
        </div>
        <div className="text-end">
          <p className="text-muted">ملخص الطلب</p>
          <p className="font-display text-[26px]"><bdi className="ltr">{o.order_number}</bdi></p>
          <p className="text-muted">{formatDateTime(o.created_at)}</p>
        </div>
      </header>
      <section className="grid grid-cols-2 gap-4 border-b border-rule py-4">
        <div>
          <p className="text-muted">المستلم</p>
          <p className="font-semibold">{o.recipient_name}</p>
          <p><bdi className="ltr">{formatPhoneForDisplay(o.recipient_phone)}</bdi></p>
        </div>
        <div>
          <p className="text-muted">{FULFILLMENT_LABELS[o.fulfillment]}</p>
          {addr ? <p>{[addr.governorate, addr.area, addr.address_line].filter(Boolean).join('، ')}</p> : <p>من المكتب</p>}
          {addr?.landmark ? <p className="text-muted">قرب: {addr.landmark}</p> : null}
        </div>
      </section>
      <table className="tbl my-4">
        <thead>
          <tr><th>العنصر</th><th>التفاصيل</th><th>المبلغ</th></tr>
        </thead>
        <tbody>
          {[...o.order_items].sort((a, b) => a.sort - b.sort).map((it) => (
            <tr key={it.id}>
              <td className="font-medium">{it.name_snapshot}{it.kind !== 'print' && it.quantity > 1 ? ` × ${it.quantity}` : ''}</td>
              <td className="text-[13px]">
                {it.print_config
                  ? `${it.print_config.paper_size}، ${PRINT_LABELS.color_mode[it.print_config.color_mode]}، ${PRINT_LABELS.sides[it.print_config.sides]}، ${it.print_config.copies} نسخة${it.print_config.page_range ? `، ص ${it.print_config.page_range}` : ''}`
                  : Object.values(it.fields ?? {}).join('، ')}
                {it.notes ? <div>ملاحظة: {it.notes}</div> : null}
              </td>
              <td className="whitespace-nowrap">{it.line_total_iqd == null ? 'حسب العرض' : formatIQD(it.line_total_iqd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ms-auto w-64 space-y-1">
        <div className="flex justify-between"><span>المجموع</span><span>{formatIQD(o.subtotal_iqd)}</span></div>
        {o.pro_discount_iqd ? <div className="flex justify-between"><span>خصم Pro</span><span>−{formatIQD(o.pro_discount_iqd)}</span></div> : null}
        {o.fulfillment === 'delivery' ? <div className="flex justify-between"><span>التوصيل</span><span>{formatIQD(o.delivery_fee_iqd)}</span></div> : null}
        {o.delivery_discount_iqd ? <div className="flex justify-between"><span>توصيل مجاني مع Pro</span><span>−{formatIQD(o.delivery_discount_iqd)}</span></div> : null}
        <div className="flex justify-between border-t border-ink pt-1 text-[16px] font-bold"><span>الإجمالي</span><span>{formatIQD(o.total_iqd)}</span></div>
        <p className="text-[12px] text-muted">الدفع نقدًا عند الاستلام</p>
      </div>
      {o.customer_notes ? <p className="mt-6 border-t border-rule pt-3">ملاحظات: {o.customer_notes}</p> : null}
    </article>
  );
}
