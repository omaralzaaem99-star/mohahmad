import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useQueryClient } from '@tanstack/react-query';
import { toArabicError } from '@retaj/shared';
import { supabase } from './supabase';
import { qk } from './api';
import { useAuth } from './auth';

export type PayTarget = { kind: 'order' | 'pro'; id: string };
type PayState = 'idle' | 'opening' | 'checking' | 'paid';

const PHONE_MSG = 'الدفع الإلكتروني يحتاج رقم هاتف عراقي في حسابك (07…). أضفه من «حسابي» ثم حاول مجددًا.';

/** رمز الخطأ من رد الوظيفة (supabase-js يضع جسم الرد غير 2xx داخل error.context) */
async function readCode(error: unknown): Promise<string | null> {
  const ctx = (error as { context?: Response } | null)?.context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = await ctx.json();
      if (typeof body?.code === 'string') return body.code;
    } catch {
      /* رد بلا JSON */
    }
  }
  return null;
}

/**
 * «ادفع الآن»: الخادم ينشئ فاتورة SwiftPay بالمبلغ من قاعدة البيانات ويعيد رابط صفحة الدفع.
 * التأكيد لا يأتي من هنا أبدًا: ننتظر حتى يعلّم إشعار SwiftPay الموقّع الدفعة «ناجحة» في الخادم.
 */
export function usePayNow(target: PayTarget | null) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [state, setState] = useState<PayState>('idle');
  const [error, setError] = useState<string | null>(null);
  const paymentId = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const deadline = useRef(0);

  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }, []);

  const refresh = useCallback(() => {
    if (!target) return;
    if (target.kind === 'order') {
      qc.invalidateQueries({ queryKey: qk.order(target.id) });
      qc.invalidateQueries({ queryKey: qk.orders(user?.id) });
    } else {
      qc.invalidateQueries({ queryKey: qk.myPro(user?.id) });
    }
    qc.invalidateQueries({ queryKey: qk.notifications(user?.id) });
  }, [qc, target, user?.id]);

  const check = useCallback(async () => {
    if (!paymentId.current) return;
    const { data } = await supabase.from('online_payments').select('status').eq('id', paymentId.current).maybeSingle();
    if (data?.status === 'succeeded') {
      stop();
      setState('paid');
      refresh();
    } else if (Date.now() > deadline.current) {
      stop();
      setState('idle');
    }
  }, [refresh, stop]);

  const startChecking = useCallback(() => {
    stop();
    deadline.current = Date.now() + 10 * 60_000;
    setState('checking');
    check();
    timer.current = setInterval(check, 4000);
  }, [check, stop]);

  // عند الرجوع من صفحة الدفع نتحقق فورًا (على أندرويد لا ننتظر إغلاق المتصفح)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && paymentId.current && state === 'checking') check();
    });
    return () => {
      sub.remove();
      stop();
    };
  }, [check, state, stop]);

  const pay = useCallback(async () => {
    if (!target) return;
    setError(null);
    setState('opening');
    const { data, error: err } = await supabase.functions.invoke<{ ok: boolean; pay_url?: string; payment_id?: string; code?: string }>(
      'swiftpay-checkout',
      { body: target },
    );
    const code = data?.code ?? (err ? await readCode(err) : null);
    if (!data?.ok || !data.pay_url || !data.payment_id) {
      setState('idle');
      if (code === 'ALREADY_PAID') {
        refresh();
        setState('paid');
        return;
      }
      setError(code === 'CONTACT_PHONE_REQUIRED' ? PHONE_MSG : toArabicError(code ? { message: code } : err));
      return;
    }
    paymentId.current = data.payment_id;
    startChecking();
    try {
      await WebBrowser.openBrowserAsync(data.pay_url, { showTitle: true, enableBarCollapsing: true });
    } catch {
      setError('تعذر فتح صفحة الدفع. حاول مجددًا.');
    }
    check();
  }, [check, refresh, startChecking, target]);

  return { pay, state, error, checkAgain: check };
}
