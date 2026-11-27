// حذف حساب الزبون بطلب منه — إجراء خادمي موثّق وفق سياسة الاحتفاظ المعروضة في التطبيق:
//   • يرفض إذا كان لديه طلب جارٍ.
//   • يحذف ملفاته من التخزين، وعناوينه، ورموز أجهزته، ورسائله، وملفه الشخصي، وهوية المصادقة.
//   • يبقي سجل الطلبات المنتهية بدون بيانات شخصية (لأغراض محاسبية).
import { adminClient, corsHeaders, json, requireUser } from '../_shared/supabase.ts';

const FINAL = ['completed', 'cancelled'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, code: 'METHOD_NOT_ALLOWED' }, 405);

  const auth = await requireUser(req);
  if (!auth) return json({ ok: false, code: 'AUTH_REQUIRED' }, 401);
  const body = await req.json().catch(() => ({}));
  if (body?.confirm !== true) return json({ ok: false, code: 'CONFIRM_REQUIRED' }, 400);

  const uid = auth.user.id;
  const admin = adminClient();

  // الموظفون لا يحذفون حساباتهم من التطبيق (يديرها المدير)
  const { data: role } = await admin.from('user_roles').select('user_id').eq('user_id', uid).maybeSingle();
  if (role) return json({ ok: false, code: 'STAFF_ACCOUNT' }, 400);

  const { data: orders, error: ordersErr } = await admin.from('orders').select('id, status').eq('user_id', uid);
  if (ordersErr) return json({ ok: false, code: 'SERVER_ERROR' }, 500);
  if ((orders ?? []).some((o) => !FINAL.includes(o.status))) {
    return json({ ok: false, code: 'ACTIVE_ORDERS' }, 409);
  }
  const orderIds = (orders ?? []).map((o) => o.id);

  // 1) الملفات من التخزين أولًا (صفوفها تُحذف مع هوية المصادقة)
  const { data: files } = await admin.from('order_files').select('path').eq('owner_id', uid).neq('status', 'deleted');
  const paths = (files ?? []).map((f) => f.path);
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await admin.storage.from('customer-files').remove(paths.slice(i, i + 100));
    if (error) return json({ ok: false, code: 'STORAGE_ERROR' }, 500);
  }

  // 1ب) صور خزانة «ستايلي» (مجلد خاص باسم الحساب؛ صفوفها تُحذف مع الهوية)
  for (;;) {
    const { data: objs, error } = await admin.storage.from('styli').list(uid, { limit: 100 });
    if (error) {
      if (/not found/i.test(error.message)) break;
      return json({ ok: false, code: 'STORAGE_ERROR' }, 500);
    }
    if (!objs?.length) break;
    const { error: rmErr } = await admin.storage.from('styli').remove(objs.map((o) => `${uid}/${o.name}`));
    if (rmErr) return json({ ok: false, code: 'STORAGE_ERROR' }, 500);
    if (objs.length < 100) break;
  }

  // 2) إزالة البيانات الشخصية من الطلبات المنتهية مع الإبقاء على أرقامها ومبالغها
  if (orderIds.length) {
    await admin.from('messages').delete().in('order_id', orderIds);
    await admin
      .from('orders')
      .update({ recipient_name: 'حساب محذوف', recipient_phone: null, address_snapshot: null, customer_notes: null })
      .in('id', orderIds);
    await admin.from('order_items').update({ fields: {}, notes: null }).in('order_id', orderIds);
  }

  // 3) رموز الأجهزة (والإشعارات والعناوين والملف الشخصي تُحذف تتابعيًا مع الهوية)
  await admin.from('push_tokens').delete().eq('user_id', uid);

  await admin.from('activity_logs').insert({ actor_id: null, action: 'account_deleted', entity: 'profiles', entity_id: uid, details: { orders_kept: orderIds.length } });

  const { error: delErr } = await admin.auth.admin.deleteUser(uid);
  if (delErr) return json({ ok: false, code: 'AUTH_DELETE_FAILED' }, 500);
  return json({ ok: true });
});
