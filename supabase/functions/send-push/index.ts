// إرسال إشعارات الأجهزة عبر Expo Push من صف notifications.
// يُستدعى من Database Webhook عند INSERT على notifications، ومن جدولة دورية (drain) لإعادة المحاولة وفحص الإيصالات.
// منع التكرار: كل إشعار «يُحجز» بتحديث ذري pending → sending قبل الإرسال.
import { adminClient, json, verifyInternalSecret } from '../_shared/supabase.ts';

const EXPO_SEND = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS = 'https://exp.host/--/api/v2/push/getReceipts';
const MAX_ATTEMPTS = 5;

type Ticket = { status: 'ok' | 'error'; id?: string; message?: string; details?: { error?: string } };
type Row = { id: string; user_id: string; title: string; body: string; data: Record<string, unknown> | null; push_attempts: number };
type Admin = ReturnType<typeof adminClient>;

const EXPO_BATCH = 100; // حد Expo لكل طلب
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';

/** صورة الإعلان (حاوية catalog العامة): أندرويد يعرضها مباشرة، iOS يحتاج Notification Service Extension */
function imageUrl(data: Record<string, unknown> | null): string | null {
  const p = data?.image_path;
  return typeof p === 'string' && /^announcements\/[A-Za-z0-9._-]{1,120}$/.test(p) ? `${SUPABASE_URL}/storage/v1/object/public/catalog/${p}` : null;
}

function message(n: Row, token: string) {
  const image = imageUrl(n.data);
  return {
    to: token,
    title: n.title,
    body: n.body,
    sound: 'default',
    priority: 'high',
    channelId: 'orders',
    data: { ...(n.data ?? {}), notification_id: n.id },
    ...(image ? { richContent: { image } } : {}),
  };
}

/** يحدّث صفوفًا كثيرة على دفعات حتى لا يطول رابط الطلب */
async function updateMany(admin: Admin, ids: string[], patch: Record<string, unknown>) {
  for (let i = 0; i < ids.length; i += 200) await admin.from('notifications').update(patch).in('id', ids.slice(i, i + 200));
}

/**
 * إعلان من اللوحة: يحجز كل إشعاراته المعلّقة مرة واحدة، ثم يرسل لكل الأجهزة على دفعات من 100.
 * ما يفشل يبقى failed وتعيد الجدولة الدورية محاولته صفًا صفًا.
 */
async function sendAnnouncement(admin: Admin, announcementId: string) {
  const stats = { sent: 0, skipped: 0, failed: 0, invalidated: 0 };
  const { data: claimed } = await admin
    .from('notifications')
    .update({ push_status: 'sending' })
    .eq('type', 'announcement')
    .eq('data->>announcement_id', announcementId)
    .in('push_status', ['pending', 'failed'])
    .select('id, user_id, title, body, data, push_attempts');
  const rows = (claimed ?? []) as Row[];
  if (!rows.length) return stats;

  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const tokensByUser = new Map<string, string[]>();
  for (let i = 0; i < userIds.length; i += 200) {
    const { data } = await admin.from('push_tokens').select('user_id, token').in('user_id', userIds.slice(i, i + 200)).eq('is_valid', true);
    for (const t of data ?? []) tokensByUser.set(t.user_id, [...(tokensByUser.get(t.user_id) ?? []), t.token]);
  }

  const noDevice = rows.filter((r) => !tokensByUser.get(r.user_id)?.length).map((r) => r.id);
  await updateMany(admin, noDevice, { push_status: 'skipped', push_error: 'NO_DEVICE' });
  stats.skipped += noDevice.length;

  const queue = rows.flatMap((r) => (tokensByUser.get(r.user_id) ?? []).map((token) => ({ row: r, msg: message(r, token) })));
  const ok = new Map<string, string[]>(); // notification id → "ticket|token"
  const failed = new Map<string, string>();
  for (let i = 0; i < queue.length; i += EXPO_BATCH) {
    const batch = queue.slice(i, i + EXPO_BATCH);
    try {
      const res = await fetch(EXPO_SEND, { method: 'POST', headers: expoHeaders(), body: JSON.stringify(batch.map((b) => b.msg)) });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(payload?.data)) throw new Error(`EXPO_HTTP_${res.status}`);
      const tickets = payload.data as Ticket[];
      for (let j = 0; j < batch.length; j++) {
        const t = tickets[j];
        const { row, msg } = batch[j];
        if (t?.status === 'ok' && t.id) ok.set(row.id, [...(ok.get(row.id) ?? []), `${t.id}|${msg.to}`]);
        else {
          if (t?.details?.error === 'DeviceNotRegistered') {
            await admin.from('push_tokens').update({ is_valid: false, invalid_reason: 'DeviceNotRegistered' }).eq('token', msg.to);
            stats.invalidated++;
          }
          if (!failed.has(row.id)) failed.set(row.id, t?.details?.error ?? t?.message ?? 'TICKET_FAILED');
        }
      }
    } catch (e) {
      for (const { row } of batch) if (!failed.has(row.id)) failed.set(row.id, String((e as Error).message).slice(0, 200));
    }
    if (i + EXPO_BATCH < queue.length) await new Promise((r) => setTimeout(r, 200)); // أقل بكثير من حد 600 إشعار بالثانية
  }

  const now = new Date().toISOString();
  for (const r of rows) {
    if (!tokensByUser.get(r.user_id)?.length) continue;
    const pairs = ok.get(r.id);
    if (pairs?.length) {
      await admin.from('notifications').update({ push_status: 'sent', push_ticket_ids: pairs, push_sent_at: now, push_attempts: r.push_attempts + 1, push_error: null }).eq('id', r.id);
      stats.sent++;
    } else {
      await admin.from('notifications').update({ push_status: 'failed', push_attempts: r.push_attempts + 1, push_error: failed.get(r.id) ?? 'ALL_TICKETS_FAILED' }).eq('id', r.id);
      stats.failed++;
    }
  }
  return stats;
}

function expoHeaders() {
  const token = Deno.env.get('EXPO_ACCESS_TOKEN'); // اختياري: إذا فعّلت «Enhanced push security»
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  if (!(await verifyInternalSecret(req, 'x-webhook-secret', 'PUSH_WEBHOOK_SECRET', 'push_webhook_secret'))) {
    return json({ error: 'UNAUTHORIZED' }, 401);
  }
  const admin = adminClient();
  const body = await req.json().catch(() => ({}));

  if (typeof body?.announcement_id === 'string' && /^[0-9a-f-]{36}$/.test(body.announcement_id)) {
    return json({ ok: true, announcement: true, ...(await sendAnnouncement(admin, body.announcement_id)) });
  }

  let ids: string[] = [];
  if (body?.record?.id && body?.table === 'notifications') {
    ids = [body.record.id];
  } else {
    // إشعارات علقت في «sending» بسبب انقطاع سابق تعود لقائمة إعادة المحاولة
    await admin
      .from('notifications')
      .update({ push_status: 'failed', push_error: 'STUCK_SENDING' })
      .eq('push_status', 'sending')
      .lt('created_at', new Date(Date.now() - 10 * 60_000).toISOString());
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { data } = await admin
      .from('notifications')
      .select('id')
      .in('push_status', ['pending', 'failed'])
      .lt('push_attempts', MAX_ATTEMPTS)
      .gte('created_at', since)
      .order('created_at')
      .limit(200);
    ids = (data ?? []).map((r) => r.id);
  }

  const stats = { sent: 0, skipped: 0, failed: 0, invalidated: 0, receipts: 0 };

  for (const id of ids) {
    // حجز ذري: إن أخذه استدعاء آخر لا نرسله مرة ثانية
    const { data: n } = await admin
      .from('notifications')
      .update({ push_status: 'sending' })
      .eq('id', id)
      .in('push_status', ['pending', 'failed'])
      .select('*')
      .maybeSingle();
    if (!n) continue;

    const { data: tokens } = await admin.from('push_tokens').select('token').eq('user_id', n.user_id).eq('is_valid', true);
    if (!tokens?.length) {
      await admin.from('notifications').update({ push_status: 'skipped', push_error: 'NO_DEVICE' }).eq('id', id);
      stats.skipped++;
      continue;
    }

    const messages = tokens.map((t) => message(n as Row, t.token));

    try {
      const res = await fetch(EXPO_SEND, { method: 'POST', headers: expoHeaders(), body: JSON.stringify(messages) });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(payload?.data)) throw new Error(`EXPO_HTTP_${res.status}`);
      const tickets = payload.data as Ticket[];
      const okPairs: string[] = [];
      for (let i = 0; i < tickets.length; i++) {
        const t = tickets[i];
        const token = messages[i].to;
        if (t.status === 'ok' && t.id) okPairs.push(`${t.id}|${token}`);
        else if (t.details?.error === 'DeviceNotRegistered') {
          await admin.from('push_tokens').update({ is_valid: false, invalid_reason: 'DeviceNotRegistered' }).eq('token', token);
          stats.invalidated++;
        }
      }
      await admin
        .from('notifications')
        .update(
          okPairs.length
            ? { push_status: 'sent', push_ticket_ids: okPairs, push_sent_at: new Date().toISOString(), push_attempts: n.push_attempts + 1, push_error: null }
            : { push_status: 'failed', push_attempts: n.push_attempts + 1, push_error: tickets[0]?.details?.error ?? tickets[0]?.message ?? 'ALL_TICKETS_FAILED' },
        )
        .eq('id', id);
      okPairs.length ? stats.sent++ : stats.failed++;
    } catch (e) {
      await admin
        .from('notifications')
        .update({ push_status: 'failed', push_attempts: n.push_attempts + 1, push_error: String((e as Error).message).slice(0, 200) })
        .eq('id', id);
      stats.failed++;
    }
  }

  // فحص الإيصالات (في وضع الجدولة فقط): إبطال رموز الأجهزة التي لم تعد مسجلة
  if (!body?.record) {
    const from = new Date(Date.now() - 24 * 3600_000).toISOString();
    const to = new Date(Date.now() - 15 * 60_000).toISOString();
    const { data: sent } = await admin
      .from('notifications')
      .select('id, push_ticket_ids')
      .eq('push_status', 'sent')
      .gte('push_sent_at', from)
      .lte('push_sent_at', to)
      .not('push_ticket_ids', 'is', null)
      .limit(300);
    const pairs = (sent ?? []).flatMap((s) => (s.push_ticket_ids as string[]).map((p) => p.split('|') as [string, string]));
    for (let i = 0; i < pairs.length; i += 300) {
      const chunk = pairs.slice(i, i + 300);
      const res = await fetch(EXPO_RECEIPTS, { method: 'POST', headers: expoHeaders(), body: JSON.stringify({ ids: chunk.map((c) => c[0]) }) });
      const receipts = (await res.json().catch(() => ({})))?.data ?? {};
      for (const [ticketId, token] of chunk) {
        const r = receipts[ticketId];
        if (r?.status === 'error' && r?.details?.error === 'DeviceNotRegistered') {
          await admin.from('push_tokens').update({ is_valid: false, invalid_reason: 'DeviceNotRegistered' }).eq('token', token);
          stats.invalidated++;
        }
      }
      stats.receipts += chunk.length;
    }
    // الإيصالات المفحوصة لا نعيد فحصها
    if (sent?.length) await admin.from('notifications').update({ push_ticket_ids: null }).in('id', sent.map((s) => s.id));
  }

  return json({ ok: true, ...stats });
});
