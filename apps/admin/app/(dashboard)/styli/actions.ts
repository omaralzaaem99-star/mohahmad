'use server';
import { revalidatePath } from 'next/cache';
import { ActionError, assertPerm } from '@/lib/auth';
import { bool, check, num, run, str, type ActionState } from '@/lib/action';
import { createClient } from '@/lib/supabase/server';

const ACCESS = ['off', 'testers', 'pro', 'all'];
const ACCESS_IOS = ['off', 'testers', 'all'];
const LOOK_QUALITY = ['low', 'medium', 'high'];

function int(fd: FormData, k: string, label: string, min: number, max: number): number {
  const v = num(fd, k);
  if (v == null || !Number.isInteger(v) || v < min || v > max) throw new ActionError(`${label}: رقم صحيح من ${min} إلى ${max}.`);
  return v;
}

function price(fd: FormData, k: string): number | '' {
  const v = num(fd, k);
  if (v == null) return '';
  if (!Number.isFinite(v) || v < 0 || v > 1000) throw new ActionError('سعر المليون رمز رقم بالدولار من 0 إلى 1000.');
  return v;
}

export async function saveStyliSettings(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('settings');
    const access = str(fd, 'access');
    if (!ACCESS.includes(access)) throw new ActionError('اختر من يستخدم ستايلي.');
    const accessIos = str(fd, 'access_ios');
    if (!ACCESS_IOS.includes(accessIos)) throw new ActionError('اختر من يستخدم ستايلي على آيفون.');
    const model = str(fd, 'ai_model');
    if (!/^[A-Za-z0-9._:-]{2,60}$/.test(model)) throw new ActionError('اسم النموذج بالإنجليزي كما يظهر في OpenAI، مثل gpt-5.4-mini.');
    const lookModel = str(fd, 'look_model');
    if (!/^[A-Za-z0-9._:-]{2,60}$/.test(lookModel)) throw new ActionError('اسم نموذج الصور بالإنجليزي كما يظهر في OpenAI، مثل gpt-image-1-mini.');
    const lookQuality = str(fd, 'look_quality');
    if (!LOOK_QUALITY.includes(lookQuality)) throw new ActionError('اختر جودة الصورة.');
    const lookPriceRaw = num(fd, 'look_price');
    if (lookPriceRaw != null && (!Number.isFinite(lookPriceRaw) || lookPriceRaw < 0 || lookPriceRaw > 10)) throw new ActionError('سعر الصورة بالدولار من 0 إلى 10.');
    const time = str(fd, 'notify_time');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || time < '05:00' || time > '20:00') throw new ActionError('وقت الإشعار بين 5:00 الصبح و8:00 المساء.');

    const p = {
      access,
      access_ios: accessIos,
      ai_model: model,
      min_items: int(fd, 'min_items', 'أقل عدد قطع', 5, 200),
      min_tops: int(fd, 'min_tops', 'أقل تيشرتات', 0, 100),
      min_bottoms: int(fd, 'min_bottoms', 'أقل بنطلونات', 0, 100),
      min_shoes: int(fd, 'min_shoes', 'أقل أحذية', 0, 100),
      max_items: int(fd, 'max_items', 'أكثر عدد قطع', 10, 300),
      daily_uploads: int(fd, 'daily_uploads', 'الرفع باليوم', 1, 300),
      daily_outfits: int(fd, 'daily_outfits', 'التنسيقات الإضافية باليوم', 0, 20),
      daily_budget: int(fd, 'daily_budget', 'سقف الطلبات باليوم', 10, 200000),
      notify_enabled: bool(fd, 'notify_enabled'),
      notify_time: time,
      active_days: int(fd, 'active_days', 'أيام النشاط', 1, 60),
      price_in_per_m: price(fd, 'price_in_per_m'),
      price_out_per_m: price(fd, 'price_out_per_m'),
      look_enabled: bool(fd, 'look_enabled'),
      look_model: lookModel,
      look_quality: lookQuality,
      look_per_user: int(fd, 'look_per_user', 'صور لكل طالب باليوم', 0, 20),
      look_daily_cap: int(fd, 'look_daily_cap', 'سقف الصور باليوم', 0, 100000),
      look_price: lookPriceRaw ?? '',
    };
    if (p.min_tops + p.min_bottoms + p.min_shoes > p.min_items) {
      throw new ActionError('مجموع أقل تيشرتات وبنطلونات وأحذية لازم يكون أصغر من أو يساوي أقل عدد قطع.');
    }
    if (p.min_items > p.max_items) throw new ActionError('أقل عدد قطع لازم يكون أصغر من أكثر عدد قطع.');

    const supabase = await createClient();
    check(await supabase.rpc('admin_save_styli_settings', { p }));
    revalidatePath('/styli');
    return 'حُفظت إعدادات ستايلي.';
  });
}

export async function addStyliTester(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('settings');
    const id = str(fd, 'identifier');
    if (id.length < 5) throw new ActionError('اكتب رقم هاتف الزبون أو بريده.');
    const supabase = await createClient();
    check(await supabase.rpc('admin_styli_add_tester', { p_identifier: id }));
    revalidatePath('/styli');
    return 'أُضيف الحساب للمختبرين.';
  });
}

export async function removeStyliTester(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('settings');
    const uid = str(fd, 'user_id');
    if (!/^[0-9a-f-]{36}$/i.test(uid)) throw new ActionError('حدّث الصفحة وحاول مجددًا.');
    const supabase = await createClient();
    check(await supabase.rpc('admin_styli_remove_tester', { p_user: uid }));
    revalidatePath('/styli');
    return 'أُزيل من المختبرين.';
  });
}

/** يتأكد من مفتاح OpenAI والنموذج عبر وظيفة الخادم — بلا تكلفة، والمفتاح لا يمر بالمتصفح */
export async function testStyli(_: ActionState, __: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('settings');
    const supabase = await createClient();
    const { data, error } = await supabase.functions.invoke<{
      ok: boolean; key_found?: boolean; key_valid?: boolean; model?: string; model_available?: boolean; status?: number;
      look_model?: string; look_model_available?: boolean;
    }>('styli', { body: { action: 'ping' } });
    if (error && !data) throw new ActionError('تعذر تشغيل الاختبار. تأكد من نشر وظيفة styli.');
    if (!data?.ok) throw new ActionError('ليس لديك صلاحية الاختبار.');
    if (!data.key_found) throw new ActionError('لم أجد مفتاح OpenAI. ضعه في Supabase ← Edge Functions ← Secrets باسم OPENAI_API_KEY.');
    if (!data.key_valid) throw new ActionError('المفتاح موجود لكن OpenAI رفضه. أنشئ مفتاحًا جديدًا وضعه مكان القديم.');
    if (!data.model_available) throw new ActionError(`المفتاح يعمل، لكن النموذج ${data.model} غير متاح له. جرّب gpt-5.4-mini.`);
    if (data.look_model && data.look_model_available === false) {
      throw new ActionError(`نموذج التنسيقات ${data.model} متاح، لكن نموذج الصور ${data.look_model} غير متاح لهذا المفتاح. جرّب gpt-image-1-mini، أو فعّل التحقق من المؤسسة بـ OpenAI إذا طلبه.`);
    }
    return `الاتصال يعمل: المفتاح سليم، والنموذج ${data.model} متاح${data.look_model ? `، ونموذج الصور ${data.look_model} متاح` : ''}.`;
  });
}
