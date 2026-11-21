import { toAsciiDigits } from './digits';

export type PageRangeResult =
  | { ok: true; pages: number; normalized: string }
  | { ok: false; error: 'INVALID_FORMAT' | 'OUT_OF_BOUNDS' | 'REVERSED'; part?: string };

/**
 * مطابق لـ private.count_page_range في قاعدة البيانات.
 * «1-5,8,10» → 7 صفحات. فارغ = كل الصفحات. يقبل الأرقام العربية والفاصلة «،».
 */
export function parsePageRange(input: string | null | undefined, pageCount: number | null): PageRangeResult {
  let v = toAsciiDigits(input ?? '')
    .replace(/،/g, ',')
    .replace(/\s+/g, '')
    .replace(/[–—]/g, '-');
  if (v === '') {
    return pageCount == null
      ? { ok: false, error: 'INVALID_FORMAT' }
      : { ok: true, pages: pageCount, normalized: '' };
  }
  if (!/^\d{1,5}(-\d{1,5})?(,\d{1,5}(-\d{1,5})?)*$/.test(v)) {
    return { ok: false, error: 'INVALID_FORMAT' };
  }
  const set = new Set<number>();
  for (const part of v.split(',')) {
    const [aStr, bStr] = part.split('-');
    const a = Number(aStr);
    const b = bStr === undefined ? a : Number(bStr);
    if (a < 1 || b < a) return { ok: false, error: 'REVERSED', part };
    if (pageCount != null && b > pageCount) return { ok: false, error: 'OUT_OF_BOUNDS', part };
    for (let i = a; i <= b; i++) set.add(i);
  }
  return { ok: true, pages: set.size, normalized: v };
}
