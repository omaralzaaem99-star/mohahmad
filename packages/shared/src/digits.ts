// تحويل الأرقام العربية والفارسية إلى إنجليزية قبل أي تحقق
const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';

export function toAsciiDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    const a = ARABIC_INDIC.indexOf(ch);
    if (a >= 0) {
      out += String(a);
      continue;
    }
    const p = PERSIAN.indexOf(ch);
    if (p >= 0) {
      out += String(p);
      continue;
    }
    out += ch;
  }
  return out;
}

// علامات الاتجاه غير المرئية التي تلصقها لوحات المفاتيح أو النسخ من الواتساب
const BIDI_MARKS = /[‎‏‪-‮⁦-⁩؜﻿]/g;

export function stripBidi(input: string): string {
  return input.replace(BIDI_MARKS, '');
}

/** يعرض قيمة LTR (رقم هاتف، رقم طلب) داخل نص عربي دون انقلاب ترتيبها */
export function ltr(value: string): string {
  return `⁦${value}⁩`;
}
