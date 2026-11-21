// أدوات SwiftPay IQ المشتركة بين وظائف الخادم — بلا اعتماد على Deno حتى تُختبر في Node.
// التوثيق: https://swiftpayiq.com/docs/  (المبالغ نصوص بالدينار، الهاتف +964، التوقيع HMAC-SHA256)

const enc = new TextEncoder();

/** يقرأ ترويسة X-SwiftPay-Signature: "t=<unix-seconds>,v1=<hex>" (قد تتكرر v1 عند تدوير السر) */
export function parseSignatureHeader(header: string | null | undefined): { t: number; v1: string[] } | null {
  if (!header) return null;
  let t = NaN;
  const v1: string[] = [];
  for (const part of header.split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k === 't' && /^\d{1,12}$/.test(v)) t = Number(v);
    else if (k === 'v1' && /^[0-9a-fA-F]{64}$/.test(v)) v1.push(v.toLowerCase());
  }
  return Number.isFinite(t) && v1.length ? { t, v1 } : null;
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export const SIGNATURE_TOLERANCE_SECONDS = 300;

/**
 * يتحقق من توقيع الإشعار كما في التوثيق:
 * 1) t ضمن 5 دقائق من الآن  2) HMAC-SHA256(secret, "{t}.{rawBody}") بالـ hex  3) مقارنة ثابتة الزمن.
 * rawBody يجب أن يكون النص الخام كما وصل (قبل أي JSON.parse).
 */
export async function verifySwiftPaySignature(
  secret: string,
  header: string | null | undefined,
  rawBody: string,
  nowSeconds: number,
): Promise<'ok' | 'missing' | 'expired' | 'mismatch'> {
  const parsed = parseSignatureHeader(header);
  if (!parsed) return 'missing';
  if (Math.abs(nowSeconds - parsed.t) > SIGNATURE_TOLERANCE_SECONDS) return 'expired';
  const expected = await hmacSha256Hex(secret, `${parsed.t}.${rawBody}`);
  return parsed.v1.some((v) => constantTimeEqual(v, expected)) ? 'ok' : 'mismatch';
}

/** مفتاح منع التكرار: نفس الحدث لنفس الدفعة يُطبق مرة واحدة مهما أعادت البوابة الإرسال */
export async function eventKey(event: string, data: Record<string, unknown>, rawBody: string): Promise<string> {
  const ref = [data.paymentId, data.invoiceId, data.paymentLinkId].find((v) => typeof v === 'string' && v);
  if (ref) return `${event}:${ref}`;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(rawBody)));
  return `${event}:sha256:${Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/** جسم إنشاء فاتورة SwiftPay لطلب أو اشتراك (المبلغ من قاعدة البيانات فقط) */
export function invoiceBody(p: { title: string; amount_iqd: number; customer_name: string; customer_phone: string; payment_id: string }) {
  return {
    customerName: p.customer_name.slice(0, 120),
    customerPhone: p.customer_phone,
    items: [{ description: p.title.slice(0, 200), quantity: 1, unitPrice: String(Math.round(p.amount_iqd)) }],
    notes: `retaj:${p.payment_id}`,
  };
}

/** يستخرج رقم الفاتورة ورابط الدفع من رد POST /invoices (أو /payment-links احتياطًا) */
export function readInvoiceResponse(data: unknown): { invoiceId: string | null; payUrl: string | null; isLive: boolean | null } {
  const d = (data ?? {}) as Record<string, any>;
  const inv = (d.invoice ?? d) as Record<string, any>;
  const invoiceId = typeof inv.id === 'string' ? inv.id : null;
  const url = d.payPage?.url ?? d.payPageUrl ?? inv.payPageUrl ?? null;
  const payUrl = typeof url === 'string' && /^https:\/\//.test(url) ? url : null;
  const isLive = typeof inv.isLive === 'boolean' ? inv.isLive : null;
  return { invoiceId, payUrl, isLive };
}

export function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}
