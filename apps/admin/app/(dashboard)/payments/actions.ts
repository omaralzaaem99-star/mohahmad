'use server';
import { revalidatePath } from 'next/cache';
import { ActionError, assertPerm } from '@/lib/auth';
import { bool, run, str, type ActionState } from '@/lib/action';
import { createClient } from '@/lib/supabase/server';

const KINDS = ['api_key', 'webhook_secret'] as const;

/** يحفظ المفتاح أو سر التوقيع في Vault عبر دالة للمدير فقط. القيمة لا تُعاد ولا تُسجَّل. */
export async function savePaymentSecret(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const kind = str(fd, 'kind') as (typeof KINDS)[number];
    if (!KINDS.includes(kind)) throw new ActionError('نوع غير معروف.');
    const value = str(fd, 'value');
    if (!value) throw new ActionError(kind === 'api_key' ? 'الصق المفتاح السري (يبدأ بـ spi_).' : 'الصق سر التوقيع (يبدأ بـ whsec_).');
    const supabase = await createClient();
    const { error } = await supabase.rpc('admin_set_payment_secret', { p_kind: kind, p_value: value });
    if (error) throw error;
    revalidatePath('/payments');
    return kind === 'api_key' ? 'حُفظ المفتاح مشفّرًا. لن يظهر مرة أخرى.' : 'حُفظ سر التوقيع مشفّرًا.';
  });
}

export async function clearPaymentSecret(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const kind = str(fd, 'kind');
    if (!KINDS.includes(kind as (typeof KINDS)[number])) throw new ActionError('نوع غير معروف.');
    const supabase = await createClient();
    const { error } = await supabase.rpc('admin_clear_payment_secret', { p_kind: kind });
    if (error) throw error;
    revalidatePath('/payments');
    return 'حُذف. أُوقف الدفع الإلكتروني وعاد الدفع النقدي.';
  });
}

export async function updatePaymentGateway(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const enabled = bool(fd, 'enabled');
    const supabase = await createClient();
    const { error } = await supabase.rpc('admin_update_payment_gateway', {
      p_enabled: enabled,
      p_api_base_url: str(fd, 'api_base_url') || null,
    });
    if (error) throw error;
    revalidatePath('/payments');
    revalidatePath('/', 'layout');
    return enabled ? 'فُعّل الدفع الإلكتروني. الطلبات الجديدة تُدفع عبر SwiftPay فقط.' : 'حُفظ. الدفع الإلكتروني متوقف والدفع النقدي متاح.';
  });
}

/** يطلب من وظيفة الخادم تجربة المفتاح والعنوان على SwiftPay (المفتاح لا يمر بالمتصفح) */
export async function testPaymentGateway(_: ActionState, __: FormData): Promise<ActionState> {
  return run(async () => {
    await assertPerm('admin');
    const supabase = await createClient();
    const { data, error } = await supabase.functions.invoke<{ ok: boolean; message?: string; code?: string }>('swiftpay-checkout', {
      body: { action: 'ping' },
    });
    revalidatePath('/payments');
    if (error && !data) throw new ActionError('تعذر تشغيل الاختبار. تأكد من نشر وظيفة swiftpay-checkout.');
    if (data?.code === 'GATEWAY_NOT_CONFIGURED') throw new ActionError('أدخل عنوان الواجهة والمفتاح أولًا.');
    if (!data?.ok) throw new ActionError(`فشل الاتصال: ${data?.message ?? 'خطأ غير معروف'}`);
    return `نجح الاتصال: ${data.message}`;
  });
}
