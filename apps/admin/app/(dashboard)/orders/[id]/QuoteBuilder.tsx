'use client';
import { useState } from 'react';
import { formatIQD, proUnitDiscount } from '@retaj/shared';
import { ActionForm, Submit } from '@/components/forms';
import { sendQuote } from '../actions';

type Row = { key: number; order_item_id: string; desc: string; qty: number; unit: string; pct: number };

export function QuoteBuilder({
  orderId,
  initial,
  deliveryFee,
  isRevision,
  pro,
}: {
  orderId: string;
  initial: { order_item_id: string; desc: string; qty: number; unit: number | null; pct: number }[];
  deliveryFee: number;
  isRevision: boolean;
  pro: boolean;
}) {
  const [rows, setRows] = useState<Row[]>(
    initial.length
      ? initial.map((r, i) => ({ key: i, order_item_id: r.order_item_id, desc: r.desc, qty: r.qty, unit: r.unit != null ? String(r.unit) : '', pct: r.pct }))
      : [{ key: 0, order_item_id: '', desc: '', qty: 1, unit: '', pct: 0 }],
  );
  const [fee, setFee] = useState(String(deliveryFee));
  const subtotal = rows.reduce((s, r) => s + (Number(r.unit) || 0) * (r.qty || 0), 0);
  // نفس قاعدة الخادم: خصم الوحدة لأسفل × الكمية، فقط للبنود المرتبطة ببند مشمول في الطلب
  const proDiscount = pro ? rows.reduce((s, r) => s + (r.order_item_id ? proUnitDiscount(Number(r.unit) || 0, r.pct) * (r.qty || 0) : 0), 0) : 0;
  const set = (key: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));

  return (
    <ActionForm action={sendQuote} confirm={isRevision ? 'تعديل العرض يتطلب موافقة جديدة من الزبون. متابعة؟' : undefined}>
      <input type="hidden" name="order_id" value={orderId} />
      {isRevision ? <p className="mb-3 rounded-lg bg-gold-soft px-3 py-2 text-[13px] text-gold-text">يوجد عرض سابق. إرسال عرض جديد يحفظ النسخة القديمة ويعيد الطلب لانتظار موافقة الزبون.</p> : null}
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th className="w-1/2">البند</th>
              <th>الكمية</th>
              <th>سعر الوحدة (د.ع)</th>
              <th>المجموع</th>
              <th><span className="sr-only">حذف</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td>
                  <input type="hidden" name="order_item_id" value={r.order_item_id} />
                  <input name="desc" value={r.desc} onChange={(e) => set(r.key, { desc: e.target.value })} className="field" aria-label="وصف البند" required />
                </td>
                <td>
                  <input name="qty" type="number" min={1} value={r.qty} onChange={(e) => set(r.key, { qty: Number(e.target.value) })} className="field w-20" dir="ltr" aria-label="الكمية" />
                </td>
                <td>
                  <input name="unit" type="number" min={0} step={250} value={r.unit} onChange={(e) => set(r.key, { unit: e.target.value })} className="field w-32" dir="ltr" aria-label="سعر الوحدة" required />
                </td>
                <td className="whitespace-nowrap">
                  {formatIQD((Number(r.unit) || 0) * (r.qty || 0))}
                  {pro && r.order_item_id && r.pct > 0 ? <span className="block text-[12px] text-gold-text">Pro −{r.pct}%</span> : null}
                </td>
                <td>
                  {rows.length > 1 ? (
                    <button type="button" className="text-[13px] text-danger" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                      حذف
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn-ghost mt-2" onClick={() => setRows((rs) => [...rs, { key: Date.now(), order_item_id: '', desc: '', qty: 1, unit: '', pct: 0 }])}>
        إضافة بند
      </button>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="label">أجرة التوصيل (د.ع)</span>
          <input name="delivery_fee" type="number" min={0} value={fee} onChange={(e) => setFee(e.target.value)} className="field" dir="ltr" />
        </label>
        <label className="block">
          <span className="label">صالح حتى</span>
          <input name="valid_until" type="date" className="field" dir="ltr" />
        </label>
        <div className="flex flex-col justify-end">
          <span className="text-[13px] text-muted">{pro ? 'إجمالي العرض بعد خصم Pro' : 'إجمالي العرض'}</span>
          <span className="font-display text-[22px] text-ink">{formatIQD(subtotal - proDiscount + (Number(fee) || 0))}</span>
        </div>
      </div>
      {pro ? (
        <p className="mt-3 rounded-lg bg-gold-soft px-3 py-2 text-[13px] text-gold-text">
          الزبون مشترك Pro: يُخصم {formatIQD(proDiscount)} تلقائيًا من البنود المشمولة عند الإرسال. اكتب السعر العادي، والخادم يطبق الخصم ويحسب التوصيل المجاني إن استوفى الطلب شروطه.
        </p>
      ) : null}
      <label className="mt-3 block">
        <span className="label">ملاحظة للزبون</span>
        <textarea name="notes" rows={2} className="field" placeholder="مثال: الملف 18 صفحة بعد التحويل، السعر يشمل التجليد" />
      </label>
      <div className="mt-4">
        <Submit variant="accent">إرسال العرض للزبون</Submit>
      </div>
    </ActionForm>
  );
}
