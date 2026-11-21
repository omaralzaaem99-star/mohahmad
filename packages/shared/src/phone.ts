import {
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js/max';
import { stripBidi, toAsciiDigits } from './digits';

export type { CountryCode };

export type PhoneResult =
  | { ok: true; e164: string; national: string; international: string; country: CountryCode | undefined }
  | { ok: false; error: 'EMPTY' | 'INVALID' | 'NOT_MOBILE' };

/** الفواصل المسموح بها أثناء الكتابة: فراغ، شرطة، نقطة، أقواس */
const ALLOWED_SEPARATORS = /[\s\-.() ]/g;

export function cleanPhoneInput(raw: string): string {
  return toAsciiDigits(stripBidi(raw)).replace(ALLOWED_SEPARATORS, '');
}

/**
 * يحوّل رقمًا مكتوبًا بأي صيغة شائعة إلى E.164 بعد التحقق ببيانات libphonenumber.
 *   07701234567      → +9647701234567
 *   ٠٧٧٠١٢٣٤٥٦٧      → +9647701234567
 *   +964 770 123 4567 → +9647701234567
 *   00964 7701234567 → +9647701234567
 *   +9640770...      → +964770... (صفر زائد بعد رمز الدولة)
 *   9647701234567    → +9647701234567 (رمز الدولة بدون +، لا يُضاعف)
 * لا يكفي أن يبدأ الرقم بـ 07؛ البنية تُفحص بالمكتبة ويجب أن يكون رقم موبايل لاستقبال SMS.
 */
export function normalizePhone(raw: string, defaultCountry: CountryCode = 'IQ'): PhoneResult {
  let v = cleanPhoneInput(raw ?? '');
  if (!v) return { ok: false, error: 'EMPTY' };
  if (!/^\+?\d+$/.test(v)) return { ok: false, error: 'INVALID' };

  if (v.startsWith('00')) v = '+' + v.slice(2);

  const cc = getCountryCallingCode(defaultCountry);
  if (!v.startsWith('+') && v.startsWith(cc) && v.length > cc.length + 8) {
    // كُتب رمز الدولة بدون + (مثل 9647701234567)
    v = '+' + v;
  }
  if (v.startsWith('+')) {
    // إزالة صفر البادئة المحلية إذا كُتب بعد رمز الدولة: +964 0770...
    const m = v.match(/^\+(\d{1,3})0(\d+)$/);
    if (m && m[1] && m[2]) {
      const candidate = `+${m[1]}${m[2]}`;
      const parsed = parsePhoneNumberFromString(candidate);
      if (parsed?.isValid() && !parsePhoneNumberFromString(v)?.isValid()) v = candidate;
    }
  }

  const phone = v.startsWith('+')
    ? parsePhoneNumberFromString(v)
    : parsePhoneNumberFromString(v, defaultCountry);
  if (!phone || !phone.isValid()) return { ok: false, error: 'INVALID' };

  const type = phone.getType();
  if (type && type !== 'MOBILE' && type !== 'FIXED_LINE_OR_MOBILE') {
    return { ok: false, error: 'NOT_MOBILE' };
  }
  return {
    ok: true,
    e164: phone.number,
    national: phone.formatNational(),
    international: phone.formatInternational(),
    country: phone.country,
  };
}

/** Supabase يخزن الهاتف بدون + — نعيده E.164 للعرض والمقارنة */
export function fromAuthPhone(authPhone: string | null | undefined): string | null {
  if (!authPhone) return null;
  return authPhone.startsWith('+') ? authPhone : `+${authPhone}`;
}

export function formatPhoneForDisplay(e164: string | null | undefined): string {
  if (!e164) return '';
  const p = parsePhoneNumberFromString(e164);
  return p ? p.formatInternational() : e164;
}

export function callingCodeOf(country: CountryCode): string {
  return `+${getCountryCallingCode(country)}`;
}

/** قائمة دول مختصرة للمنتقي؛ العراق أولًا ثم الجوار والمغتربون */
export const PHONE_COUNTRIES: { code: CountryCode; name: string; flag: string }[] = [
  { code: 'IQ', name: 'العراق', flag: '🇮🇶' },
  { code: 'SA', name: 'السعودية', flag: '🇸🇦' },
  { code: 'KW', name: 'الكويت', flag: '🇰🇼' },
  { code: 'JO', name: 'الأردن', flag: '🇯🇴' },
  { code: 'SY', name: 'سوريا', flag: '🇸🇾' },
  { code: 'LB', name: 'لبنان', flag: '🇱🇧' },
  { code: 'TR', name: 'تركيا', flag: '🇹🇷' },
  { code: 'IR', name: 'إيران', flag: '🇮🇷' },
  { code: 'AE', name: 'الإمارات', flag: '🇦🇪' },
  { code: 'QA', name: 'قطر', flag: '🇶🇦' },
  { code: 'BH', name: 'البحرين', flag: '🇧🇭' },
  { code: 'OM', name: 'عُمان', flag: '🇴🇲' },
  { code: 'EG', name: 'مصر', flag: '🇪🇬' },
  { code: 'GB', name: 'المملكة المتحدة', flag: '🇬🇧' },
  { code: 'DE', name: 'ألمانيا', flag: '🇩🇪' },
  { code: 'SE', name: 'السويد', flag: '🇸🇪' },
  { code: 'NL', name: 'هولندا', flag: '🇳🇱' },
  { code: 'US', name: 'الولايات المتحدة', flag: '🇺🇸' },
  { code: 'CA', name: 'كندا', flag: '🇨🇦' },
  { code: 'AU', name: 'أستراليا', flag: '🇦🇺' },
];
