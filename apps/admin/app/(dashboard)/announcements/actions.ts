'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ActionError, assertPerm } from '@/lib/auth';
import { check, run, str, strOrNull, type ActionState } from '@/lib/action';
import { createClient } from '@/lib/supabase/server';

const LINK_TYPES = ['none', 'print', 'category', 'product', 'url'] as const;

/** إرسال إعلان لكل زبائن التطبيق: إشعار داخل التطبيق + إشعار فوري للأجهزة المسجّلة */
export async function sendAnnouncement(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('content');
    const title = str(fd, 'title').trim();
    const body = str(fd, 'body').trim();
    const image = strOrNull(fd, 'image_path');
    const linkType = (str(fd, 'link_type') || 'none') as (typeof LINK_TYPES)[number];
    const linkValue = strOrNull(fd, 'link_value')?.trim() || null;

    if (title.length < 2 || title.length > 80) throw new ActionError('العنوان من 2 إلى 80 حرفًا.');
    if (body.length < 2 || body.length > 500) throw new ActionError('نص الإعلان من 2 إلى 500 حرف.');
    if (image && !/^announcements\/[A-Za-z0-9._-]{1,120}$/.test(image)) throw new ActionError('ارفع الصورة من جديد.');
    if (!LINK_TYPES.includes(linkType)) throw new ActionError('اختر ماذا يفتح الإعلان عند الضغط.');
    if (linkType === 'url' && !/^https:\/\/\S+$/.test(linkValue ?? '')) throw new ActionError('الرابط يجب أن يبدأ بـ https://');
    if (linkType === 'product' && !/^[0-9a-f-]{36}$/.test(linkValue ?? '')) throw new ActionError('اكتب معرّف المنتج كما يظهر في صفحة المنتجات.');
    if (linkType === 'category' && !linkValue) throw new ActionError('اكتب اسم القسم المختصر (slug).');

    const supabase = await createClient();
    const res = check(
      await supabase.rpc('admin_send_announcement', {
        p_title: title,
        p_body: body,
        p_image_path: image,
        p_link_type: linkType,
        p_link_value: linkType === 'none' || linkType === 'print' ? null : linkValue,
      }),
    ) as { id: string; recipients: number };
    revalidatePath('/announcements');
    // إعادة تحميل الصفحة تفرغ النموذج والصورة حتى لا يُرسل الإعلان مرتين بالخطأ
    redirect(`/announcements?sent=${res.recipients}`);
  });
}
