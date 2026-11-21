import Link from 'next/link';
import { formatDateTime } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Input, Select, Submit } from '@/components/forms';
import { Empty, PageHeader, Section } from '@/components/ui';
import { adjustStock } from '../catalog-actions';

const REASONS: Record<string, string> = { initial: 'رصيد افتتاحي', order: 'طلب', cancel: 'إلغاء طلب', restock: 'وصول بضاعة', adjust: 'تسوية' };

export default async function InventoryPage() {
  await requirePermPage('inventory');
  const supabase = await createClient();
  const [{ data: low }, { data: moves }, { data: tracked }] = await Promise.all([
    supabase.rpc('low_stock_items'),
    supabase.from('inventory_movements').select('id, delta, reason, note, created_at, order_id, products(name), product_variants(name), orders(order_number)').order('created_at', { ascending: false }).limit(60),
    supabase.from('products').select('id, name, stock_qty, has_variants, product_variants(id, name, stock_qty, is_active)').eq('track_stock', true).is('archived_at', null).order('name'),
  ]);
  const options = (tracked ?? []).flatMap((p) =>
    p.has_variants
      ? (p.product_variants as { id: string; name: string; stock_qty: number; is_active: boolean }[]).filter((v) => v.is_active).map((v) => ({ value: `${p.id}|${v.id}`, label: `${p.name} — ${v.name} (${v.stock_qty})` }))
      : [{ value: `${p.id}|`, label: `${p.name} (${p.stock_qty})` }],
  );

  return (
    <>
      <PageHeader title="المخزون" subtitle="كل تغيير يُسجل كحركة. الطلبات تخصم تلقائيًا والإلغاء يرجع الكمية مرة واحدة." />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <div className="space-y-6">
          <Section title="تحت حد التنبيه">
            {low?.length ? (
              <ul className="divide-y divide-rule">
                {(low as { product_id: string; variant_id: string | null; name: string; stock_qty: number; threshold: number }[]).map((r) => (
                  <li key={`${r.product_id}-${r.variant_id}`} className="flex items-center justify-between py-2">
                    <Link href={`/products/${r.product_id}`} className="hover:underline">{r.name}</Link>
                    <span className={`font-semibold ${r.stock_qty === 0 ? 'text-danger' : 'text-gold-text'}`}>{r.stock_qty} / {r.threshold}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty title="لا توجد منتجات منخفضة" />
            )}
          </Section>
          <Section title="تسجيل حركة">
            <StockForm options={options} />
          </Section>
        </div>
        <Section title="آخر الحركات">
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>المنتج</th><th>التغيير</th><th>السبب</th><th>الوقت</th></tr></thead>
              <tbody>
                {(moves ?? []).map((m) => {
                  const prod = m.products as unknown as { name: string } | null;
                  const variant = m.product_variants as unknown as { name: string } | null;
                  const order = m.orders as unknown as { order_number: string } | null;
                  return (
                    <tr key={m.id}>
                      <td>{prod?.name}{variant ? ` — ${variant.name}` : ''}</td>
                      <td className={`font-semibold ${m.delta > 0 ? 'text-success' : 'text-danger'}`} dir="ltr">{m.delta > 0 ? `+${m.delta}` : m.delta}</td>
                      <td>{REASONS[m.reason] ?? m.reason}{order ? <> — <Link className="text-ink hover:underline" href={`/orders/${m.order_id}`}><bdi className="ltr">{order.order_number}</bdi></Link></> : null}{m.note ? <div className="text-[12px] text-muted">{m.note}</div> : null}</td>
                      <td className="whitespace-nowrap text-muted">{formatDateTime(m.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>
      </div>
    </>
  );
}

function StockForm({ options }: { options: { value: string; label: string }[] }) {
  return (
    <ActionForm action={adjustStockFromCombined} resetOnSuccess className="space-y-3">
      <Select label="المنتج" name="target" options={options} required />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="الكمية (+ إضافة / − خصم)" name="delta" type="number" required ltr />
        <Select label="السبب" name="reason" options={[{ value: 'restock', label: 'وصول بضاعة' }, { value: 'adjust', label: 'تسوية جرد' }]} />
      </div>
      <Input label="ملاحظة" name="note" />
      <Submit>تسجيل الحركة</Submit>
    </ActionForm>
  );
}

async function adjustStockFromCombined(prev: { ok?: boolean; error?: string; message?: string }, fd: FormData) {
  'use server';
  const [productId, variantId] = String(fd.get('target') ?? '').split('|');
  fd.set('product_id', productId ?? '');
  fd.set('variant_id', variantId ?? '');
  return adjustStock(prev, fd);
}
