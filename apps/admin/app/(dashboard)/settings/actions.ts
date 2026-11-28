'use server';
import { revalidatePath } from 'next/cache';
import { firstError, settingsFormSchema, type OrderStatus } from '@retaj/shared';
import { ActionError, assertPerm } from '@/lib/auth';
import { bool, check, run, str, strOrNull, type ActionState } from '@/lib/action';
import { createClient } from '@/lib/supabase/server';

const DAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];

export async function saveSettings(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('settings');
    const parsed = settingsFormSchema.safeParse({
      name: str(fd, 'name'),
      slogan: strOrNull(fd, 'slogan'),
      primary_color: str(fd, 'primary_color'),
      accent_color: str(fd, 'accent_color'),
      phone: strOrNull(fd, 'phone'),
      whatsapp: strOrNull(fd, 'whatsapp'),
      address: strOrNull(fd, 'address'),
      map_url: str(fd, 'map_url'),
      pickup_enabled: bool(fd, 'pickup_enabled'),
      delivery_enabled: bool(fd, 'delivery_enabled'),
      phone_login_enabled: bool(fd, 'phone_login_enabled'),
      email_login_enabled: bool(fd, 'email_login_enabled'),
      upload_max_mb: str(fd, 'upload_max_mb'),
      upload_max_files: str(fd, 'upload_max_files'),
      abandoned_upload_hours: str(fd, 'abandoned_upload_hours'),
      file_retention_days: str(fd, 'file_retention_days'),
    });
    if (!parsed.success) throw new ActionError(firstError(parsed.error));
    if (!parsed.data.pickup_enabled && !parsed.data.delivery_enabled) throw new ActionError('فعّل الاستلام أو التوصيل على الأقل.');
    if (!parsed.data.phone_login_enabled && !parsed.data.email_login_enabled) throw new ActionError('فعّل طريقة دخول واحدة على الأقل للزبائن.');
    const working_hours = DAYS.map((day, i) => ({
      day,
      open: str(fd, `open_${i}`) || null,
      close: str(fd, `close_${i}`) || null,
      closed: bool(fd, `closed_${i}`),
    }));
    const cancellable = fd.getAll('cancellable').map(String) as OrderStatus[];
    const supabase = await createClient();
    check(
      await supabase
        .from('store_settings')
        .update({ ...parsed.data, logo_path: strOrNull(fd, 'logo_path'), working_hours, customer_cancellable_statuses: cancellable })
        .eq('id', true),
    );
    revalidatePath('/', 'layout');
    return 'تم حفظ الإعدادات. التطبيق يحدّثها تلقائيًا.';
  });
}

export async function saveLegal(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('settings');
    const supabase = await createClient();
    const bump = bool(fd, 'bump_version');
    const legalName = str(fd, 'legal_name');
    if (legalName.length < 2 || legalName.length > 80) throw new ActionError('الاسم الرسمي من 2 إلى 80 حرفًا.');
    const update: Record<string, string> = {
      terms_text: str(fd, 'terms_text'),
      privacy_text: str(fd, 'privacy_text'),
      refund_text: str(fd, 'refund_text'),
      payment_terms_text: str(fd, 'payment_terms_text'),
      legal_name: legalName,
    };
    // رفع نسخة الشروط يطلب من كل زبون الموافقة من جديد عند فتح التطبيق
    if (bump) update.terms_version = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
    check(await supabase.from('store_settings').update(update).eq('id', true));
    revalidatePath('/settings');
    return bump ? 'تم الحفظ ورفع نسخة الشروط. سيُطلب من الزبائن الموافقة مجددًا.' : 'تم حفظ النصوص.';
  });
}

/** روابط التطبيق في Google Play وApp Store — تظهر أزرارًا في الموقع بدل رابط APK و«آيفون قريبًا» */
export async function saveAppLinks(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('settings');
    const play = str(fd, 'play_store_url').trim();
    const ios = str(fd, 'app_store_url').trim();
    if (play && (play.length > 300 || !/^https:\/\/play\.google\.com\/store\/apps\/details\?id=[A-Za-z0-9._]+/.test(play))) {
      throw new ActionError('رابط Google Play لازم يبدأ بـ https://play.google.com/store/apps/details?id=');
    }
    if (ios && (ios.length > 300 || !/^https:\/\/apps\.apple\.com\/[A-Za-z0-9/_.?=&%-]+$/.test(ios))) {
      throw new ActionError('رابط App Store لازم يبدأ بـ https://apps.apple.com/');
    }
    const supabase = await createClient();
    check(await supabase.from('store_settings').update({ play_store_url: play || null, app_store_url: ios || null }).eq('id', true));
    revalidatePath('/settings');
    revalidatePath('/site', 'layout');
    return 'تم حفظ روابط المتاجر، وتظهر في الموقع مباشرة.';
  });
}

/** أقسام التطبيق: «ظاهر» و«متوفر» ورسالة عدم التوفر والترتيب، و«حكايتي» بنفس المفتاحين */
export async function saveSections(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('settings');
    const ids = fd.getAll('section_id').filter((v): v is string => typeof v === 'string');
    const sections = ids.map((id) => {
      const note = str(fd, `note_${id}`);
      if (note.length > 200) throw new ActionError('رسالة عدم التوفر 200 حرف كحد أقصى.');
      const sort = Number(str(fd, `sort_${id}`));
      return {
        id,
        is_visible: bool(fd, `vis_${id}`),
        is_available: bool(fd, `avail_${id}`),
        unavailable_note: note,
        sort: Number.isFinite(sort) ? Math.trunc(sort) : 0,
      };
    });
    const storyNote = str(fd, 'story_note');
    if (storyNote.length > 200) throw new ActionError('رسالة عدم التوفر 200 حرف كحد أقصى.');
    const story = fd.has('story_row')
      ? { show_in_app: bool(fd, 'story_vis'), is_open: bool(fd, 'story_open'), unavailable_note: storyNote }
      : null;
    const supabase = await createClient();
    check(await supabase.rpc('admin_save_app_sections', { p_sections: sections, p_story: story }));
    revalidatePath('/settings');
    revalidatePath('/catalog');
    revalidatePath('/hikayati/content');
    return 'تم حفظ الأقسام. يظهر التغيير في التطبيق والموقع خلال دقائق.';
  });
}
