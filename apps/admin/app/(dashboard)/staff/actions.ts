'use server';
import { revalidatePath } from 'next/cache';
import { firstError, staffCreateSchema, type StaffPermission } from '@retaj/shared';
import { ActionError, assertPerm } from '@/lib/auth';
import { bool, check, run, str, type ActionState } from '@/lib/action';
import { createClient } from '@/lib/supabase/server';

/** إنشاء حساب موظف عبر وظيفة الخادم admin-staff (تتحقق أن الطالب مدير وتستخدم مفتاح الخدمة داخل Supabase) */
export async function createStaff(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const parsed = staffCreateSchema.safeParse({
      email: str(fd, 'email'),
      password: String(fd.get('password') ?? ''),
      display_name: str(fd, 'display_name'),
      role: str(fd, 'role'),
      permissions: fd.getAll('permissions').map(String),
    });
    if (!parsed.success) throw new ActionError(firstError(parsed.error));
    const supabase = await createClient();
    const { data, error } = await supabase.functions.invoke<{ ok: boolean; error?: string }>('admin-staff', {
      body: { action: 'create', ...parsed.data },
    });
    if (error || !data?.ok) {
      let msg = data?.error;
      if (!msg && error && 'context' in error) {
        try {
          msg = ((await (error as { context: Response }).context.json()) as { error?: string }).error;
        } catch {}
      }
      throw new ActionError(msg ?? 'تعذر إنشاء الحساب. تأكد من نشر وظيفة admin-staff.');
    }
    revalidatePath('/staff');
    return 'تم إنشاء حساب الموظف. أعطه البريد وكلمة المرور ليغيرها بعد الدخول.';
  });
}

export async function updateStaff(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const supabase = await createClient();
    check(
      await supabase.rpc('set_staff_access', {
        p_user_id: str(fd, 'user_id'),
        p_role: str(fd, 'role') as 'staff' | 'admin',
        p_permissions: fd.getAll('permissions').map(String) as StaffPermission[],
        p_is_active: bool(fd, 'is_active'),
        p_display_name: str(fd, 'display_name') || null,
      }),
    );
    revalidatePath('/staff');
    return 'تم تحديث الصلاحيات.';
  });
}

export async function resetStaffPassword(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const password = String(fd.get('password') ?? '');
    if (password.length < 10) throw new ActionError('كلمة المرور 10 أحرف على الأقل.');
    const supabase = await createClient();
    const { data, error } = await supabase.functions.invoke<{ ok: boolean; error?: string }>('admin-staff', {
      body: { action: 'reset_password', user_id: str(fd, 'user_id'), password },
    });
    if (error || !data?.ok) throw new ActionError(data?.error ?? 'تعذر تغيير كلمة المرور.');
    return 'تم تعيين كلمة مرور جديدة.';
  });
}

/** الموظف يغيّر كلمة مروره بنفسه */
export async function changeMyPassword(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const password = String(fd.get('password') ?? '');
    if (password.length < 10) throw new ActionError('كلمة المرور 10 أحرف على الأقل.');
    const supabase = await createClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw new ActionError('تعذر تغيير كلمة المرور. جرّب كلمة أقوى.');
    return 'تم تغيير كلمة المرور.';
  });
}
