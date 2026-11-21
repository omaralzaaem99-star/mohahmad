// صيانة دورية (كل ساعة مثلًا):
//   • حذف الرفوعات المهجورة (لم تُرفق بطلب خلال المدة المحددة في الإعدادات)
//   • حذف ملفات الطلبات المنتهية بعد مدة الاحتفاظ (يبقى سجل الملف بحالة deleted)
//   • إنهاء عروض الأسعار التي تجاوزت تاريخ صلاحيتها
import { adminClient, json, verifyInternalSecret } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  if (!(await verifyInternalSecret(req, 'x-cron-secret', 'CRON_SECRET', 'cron_secret'))) return json({ error: 'UNAUTHORIZED' }, 401);

  const admin = adminClient();
  const { data: due, error } = await admin.rpc('files_due_for_cleanup', { p_limit: 500 });
  if (error) return json({ error: 'QUERY_FAILED' }, 500);

  const rows = (due ?? []) as { id: string; path: string; reason: 'abandoned' | 'retention' }[];
  let removed = 0;
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const { error: rmErr } = await admin.storage.from('customer-files').remove(chunk.map((r) => r.path));
    if (rmErr) continue; // يُعاد في التشغيل التالي
    const abandoned = chunk.filter((r) => r.reason === 'abandoned').map((r) => r.id);
    const retention = chunk.filter((r) => r.reason === 'retention').map((r) => r.id);
    if (abandoned.length) await admin.from('order_files').delete().in('id', abandoned).eq('status', 'uploaded');
    if (retention.length) await admin.from('order_files').update({ status: 'deleted', deleted_at: new Date().toISOString() }).in('id', retention);
    removed += chunk.length;
  }

  const { data: expired } = await admin.rpc('expire_quotes');
  return json({ ok: true, files_removed: removed, quotes_expired: expired ?? 0 });
});
