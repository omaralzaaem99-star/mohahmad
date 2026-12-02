import 'server-only';
import { cache } from 'react';
import { createClient } from '@supabase/supabase-js';

// صفحات الموقع العامة على جذر الدومين (/، /privacy …) — بلا جلسة، تقرأ إعدادات المتجر العامة فقط
export const SITE = {
  // الدومين الرسمي (العناوين القديمة *.vercel.app تبقى شغّالة)
  url: 'https://retajoffice.app',
  brand: 'مكتب ريتاج',
  legalName: 'منصة مكتب ريتاج',
  apkUrl: 'https://app.retajoffice.app/downloads/retaj-latest.apk',
  webAppUrl: 'https://app.retajoffice.app',
};

export const LEGAL_LINKS = [
  { href: '/privacy', label: 'سياسة الخصوصية' },
  { href: '/terms', label: 'الشروط والأحكام' },
  { href: '/refund', label: 'سياسة الاسترجاع' },
  { href: '/payment-terms', label: 'شروط الدفع الإلكتروني' },
  { href: '/contact', label: 'اتصل بنا' },
] as const;
export type LegalHref = (typeof LEGAL_LINKS)[number]['href'];

export type DayHours = { day: string; open: string | null; close: string | null; closed: boolean };

export type PublicSettings = {
  name: string;
  slogan: string | null;
  legal_name: string | null;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  map_url: string | null;
  working_hours: DayHours[] | null;
  terms_version: string;
  terms_text: string;
  privacy_text: string;
  refund_text: string;
  payment_terms_text: string | null;
  play_store_url: string | null;
  app_store_url: string | null;
  updated_at: string;
};

export const getPublicSettings = cache(async (): Promise<PublicSettings | null> => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  try {
    const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await sb
      .from('store_settings')
      .select(
        'name, slogan, legal_name, phone, whatsapp, address, map_url, working_hours, terms_version, terms_text, privacy_text, refund_text, payment_terms_text, play_store_url, app_store_url, updated_at',
      )
      .eq('id', true)
      .maybeSingle();
    if (error || !data) return null;
    return data as PublicSettings;
  } catch {
    return null;
  }
});

/** 07760981010 → tel:+9647760981010 */
export function telHref(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return `tel:+964${d.replace(/^(964|0)/, '')}`;
}

/** 07760981010 → https://wa.me/9647760981010 */
export function waHref(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return `https://wa.me/964${d.replace(/^(964|0)/, '')}`;
}

/** أيام متتالية بنفس الدوام تُجمع: «السبت – الخميس» */
export function groupHours(days: DayHours[] | null | undefined): { label: string; value: string }[] {
  if (!days?.length) return [];
  const fmt = (t: string | null) => (t ?? '').slice(0, 5);
  const valueOf = (d: DayHours) => (d.closed || !d.open || !d.close ? 'مغلق' : `${fmt(d.open)} – ${fmt(d.close)}`);
  const out: { from: string; to: string; value: string }[] = [];
  for (const d of days) {
    const v = valueOf(d);
    const last = out[out.length - 1];
    if (last && last.value === v) last.to = d.day;
    else out.push({ from: d.day, to: d.day, value: v });
  }
  return out.map((g) => ({ label: g.from === g.to ? g.from : `${g.from} – ${g.to}`, value: g.value }));
}
