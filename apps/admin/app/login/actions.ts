'use server';
import { redirect } from 'next/navigation';
import { toArabicError } from '@retaj/shared';
import { createClient } from '@/lib/supabase/server';

export async function login(_: { error?: string }, fd: FormData): Promise<{ error?: string }> {
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const password = String(fd.get('password') ?? '');
  const next = String(fd.get('next') ?? '');
  if (!email || !password) return { error: 'اكتب البريد وكلمة المرور.' };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return { error: error.code === 'invalid_credentials' ? 'البريد أو كلمة المرور غير صحيحة.' : toArabicError(error) };
  }
  // دخول ناجح لا يكفي: يجب أن يكون موظفًا فعّالًا
  const { data: access } = await supabase.rpc('my_access');
  const a = access as { role: string; partner?: { id: string } | null } | null;
  if (a?.role === 'customer' && a.partner) redirect('/partner');
  if (!a || a.role === 'customer') {
    await supabase.auth.signOut();
    return { error: 'هذا الحساب لا يملك صلاحية دخول لوحة الإدارة.' };
  }
  redirect(next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/partner') ? next : '/');
}
