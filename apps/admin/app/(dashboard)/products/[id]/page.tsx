import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatIQD, type Product, type ProductVariant } from '@retaj/shared';
import { can, requirePermPage } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { publicUrl } from '@/lib/storage';
import { ActionForm, Check, Input, Select, Submit, Textarea } from '@/components/forms';
import { ImageUpload } from '@/components/ImageUpload';
import { PageHeader, Pill, Section } from '@/components/ui';
import { addProductImage, adjustStock, deleteProduct, deleteProductImage, saveProduct, saveVariant, setProductArchived } from '../../catalog-actions';
import { ExtraOptionsEditor } from './ExtraOptionsEditor';

const REQUEST_FIELDS = [
  { v: 'occasion', l: 'المناسبة' },
  { v: 'card_text', l: 'نص البطاقة' },
  { v: 'due_date', l: 'الموعد المطلوب' },
  { v: 'reference_image', l: 'صورة مرجعية' },
];

export default async function ProductEdit({ params }: { params: Promise<{ id: string }> }) {
  const access = await requirePermPage('catalog');
  const { id } = await params;
  const isNew = id === 'new';
  const supabase = await createClient();
  const [{ data: cats }, { data: stages }, { data: grades }, { data: subjects }, productRes] = await Promise.all([
    supabase.from('categories').select('id, name, kind').in('kind', ['booklets', 'stationery', 'gifts']).order('sort'),
    supabase.from('education_stages').select('id, name').order('sort'),
    supabase.from('grades').select('id, name, stage_id').order('sort'),
    supabase.from('subjects').select('id, name').order('sort'),
    isNew ? Promise.resolve({ data: null }) : supabase.from('products').select('*, product_variants(*), product_images(*)').eq('id', id).maybeSingle(),
  ]);
  const p = productRes.data as (Product & { product_variants: ProductVariant[]; product_images: { id: string; path: string; sort: number }[] }) | null;
  if (!isNew && !p) notFound();
  const stageName = new Map((stages ?? []).map((s) => [s.id, s.name]));

  return (
    <>
      <PageHeader
        title={isNew ? 'منتج جديد' : p!.name}
        subtitle={p?.is_demo ? 'منتج تجريبي — عدّله أو احذفه قبل الإطلاق' : undefined}
        actions={<Link href="/products" className="btn-ghost">كل المنتجات</Link>}
      />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Section title="بيانات المنتج">
          <ActionForm action={saveProduct} className="space-y-4">
            <input type="hidden" name="id" value={p?.id ?? ''} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="القسم" name="category_id" defaultValue={p?.category_id} options={(cats ?? []).map((c) => ({ value: c.id, label: c.name }))} required />
              <Input label="الاسم" name="name" defaultValue={p?.name} required maxLength={150} />
            </div>
            <Textarea label="الوصف" name="description" defaultValue={p?.description ?? ''} maxLength={2000} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Select label="التسعير" name="pricing_mode" defaultValue={p?.pricing_mode ?? 'fixed'} options={[{ value: 'fixed', label: 'سعر ثابت' }, { value: 'quote', label: 'عرض سعر بعد المراجعة' }]} />
              <Input label="السعر (د.ع)" name="price_iqd" type="number" min={0} step={250} defaultValue={p?.price_iqd ?? ''} ltr />
              <Input label="الترتيب" name="sort" type="number" defaultValue={p?.sort ?? 0} ltr />
            </div>
            <ImageUpload name="cover_path" label="صورة الغلاف" defaultPath={p?.cover_path} folder="products" />
            <fieldset className="rounded-lg border border-rule p-4">
              <legend className="px-1 text-[13px] font-medium">للملازم والكتب</legend>
              <div className="grid gap-4 sm:grid-cols-3">
                <Select label="المرحلة" name="stage_id" defaultValue={p?.stage_id ?? ''} options={[{ value: '', label: '—' }, ...(stages ?? []).map((s) => ({ value: s.id, label: s.name }))]} />
                <Select label="الصف" name="grade_id" defaultValue={p?.grade_id ?? ''} options={[{ value: '', label: '—' }, ...(grades ?? []).map((g) => ({ value: g.id, label: `${stageName.get(g.stage_id)} — ${g.name}` }))]} />
                <Select label="المادة" name="subject_id" defaultValue={p?.subject_id ?? ''} options={[{ value: '', label: '—' }, ...(subjects ?? []).map((s) => ({ value: s.id, label: s.name }))]} />
                <Input label="اسم المدرس" name="teacher_name" defaultValue={p?.teacher_name ?? ''} />
                <Input label="المؤلف" name="author" defaultValue={p?.author ?? ''} />
              </div>
            </fieldset>
            <ExtraOptionsEditor initial={p?.extra_options ?? []} />
            <div>
              <span className="label">حقول يطلبها التطبيق من الزبون (للهدايا)</span>
              <div className="flex flex-wrap gap-4">
                {REQUEST_FIELDS.map((f) => <Check key={f.v} label={f.l} name="request_fields" value={f.v} defaultChecked={p?.request_fields?.includes(f.v as never)} />)}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Check label="تتبع المخزون" name="track_stock" defaultChecked={p?.track_stock ?? true} />
              <Check label="له متغيرات (لون/مقاس)" name="has_variants" defaultChecked={p?.has_variants ?? false} />
              <Input label="حد تنبيه المخزون" name="low_stock_threshold" type="number" min={0} defaultValue={p?.low_stock_threshold ?? 5} ltr />
            </div>
            {isNew ? <Input label="الرصيد الافتتاحي" name="initial_stock" type="number" min={0} defaultValue={0} hint="للمنتجات بدون متغيرات. لاحقًا يتغير المخزون من صفحة المخزون فقط." ltr /> : null}
            <div className="flex flex-wrap gap-6">
              <Check label="ظاهر في التطبيق" name="is_visible" defaultChecked={p?.is_visible ?? true} />
              <Check label="مميز في الرئيسية" name="is_featured" defaultChecked={p?.is_featured ?? false} />
            </div>
            <Submit>{isNew ? 'إنشاء المنتج' : 'حفظ التعديلات'}</Submit>
          </ActionForm>
        </Section>

        {!isNew && p ? (
          <div className="space-y-6">
            {p.has_variants ? (
              <Section title="المتغيرات والمخزون">
                <ul className="mb-4 space-y-3">
                  {[...p.product_variants].sort((a, b) => a.sort - b.sort).map((v) => (
                    <li key={v.id} className="rounded-lg border border-rule p-3">
                      <ActionForm action={saveVariant} className="grid gap-2 sm:grid-cols-[1fr_90px_110px_auto]">
                        <input type="hidden" name="id" value={v.id} />
                        <input type="hidden" name="product_id" value={p.id} />
                        <input name="name" defaultValue={v.name} className="field" aria-label="الاسم" />
                        <input name="color_hex" defaultValue={v.color_hex ?? ''} placeholder="#2F5D9B" className="field" dir="ltr" aria-label="لون" />
                        <input name="price_iqd" type="number" defaultValue={v.price_iqd ?? ''} placeholder="سعر خاص" className="field" dir="ltr" aria-label="سعر خاص" />
                        <div className="flex items-center gap-2">
                          <Check label="مفعّل" name="is_active" defaultChecked={v.is_active} />
                          <Submit variant="outline">حفظ</Submit>
                        </div>
                      </ActionForm>
                      <p className="mt-1 text-[13px] text-muted">المخزون: <strong className="text-ink-text">{v.stock_qty}</strong></p>
                    </li>
                  ))}
                </ul>
                <ActionForm action={saveVariant} resetOnSuccess className="grid gap-2 rounded-lg bg-paper p-3 sm:grid-cols-2">
                  <input type="hidden" name="product_id" value={p.id} />
                  <input type="hidden" name="is_active" value="on" />
                  <Input label="نوع جديد" name="name" placeholder="أزرق / A5" required />
                  <Input label="رمز اللون" name="color_hex" placeholder="#2F5D9B" ltr />
                  <Input label="سعر خاص (اختياري)" name="price_iqd" type="number" ltr />
                  <Input label="الرصيد الافتتاحي" name="initial_stock" type="number" min={0} defaultValue={0} ltr />
                  <div><Submit variant="outline">إضافة النوع</Submit></div>
                </ActionForm>
              </Section>
            ) : p.track_stock && can(access, 'inventory') ? (
              <Section title="المخزون">
                <p className="mb-3">الرصيد الحالي: <strong className="font-display text-[22px]">{p.stock_qty}</strong></p>
                <ActionForm action={adjustStock} resetOnSuccess className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="product_id" value={p.id} />
                  <Input label="الكمية (+ إضافة / − خصم)" name="delta" type="number" required ltr />
                  <Select label="السبب" name="reason" options={[{ value: 'restock', label: 'وصول بضاعة' }, { value: 'adjust', label: 'تسوية جرد' }]} />
                  <Submit variant="outline">تسجيل</Submit>
                </ActionForm>
              </Section>
            ) : null}

            <Section title="صور إضافية">
              <div className="mb-4 grid grid-cols-3 gap-2">
                {[...p.product_images].sort((a, b) => a.sort - b.sort).map((img) => (
                  <div key={img.id} className="relative overflow-hidden rounded-lg border border-rule">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={publicUrl(img.path) ?? ''} alt="" className="aspect-square w-full object-cover" />
                    <ActionForm action={deleteProductImage} className="absolute end-1 top-1">
                      <input type="hidden" name="id" value={img.id} />
                      <input type="hidden" name="product_id" value={p.id} />
                      <button className="rounded bg-sheet/90 px-2 text-[12px] text-danger">حذف</button>
                    </ActionForm>
                  </div>
                ))}
              </div>
              <ActionForm action={addProductImage} className="space-y-2">
                <input type="hidden" name="product_id" value={p.id} />
                <ImageUpload name="path" label="صورة جديدة" folder="products" />
                <Submit variant="outline">إضافة للمعرض</Submit>
              </ActionForm>
            </Section>

            <Section title="الأرشفة والحذف">
              <p className="mb-3 text-[13px] text-muted">الأرشفة تخفي المنتج من التطبيق ويمكن إعادته لاحقًا.</p>
              <ActionForm action={setProductArchived}>
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="archive" value={p.archived_at ? '0' : '1'} />
                {p.archived_at ? <Submit variant="outline">إعادة المنتج</Submit> : <Submit variant="outline">أرشفة المنتج</Submit>}
              </ActionForm>
              {p.archived_at ? <p className="mt-2"><Pill>مؤرشف</Pill></p> : null}
              <div className="mt-4 border-t border-rule pt-4">
                <p className="mb-3 text-[13px] text-muted">
                  الحذف نهائي: يُزال المنتج وصوره ومتغيراته وحركات مخزونه. الطلبات السابقة تبقى كما هي باسم المنتج وسعره. لا يُحذف إن كان في طلب قيد التنفيذ.
                </p>
                <ActionForm action={deleteProduct} confirm={`حذف «${p.name}» نهائيًا؟ لا يمكن التراجع.`}>
                  <input type="hidden" name="id" value={p.id} />
                  <Submit variant="danger">حذف المنتج نهائيًا</Submit>
                </ActionForm>
              </div>
              <p className="mt-3 text-[12px] text-faint">السعر الأساسي: {p.pricing_mode === 'quote' ? 'عرض سعر' : formatIQD(p.price_iqd)}</p>
            </Section>
          </div>
        ) : null}
      </div>
    </>
  );
}
