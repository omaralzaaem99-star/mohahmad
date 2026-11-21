// إرسال إشعارات الأجهزة عبر Expo Push من صف notifications.
// يُستدعى من Database Webhook عند INSERT على notifications، ومن جدولة دورية (drain) لإعادة المحاولة وفحص الإيصالات.
// منع التكرار: كل إشعار «يُحجز» بتحديث ذري pending → sending قبل الإرسال.
import { adminClient, json, verifyInternalSecret } from '../_shared/supabase.ts';

const EXPO_SEND = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS = 'https://exp.host/--/api/v2/push/getReceipts';
const MAX_ATTEMPTS = 5;

type Ticket = { status: 'ok' | 'error'; id?: string; message?: string; details?: { error?: string } };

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

    const messages = tokens.map((t) => ({
      to: t.token,
      title: n.title,
      body: n.body,
      sound: 'default',
      priority: 'high',
      channelId: 'orders',
      data: { ...(n.data ?? {}), notification_id: n.id },
    }));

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
