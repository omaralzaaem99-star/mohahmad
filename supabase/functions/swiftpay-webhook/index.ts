// إشعارات SwiftPay IQ (payment.succeeded / invoice.paid / payment.failed / payment.refunded …)
// يُسجَّل هذا الرابط في لوحة SwiftPay:  https://<project>.supabase.co/functions/v1/swiftpay-webhook
//
// * لا يُصدَّق أي إشعار قبل التحقق من X-SwiftPay-Signature (HMAC-SHA256 بسر whsec_ من Vault، ونافذة 5 دقائق).
// * الرد سريع: تحقق + استدعاء واحد لقاعدة البيانات (أقل من ثانية)، والبوابة تقطع بعد 10 ثوانٍ.
// * التكرار آمن: نفس الحدث لنفس الدفعة يُطبق مرة واحدة (event_key فريد).
// * 401 عند توقيع خاطئ (لا تعيد البوابة المحاولة)، و5xx عند خلل مؤقت (تعيد المحاولة حتى 6 مرات).
import { adminClient } from '../_shared/supabase.ts';
import { eventKey, verifySwiftPaySignature } from '../_shared/swiftpay.ts';

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { ok: false });
  const raw = await req.text();
  if (raw.length > 256 * 1024) return reply(413, { ok: false });

  const admin = adminClient();
  const { data: cfg, error: cfgErr } = await admin.rpc('swiftpay_config');
  if (cfgErr) return reply(503, { ok: false, code: 'SERVER_ERROR' });
  const secret = (cfg as { webhook_secret?: string | null } | null)?.webhook_secret;
  // سر التوقيع غير مضبوط بعد: 503 حتى تعيد البوابة المحاولة لاحقًا بدل ضياع الإشعار
  if (!secret) return reply(503, { ok: false, code: 'NOT_CONFIGURED' });

  const check = await verifySwiftPaySignature(secret, req.headers.get('X-SwiftPay-Signature'), raw, Math.floor(Date.now() / 1000));
  if (check !== 'ok') return reply(401, { ok: false, code: `SIGNATURE_${check.toUpperCase()}` });

  let payload: { event?: unknown; data?: unknown };
  try {
    payload = JSON.parse(raw);
  } catch {
    return reply(400, { ok: false, code: 'BAD_JSON' });
  }
  const event = typeof payload?.event === 'string' ? payload.event : '';
  const data = payload?.data && typeof payload.data === 'object' ? (payload.data as Record<string, unknown>) : {};
  if (!event) return reply(400, { ok: false, code: 'NO_EVENT' });

  const { data: result, error } = await admin.rpc('swiftpay_apply_event', {
    p_event_key: await eventKey(event, data, raw),
    p_event: event,
    p_data: data,
  });
  if (error) return reply(500, { ok: false, code: 'APPLY_FAILED' });
  return reply(200, { ok: true, result });
});
