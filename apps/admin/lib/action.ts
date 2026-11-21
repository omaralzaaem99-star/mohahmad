import 'server-only';
import { toArabicError } from '@retaj/shared';
import { ActionError } from './auth';

export type ActionState = { ok?: boolean; error?: string; message?: string; at?: number };

/** يغلف الإجراء: يحول الأخطاء لرسالة عربية ولا يسرّب تفاصيل داخلية */
export async function run(fn: () => Promise<string | void>): Promise<ActionState> {
  try {
    const message = await fn();
    return { ok: true, message: message ?? 'تم الحفظ.', at: Date.now() };
  } catch (e) {
    if (e instanceof ActionError) return { error: e.message, at: Date.now() };
    if (e && typeof e === 'object' && 'digest' in e) throw e; // redirect/notFound من Next
    return { error: toArabicError(e), at: Date.now() };
  }
}

export function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

export const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === 'string' ? v.trim() : '';
};
export const strOrNull = (fd: FormData, k: string) => str(fd, k) || null;
export const bool = (fd: FormData, k: string) => fd.get(k) === 'on' || fd.get(k) === 'true';
export const num = (fd: FormData, k: string) => {
  const v = str(fd, k);
  return v === '' ? null : Number(v);
};
