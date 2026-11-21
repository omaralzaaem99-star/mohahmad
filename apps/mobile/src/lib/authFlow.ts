import { router, type Href } from 'expo-router';

/** أقل طول لكلمة مرور حساب البريد (الخادم يفرض حده الأدنى أيضًا) */
export const MIN_PASSWORD = 8;

/** يقبل مسارات داخلية فقط للعودة بعد الدخول */
export function safeRedirect(v: unknown): string | undefined {
  return typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? v : undefined;
}

/**
 * يغلق شاشات الدخول ويعيد الزبون حيث بدأ (السلة مثلًا) ثم يفتح وجهته إن وُجدت.
 * depth = عدد شاشات الدخول المفتوحة فوق الشاشة الأصلية.
 */
export function finishAuth(depth: number, redirect?: string) {
  if (router.canDismiss()) router.dismiss(depth);
  else router.replace('/');
  const to = safeRedirect(redirect);
  if (to) setTimeout(() => router.push(to as Href), 60);
}
