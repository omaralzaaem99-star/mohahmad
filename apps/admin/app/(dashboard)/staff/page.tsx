import { STAFF_PERMISSION_LABELS, formatDate, type StaffPermission } from '@retaj/shared';
import { requireStaff } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ActionForm, Check, Input, Select, Submit } from '@/components/forms';
import { Notice, PageHeader, Pill, Section } from '@/components/ui';
import { changeMyPassword, createStaff, resetStaffPassword, updateStaff } from './actions';

const PERMS = Object.entries(STAFF_PERMISSION_LABELS) as [StaffPermission, string][];

export default async function StaffPage() {
  const access = await requireStaff();
  const supabase = await createClient();

  if (access.role !== 'admin') {
    // الموظف يرى فقط تغيير كلمة مروره
    return (
      <>
        <PageHeader title="حسابي" />
        <Section title="تغيير كلمة المرور">
          <ActionForm action={changeMyPassword} resetOnSuccess className="max-w-sm space-y-3">
            <Input label="كلمة المرور الجديدة" name="password" type="password" minLength={10} required autoComplete="new-password" ltr />
            <Submit>حفظ</Submit>
          </ActionForm>
        </Section>
      </>
    );
  }

  const [{ data: staff }, { data: perms }] = await Promise.all([
    supabase.from('user_roles').select('*').order('created_at'),
    supabase.from('staff_permissions').select('user_id, permission'),
  ]);
  if (!staff) redirect('/');
  const permsOf = (uid: string) => new Set((perms ?? []).filter((p) => p.user_id === uid).map((p) => p.permission as StaffPermission));

  return (
    <>
      <PageHeader title="الموظفون والصلاحيات" subtitle="لا يوجد تسجيل عام للموظفين. المدير وحده ينشئ الحسابات ويحدد الصلاحيات." />
      <div className="mb-6">
        <Notice>الموظف يرى فقط الأقسام المسموحة له، وقاعدة البيانات تمنعه من غيرها حتى لو حاول مباشرة. المدير يملك كل الصلاحيات.</Notice>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        {staff.map((s) => {
          const mine = permsOf(s.user_id);
          return (
            <Section key={s.user_id} title={s.display_name ?? s.email ?? 'موظف'} actions={<>{s.role === 'admin' ? <Pill tone="attention">مدير</Pill> : <Pill>موظف</Pill>}{!s.is_active ? <Pill tone="danger">موقوف</Pill> : null}</>}>
              <p className="mb-3 text-[13px] text-muted"><bdi className="ltr">{s.email}</bdi> — منذ {formatDate(s.created_at)}</p>
              <ActionForm action={updateStaff} className="space-y-3">
                <input type="hidden" name="user_id" value={s.user_id} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input label="الاسم الظاهر" name="display_name" defaultValue={s.display_name ?? ''} />
                  <Select label="الدور" name="role" defaultValue={s.role} options={[{ value: 'staff', label: 'موظف' }, { value: 'admin', label: 'مدير' }]} />
                </div>
                <fieldset>
                  <legend className="label">الصلاحيات (للموظف)</legend>
                  <div className="grid grid-cols-2 gap-x-4">
                    {PERMS.map(([k, l]) => <Check key={k} label={l} name="permissions" value={k} defaultChecked={mine.has(k)} />)}
                  </div>
                </fieldset>
                <Check label="الحساب فعّال" name="is_active" defaultChecked={s.is_active} />
                <Submit variant="outline">حفظ الصلاحيات</Submit>
              </ActionForm>
              {s.user_id !== access.user_id ? (
                <details className="mt-4">
                  <summary className="cursor-pointer text-[13px] text-ink">تعيين كلمة مرور جديدة</summary>
                  <ActionForm action={resetStaffPassword} resetOnSuccess className="mt-2 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="user_id" value={s.user_id} />
                    <Input label="كلمة مرور مؤقتة" name="password" type="password" minLength={10} required autoComplete="new-password" ltr />
                    <Submit variant="outline">تعيين</Submit>
                  </ActionForm>
                </details>
              ) : null}
            </Section>
          );
        })}
        <Section title="إضافة موظف">
          <ActionForm action={createStaff} resetOnSuccess className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="الاسم" name="display_name" required />
              <Input label="البريد الإلكتروني" name="email" type="email" required ltr />
              <Input label="كلمة مرور مؤقتة" name="password" type="password" minLength={10} required autoComplete="new-password" hint="10 أحرف على الأقل" ltr />
              <Select label="الدور" name="role" options={[{ value: 'staff', label: 'موظف' }, { value: 'admin', label: 'مدير' }]} />
            </div>
            <fieldset>
              <legend className="label">الصلاحيات</legend>
              <div className="grid grid-cols-2 gap-x-4">
                {PERMS.map(([k, l]) => <Check key={k} label={l} name="permissions" value={k} defaultChecked={k === 'orders' || k === 'messages'} />)}
              </div>
            </fieldset>
            <Submit>إنشاء الحساب</Submit>
          </ActionForm>
        </Section>
        <Section title="كلمة مروري">
          <ActionForm action={changeMyPassword} resetOnSuccess className="space-y-3">
            <Input label="كلمة المرور الجديدة" name="password" type="password" minLength={10} required autoComplete="new-password" ltr />
            <Submit variant="outline">حفظ</Submit>
          </ActionForm>
          <p className="mt-3 text-[12px] text-muted">لتعزيز الحماية يمكن تفعيل المصادقة الثنائية (MFA) في Supabase Auth لاحقًا.</p>
        </Section>
      </div>
    </>
  );
}
