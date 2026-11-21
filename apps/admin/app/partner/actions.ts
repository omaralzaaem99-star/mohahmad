'use server';
import { ActionError } from '@/lib/auth';
import { run, type ActionState } from '@/lib/action';
import { createClient } from '@/lib/supabase/server';

/** مسؤول الجهة يغيّر كلمة مروره بنفسه (الإجراء الوحيد المتاح لحساب الجهة) */
export async function changePartnerPassword(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const password = String(fd.get('password') ?? '');
    if (password.length < 10) throw new ActionError('كلمة المرور 10 أحرف على الأقل.');
    const supabase = await createClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw new ActionError('تعذر تغيير كلمة المرور. جرّب كلمة أقوى.');
    return 'تم تغيير كلمة المرور.';
  });
}
