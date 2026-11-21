import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import type { MyAccess, StaffPermission } from '@retaj/shared';
import { createClient } from './supabase/server';

/** صلاحيات المستخدم الحالي من الخادم (مرة واحدة لكل طلب) */
export const getAccess = cache(async (): Promise<(MyAccess & { email: string | null }) | null> => {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return null;
  const { data, error } = await supabase.rpc('my_access');
  if (error || !data) return null;
  return { ...(data as MyAccess), email: (claims.claims.email as string | undefined) ?? null };
});

/** للصفحات: يعيد التوجيه إذا لم يكن موظفًا فعّالًا */
export async function requireStaff() {
  const access = await getAccess();
  if (!access) redirect('/login');
  // حساب مشاهدة جهة تعليمية: له صفحة إحصاءاته فقط
  if (access.role === 'customer' && access.partner) redirect('/partner');
  if (access.role === 'customer') redirect('/login?error=not_staff');
  return access;
}

/** لوحة الجهة: حساب مشاهدة فعّال فقط */
export async function requirePartner() {
  const access = await getAccess();
  if (!access) redirect('/login');
  if (!access.partner) redirect(access.role === 'customer' ? '/login?error=not_staff' : '/');
  return access as typeof access & { partner: { id: string; name: string } };
}

/** صفحات إعدادات Pro والجهات وسجلها: المدير فقط */
export async function requireAdminPage() {
  const access = await requireStaff();
  if (access.role !== 'admin') redirect('/?error=forbidden');
  return access;
}

export async function requirePermPage(p: StaffPermission) {
  const access = await requireStaff();
  if (!access.permissions.includes(p)) redirect('/?error=forbidden');
  return access;
}

export function can(access: Pick<MyAccess, 'permissions'> | null, p: StaffPermission) {
  return !!access?.permissions.includes(p);
}

/** للإجراءات: يتحقق من الجلسة والصلاحية لكل عملية (RLS تفرض نفس القاعدة في القاعدة) */
export async function assertPerm(p: StaffPermission | 'admin') {
  const access = await getAccess();
  if (!access || access.role === 'customer') throw new ActionError('انتهت الجلسة أو لا تملك صلاحية.');
  if (p === 'admin' ? access.role !== 'admin' : !access.permissions.includes(p)) {
    throw new ActionError('ليس لديك صلاحية لهذا الإجراء.');
  }
  return access;
}

export class ActionError extends Error {}
