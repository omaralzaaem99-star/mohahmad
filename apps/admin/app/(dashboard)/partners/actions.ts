'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { normalizePhone } from '@retaj/shared';
import { ActionError, assertPerm } from '@/lib/auth';
import { bool, num, run, str, type ActionState } from '@/lib/action';
import { createClient } from '@/lib/supabase/server';

const KINDS = ['school', 'college', 'university', 'institute', 'other'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function partnerFields(fd: FormData) {
  const name = str(fd, 'name').replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 120) throw new ActionError('اسم الجهة بين 2 و120 حرفًا.');
  const kind = KINDS.includes(str(fd, 'kind')) ? str(fd, 'kind') : 'school';
  const pct = num(fd, 'commission_pct');
  if (pct == null || !Number.isFinite(pct) || pct < 0 || pct > 100) throw new ActionError('نسبة الحصة بين 0 و100.');
  const phoneRaw = str(fd, 'contact_phone');
  let contact_phone: string | null = null;
  if (phoneRaw) {
    const p = normalizePhone(phoneRaw);
    if (!p.ok) throw new ActionError('رقم هاتف المسؤول غير صحيح. مثال: 0770 123 4567');
    contact_phone = p.e164;
  }
  const email = str(fd, 'contact_email').toLowerCase();
  if (email && !EMAIL_RE.test(email)) throw new ActionError('بريد المسؤول غير صحيح.');
  return {
    name,
    kind,
    commission_pct: Math.round(pct * 100) / 100,
    contact_name: str(fd, 'contact_name').slice(0, 80) || null,
    contact_phone,
    contact_email: email || null,
    notes: str(fd, 'notes').slice(0, 1000) || null,
    logo_path: str(fd, 'logo_path') || null,
    is_active: bool(fd, 'is_active'),
    sort: Math.trunc(num(fd, 'sort') ?? 0),
  };
}

export async function createPartner(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string | undefined;
  const res = await run(async () => {
    await assertPerm('admin');
    const supabase = await createClient();
    const { data, error } = await supabase.from('partners').insert(partnerFields(fd)).select('id').single();
    if (error?.code === '23505') throw new ActionError('توجد جهة بهذا الاسم.');
    if (error) throw error;
    id = data.id;
    revalidatePath('/partners');
  });
  if (res.ok && id) redirect(`/partners/${id}?created=1`);
  return res;
}

export async function updatePartner(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const id = str(fd, 'id');
    const supabase = await createClient();
    const { error } = await supabase.from('partners').update(partnerFields(fd)).eq('id', id);
    if (error?.code === '23505') throw new ActionError('توجد جهة بهذا الاسم.');
    if (error) throw error;
    revalidatePath('/partners');
    revalidatePath(`/partners/${id}`);
    return 'تم الحفظ. تغيير النسبة يسري على طلبات الاشتراك الجديدة فقط.';
  });
}

async function callPartnersFn(body: Record<string, unknown>, fallback: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke<{ ok: boolean; error?: string }>('admin-partners', { body });
  if (error || !data?.ok) {
    let msg = data?.error;
    if (!msg && error && 'context' in error) {
      try {
        msg = ((await (error as { context: Response }).context.json()) as { error?: string }).error;
      } catch {}
    }
    throw new ActionError(msg ?? fallback);
  }
}

/** حساب مشاهدة للجهة — يُنشأ في Supabase Auth عبر الخادم، وكلمة المرور لا تُحفظ ولا تُعرض بعد الإنشاء */
export async function createPartnerAccount(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const email = str(fd, 'email').toLowerCase();
    const password = String(fd.get('password') ?? '');
    const display_name = str(fd, 'display_name');
    if (!EMAIL_RE.test(email)) throw new ActionError('بريد إلكتروني غير صحيح.');
    if (password.length < 10) throw new ActionError('كلمة المرور 10 أحرف على الأقل.');
    if (display_name.length < 2) throw new ActionError('اكتب اسم المسؤول.');
    await callPartnersFn({ action: 'create', email, password, display_name, partner_id: str(fd, 'partner_id') }, 'تعذر إنشاء الحساب. تأكد من نشر وظيفة admin-partners.');
    revalidatePath(`/partners/${str(fd, 'partner_id')}`);
    return 'أُنشئ الحساب. أعطِ المسؤول البريد وكلمة المرور مباشرة، ورابط الدخول: لوحة الإدارة ← تسجيل الدخول.';
  });
}

export async function setPartnerAccountActive(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const active = str(fd, 'active') === '1';
    await callPartnersFn({ action: 'set_active', user_id: str(fd, 'user_id'), active }, 'تعذر تحديث الحساب.');
    revalidatePath(`/partners/${str(fd, 'partner_id')}`);
    return active ? 'فُعّل الحساب.' : 'عُطّل الحساب ولن يستطيع الدخول.';
  });
}

export async function resetPartnerPassword(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const password = String(fd.get('password') ?? '');
    if (password.length < 10) throw new ActionError('كلمة المرور 10 أحرف على الأقل.');
    await callPartnersFn({ action: 'reset_password', user_id: str(fd, 'user_id'), password }, 'تعذر تغيير كلمة المرور.');
    return 'عُيّنت كلمة مرور جديدة.';
  });
}

// ------------------------- تسديد حصة الجهة -------------------------
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function recordPartnerPayout(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const partnerId = str(fd, 'partner_id');
    const amount = num(fd, 'amount_iqd');
    if (amount == null || !Number.isInteger(amount) || amount <= 0) throw new ActionError('اكتب المبلغ بالدينار (رقم صحيح أكبر من صفر).');
    const paidOn = str(fd, 'paid_on');
    if (paidOn && !DATE_RE.test(paidOn)) throw new ActionError('التاريخ غير صحيح.');
    const supabase = await createClient();
    const { error } = await supabase.rpc('record_partner_payout', {
      p_partner_id: partnerId,
      p_amount_iqd: amount,
      p_paid_on: paidOn || null,
      p_note: str(fd, 'note').slice(0, 300) || null,
    });
    if (error) throw error;
    revalidatePath(`/partners/${partnerId}`);
    revalidatePath('/partners');
    return 'سُجّل التسديد ونقص المبلغ المطلوب.';
  });
}

export async function deletePartnerPayout(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const partnerId = str(fd, 'partner_id');
    const id = Number(str(fd, 'id'));
    if (!Number.isInteger(id) || id <= 0) throw new ActionError('التسديد غير موجود.');
    const supabase = await createClient();
    const { error } = await supabase.rpc('delete_partner_payout', { p_payout_id: id });
    if (error) throw error;
    revalidatePath(`/partners/${partnerId}`);
    revalidatePath('/partners');
    return 'حُذف التسديد وعاد مبلغه إلى المطلوب.';
  });
}
