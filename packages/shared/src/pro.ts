// اشتراك Pro: أنواع البيانات ونسخة عرض من قواعد التسعير.
// الخادم (private.pro_pct و apply_pro_to_order) هو المرجع؛ هذه الدوال للعرض فقط ويجب أن تطابقه.
import { formatIQD } from './format';
import type { ItemKind } from './types';

export type PartnerKind = 'school' | 'college' | 'university' | 'institute' | 'other';
export type ProRequestStatus = 'pending_payment' | 'approved' | 'rejected' | 'cancelled';
export type ProState = 'none' | 'active' | 'expired' | 'cancelled';

export const PARTNER_KIND_LABELS: Record<PartnerKind, string> = {
  school: 'مدرسة',
  college: 'كلية',
  university: 'جامعة',
  institute: 'معهد',
  other: 'جهة أخرى',
};

export const PRO_REQUEST_STATUS_LABELS: Record<ProRequestStatus, string> = {
  pending_payment: 'بانتظار الدفع في المحل',
  approved: 'مدفوع ومفعّل',
  rejected: 'مرفوض',
  cancelled: 'ملغى',
};

export const PRO_STATE_LABELS: Record<ProState, string> = {
  none: 'غير مشترك',
  active: 'فعال',
  expired: 'منتهي',
  cancelled: 'ملغي',
};

export interface ProRule {
  m: 'include' | 'exclude';
  pct: number | null;
}

/** لقطة الشروط كما يبنيها private.pro_build_terms */
export interface ProTerms {
  title: string;
  description: string;
  benefits: string[];
  terms_note: string | null;
  default_pct: number;
  scope: 'all' | 'selected';
  quote_discount: boolean;
  print_category_id: string | null;
  /** المفاتيح: p:<منتج> | s:<خدمة> | c:<قسم> | print */
  rules: Record<string, ProRule>;
  free_delivery: { enabled: boolean; all_zones: boolean; zones: string[]; min_iqd: number | null };
}

export interface ProOffer {
  accepting: boolean;
  price_iqd?: number;
  duration_days?: number;
  terms?: ProTerms;
  free_delivery_zone_names?: string[];
}

export interface MyProSubscription {
  state: Exclude<ProState, 'none'>;
  partner_id: string;
  partner_name: string;
  first_activated_at: string;
  current_period_start: string;
  expires_at: string;
  cancelled_at: string | null;
  cancel_reason: string | null;
  plan_version: number;
  price_iqd: number;
  duration_days: number;
  terms: ProTerms;
  free_delivery_zone_names: string[];
  /** بداية نافذة التجديد: قبل شهر من الانتهاء */
  renewal_opens_at?: string;
  /** هل يُقبل طلب تجديد الآن (اشتراك منتهٍ/ملغى، أو فعّال بشهره الأخير) */
  renewal_open?: boolean;
}

export interface MyProPending {
  id: string;
  ref_number: string;
  kind: 'new' | 'renewal';
  price_iqd: number;
  duration_days: number;
  partner_id: string;
  partner_name: string;
  created_at: string;
}

export interface MyProHistoryItem {
  id: string;
  ref_number: string;
  kind: 'new' | 'renewal';
  status: ProRequestStatus;
  price_iqd: number;
  partner_name: string;
  created_at: string;
  decided_at: string | null;
  reject_reason: string | null;
  period_start: string | null;
  period_end: string | null;
  refunded_at: string | null;
}

export interface MyPro {
  state: ProState;
  subscription: MyProSubscription | null;
  pending: MyProPending | null;
  history: MyProHistoryItem[];
}

export interface ProRequestResult {
  id: string;
  ref_number: string;
  kind: 'new' | 'renewal';
  price_iqd: number;
  duration_days: number;
  partner_name: string;
  status: ProRequestStatus;
  created_at: string;
}

export interface ProItemRef {
  kind: ItemKind;
  productId?: string | null;
  serviceId?: string | null;
  categoryId?: string | null;
}

/** نسبة خصم البند: قاعدة المنتج/الخدمة/الطباعة ← قاعدة القسم ← النطاق الافتراضي */
export function proPct(terms: ProTerms | null | undefined, item: ProItemRef): number {
  if (!terms) return 0;
  const rules = terms.rules ?? {};
  const key = item.kind === 'product' ? `p:${item.productId}` : item.kind === 'service' ? `s:${item.serviceId}` : 'print';
  const categoryId = item.kind === 'print' ? terms.print_category_id : item.categoryId;
  let r: ProRule | undefined = rules[key];
  if (!r && categoryId) r = rules[`c:${categoryId}`];
  if (r) return r.m === 'exclude' ? 0 : (r.pct ?? terms.default_pct ?? 0);
  return terms.scope === 'all' ? (terms.default_pct ?? 0) : 0;
}

/** قاعدة التقريب الموحدة: خصم الوحدة لأسفل إلى دينار كامل، ثم × الكمية */
export function proUnitDiscount(unit: number, pct: number): number {
  if (!pct || pct <= 0 || !Number.isFinite(unit)) return 0;
  return Math.floor((unit * pct) / 100);
}

export function proLine(unit: number, quantity: number, pct: number) {
  const discount = proUnitDiscount(unit, pct) * quantity;
  const regular = unit * quantity;
  return { regular, discount, pro: regular - discount };
}

export type FreeDeliveryState =
  | { state: 'free' }
  | { state: 'min'; minIqd: number; shortBy: number }
  | { state: 'zone' }
  | { state: 'off' };

/** شروط التوصيل المجاني: منطقة مدعومة ومشمولة + الحد الأدنى بعد خصم البنود */
export function freeDeliveryFor(terms: ProTerms | null | undefined, zoneId: string | null | undefined, subtotalAfter: number): FreeDeliveryState {
  const fd = terms?.free_delivery;
  if (!fd?.enabled) return { state: 'off' };
  if (!zoneId || !(fd.all_zones || fd.zones.includes(zoneId))) return { state: 'zone' };
  if (fd.min_iqd != null && subtotalAfter < fd.min_iqd) return { state: 'min', minIqd: fd.min_iqd, shortBy: fd.min_iqd - subtotalAfter };
  return { state: 'free' };
}

/** وصف شروط التوصيل المجاني بجملة واحدة (لصفحة Pro وقبل إتمام الطلب) */
export function describeFreeDelivery(terms: ProTerms | null | undefined, zoneNames?: string[]): string | null {
  const fd = terms?.free_delivery;
  if (!fd?.enabled) return null;
  const where = fd.all_zones
    ? 'لكل مناطق التوصيل المدعومة'
    : zoneNames?.length
      ? `لمناطق: ${zoneNames.join('، ')}`
      : 'لمناطق محددة';
  const min = fd.min_iqd != null ? `، إذا بلغ الطلب ${formatIQD(fd.min_iqd)} بعد الخصم` : '';
  return `توصيل مجاني ${where}${min}.`;
}

/** 180 → «6 أشهر»، 365 → «سنة»، 45 → «45 يومًا» */
export function formatProDuration(days: number): string {
  if (days === 365 || days === 366) return 'سنة';
  if (days % 30 === 0) {
    const m = days / 30;
    if (m === 1) return 'شهر';
    if (m === 2) return 'شهران';
    if (m <= 10) return `${m} أشهر`;
    return `${m} شهرًا`;
  }
  if (days === 1) return 'يوم';
  if (days === 2) return 'يومان';
  if (days <= 10) return `${days} أيام`;
  return `${days} يومًا`;
}
