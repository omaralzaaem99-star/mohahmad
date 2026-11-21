'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  bannerFormSchema,
  firstError,
  printRuleFormSchema,
  productFormSchema,
  serviceFormSchema,
  variantFormSchema,
  zoneFormSchema,
} from '@retaj/shared';
import { ActionError, assertPerm } from '@/lib/auth';
import { bool, check, num, run, str, strOrNull, type ActionState } from '@/lib/action';
import { createClient } from '@/lib/supabase/server';

// ------------------------------- المنتجات -------------------------------
export async function saveProduct(_: ActionState, fd: FormData): Promise<ActionState> {
  let newId: string | null = null;
  const res = await run(async () => {
    await assertPerm('catalog');
    let extra: unknown = [];
    try {
      extra = JSON.parse(str(fd, 'extra_options') || '[]');
    } catch {
      throw new ActionError('الإضافات غير صالحة.');
    }
    const parsed = productFormSchema.safeParse({
      category_id: str(fd, 'category_id'),
      name: str(fd, 'name'),
      description: strOrNull(fd, 'description'),
      pricing_mode: str(fd, 'pricing_mode') || 'fixed',
      price_iqd: str(fd, 'price_iqd'),
      track_stock: bool(fd, 'track_stock'),
      low_stock_threshold: str(fd, 'low_stock_threshold') || 5,
      has_variants: bool(fd, 'has_variants'),
      extra_options: extra,
      request_fields: fd.getAll('request_fields').map(String),
      stage_id: strOrNull(fd, 'stage_id'),
      grade_id: strOrNull(fd, 'grade_id'),
      subject_id: strOrNull(fd, 'subject_id'),
      teacher_name: strOrNull(fd, 'teacher_name'),
      author: strOrNull(fd, 'author'),
      is_featured: bool(fd, 'is_featured'),
      is_visible: bool(fd, 'is_visible'),
      sort: str(fd, 'sort') || 0,
    });
    if (!parsed.success) throw new ActionError(firstError(parsed.error));
    const row = { ...parsed.data, cover_path: strOrNull(fd, 'cover_path') };
    const supabase = await createClient();
    const id = str(fd, 'id');
    if (id) {
      check(await supabase.from('products').update(row).eq('id', id));
      revalidatePath(`/products/${id}`);
    } else {
      const initial = Math.max(0, Number(str(fd, 'initial_stock') || 0));
      const created = check(await supabase.from('products').insert({ ...row, stock_qty: row.has_variants ? 0 : initial }).select('id').single()) as { id: string };
      newId = created.id;
    }
    revalidatePath('/products');
    return 'تم حفظ المنتج.';
  });
  if (newId) redirect(`/products/${newId}`);
  return res;
}

export async function setProductArchived(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('catalog');
    const supabase = await createClient();
    const id = str(fd, 'id');
    const archive = str(fd, 'archive') === '1';
    check(await supabase.from('products').update({ archived_at: archive ? new Date().toISOString() : null, is_visible: !archive }).eq('id', id));
    revalidatePath(`/products/${id}`);
    revalidatePath('/products');
    return archive ? 'أُرشف المنتج (يبقى في الطلبات السابقة).' : 'أُعيد المنتج.';
  });
}

/** حذف نهائي: الطلبات السابقة تحتفظ بالاسم والسعر، ويُمنع إن كان المنتج في طلب قيد التنفيذ. */
async function deleteOne(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const { data, error } = await supabase.rpc('delete_product', { p_product_id: id });
  if (error) throw error;
  const paths = ((data as { paths?: string[] } | null)?.paths ?? []).filter(Boolean);
  // تنظيف الصور من التخزين (أفضل جهد: حذف المنتج لا يتوقف على ذلك)
  if (paths.length) await supabase.storage.from('catalog').remove(paths).catch(() => undefined);
}

export async function deleteProduct(_: ActionState, fd: FormData): Promise<ActionState> {
  const res = await run(async () => {
    await assertPerm('catalog');
    const supabase = await createClient();
    await deleteOne(supabase, str(fd, 'id'));
    revalidatePath('/products');
  });
  if (res.ok) redirect('/products?deleted=1');
  return res;
}

export async function deleteProducts(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('catalog');
    const ids = [...new Set(fd.getAll('ids').filter((v): v is string => typeof v === 'string' && v.length > 0))].slice(0, 200);
    if (!ids.length) throw new ActionError('حدد منتجًا واحدًا على الأقل.');
    return deleteMany(ids);
  });
}

/** حذف كل المنتجات المعلّمة «تجريبي» (بيانات البداية) */
export async function deleteDemoProducts(_: ActionState, __: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('catalog');
    const supabase = await createClient();
    const { data, error } = await supabase.from('products').select('id').eq('is_demo', true).limit(500);
    if (error) throw error;
    const ids = (data ?? []).map((r) => r.id as string);
    if (!ids.length) return 'لا توجد منتجات تجريبية.';
    return deleteMany(ids);
  });
}

async function deleteMany(ids: string[]): Promise<string> {
  const supabase = await createClient();
  let done = 0;
  let busy = 0;
  let failed = 0;
  for (const id of ids) {
    try {
      await deleteOne(supabase, id);
      done++;
    } catch (e) {
      if (e && typeof e === 'object' && String((e as { message?: string }).message ?? '').startsWith('PRODUCT_IN_OPEN_ORDER')) busy++;
      else failed++;
    }
  }
  revalidatePath('/products');
  if (!done) {
    throw new ActionError(busy ? 'لم يُحذف شيء: المنتجات المحددة موجودة في طلبات قيد التنفيذ. أرشفها الآن واحذفها بعد إكمال الطلبات.' : 'تعذر الحذف. حدّث الصفحة وحاول مجددًا.');
  }
  const parts = [`حُذف ${done} ${done === 1 ? 'منتج' : 'منتجات'}.`];
  if (busy) parts.push(`بقي ${busy} لأنه في طلبات قيد التنفيذ.`);
  if (failed) parts.push(`تعذر حذف ${failed}.`);
  return parts.join(' ');
}

export async function saveVariant(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('catalog');
    const parsed = variantFormSchema.safeParse({
      name: str(fd, 'name'),
      color: strOrNull(fd, 'color'),
      color_hex: str(fd, 'color_hex'),
      size: strOrNull(fd, 'size'),
      sku: strOrNull(fd, 'sku'),
      price_iqd: str(fd, 'price_iqd'),
      is_active: bool(fd, 'is_active'),
    });
    if (!parsed.success) throw new ActionError(firstError(parsed.error));
    const supabase = await createClient();
    const id = str(fd, 'id');
    const productId = str(fd, 'product_id');
    if (id) check(await supabase.from('product_variants').update(parsed.data).eq('id', id));
    else check(await supabase.from('product_variants').insert({ ...parsed.data, product_id: productId, stock_qty: Math.max(0, Number(str(fd, 'initial_stock') || 0)) }));
    revalidatePath(`/products/${productId}`);
    return 'تم حفظ النوع.';
  });
}

export async function addProductImage(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('catalog');
    const path = str(fd, 'path');
    if (!path) throw new ActionError('اختر صورة أولًا.');
    const supabase = await createClient();
    const productId = str(fd, 'product_id');
    check(await supabase.from('product_images').insert({ product_id: productId, path, sort: Number(str(fd, 'sort') || 0) }));
    revalidatePath(`/products/${productId}`);
    return 'أُضيفت الصورة.';
  });
}

export async function deleteProductImage(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('catalog');
    const supabase = await createClient();
    const productId = str(fd, 'product_id');
    check(await supabase.from('product_images').delete().eq('id', str(fd, 'id')));
    revalidatePath(`/products/${productId}`);
    return 'حُذفت الصورة.';
  });
}

// --------------------------- الأقسام والخدمات ---------------------------
export async function saveCategory(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('catalog');
    const supabase = await createClient();
    const name = str(fd, 'name');
    if (name.length < 2) throw new ActionError('اكتب اسم القسم.');
    check(
      await supabase
        .from('categories')
        .update({ name, description: strOrNull(fd, 'description'), sort: num(fd, 'sort') ?? 0, is_visible: bool(fd, 'is_visible'), tint: strOrNull(fd, 'tint') })
        .eq('id', str(fd, 'id')),
    );
    revalidatePath('/catalog');
    return 'تم حفظ القسم.';
  });
}

export async function saveService(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('catalog');
    const parsed = serviceFormSchema.safeParse({
      category_id: str(fd, 'category_id'),
      name: str(fd, 'name'),
      description: strOrNull(fd, 'description'),
      pricing_mode: str(fd, 'pricing_mode') || 'quote',
      base_price_iqd: str(fd, 'base_price_iqd'),
      requires_visit: bool(fd, 'requires_visit'),
      visit_note: strOrNull(fd, 'visit_note'),
      requires_file: bool(fd, 'requires_file'),
      allows_files: bool(fd, 'allows_files'),
      needs_due_date: bool(fd, 'needs_due_date'),
      needs_title: bool(fd, 'needs_title'),
      max_quantity: str(fd, 'max_quantity') || 100,
      is_visible: bool(fd, 'is_visible'),
      sort: str(fd, 'sort') || 0,
    });
    if (!parsed.success) throw new ActionError(firstError(parsed.error));
    const supabase = await createClient();
    const id = str(fd, 'id');
    if (id) check(await supabase.from('services').update(parsed.data).eq('id', id));
    else check(await supabase.from('services').insert(parsed.data));
    revalidatePath('/catalog');
    return 'تم حفظ الخدمة.';
  });
}

export async function archiveService(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('catalog');
    const supabase = await createClient();
    check(await supabase.from('services').update({ archived_at: new Date().toISOString(), is_visible: false }).eq('id', str(fd, 'id')));
    revalidatePath('/catalog');
    return 'أُرشفت الخدمة.';
  });
}

export async function saveServiceOption(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('catalog');
    const supabase = await createClient();
    const row = {
      service_id: str(fd, 'service_id'),
      group_key: str(fd, 'group_key').toLowerCase().replace(/[^a-z0-9_]/g, '') || 'option',
      group_label: str(fd, 'group_label'),
      label: str(fd, 'label'),
      price_delta_iqd: Math.round(num(fd, 'price_delta_iqd') ?? 0),
      is_default: bool(fd, 'is_default'),
      is_visible: true,
      sort: num(fd, 'sort') ?? 0,
    };
    if (!row.group_label || !row.label) throw new ActionError('اكتب اسم المجموعة والخيار.');
    check(await supabase.from('service_options').insert(row));
    revalidatePath('/catalog');
    return 'أُضيف الخيار.';
  });
}

export async function deleteServiceOption(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('catalog');
    const supabase = await createClient();
    check(await supabase.from('service_options').delete().eq('id', str(fd, 'id')));
    revalidatePath('/catalog');
    return 'حُذف الخيار.';
  });
}

// ------------------------- المراحل والصفوف والمواد -------------------------
export async function saveEdu(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('catalog');
    const supabase = await createClient();
    const kind = str(fd, 'kind');
    const name = str(fd, 'name');
    if (name.length < 2) throw new ActionError('اكتب الاسم.');
    const sort = num(fd, 'sort') ?? 0;
    if (kind === 'stage') check(await supabase.from('education_stages').insert({ name, sort }));
    else if (kind === 'grade') check(await supabase.from('grades').insert({ name, sort, stage_id: str(fd, 'stage_id') }));
    else if (kind === 'subject') check(await supabase.from('subjects').insert({ name, sort }));
    revalidatePath('/booklets');
    return 'تمت الإضافة.';
  });
}

export async function deleteEdu(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('catalog');
    const supabase = await createClient();
    const table = ({ stage: 'education_stages', grade: 'grades', subject: 'subjects' } as const)[str(fd, 'kind') as 'stage'];
    if (!table) throw new ActionError('نوع غير معروف.');
    check(await supabase.from(table).delete().eq('id', str(fd, 'id')));
    revalidatePath('/booklets');
    return 'تم الحذف (الملازم المرتبطة تبقى بدون هذا التصنيف).';
  });
}

// ------------------------------- التسعير -------------------------------
export async function savePrintRule(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('pricing');
    const raw = Object.fromEntries(['rule_type', 'paper_size', 'color_mode', 'sides', 'paper_type', 'paper_type_label', 'code', 'label', 'basis', 'unit_price_iqd', 'min_charge_iqd', 'sort'].map((k) => [k, str(fd, k)]));
    const parsed = printRuleFormSchema.safeParse({ ...raw, min_charge_iqd: raw.min_charge_iqd || 0, sort: raw.sort || 0, is_active: bool(fd, 'is_active') });
    if (!parsed.success) throw new ActionError(firstError(parsed.error));
    const supabase = await createClient();
    const id = str(fd, 'id');
    const row: Record<string, unknown> = { ...parsed.data, is_demo: false };
    if (id) check(await supabase.from('printing_price_rules').update(row).eq('id', id));
    else check(await supabase.from('printing_price_rules').insert(row));
    revalidatePath('/pricing');
    return 'تم حفظ السعر. الطلبات القديمة تحتفظ بأسعارها.';
  });
}

export async function deletePrintRule(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('pricing');
    const supabase = await createClient();
    check(await supabase.from('printing_price_rules').delete().eq('id', str(fd, 'id')));
    revalidatePath('/pricing');
    return 'حُذف السعر.';
  });
}

export async function deleteDemoPrintRules(_: ActionState, __: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('pricing');
    const supabase = await createClient();
    const { data, error } = await supabase.from('printing_price_rules').delete().eq('is_demo', true).select('id');
    if (error) throw error;
    revalidatePath('/pricing');
    const n = data?.length ?? 0;
    return n ? `حُذفت ${n} من الأسعار التجريبية. أضف أسعارك الحقيقية ليعمل طلب الطباعة في التطبيق.` : 'لا توجد أسعار تجريبية.';
  });
}

// ------------------------------- التوصيل -------------------------------
export async function saveZone(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('delivery');
    const parsed = zoneFormSchema.safeParse({
      governorate: str(fd, 'governorate'),
      area: str(fd, 'area'),
      fee_iqd: str(fd, 'fee_iqd'),
      eta_note: strOrNull(fd, 'eta_note'),
      is_active: bool(fd, 'is_active'),
      sort: str(fd, 'sort') || 0,
    });
    if (!parsed.success) throw new ActionError(firstError(parsed.error));
    const supabase = await createClient();
    const id = str(fd, 'id');
    if (id) check(await supabase.from('delivery_zones').update({ ...parsed.data, is_demo: false }).eq('id', id));
    else check(await supabase.from('delivery_zones').insert(parsed.data));
    revalidatePath('/delivery');
    return 'تم حفظ المنطقة.';
  });
}

// ------------------------------- البانرات -------------------------------
export async function saveBanner(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('content');
    const parsed = bannerFormSchema.safeParse({
      title: str(fd, 'title'),
      subtitle: strOrNull(fd, 'subtitle'),
      link_type: str(fd, 'link_type') || 'none',
      link_value: strOrNull(fd, 'link_value'),
      starts_at: strOrNull(fd, 'starts_at'),
      ends_at: strOrNull(fd, 'ends_at'),
      is_active: bool(fd, 'is_active'),
      sort: str(fd, 'sort') || 0,
    });
    if (!parsed.success) throw new ActionError(firstError(parsed.error));
    if (parsed.data.link_type === 'url' && !/^https:\/\//.test(parsed.data.link_value ?? '')) throw new ActionError('الرابط يجب أن يبدأ بـ https://');
    const toIso = (d?: string | null) => (d ? new Date(`${d}T00:00:00+03:00`).toISOString() : null);
    const row = { ...parsed.data, starts_at: toIso(parsed.data.starts_at), ends_at: toIso(parsed.data.ends_at), image_path: strOrNull(fd, 'image_path') };
    const supabase = await createClient();
    const id = str(fd, 'id');
    if (id) check(await supabase.from('banners').update({ ...row, is_demo: false }).eq('id', id));
    else check(await supabase.from('banners').insert(row));
    revalidatePath('/banners');
    return 'تم حفظ البانر.';
  });
}

export async function deleteBanner(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('content');
    const supabase = await createClient();
    check(await supabase.from('banners').delete().eq('id', str(fd, 'id')));
    revalidatePath('/banners');
    return 'حُذف البانر.';
  });
}

// ------------------------------- المخزون -------------------------------
export async function adjustStock(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('inventory');
    const delta = Math.trunc(Number(str(fd, 'delta')));
    if (!delta) throw new ActionError('اكتب الكمية (موجبة للإضافة، سالبة للخصم).');
    const supabase = await createClient();
    const newQty = check(
      await supabase.rpc('adjust_inventory', {
        p_product_id: str(fd, 'product_id'),
        p_variant_id: strOrNull(fd, 'variant_id'),
        p_delta: delta,
        p_reason: str(fd, 'reason') === 'restock' ? 'restock' : 'adjust',
        p_note: strOrNull(fd, 'note'),
      }),
    ) as number;
    revalidatePath('/inventory');
    revalidatePath(`/products/${str(fd, 'product_id')}`);
    return `تم. الرصيد الجديد: ${newQty}`;
  });
}
