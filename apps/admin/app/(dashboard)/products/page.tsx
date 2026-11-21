import Link from 'next/link';
import { formatIQD, toAsciiDigits } from '@retaj/shared';
import { requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Submit } from '@/components/forms';
import { Empty, Notice, PageHeader, Pill, Section } from '@/components/ui';
import { deleteDemoProducts, deleteProducts } from '../catalog-actions';
import { SelectAll } from './SelectAll';

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ q?: string; cat?: string; archived?: string; demo?: string; deleted?: string }> }) {
  await requirePermPage('catalog');
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: cats } = await supabase.from('categories').select('id, name, kind').in('kind', ['booklets', 'stationery', 'gifts']).order('sort');
  let q = supabase.from('products').select('id, name, price_iqd, pricing_mode, stock_qty, track_stock, has_variants, is_visible, is_featured, archived_at, is_demo, category_id, low_stock_threshold, product_variants(stock_qty, is_active)').order('category_id').order('sort').limit(300);
  if (sp.cat) q = q.eq('category_id', sp.cat);
  q = sp.archived === '1' ? q.not('archived_at', 'is', null) : q.is('archived_at', null);
  if (sp.demo === '1') q = q.eq('is_demo', true);
  const term = toAsciiDigits(sp.q ?? '').trim();
  if (term) q = q.ilike('name', `%${term}%`);
  const [{ data: products }, { count: demoCount }] = await Promise.all([
    q,
    supabase.from('products').select('id', { count: 'exact', head: true }).eq('is_demo', true),
  ]);
  const catName = new Map((cats ?? []).map((c) => [c.id, c.name]));

  return (
    <>
      <PageHeader title="المنتجات" subtitle="الملازم والكتب والقرطاسية والهدايا" actions={<Link href="/products/new" className="btn-primary">منتج جديد</Link>} />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <input name="q" defaultValue={sp.q} placeholder="اسم المنتج" className="field max-w-xs" aria-label="بحث" />
        <select name="cat" defaultValue={sp.cat ?? ''} className="field max-w-[200px]" aria-label="القسم">
          <option value="">كل الأقسام</option>
          {cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <label className="inline-flex items-center gap-2 text-[14px]"><input type="checkbox" name="archived" value="1" defaultChecked={sp.archived === '1'} /> المؤرشفة</label>
        <label className="inline-flex items-center gap-2 text-[14px]"><input type="checkbox" name="demo" value="1" defaultChecked={sp.demo === '1'} /> التجريبية فقط</label>
        <button className="btn-outline">تصفية</button>
      </form>
      {sp.deleted ? <div className="mb-4"><Notice tone="success">حُذف المنتج نهائيًا. الطلبات السابقة تحتفظ باسمه وسعره.</Notice></div> : null}
      {demoCount ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-gold/40 bg-gold-soft px-4 py-3 text-[14px]">
          <p className="min-w-0 flex-1">
            {demoCount} من المنتجات تجريبية (ملازم وكتب وقرطاسية وهدايا للعرض فقط). احذفها كلها مرة واحدة، أو حدد ما تريد من الجدول واضغط «حذف المحدد».
          </p>
          <ActionForm action={deleteDemoProducts} confirm={`حذف كل المنتجات التجريبية (${demoCount}) نهائيًا؟ لا يمكن التراجع.`}>
            <Submit variant="danger">حذف كل التجريبية ({demoCount})</Submit>
          </ActionForm>
        </div>
      ) : null}
      <Section>
        {products?.length ? (
          <ActionForm action={deleteProducts} confirm="حذف المنتجات المحددة نهائيًا؟ لا يمكن التراجع. الطلبات السابقة تحتفظ بأسمائها وأسعارها.">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <Submit variant="danger">حذف المحدد</Submit>
            <span className="text-[12px] text-faint">الحذف نهائي، ولا يشمل منتجًا في طلب قيد التنفيذ. للإخفاء المؤقت استخدم الأرشفة من صفحة المنتج.</span>
          </div>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr><th className="w-8"><SelectAll /></th><th>المنتج</th><th>القسم</th><th>السعر</th><th>المخزون</th><th>الحالة</th></tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const stock = p.has_variants ? (p.product_variants as { stock_qty: number; is_active: boolean }[]).filter((v) => v.is_active).reduce((s, v) => s + v.stock_qty, 0) : p.stock_qty;
                  return (
                    <tr key={p.id} className="hover:bg-raised">
                      <td><input type="checkbox" name="ids" value={p.id} aria-label={`تحديد ${p.name}`} className="size-4 align-middle" /></td>
                      <td>
                        <Link href={`/products/${p.id}`} className="font-medium text-ink hover:underline">{p.name}</Link>
                        {p.is_demo ? <span className="ms-2"><Pill tone="attention">تجريبي</Pill></span> : null}
                      </td>
                      <td className="text-muted">{catName.get(p.category_id)}</td>
                      <td>{p.pricing_mode === 'quote' ? 'عرض سعر' : formatIQD(p.price_iqd)}</td>
                      <td>{p.track_stock ? <span className={stock <= p.low_stock_threshold ? 'font-semibold text-danger' : ''}>{stock}{p.has_variants ? ' (متغيرات)' : ''}</span> : <span className="text-faint">غير متتبع</span>}</td>
                      <td className="space-x-1 space-x-reverse">
                        {p.archived_at ? <Pill>مؤرشف</Pill> : p.is_visible ? <Pill tone="success">ظاهر</Pill> : <Pill>مخفي</Pill>}
                        {p.is_featured ? <Pill tone="attention">مميز</Pill> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </ActionForm>
        ) : (
          <Empty title="لا توجد منتجات" action={<Link href="/products/new" className="btn-primary">أضف أول منتج</Link>} />
        )}
      </Section>
    </>
  );
}
