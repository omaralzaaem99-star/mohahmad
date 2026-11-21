import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';

function pickKey(jsonVar: string, legacyVar: string): string {
  // المفاتيح الجديدة (sb_secret_ / sb_publishable_) تصل JSON باسم default؛ القديمة نص عادي
  const json = Deno.env.get(jsonVar);
  if (json) {
    try {
      const v = JSON.parse(json)?.default;
      if (typeof v === 'string' && v) return v;
    } catch {
      /* نرجع للمفتاح القديم */
    }
  }
  return Deno.env.get(legacyVar) ?? '';
}

const URL = Deno.env.get('SUPABASE_URL')!;

/** عميل بصلاحية الخدمة — داخل الخادم فقط، لا يخرج أبدًا للتطبيق أو المتصفح */
export function adminClient(): SupabaseClient {
  return createClient(URL, pickKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** يتحقق من جلسة المستخدم من ترويسة Authorization عبر Supabase Auth نفسه */
export async function requireUser(req: Request): Promise<{ user: User; jwt: string } | null> {
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!jwt || jwt.split('.').length !== 3) return null;
  const { data, error } = await adminClient().auth.getUser(jwt);
  if (error || !data.user) return null;
  return { user: data.user, jwt };
}

/** مقارنة ثابتة الزمن لأسرار الويبهوك/الجدولة */
export function safeEqual(a: string | null, b: string | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/**
 * تحقق من ترويسة سرية للاستدعاءات الداخلية (من قاعدة البيانات أو الجدولة).
 * إن ضُبط سر في متغيرات الوظيفة يُستخدم، وإلا يُقارن مع السر المخزّن في Vault عبر دالة لمفتاح الخدمة فقط.
 */
export async function verifyInternalSecret(req: Request, header: string, envName: string, vaultName: string): Promise<boolean> {
  const got = req.headers.get(header);
  if (!got) return false;
  const env = Deno.env.get(envName);
  if (env) return safeEqual(got, env);
  const { data, error } = await adminClient().rpc('verify_internal_secret', { p_name: vaultName, p_value: got });
  return !error && data === true;
}

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  });
}
