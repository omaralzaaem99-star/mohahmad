// إدارة حسابات الموظفين (للمدير فقط): إنشاء حساب بريد/كلمة مرور وتعيين كلمة مرور جديدة.
// لوحة الويب تستدعيها بجلسة المدير؛ مفتاح الخدمة يبقى داخل Supabase.
import { adminClient, corsHeaders, json, requireUser } from '../_shared/supabase.ts';

const PERMS = ['orders', 'quotes', 'catalog', 'pricing', 'inventory', 'customers', 'messages', 'content', 'delivery', 'reports', 'settings', 'subscriptions'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, error: 'طريقة غير مسموحة' }, 405);

  const auth = await requireUser(req);
  if (!auth) return json({ ok: false, error: 'انتهت الجلسة.' }, 401);
  const admin = adminClient();
  const { data: me } = await admin.from('user_roles').select('role, is_active').eq('user_id', auth.user.id).maybeSingle();
  if (!me || me.role !== 'admin' || !me.is_active) return json({ ok: false, error: 'هذا الإجراء للمدير فقط.' }, 403);

  const body = await req.json().catch(() => ({}));

  if (body?.action === 'create') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const display = String(body.display_name ?? '').trim().slice(0, 80);
    const role = body.role === 'admin' ? 'admin' : 'staff';
    const perms = Array.isArray(body.permissions) ? body.permissions.filter((p: unknown) => typeof p === 'string' && PERMS.includes(p)) : [];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: false, error: 'بريد إلكتروني غير صحيح.' }, 400);
    if (password.length < 10) return json({ ok: false, error: 'كلمة المرور 10 أحرف على الأقل.' }, 400);
    if (display.length < 2) return json({ ok: false, error: 'اكتب اسم الموظف.' }, 400);

    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      // علامة يضعها الخادم فقط: تستثني حسابات الموظفين من إيقاف طرق دخول الزبائن
      app_metadata: { retaj_staff: true },
      user_metadata: { display_name: display, kind: 'staff' },
    });
    if (error || !created.user) {
      const exists = /already|registered|exists/i.test(error?.message ?? '');
      return json({ ok: false, error: exists ? 'هذا البريد مستخدم لحساب آخر.' : 'تعذر إنشاء الحساب.' }, 400);
    }
    const uid = created.user.id;
    const { error: roleErr } = await admin.from('user_roles').insert({ user_id: uid, role, email, display_name: display, created_by: auth.user.id });
    if (roleErr) {
      await admin.auth.admin.deleteUser(uid);
      return json({ ok: false, error: 'تعذر حفظ الدور.' }, 500);
    }
    if (perms.length) await admin.from('staff_permissions').insert(perms.map((p: string) => ({ user_id: uid, permission: p })));
    await admin.from('activity_logs').insert({ actor_id: auth.user.id, action: 'insert', entity: 'user_roles', entity_id: uid, details: { email, role, permissions: perms } });
    return json({ ok: true, user_id: uid });
  }

  if (body?.action === 'reset_password') {
    const uid = String(body.user_id ?? '');
    const password = String(body.password ?? '');
    if (password.length < 10) return json({ ok: false, error: 'كلمة المرور 10 أحرف على الأقل.' }, 400);
    // فقط حسابات الموظفين — لا تُمس حسابات الزبائن (تدخل برسائل SMS)
    const { data: target } = await admin.from('user_roles').select('user_id').eq('user_id', uid).maybeSingle();
    if (!target) return json({ ok: false, error: 'الموظف غير موجود.' }, 404);
    const { error } = await admin.auth.admin.updateUserById(uid, { password });
    if (error) return json({ ok: false, error: 'تعذر تغيير كلمة المرور.' }, 500);
    await admin.from('activity_logs').insert({ actor_id: auth.user.id, action: 'reset_password', entity: 'user_roles', entity_id: uid, details: {} });
    return json({ ok: true });
  }

  return json({ ok: false, error: 'إجراء غير معروف.' }, 400);
});
