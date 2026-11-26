import type { CategoryKind } from '@retaj/shared';
import { useCategories } from './api';

export type SectionClosed = { name: string; note: string | null };

/**
 * هل القسم موقوف (مخفي أو غير متوفر) لشاشة داخلية وصلها الزبون من بحث أو بانر أو رابط؟
 * يعيد null عندما يكون متاحًا أو قبل تحميل الأقسام (لا نمنع شيئًا أثناء التحميل).
 * المنع الحقيقي في الخادم: place_order يرفض عناصر الأقسام الموقوفة.
 */
export function useSectionClosed(match: { kind?: CategoryKind; categoryId?: string | null }): SectionClosed | null {
  const { data } = useCategories();
  if (!data || (!match.kind && !match.categoryId)) return null;
  const open = (c: (typeof data)[number]) => c.is_visible !== false && c.is_available !== false;
  if (match.categoryId) {
    const c = data.find((x) => x.id === match.categoryId);
    if (!c) return { name: 'هذا القسم', note: null }; // مخفي عن الزبائن
    return open(c) ? null : { name: c.name, note: c.unavailable_note };
  }
  const same = data.filter((x) => x.kind === match.kind);
  if (same.some(open)) return null;
  const c = same[0];
  return { name: c?.name ?? 'هذا القسم', note: c?.unavailable_note ?? null };
}
