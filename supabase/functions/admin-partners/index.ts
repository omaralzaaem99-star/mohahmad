// حسابات مشاهدة الجهات التعليمية (للمدير فقط): إنشاء، تعطيل/تفعيل، تعيين كلمة مرور جديدة.
// لا تسجيل ذاتي للجهات. كلمة المرور تُمرر إلى Supabase Auth مباشرة ولا تُحفظ أو تُسجل أو تُعاد.
import { adminClient, corsHeaders, json, requireUser } from '../_shared/supabase.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// حظر طويل جدًا = تعطيل الدخول؛ "none" يرفعه
const BAN_FOREVER = '876000h';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, error: 'طريقة غير مسموحة' }, 405);

  const auth = await requireUser(req);
  if (!auth) return json({ ok: false, error: 'انتهت الجلسة.' }, 401);
  const admin = adminClient();
  const { data: me } = await admin.from('user_roles').select('role, is_active').eq('user_id', auth.user.id).maybeSingle();
  if (!me || me.role !== 'admin' || !me.is_active) return json({ ok: false, error: 'هذا الإجراء للمدير فقط.' }, 403);

  const body = await req.json().catch(() => ({}));
  const log = (action: string, entityId: string, details: Record<string, unknown>) =>
    admin.from('activity_logs').insert({ actor_id: auth.user.id, action, entity: 'partner_accounts', entity_id: entityId, details });

  if (body?.action === 'create') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const display = String(body.display_name ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
    const partnerId = String(body.partner_id ?? '');
    if (!EMAIL_RE.test(email)) return json({ ok: false, error: 'بريد إلكتروني غير صحيح.' }, 400);
    if (password.length < 10) return json({ ok: false, error: 'كلمة المرور 10 أحرف على الأقل.' }, 400);
    if (display.length < 2) return json({ ok: false, error: 'اكتب اسم المسؤول.' }, 400);
    const { data: partner } = await admin.from('partners').select('id, name').eq('id', partnerId).maybeSingle();
    if (!partner) return json({ ok: false, error: 'الجهة غير موجودة.' }, 404);

    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      // علامة يضعها الخادم فقط: تستثني حساب الجهة من إيقاف التسجيل الذاتي بالبريد
      app_metadata: { retaj_partner: true },
      user_metadata: { display_name: display, kind: 'partner' },
    });
    if (error || !created.user) {
      const exists = /already|registered|exists/i.test(error?.message ?? '');
      return json({ ok: false, error: exists ? 'هذا البريد مستخدم لحساب آخر.' : 'تعذر إنشاء الحساب.' }, 400);
    }
    const uid = created.user.id;
    const { error: linkErr } = await admin
      .from('partner_accounts')
      .insert({ user_id: uid, partner_id: partner.id, display_name: display, email, created_by: auth.user.id });
    if (linkErr) {
      await admin.auth.admin.deleteUser(uid);
      return json({ ok: false, error: 'تعذر ربط الحساب بالجهة.' }, 500);
    }
    await log('insert', uid, { email, partner_id: partner.id, partner_name: partner.name });
    return json({ ok: true, user_id: uid });
  }

  // كل الإجراءات التالية على حسابات الجهات فقط — لا تمس حسابات الزبائن أو الموظفين
  const uid = String(body?.user_id ?? '');
  const { data: account } = await admin.from('partner_accounts').select('user_id, email').eq('user_id', uid).maybeSingle();
  if (!account) return json({ ok: false, error: 'حساب الجهة غير موجود.' }, 404);

  if (body?.action === 'set_active') {
    const active = body.active === true;
    const { error } = await admin.auth.admin.updateUserById(uid, { ban_duration: active ? 'none' : BAN_FOREVER });
    if (error) return json({ ok: false, error: 'تعذر تحديث حالة الدخول.' }, 500);
    await admin.from('partner_accounts').update({ is_active: active }).eq('user_id', uid);
    await log(active ? 'enable' : 'disable', uid, { email: account.email });
    return json({ ok: true });
  }

  if (body?.action === 'reset_password') {
    const password = String(body.password ?? '');
    if (password.length < 10) return json({ ok: false, error: 'كلمة المرور 10 أحرف على الأقل.' }, 400);
    const { error } = await admin.auth.admin.updateUserById(uid, { password });
    if (error) return json({ ok: false, error: 'تعذر تغيير كلمة المرور.' }, 500);
    await log('reset_password', uid, { email: account.email });
    return json({ ok: true });
  }

  return json({ ok: false, error: 'إجراء غير معروف.' }, 400);
});
