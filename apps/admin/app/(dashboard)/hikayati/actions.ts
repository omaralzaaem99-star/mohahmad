'use server';
import { revalidatePath } from 'next/cache';
import { ActionError, assertPerm } from '@/lib/auth';
import { bool, check, num, run, str, strOrNull, type ActionState } from '@/lib/action';
import { createClient } from '@/lib/supabase/server';
import { FAQ_ROWS, STEP_ROWS } from '@/lib/story';

const len = (v: string | null, max: number, label: string) => {
  if (v && v.length > max) throw new ActionError(`${label}: الحد ${max} حرفًا.`);
  return v;
};

function pairs(fd: FormData, a: string, b: string, rows: number, maxA: number, maxB: number, label: string) {
  const out: Record<string, string>[] = [];
  for (let i = 0; i < rows; i++) {
    const x = str(fd, `${a}_${i}`);
    const y = str(fd, `${b}_${i}`);
    if (!x && !y) continue;
    if (!x || !y) throw new ActionError(`${label} رقم ${out.length + 1}: اكتب الحقلين أو اتركهما فارغين.`);
    len(x, maxA, label);
    len(y, maxB, label);
    out.push({ [a]: x, [b]: y });
  }
  return out;
}

/** محتوى صفحة «حكايتي» وفتحها/إغلاقها للزبائن */
export async function saveStorySettings(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const access = await assertPerm('content');
    const title = str(fd, 'title');
    if (!title) throw new ActionError('اكتب عنوان القسم.');
    const cover = strOrNull(fd, 'cover_path');
    if (cover && !cover.startsWith('hikayati/')) throw new ActionError('صورة الغلاف غير صحيحة. ارفعها من جديد.');
    const row = {
      is_open: bool(fd, 'is_open'),
      title: len(title, 60, 'العنوان')!,
      tagline: len(strOrNull(fd, 'tagline'), 140, 'السطر الفرعي'),
      intro: len(strOrNull(fd, 'intro'), 1500, 'التعريف'),
      cover_path: cover,
      production_note: len(strOrNull(fd, 'production_note'), 300, 'مدة التجهيز'),
      steps: pairs(fd, 'title', 'body', STEP_ROWS, 60, 300, 'الخطوة'),
      faq: pairs(fd, 'q', 'a', FAQ_ROWS, 160, 600, 'السؤال'),
      updated_by: access.user_id,
    };
    const supabase = await createClient();
    const res = check(await supabase.from('story_settings').update(row).eq('id', true).select('is_open'));
    if (!res?.length) throw new ActionError('لم يُحفظ شيء. تأكد من صلاحية «المحتوى».');
    revalidatePath('/hikayati/content');
    return row.is_open ? 'حُفظ. القسم ظاهر في التطبيق ويستقبل الطلبات.' : 'حُفظ. القسم مخفي عن الزبائن.';
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** الفقرة التسويقية (مثل باكيج الأغنية على فلاش ميموري) وزرها يفتح باكيجًا محددًا */
export async function saveStoryPromo(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const access = await assertPerm('content');
    const enabled = bool(fd, 'promo_enabled');
    const title = len(strOrNull(fd, 'promo_title'), 60, 'عنوان الفقرة');
    const body = len(strOrNull(fd, 'promo_body'), 600, 'نص الفقرة');
    const image = strOrNull(fd, 'promo_image_path');
    const pkg = strOrNull(fd, 'promo_package_id');
    if (enabled && (!title || !body)) throw new ActionError('لإظهار الفقرة اكتب العنوان والنص.');
    if (image && !/^promo\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(image)) throw new ActionError('صورة الفقرة غير صحيحة. ارفعها من جديد.');
    if (pkg && !UUID.test(pkg)) throw new ActionError('اختر الباكيج من القائمة.');
    const supabase = await createClient();
    const res = check(await supabase.from('story_settings').update({
      promo_enabled: enabled, promo_title: title, promo_body: body, promo_image_path: image, promo_package_id: pkg,
      updated_by: access.user_id,
    }).eq('id', true).select('promo_enabled'));
    if (!res?.length) throw new ActionError('لم يُحفظ شيء. تأكد من صلاحية «المحتوى».');
    revalidatePath('/hikayati/content');
    return enabled ? 'حُفظت الفقرة وهي ظاهرة في صفحة حكايتي.' : 'حُفظت الفقرة (مخفية).';
  });
}

export async function saveStoryPackage(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('content');
    const name = str(fd, 'name');
    const price = num(fd, 'price_iqd');
    if (!name) throw new ActionError('اكتب اسم الباكيج.');
    if (price == null || !Number.isInteger(price) || price <= 0) throw new ActionError('اكتب السعر بالدينار (رقم صحيح أكبر من صفر).');
    const features = str(fd, 'features').split('\n').map((l) => l.trim()).filter(Boolean);
    if (features.length > 12) throw new ActionError('المزايا حتى 12 سطرًا.');
    if (features.some((f) => f.length > 140)) throw new ActionError('كل ميزة حتى 140 حرفًا.');
    const row = {
      name: len(name, 60, 'الاسم')!,
      description: len(strOrNull(fd, 'description'), 300, 'الوصف'),
      price_iqd: price,
      features,
      is_active: bool(fd, 'is_active'),
      is_featured: bool(fd, 'is_featured'),
      sort: num(fd, 'sort') ?? 0,
    };
    const supabase = await createClient();
    const id = str(fd, 'id');
    if (id) check(await supabase.from('story_packages').update(row).eq('id', id));
    else check(await supabase.from('story_packages').insert(row));
    revalidatePath('/hikayati/content');
    return 'حُفظ الباكيج.';
  });
}

export async function deleteStoryPackage(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('content');
    const supabase = await createClient();
    check(await supabase.from('story_packages').delete().eq('id', str(fd, 'id')));
    revalidatePath('/hikayati/content');
    return 'حُذف الباكيج. الطلبات السابقة تحتفظ باسمه وسعره.';
  });
}

const SAMPLE_KIND: Record<string, 'image' | 'pdf' | 'video'> = { jpg: 'image', png: 'image', webp: 'image', pdf: 'pdf', mp4: 'video' };

function samplePackage(fd: FormData) {
  const pkg = strOrNull(fd, 'package_id');
  if (pkg && !UUID.test(pkg)) throw new ActionError('اختر الباكيج من القائمة.');
  return pkg;
}

/** نموذج جديد: صورة أو PDF أو فيديو، عام أو لباكيج محدد */
export async function addStorySample(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('content');
    const path = str(fd, 'image_path');
    if (!path) throw new ActionError('ارفع الملف أولًا.');
    const m = path.match(/^samples\/[0-9a-f-]{36}\.(jpg|png|webp|pdf|mp4)$/);
    if (!m) throw new ActionError('الملف غير صحيح. ارفعه من جديد.');
    const kind = SAMPLE_KIND[m[1]];
    const cover = strOrNull(fd, 'cover_path');
    if (cover && !/^covers\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(cover)) throw new ActionError('صورة الغلاف غير صحيحة. ارفعها من جديد.');
    const size = num(fd, 'image_path_size');
    const supabase = await createClient();
    check(await supabase.from('story_samples').insert({
      image_path: path,
      kind,
      label: len(strOrNull(fd, 'label'), 60, 'العنوان'),
      caption: len(strOrNull(fd, 'caption'), 120, 'الوصف'),
      package_id: samplePackage(fd),
      cover_path: kind === 'image' ? null : cover,
      size_bytes: size && size > 0 ? size : null,
      sort: num(fd, 'sort') ?? 0,
    }));
    revalidatePath('/hikayati/content');
    return kind === 'image' ? 'أُضيفت الصورة إلى النماذج.' : kind === 'pdf' ? 'أُضيف ملف PDF إلى النماذج.' : 'أُضيف الفيديو إلى النماذج.';
  });
}

export async function updateStorySample(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('content');
    const supabase = await createClient();
    check(await supabase.from('story_samples').update({
      label: len(strOrNull(fd, 'label'), 60, 'العنوان'),
      caption: len(strOrNull(fd, 'caption'), 120, 'الوصف'),
      package_id: samplePackage(fd),
      sort: num(fd, 'sort') ?? 0,
      is_visible: bool(fd, 'is_visible'),
    }).eq('id', str(fd, 'id')));
    revalidatePath('/hikayati/content');
    return 'حُفظ.';
  });
}

export async function deleteStorySample(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('content');
    const supabase = await createClient();
    const rows = check(await supabase.from('story_samples').delete().eq('id', str(fd, 'id')).select('image_path, cover_path')) as
      { image_path: string; cover_path: string | null }[] | null;
    const paths = (rows ?? []).flatMap((r) => [r.image_path, r.cover_path]).filter((p): p is string => !!p);
    if (paths.length) await supabase.storage.from('story-samples').remove(paths).catch(() => undefined);
    revalidatePath('/hikayati/content');
    return 'حُذف النموذج.';
  });
}

// ---------------------------------------------------------------------
// المعاينة (صلاحية الطلبات)
// ---------------------------------------------------------------------

/** يُستدعى من المتصفح بعد رفع الملف لحاوية story-previews */
export async function addStoryPreviewFile(input: { requestId: string; orderId: string; path: string; name: string; mime: string; size: number; label?: string | null }): Promise<ActionState> {
  return run(async () => {
    await assertPerm('orders');
    const supabase = await createClient();
    const { error } = await supabase.rpc('story_add_preview_file', {
      p_request: input.requestId,
      p_path: input.path,
      p_name: input.name.slice(0, 200),
      p_mime: input.mime,
      p_size: input.size,
      p_label: input.label?.trim().slice(0, 60) || null,
    });
    if (error) {
      await supabase.storage.from('story-previews').remove([input.path]).catch(() => undefined);
      throw error;
    }
    revalidatePath(`/orders/${input.orderId}`);
    return 'رُفع الملف.';
  });
}

export async function deleteStoryPreviewFile(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('orders');
    const supabase = await createClient();
    const { data: path, error } = await supabase.rpc('story_delete_preview_file', { p_id: str(fd, 'id') });
    if (error) throw error;
    if (typeof path === 'string') await supabase.storage.from('story-previews').remove([path]).catch(() => undefined);
    revalidatePath(`/orders/${str(fd, 'order_id')}`);
    return 'حُذف الملف.';
  });
}

export async function labelStoryPreviewFile(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('orders');
    const supabase = await createClient();
    const { error } = await supabase.rpc('story_label_preview_file', { p_id: str(fd, 'id'), p_label: len(strOrNull(fd, 'label'), 60, 'العنوان') });
    if (error) throw error;
    revalidatePath(`/orders/${str(fd, 'order_id')}`);
    return 'حُفظ العنوان.';
  });
}

export async function sendStoryPreview(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('orders');
    const supabase = await createClient();
    const { error } = await supabase.rpc('story_send_preview', { p_request: str(fd, 'id'), p_note: strOrNull(fd, 'note') });
    if (error) throw error;
    revalidatePath(`/orders/${str(fd, 'order_id')}`);
    revalidatePath('/hikayati/requests');
    return 'أُرسلت المعاينة للزبون ووصله إشعار.';
  });
}
