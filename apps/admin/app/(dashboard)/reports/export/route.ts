import { NextResponse, type NextRequest } from 'next/server';
import { FULFILLMENT_LABELS, ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, type Fulfillment, type OrderStatus, type PaymentStatus } from '@retaj/shared';
import { getAccess } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { rangeFromParams } from '../range';

/** CSV عربي يفتح صحيحًا في Excel: UTF-8 مع BOM، والقيم محاطة بعلامات اقتباس */
export async function GET(request: NextRequest) {
  const access = await getAccess();
  if (!access?.permissions.includes('reports')) return new NextResponse('غير مصرح', { status: 403 });
  const { from, to, fromIso, toIso } = rangeFromParams(Object.fromEntries(request.nextUrl.searchParams));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('report_orders_export', { p_from: fromIso, p_to: toIso });
  if (error) return new NextResponse('تعذر إنشاء التقرير', { status: 500 });

  const esc = (v: unknown) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // منع حقن الصيغ في Excel
    return `"${s.replace(/"/g, '""')}"`;
  };
  const header = ['رقم الطلب', 'التاريخ', 'الزبون', 'الهاتف', 'الحالة', 'الدفع', 'الاستلام', 'عدد العناصر', 'المجموع', 'التوصيل', 'الإجمالي', 'نهائي'];
  type Row = { order_number: string; created_at: string; customer_name: string | null; customer_phone: string | null; status: OrderStatus; payment_status: PaymentStatus; fulfillment: Fulfillment; items_count: number; subtotal_iqd: number; delivery_fee_iqd: number; total_iqd: number; total_is_final: boolean };
  const lines = ((data ?? []) as Row[]).map((r) =>
    [
      r.order_number,
      new Date(r.created_at).toLocaleString('en-GB', { timeZone: 'Asia/Baghdad' }),
      r.customer_name,
      r.customer_phone,
      ORDER_STATUS_LABELS[r.status],
      PAYMENT_STATUS_LABELS[r.payment_status],
      FULFILLMENT_LABELS[r.fulfillment],
      r.items_count,
      r.subtotal_iqd,
      r.delivery_fee_iqd,
      r.total_iqd,
      r.total_is_final ? 'نعم' : 'لا',
    ].map(esc).join(','),
  );
  const csv = '﻿' + [header.map(esc).join(','), ...lines].join('\r\n');
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="retaj-orders-${from}_${to}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
