// إنشاء رابط دفع SwiftPay لطلب أو لاشتراك Pro، واختبار الاتصال للمدير.
//   POST { kind: 'order' | 'pro', id }   → { ok, pay_url, payment_id }
//   POST { action: 'ping' }              → للمدير فقط: يتحقق من المفتاح وعنوان الواجهة
// المبلغ وصاحب الطلب يُتحقق منهما في قاعدة البيانات (swiftpay_begin)؛ التطبيق لا يرسل مبلغًا.
// مفتاح SwiftPay يُقرأ من Vault عبر مفتاح الخدمة داخل الخادم ولا يخرج في أي رد.
import { adminClient, corsHeaders, json, requireUser } from '../_shared/supabase.ts';
import { invoiceBody, joinUrl, readInvoiceResponse } from '../_shared/swiftpay.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Cfg = { enabled: boolean; api_base_url: string | null; api_key: string | null; api_key_mode: 'test' | 'live' | null };

const code = (e: { message?: string } | null) => (e?.message ?? '').split(':')[0].trim() || 'SERVER_ERROR';

async function call(cfg: Cfg, path: string, init: RequestInit = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15_000);
  try {
    return await fetch(joinUrl(cfg.api_base_url!, path), {
      ...init,
      signal: ctl.signal,
      headers: { Authorization: `Bearer ${cfg.api_key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    });
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, code: 'METHOD_NOT_ALLOWED' }, 405);

  const auth = await requireUser(req);
  if (!auth) return json({ ok: false, code: 'AUTH_REQUIRED' }, 401);
  const body = await req.json().catch(() => ({}));
  const admin = adminClient();

  const { data: cfgData, error: cfgErr } = await admin.rpc('swiftpay_config');
  if (cfgErr) return json({ ok: false, code: 'SERVER_ERROR' }, 500);
  const cfg = cfgData as Cfg;

  // اختبار الاتصال من لوحة الإدارة
  if (body?.action === 'ping') {
    const { data: role } = await admin.from('user_roles').select('role').eq('user_id', auth.user.id).eq('is_active', true).maybeSingle();
    if (role?.role !== 'admin') return json({ ok: false, code: 'FORBIDDEN' }, 403);
    if (!cfg?.api_base_url || !cfg?.api_key) return json({ ok: false, code: 'GATEWAY_NOT_CONFIGURED' }, 400);
    let ok = false;
    let message = '';
    try {
      const res = await call(cfg, 'invoices?limit=1', { method: 'GET' });
      ok = res.ok;
      message =
        res.ok ? `متصل (${cfg.api_key_mode === 'live' ? 'حقيقي' : 'تجريبي'})`
        : res.status === 401 || res.status === 403 ? `المفتاح مرفوض (HTTP ${res.status})`
        : res.status === 404 ? 'العنوان غير صحيح (HTTP 404)'
        : `رد غير متوقع (HTTP ${res.status})`;
    } catch (e) {
      message = e instanceof DOMException && e.name === 'AbortError' ? 'لا رد خلال 15 ثانية' : 'تعذر الوصول إلى العنوان';
    }
    await admin.rpc('swiftpay_record_test', { p_ok: ok, p_message: message });
    return json({ ok, message });
  }

  const kind = body?.kind;
  const id = typeof body?.id === 'string' ? body.id : '';
  if ((kind !== 'order' && kind !== 'pro') || !UUID.test(id)) return json({ ok: false, code: 'INVALID_PAYLOAD' }, 400);

  const { data: begin, error: beginErr } = await admin.rpc('swiftpay_begin', { p_user: auth.user.id, p_kind: kind, p_ref: id });
  if (beginErr) return json({ ok: false, code: code(beginErr) }, 409);
  const b = begin as {
    reuse: boolean; payment_id: string; pay_url?: string; amount_iqd: number; title: string;
    customer_name: string; customer_phone: string; cancel_invoice_id?: string | null;
  };
  if (b.reuse && b.pay_url) return json({ ok: true, payment_id: b.payment_id, pay_url: b.pay_url });

  // رابط قديم بمبلغ مختلف: يُلغى لدى البوابة (أفضل جهد) حتى لا يُدفع مرتين
  if (b.cancel_invoice_id) {
    call(cfg, `invoices/${encodeURIComponent(b.cancel_invoice_id)}/cancel`, { method: 'POST', body: '{}' }).catch(() => undefined);
  }

  try {
    const res = await call(cfg, 'invoices', { method: 'POST', body: JSON.stringify(invoiceBody({ ...b, payment_id: b.payment_id })) });
    const text = await res.text();
    if (!res.ok) {
      await admin.rpc('swiftpay_fail', { p_payment_id: b.payment_id, p_message: `HTTP ${res.status} ${text.slice(0, 200)}` });
      return json({ ok: false, code: 'GATEWAY_ERROR' }, 502);
    }
    const parsed = readInvoiceResponse(JSON.parse(text));
    if (!parsed.invoiceId || !parsed.payUrl) {
      await admin.rpc('swiftpay_fail', { p_payment_id: b.payment_id, p_message: 'رد بلا رقم فاتورة أو رابط دفع' });
      return json({ ok: false, code: 'GATEWAY_ERROR' }, 502);
    }
    const { error: attachErr } = await admin.rpc('swiftpay_attach', {
      p_payment_id: b.payment_id,
      p_invoice_id: parsed.invoiceId,
      p_pay_url: parsed.payUrl,
      p_is_live: parsed.isLive ?? cfg.api_key_mode === 'live',
    });
    if (attachErr) return json({ ok: false, code: 'GATEWAY_ERROR' }, 502);
    return json({ ok: true, payment_id: b.payment_id, pay_url: parsed.payUrl });
  } catch (e) {
    await admin.rpc('swiftpay_fail', { p_payment_id: b.payment_id, p_message: e instanceof Error ? e.message : 'network' });
    return json({ ok: false, code: 'GATEWAY_ERROR' }, 502);
  }
});
